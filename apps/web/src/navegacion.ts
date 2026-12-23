import { useSyncExternalStore } from "react";
import type { Camara } from "./camaras";
import { normalizar } from "./formato";

// Rutas reales, para que cada votación, legislador y ley tenga su propia página en los buscadores:
//   /  y  /senado                    tablero de cada cámara
//   /votacion/diputados/4512         una votación (acta de la cámara)
//   /legislador/senado/123-perez-ana una ficha (id del legislador; el nombre es solo para leerla)
//   /ley/27702                       una ley
//   /costo-del-congreso, /leyes-sancionadas, /votaciones/senado   el tablero de un solo tema (las búsquedas más comunes)
//   /poroteo, /datos, /acerca, ...   páginas fijas (el poroteo lee ?camara= y ?acta=)
// Lo que no tiene página propia (años, bloque) viaja como parámetro: /senado?anios=2024,2025&bloque=...
// El BFF (apps/bff/src/paginas.ts) reconoce las mismas rutas para armar el HTML de cada una.
const PANTALLAS = ["tablero", "comisiones", "poroteo", "datos", "acerca", "proximamente", "contacto", "aviso-legal", "no-encontrada"] as const;
export type Pantalla = (typeof PANTALLAS)[number];
const FIJAS: Pantalla[] = ["comisiones", "poroteo", "datos", "acerca", "proximamente", "contacto", "aviso-legal"];

type Parametro = "anios" | "camara" | "bloque" | "legislador" | "acta" | "ley" | "tema" | "comision";

// Temas con página propia: muestran solo las secciones del tablero de ese tema.
const TEMAS = ["costo", "leyes", "votaciones"] as const;
export type Tema = (typeof TEMAS)[number];
const RUTA_DE_TEMA: Record<Exclude<Tema, "votaciones">, string> = { costo: "/costo-del-congreso", leyes: "/leyes-sancionadas" };
export const rutaDeTema = (tema: Tema, camara: Camara) => (tema === "votaciones" ? `/votaciones/${camara}` : RUTA_DE_TEMA[tema]);
const esTema = (valor: string | null): valor is Tema => TEMAS.some((tema) => tema === valor);

// Las páginas de tema, con el nombre con que se enlazan desde las otras y desde el pie.
export const PAGINAS_DE_TEMA = [
  { ruta: rutaDeTema("costo", "diputados"), nombre: "Cuánto cuesta el Congreso" },
  { ruta: rutaDeTema("leyes", "diputados"), nombre: "Leyes sancionadas" },
  { ruta: rutaDeTema("votaciones", "diputados"), nombre: "Cómo votaron los diputados" },
  { ruta: rutaDeTema("votaciones", "senado"), nombre: "Cómo votaron los senadores" },
];

export const rutaDe = (pantalla: Pantalla) => (pantalla === "tablero" ? "/" : `/${pantalla}`);

// "PÉREZ, Ana María" -> "perez-ana-maria". El BFF usa la misma regla para la URL canónica.
export const slugDe = (texto: string) =>
  normalizar(texto)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const esCamara = (valor: string) => valor === "diputados" || valor === "senado";

interface Ubicacion {
  pantalla: Pantalla;
  parametros: URLSearchParams;
}

