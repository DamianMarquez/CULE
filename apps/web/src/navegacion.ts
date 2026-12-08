import { useSyncExternalStore } from "react";

// Pantallas del sitio, con rutas por hash (#/proximamente) para servir todo como archivos estáticos.
const PANTALLAS = ["tablero", "proximamente", "aviso-legal"] as const;
export type Pantalla = (typeof PANTALLAS)[number];

export const rutaDe = (pantalla: Pantalla) => (pantalla === "tablero" ? "#/" : `#/${pantalla}`);

function pantallaActual(): Pantalla {
  const ruta = window.location.hash.replace(/^#\/?/, "");
  return PANTALLAS.find((pantalla) => pantalla === ruta) ?? "tablero";
}

function suscribir(avisar: () => void) {
  window.addEventListener("hashchange", avisar);
  return () => window.removeEventListener("hashchange", avisar);
}

export function usePantalla(): Pantalla {
  return useSyncExternalStore(suscribir, pantallaActual);
}
