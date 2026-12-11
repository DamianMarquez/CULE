import { Router } from "express";
import { anioActualArgentina, FUENTE_JSON, leerAnios, leerId, type Fuente } from "./comun.js";
import { pool } from "./db.js";

interface ResumenLeyes {
  anio: number;
  enCurso: boolean;
  leyes: number;
  articulos: number;
  // Leyes cuyo texto no se pudo leer: no suman artículos.
  sinConteo: number;
  // Números de ley sancionados que no aparecen publicados (lo habitual es un veto total).
  sinPublicar: number[];
}

export interface Ley {
  numero: number;
  fechaSancion: string;
  fechaBoletin: string | null;
  titulo: string;
  resumen: string | null;
  articulos: number | null;
  terminaEnComuniquese: boolean | null;
  urlTexto: string;
  fuente: Fuente;
}

const ANIO_SANCION = `extract(year from l.fecha_sancion)::int`;

const RESUMEN_POR_ANIO = `
  select ${ANIO_SANCION} as anio,
         count(*)::int as leyes,
         coalesce(sum(l.articulos), 0)::int as articulos,
         count(*) filter (where l.articulos is null)::int as "sinConteo"
    from ley l
   where $1::int[] is null or ${ANIO_SANCION} = any($1)
   group by 1
   order by 1`;

// Huecos en la numeración. El año sale de las leyes vecinas, solo si las dos son del mismo año.
const SIN_PUBLICAR = `
  with faltantes as (
    select n as numero
      from generate_series((select min(numero) from ley), (select max(numero) from ley)) n
     where not exists (select 1 from ley where numero = n)
  )
  select f.numero,
         (select ${ANIO_SANCION} from ley l where l.numero < f.numero order by l.numero desc limit 1) as antes,
         (select ${ANIO_SANCION} from ley l where l.numero > f.numero order by l.numero limit 1) as despues
    from faltantes f
   order by f.numero`;

const FUENTES = `
  select distinct ${FUENTE_JSON} as fuente
    from fuente f
   where f.id in (select fuente_id from ley)`;

const COLUMNAS_LEY = `
         l.numero,
         to_char(l.fecha_sancion, 'YYYY-MM-DD') as "fechaSancion",
         to_char(l.fecha_boletin, 'YYYY-MM-DD') as "fechaBoletin",
         l.titulo,
         l.resumen,
         l.articulos,
         l.termina_en_comuniquese as "terminaEnComuniquese",
         l.url_texto as "urlTexto",
         ${FUENTE_JSON} as fuente`;

const LEYES_DEL_ANIO = `
  select ${COLUMNAS_LEY}
    from ley l
    join fuente f on f.id = l.fuente_id
   where ${ANIO_SANCION} = $1
   order by l.numero desc`;

const LEY = `
  select ${COLUMNAS_LEY}
    from ley l
    join fuente f on f.id = l.fuente_id
   where l.numero = $1`;

const ULTIMAS_LEYES = `
  select ${COLUMNAS_LEY}
    from ley l
    join fuente f on f.id = l.fuente_id
   order by l.fecha_sancion desc, l.numero desc
   limit $1`;

// La usan /api y las páginas (paginas.ts). null si no está publicada.
export async function buscarLey(numero: number): Promise<Ley | null> {
  const { rows } = await pool.query<Ley>(LEY, [numero]);
  return rows[0] ?? null;
}

export async function ultimasLeyes(limite: number): Promise<Ley[]> {
  const { rows } = await pool.query<Ley>(ULTIMAS_LEYES, [limite]);
  return rows;
}

const ACLARACION =
  "Leyes sancionadas por el Congreso y publicadas en el Boletín Oficial, por año de sanción. " +
  "Los artículos son los del texto sancionado, sin el último de forma (\"Comuníquese al Poder Ejecutivo\") ni los anexos: " +
  "una ley que aprueba un tratado o un código cuenta sus propios artículos, no los del tratado o el código.";

export const leyesRouter = Router();

leyesRouter.get("/resumen", async (req, res) => {
  const anios = leerAnios(req.query.anios);
  if (anios === undefined) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?anios=2024,2025" });
    return;
  }

  res.json(await resumenLeyes(anios));
});

// Por año de sanción: leyes, artículos, sin conteo y números sin publicar. anios null = todos. La usan /api y el MCP.
export async function resumenLeyes(anios: number[] | null) {
  const [{ rows }, { rows: faltantes }, { rows: fuentes }] = await Promise.all([
    pool.query<Omit<ResumenLeyes, "enCurso" | "sinPublicar">>(RESUMEN_POR_ANIO, [anios]),
    pool.query<{ numero: number; antes: number | null; despues: number | null }>(SIN_PUBLICAR),
    pool.query<{ fuente: Fuente }>(FUENTES),
  ]);
  const anioActual = anioActualArgentina();
  const anioDe = (faltante: (typeof faltantes)[number]) => (faltante.antes === faltante.despues ? faltante.antes : null);

  return {
    aclaracion: ACLARACION,
    anios: rows.map((fila) => ({
      ...fila,
      enCurso: fila.anio === anioActual,
      sinPublicar: faltantes.filter((faltante) => anioDe(faltante) === fila.anio).map((faltante) => faltante.numero),
    })),
    fuentes: fuentes.map((fila) => fila.fuente),
  };
}

// Capa de detalle: cada ley del año con el link a su texto original.
leyesRouter.get("/", async (req, res) => {
  const anio = leerAnios(req.query.anio);
  if (!anio || anio.length !== 1) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?anio=2025" });
    return;
  }
  const { rows: leyes } = await pool.query<Ley>(LEYES_DEL_ANIO, [anio[0]]);
  res.json({ anio: anio[0], aclaracion: ACLARACION, leyes });
});

// Ficha de una ley.
leyesRouter.get("/:numero", async (req, res) => {
  const numero = leerId(req.params.numero);
  const ley = numero === null ? null : await buscarLey(numero);
  if (!ley) {
    res.status(404).json({ error: "No existe esa ley entre las publicadas" });
    return;
  }
  res.json(ley);
});
