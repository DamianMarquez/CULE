import { useSyncExternalStore } from "react";
import type { Camara } from "./camaras";

// Pantallas del sitio, con rutas por hash (#/proximamente) para servir todo como archivos estáticos.
// El tablero guarda los años elegidos en el link (#/?anios=2024,2025), así se puede compartir la vista exacta.
const PANTALLAS = ["tablero", "acerca", "proximamente", "contacto", "aviso-legal"] as const;
export type Pantalla = (typeof PANTALLAS)[number];

export const rutaDe = (pantalla: Pantalla) => (pantalla === "tablero" ? "#/" : `#/${pantalla}`);

function partesDelHash(hash: string): { ruta: string; parametros: URLSearchParams } {
  const [ruta, consulta = ""] = hash.replace(/^#\/?/, "").split("?");
  return { ruta, parametros: new URLSearchParams(consulta) };
}

function suscribir(avisar: () => void) {
  window.addEventListener("hashchange", avisar);
  return () => window.removeEventListener("hashchange", avisar);
}

const hashActual = () => window.location.hash;

// Última vista antes de ir a Contacto (con los años elegidos), para saber de qué dato nos escriben.
let vistaAnterior = "";
window.addEventListener("hashchange", (evento) => {
  if (!evento.oldURL.includes(rutaDe("contacto"))) vistaAnterior = evento.oldURL;
});
export const leerVistaAnterior = () => vistaAnterior;

export function usePantalla(): Pantalla {
  const { ruta } = partesDelHash(useSyncExternalStore(suscribir, hashActual));
  return PANTALLAS.find((pantalla) => pantalla === ruta) ?? "tablero";
}

// Lo que el tablero guarda en el link, así cualquier vista (años, cámara, bloque, legislador, votación) se puede compartir.
type Parametro = "anios" | "camara" | "bloque" | "legislador" | "acta";

export function useParametroDelLink(nombre: Parametro): string | null {
  return partesDelHash(useSyncExternalStore(suscribir, hashActual)).parametros.get(nombre);
}

// Años del link, ordenados y sin repetir; vacío si no hay o no son válidos.
export function useAniosDelLink(): number[] {
  const valor = useParametroDelLink("anios") ?? "";
  if (!/^\d{4}(,\d{4})*$/.test(valor)) return [];
  return [...new Set(valor.split(",").map(Number))].sort((a, b) => a - b);
}

export function useCamaraDelLink(): Camara {
  return useParametroDelLink("camara") === "senado" ? "senado" : "diputados";
}

// Cambia solo los parámetros indicados (null los quita). Reemplaza la entrada del historial (elegir no suma pasos al
// botón "atrás") y avisa a los suscriptos.
export function cambiarLink(cambios: Partial<Record<Parametro, string | null>>) {
  const { parametros } = partesDelHash(window.location.hash);
  for (const [nombre, valor] of Object.entries(cambios)) {
    if (valor === null) parametros.delete(nombre);
    else parametros.set(nombre, valor);
  }
  window.history.replaceState(null, "", `#/?${parametros.toString().replaceAll("%2C", ",")}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export const cambiarAniosDelLink = (anios: number[]) => cambiarLink({ anios: anios.join(",") });

// Bloque, legislador y votación son de una cámara: al cambiar de cámara se cierran.
export const cambiarCamaraDelLink = (camara: Camara) =>
  cambiarLink({ camara: camara === "diputados" ? null : camara, bloque: null, legislador: null, acta: null });

// Lleva la vista a una sección del tablero, por ejemplo al elegir un legislador desde otra.
export function irASeccion(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
}