// Lo que dice el camino manda sobre lo que diga la consulta.
function leerUbicacion(camino: string, consulta: string): Ubicacion {
  const parametros = new URLSearchParams(consulta);
  const partes = camino.split("/").filter(Boolean).map(decodeURIComponent);
  const [primera, segunda, tercera] = partes;
  const tablero = (fijar: Partial<Record<Parametro, string>>): Ubicacion => {
    for (const [nombre, valor] of Object.entries(fijar)) parametros.set(nombre, valor);
    return { pantalla: "tablero", parametros };
  };

  if (partes.length === 0) return tablero({});
  if (partes.length === 1 && primera === "senado") return tablero({ camara: "senado" });
  if (partes.length === 3 && primera === "votacion" && esCamara(segunda) && /^\d+$/.test(tercera)) {
    return tablero({ camara: segunda, acta: tercera });
  }
  if (partes.length === 3 && primera === "legislador" && esCamara(segunda) && /^\d+(-[a-z0-9-]*)?$/.test(tercera)) {
    return tablero({ camara: segunda, legislador: tercera });
  }
  if (partes.length === 2 && primera === "ley" && /^\d+$/.test(segunda)) return tablero({ ley: segunda });
  if (partes.length === 2 && primera === "votaciones" && esCamara(segunda)) return tablero({ tema: "votaciones", camara: segunda });
  const tema = Object.entries(RUTA_DE_TEMA).find(([, ruta]) => `/${partes.join("/")}` === ruta);
  if (tema) return tablero({ tema: tema[0] });
  const fija = FIJAS.find((pantalla) => partes.length === 1 && pantalla === primera);
  return { pantalla: fija ?? "no-encontrada", parametros };
}

// Arma la URL del tablero: la votación, el legislador, la ley o el tema abiertos van en el camino (en ese orden); el resto, en la consulta.
function urlDelTablero(entrada: URLSearchParams): string {
  const parametros = new URLSearchParams(entrada);
  const camara = parametros.get("camara") === "senado" ? "senado" : "diputados";
  const [acta, legislador, ley, tema] = (["acta", "legislador", "ley", "tema"] as const).map((nombre) => parametros.get(nombre));
  for (const nombre of ["camara", "acta", "legislador", "ley", "tema"]) parametros.delete(nombre);

  let camino: string;
  if (acta) camino = `/votacion/${camara}/${acta}`;
  else if (legislador) camino = `/legislador/${camara}/${legislador}`;
  else if (ley) camino = `/ley/${ley}`;
  else if (esTema(tema)) camino = rutaDeTema(tema, camara);
  else camino = camara === "senado" ? "/senado" : "/";

  if (acta && legislador) parametros.set("legislador", legislador);
  if ((acta || legislador) && ley) parametros.set("ley", ley);
  if (!acta && !legislador && camara === "senado" && (ley || (esTema(tema) && tema !== "votaciones"))) parametros.set("camara", camara);
  const consulta = parametros.toString().replaceAll("%2C", ",");
  return consulta ? `${camino}?${consulta}` : camino;
}

// Los links viejos usaban # (#/acerca, #/?camara=senado&acta=123): se pasan a la ruta nueva antes de mostrar nada.
if (window.location.hash.startsWith("#/")) {
  const [ruta, consulta = ""] = window.location.hash.slice(2).split("?");
  const fija = FIJAS.find((pantalla) => pantalla === ruta);
  window.history.replaceState(null, "", fija ? rutaDe(fija) : urlDelTablero(new URLSearchParams(consulta)));
}

// Navegación sin recargar: avisa a los suscriptos con un evento propio y con popstate (atrás / adelante).
const CAMBIO = "cule:navegacion";

function suscribir(avisar: () => void) {
  window.addEventListener("popstate", avisar);
  window.addEventListener(CAMBIO, avisar);
  return () => {
    window.removeEventListener("popstate", avisar);
    window.removeEventListener(CAMBIO, avisar);
  };
}

const urlActual = () => window.location.pathname + window.location.search;

function useUbicacion(): Ubicacion {
  const url = useSyncExternalStore(suscribir, urlActual);
  const [camino, consulta = ""] = url.split("?");
  return leerUbicacion(camino, consulta);
}

// Última vista antes de ir a Contacto (con los años elegidos), para saber de qué dato nos escriben.
let vistaAnterior = "";
let vistaActual = window.location.href;
suscribir(() => {
  if (!vistaActual.includes(rutaDe("contacto"))) vistaAnterior = vistaActual;
  vistaActual = window.location.href;
});
export const leerVistaAnterior = () => vistaAnterior;

