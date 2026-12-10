import { useSyncExternalStore } from "react";

// Pantallas del sitio, con rutas por hash (#/proximamente) para servir todo como archivos estáticos.
// El tablero guarda los años elegidos en el link (#/?anios=2024,2025), así se puede compartir la vista exacta.
const PANTALLAS = ["tablero", "proximamente", "contacto", "aviso-legal"] as const;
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

// Años del link, ordenados y sin repetir; vacío si no hay o no son válidos.
export function useAniosDelLink(): number[] {
  const valor = partesDelHash(useSyncExternalStore(suscribir, hashActual)).parametros.get("anios") ?? "";
  if (!/^\d{4}(,\d{4})*$/.test(valor)) return [];
  return [...new Set(valor.split(",").map(Number))].sort((a, b) => a - b);
}

// Reemplaza la entrada del historial (cambiar de año no suma pasos al botón "atrás") y avisa a los suscriptos.
export function cambiarAniosDelLink(anios: number[]) {
  window.history.replaceState(null, "", `#/?anios=${anios.join(",")}`);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
