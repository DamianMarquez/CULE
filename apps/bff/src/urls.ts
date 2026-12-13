// URLs públicas del sitio. Las usan las páginas (paginas.ts) y el sitemap (sitemap.ts); el front reconoce las mismas rutas.
import type { Camara } from "./votaciones.js";

export const URL_PUBLICA = (process.env.URL_PUBLICA ?? "https://cule.ar").replace(/\/$/, "");

// Misma regla que el front (slugDe): "PÉREZ, Ana María" -> "perez-ana-maria".
const slugDe = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const urlTablero = (camara: Camara) => (camara === "diputados" ? "/" : "/senado");
export const urlVotacion = (camara: Camara, actaId: number) => `/votacion/${camara}/${actaId}`;
export const urlLegislador = (camara: Camara, id: number, nombre: string) => `/legislador/${camara}/${id}-${slugDe(nombre)}`;
export const urlLey = (numero: number) => `/ley/${numero}`;
// Páginas por tema, pensadas para lo que la gente busca ("costo del Congreso", "leyes sancionadas", "cómo votaron los diputados").
export const URL_COSTO = "/costo-del-congreso";
export const URL_LEYES = "/leyes-sancionadas";
export const urlVotaciones = (camara: Camara) => `/votaciones/${camara}`;