// Cambiar de página suma un paso al botón "atrás"; cambiar solo parámetros (años, bloque) lo reemplaza.
function navegar(url: string) {
  if (url === urlActual()) return;
  const mismaPagina = url.split("?")[0] === window.location.pathname;
  window.history[mismaPagina ? "replaceState" : "pushState"](null, "", url);
  window.dispatchEvent(new Event(CAMBIO));
}

// Los <a href="/..."> internos navegan sin recargar la página. /api y las descargas siguen siendo pedidos normales.
document.addEventListener("click", (evento) => {
  if (evento.defaultPrevented || evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
  const enlace = evento.target instanceof Element ? evento.target.closest("a") : null;
  if (!enlace || enlace.target || enlace.hasAttribute("download") || enlace.origin !== window.location.origin) return;
  if (enlace.pathname.startsWith("/api/")) return;
  evento.preventDefault();
  navegar(enlace.pathname + enlace.search);
});

export function usePantalla(): Pantalla {
  return useUbicacion().pantalla;
}

export function useParametroDelLink(nombre: Parametro): string | null {
  return useUbicacion().parametros.get(nombre);
}

// Años del link, ordenados y sin repetir; vacío si no hay o no son válidos.
export function useAniosDelLink(): number[] {
  const valor = useParametroDelLink("anios") ?? "";
  if (!/^\d{4}(,\d{4})*$/.test(valor)) return [];
  return [...new Set(valor.split(",").map(Number))].sort((a, b) => a - b);
}

export function useTemaDelLink(): Tema | null {
  const tema = useParametroDelLink("tema");
  return esTema(tema) ? tema : null;
}

export function useCamaraDelLink(): Camara {
  return useParametroDelLink("camara") === "senado" ? "senado" : "diputados";
}

// El legislador va en el link como "123-perez-ana": manda el número.
export const idDelLegislador = (valor: string | null) => (valor ? Number.parseInt(valor, 10) || null : null);
export const legisladorEnLink = (id: number, nombre: string) => `${id}-${slugDe(nombre)}`;

export type Cambios = Partial<Record<Parametro, string | null>>;

// URL del tablero con solo los parámetros indicados cambiados (null los quita), para usar como href.
export function urlConCambios(cambios: Cambios): string {
  const { parametros } = leerUbicacion(window.location.pathname, window.location.search);
  aplicarCambios(parametros, cambios);
  return urlDelTablero(parametros);
}

function aplicarCambios(parametros: URLSearchParams, cambios: Cambios) {
  for (const [nombre, valor] of Object.entries(cambios)) {
    if (valor === null) parametros.delete(nombre);
    else parametros.set(nombre, valor);
  }
}

// Lo mismo para una página fija con parámetros propios (como /comisiones?anios=...&comision=...): se queda en la página.
function urlDeLaPaginaConCambios(cambios: Cambios): string {
  const parametros = new URLSearchParams(window.location.search);
  aplicarCambios(parametros, cambios);
  const consulta = parametros.toString().replaceAll("%2C", ",");
  return consulta ? `${window.location.pathname}?${consulta}` : window.location.pathname;
}

export function useUrlDeLaPagina(cambios: Cambios): string {
  useUbicacion();
  return urlDeLaPaginaConCambios(cambios);
}

export const cambiarAniosDeLaPagina = (anios: number[]) => navegar(urlDeLaPaginaConCambios({ anios: anios.join(",") }));

export const cambiarLink = (cambios: Cambios) => navegar(urlConCambios(cambios));

// Para un href que mantiene la URL al día cuando cambian los años o la cámara.
export function useUrlConCambios(cambios: Cambios): string {
  useUbicacion();
  return urlConCambios(cambios);
}

export const cambiarAniosDelLink = (anios: number[]) => cambiarLink({ anios: anios.join(",") });

// Bloque, legislador y votación son de una cámara: al cambiar de cámara se cierran.
export const cambiarCamaraDelLink = (camara: Camara) =>
  cambiarLink({ camara: camara === "diputados" ? null : camara, bloque: null, legislador: null, acta: null });

// Lleva la vista a una sección del tablero, por ejemplo al elegir un legislador desde otra.
export function irASeccion(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
}
