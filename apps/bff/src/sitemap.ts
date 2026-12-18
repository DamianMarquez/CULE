// Sitemap para buscadores, armado desde la base: /sitemap.xml es el índice y apunta a un archivo por tipo de página
// (las votaciones, uno por cámara y año, para quedar lejos del límite de 50.000 URLs por archivo).
import { Router } from "express";
import { pool } from "./db.js";
import { CAMARAS, type Camara } from "./votaciones.js";
import { URL_COSTO, URL_LEYES, URL_PUBLICA, urlLegislador, urlLey, urlTablero, urlVotacion, urlVotaciones } from "./urls.js";

interface Entrada {
  camino: string;
  // Fecha del dato más nuevo de la página (YYYY-MM-DD).
  ultimoCambio?: string;
}

const ANIO_ARGENTINA = `extract(year from v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::int`;
const DIA_ARGENTINA = (columna: string) => `to_char(${columna} at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD')`;

// Años y legisladores salen de los resúmenes precalculados (migración 0010).
const ANIOS_CON_VOTACIONES = `
  select r.anio, ${DIA_ARGENTINA("r.ultima")} as "ultimoCambio"
    from resumen_votaciones_anio r
   where r.camara = $1
   order by 1`;

const VOTACIONES_DEL_ANIO = `
  select v.acta_id as "actaId", ${DIA_ARGENTINA("v.fecha_hora")} as "ultimoCambio"
    from votacion v
   where v.camara = $1
     and ${ANIO_ARGENTINA} = $2
   order by v.fecha_hora`;

const LEGISLADORES = `
  select l.id::int as id, l.nombre, ${DIA_ARGENTINA("max(p.ultima)")} as "ultimoCambio"
    from legislador l
    join presentismo_anio p on p.legislador_id = l.id
   where l.camara = $1
   group by l.id, l.nombre
   order by l.id`;

const LEYES = `
  select numero, to_char(coalesce(fecha_boletin, fecha_sancion), 'YYYY-MM-DD') as "ultimoCambio"
    from ley
   order by numero`;

const ULTIMA_LEY = `select to_char(max(coalesce(fecha_boletin, fecha_sancion)), 'YYYY-MM-DD') as "ultimoCambio" from ley`;

const FIJAS = [URL_COSTO, URL_LEYES, ...CAMARAS.map(urlVotaciones), "/poroteo", "/datos", "/acerca", "/proximamente", "/contacto", "/aviso-legal"];

async function aniosConVotaciones(camara: Camara) {
  const { rows } = await pool.query<{ anio: number; ultimoCambio: string }>(ANIOS_CON_VOTACIONES, [camara]);
  return rows;
}

// Cada archivo del índice: nombre -> cómo armar sus entradas.
async function archivos(): Promise<Map<string, { ultimoCambio?: string; entradas: () => Promise<Entrada[]> }>> {
  const lista = new Map<string, { ultimoCambio?: string; entradas: () => Promise<Entrada[]> }>();
  const [porCamara, { rows: ultimaLey }] = await Promise.all([
    Promise.all(CAMARAS.map(async (camara) => ({ camara, anios: await aniosConVotaciones(camara) }))),
    pool.query<{ ultimoCambio: string | null }>(ULTIMA_LEY),
  ]);

  lista.set("paginas.xml", { entradas: async () => [...CAMARAS.map((camara) => ({ camino: urlTablero(camara) })), ...FIJAS.map((camino) => ({ camino }))] });
  lista.set("leyes.xml", {
    ultimoCambio: ultimaLey[0]?.ultimoCambio ?? undefined,
    entradas: async () => {
      const { rows } = await pool.query<{ numero: number; ultimoCambio: string }>(LEYES);
      return rows.map((ley) => ({ camino: urlLey(ley.numero), ultimoCambio: ley.ultimoCambio }));
    },
  });
  for (const { camara, anios } of porCamara) {
    if (anios.length === 0) continue;
    lista.set(`legisladores-${camara}.xml`, {
      ultimoCambio: anios[anios.length - 1].ultimoCambio,
      entradas: async () => {
        const { rows } = await pool.query<{ id: number; nombre: string; ultimoCambio: string }>(LEGISLADORES, [camara]);
        return rows.map((fila) => ({ camino: urlLegislador(camara, fila.id, fila.nombre), ultimoCambio: fila.ultimoCambio }));
      },
    });
    for (const { anio, ultimoCambio } of anios) {
      lista.set(`votaciones-${camara}-${anio}.xml`, {
        ultimoCambio,
        entradas: async () => {
          const { rows } = await pool.query<{ actaId: number; ultimoCambio: string }>(VOTACIONES_DEL_ANIO, [camara, anio]);
          return rows.map((fila) => ({ camino: urlVotacion(camara, fila.actaId), ultimoCambio: fila.ultimoCambio }));
        },
      });
    }
  }
  return lista;
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const xml = (texto: string) => texto.replace(/[&<>"']/g, (caracter) => ESCAPES[caracter]);
const ultimoCambioXml = (fecha?: string) => (fecha ? `<lastmod>${fecha}</lastmod>` : "");

const indiceXml = (lista: Awaited<ReturnType<typeof archivos>>) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...lista]
    .map(([nombre, archivo]) => `  <sitemap><loc>${xml(`${URL_PUBLICA}/sitemaps/${nombre}`)}</loc>${ultimoCambioXml(archivo.ultimoCambio)}</sitemap>`)
    .join("\n")}\n</sitemapindex>\n`;

const urlsetXml = (entradas: Entrada[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entradas
    .map((entrada) => `  <url><loc>${xml(`${URL_PUBLICA}${entrada.camino}`)}</loc>${ultimoCambioXml(entrada.ultimoCambio)}</url>`)
    .join("\n")}\n</urlset>\n`;

// Los datos se cargan una vez por día: la lista de archivos y cada archivo se arman a lo sumo una vez cada 6 horas.
// Solo se guardan archivos que existen, así un nombre inventado no agranda la caché.
const SEIS_HORAS = 6 * 60 * 60 * 1000;
let lista: { archivos: Awaited<ReturnType<typeof archivos>>; vence: number } | null = null;
const cache = new Map<string, { contenido: string; vence: number }>();

async function listaVigente() {
  if (!lista || lista.vence <= Date.now()) lista = { archivos: await archivos(), vence: Date.now() + SEIS_HORAS };
  return lista.archivos;
}

async function contenidoDe(nombre: string): Promise<string | null> {
  const guardado = cache.get(nombre);
  if (guardado && guardado.vence > Date.now()) return guardado.contenido;
  const vigentes = await listaVigente();
  const archivo = vigentes.get(nombre);
  if (nombre !== "indice" && !archivo) return null;
  const contenido = archivo ? urlsetXml(await archivo.entradas()) : indiceXml(vigentes);
  cache.set(nombre, { contenido, vence: Date.now() + SEIS_HORAS });
  return contenido;
}

export const sitemapRouter = Router();

sitemapRouter.get("/sitemap.xml", async (_req, res) => {
  res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(await contenidoDe("indice"));
});

sitemapRouter.get("/sitemaps/:archivo", async (req, res) => {
  const contenido = await contenidoDe(req.params.archivo);
  if (contenido === null) {
    res.status(404).type("text/plain").send("No existe ese sitemap");
    return;
  }
  res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(contenido);
});
