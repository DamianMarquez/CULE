// Línea de tiempo por presidencia: votaciones nominales y leyes sancionadas durante cada mandato presidencial, con un
// criterio objetivo para destacar votaciones (las más ajustadas: menor diferencia entre votos a favor y en contra) en vez
// de "leyes clave" elegidas a mano.
import { Router } from "express";
import { FUENTE_JSON, type Fuente } from "./comun.js";
import { pool } from "./db.js";
import { leerCamara, URL_ACTA_OFICIAL, type Camara, type Votacion } from "./votaciones.js";

interface Presidencia {
  nombre: string;
  // Desde ese día (hora argentina); termina cuando empieza la siguiente.
  desde: string;
  // Interinos de la crisis de 2001: quedan en la línea, pero se marcan.
  interino?: boolean;
}

// Según la nómina oficial de presidentes del Ministerio de Defensa, que no lista a Duhalde: su asunción, el 1/1/2002,
// sale del mensaje presidencial que publica la Cámara de Diputados. El 10/12/2015 Federico Pinedo estuvo a cargo unas
// horas (no figura en la nómina): ese día cuenta para Macri.
const PRESIDENCIAS: Presidencia[] = [
  { nombre: "Carlos Menem", desde: "1989-07-08" },
  { nombre: "Carlos Menem (reelección)", desde: "1995-07-08" },
  { nombre: "Fernando de la Rúa", desde: "1999-12-10" },
  { nombre: "Ramón Puerta", desde: "2001-12-21", interino: true },
  { nombre: "Adolfo Rodríguez Saá", desde: "2001-12-22", interino: true },
  { nombre: "Eduardo Camaño", desde: "2001-12-31", interino: true },
  { nombre: "Eduardo Duhalde", desde: "2002-01-01" },
  { nombre: "Néstor Kirchner", desde: "2003-05-25" },
  { nombre: "Cristina Fernández de Kirchner", desde: "2007-12-10" },
  { nombre: "Cristina Fernández de Kirchner (reelección)", desde: "2011-12-10" },
  { nombre: "Mauricio Macri", desde: "2015-12-10" },
  { nombre: "Alberto Fernández", desde: "2019-12-10" },
  { nombre: "Javier Milei", desde: "2023-12-10" },
];

const FUENTES_PRESIDENCIAS: Fuente[] = [
  {
    nombre: "Nómina de presidentes y ministros",
    organismo: "Ministerio de Defensa",
    url: "https://www.argentina.gob.ar/node/48921",
    esOficial: true,
    descargadoEn: "2026-12-13",
  },
  {
    nombre: "Mensaje presidencial de asunción de Eduardo Duhalde (1/1/2002)",
    organismo: "HCDN",
    url: "https://www2.hcdn.gob.ar/export/hcdn/secparl/dgral_info_parlamentaria/dip/archivos/2002-01-01_Mensaje_Presidencial_Duhalde_Asuncixn.pdf",
    esOficial: true,
    descargadoEn: "2026-12-13",
  },
];

const AJUSTADAS = 5;
const DIA_ARGENTINA = `(v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::date`;
// Cada presidencia como (orden, desde, hasta): hasta es el inicio de la siguiente, sin fin para la actual.
const PERIODOS = `
  periodos as (
    select orden::int, desde, coalesce(lead(desde) over (order by desde), 'infinity'::date) as hasta
      from unnest($2::date[]) with ordinality as p (desde, orden)
  )`;

const POR_PRESIDENCIA = `
  with ${PERIODOS}
  select p.orden,
         count(v.id)::int as votaciones,
         count(v.id) filter (where v.resultado = 'afirmativo')::int as afirmativas,
         count(v.id) filter (where v.resultado = 'negativo')::int as negativas,
         (select count(*)::int from ley l where l.fecha_sancion >= p.desde and l.fecha_sancion < p.hasta) as leyes
    from periodos p
    left join votacion v on v.camara = $1 and ${DIA_ARGENTINA} >= p.desde and ${DIA_ARGENTINA} < p.hasta
   group by p.orden, p.desde, p.hasta
   order by p.orden`;

// Las más ajustadas de cada presidencia: menor diferencia entre afirmativos y negativos; a igual diferencia, más votos
// emitidos primero. Solo votaciones con al menos un voto a favor o en contra.
const MAS_AJUSTADAS = `
  with ${PERIODOS},
  ordenadas as (
    select p.orden, v.*,
           row_number() over (partition by p.orden order by abs(v.afirmativos - v.negativos), v.afirmativos + v.negativos desc, v.fecha_hora) as puesto
      from periodos p
      join votacion v on v.camara = $1 and ${DIA_ARGENTINA} >= p.desde and ${DIA_ARGENTINA} < p.hasta
     where v.afirmativos + v.negativos > 0
  )
  select o.orden, o.acta_id as "actaId", o.fecha_hora as "fechaHora", o.titulo, o.resultado,
         o.afirmativos, o.negativos, o.abstenciones, o.ausentes
    from ordenadas o
   where o.puesto <= ${AJUSTADAS}
   order by o.orden, o.puesto`;

// Desde cuándo hay datos: una presidencia anterior se muestra sin datos, nunca con ceros.
const COBERTURA = `
  select (select min(${DIA_ARGENTINA})::text from votacion v where v.camara = $1) as "votacionesDesde",
         (select min(fecha_sancion)::text from ley) as "leyesDesde"`;

const FUENTES = `
  select distinct ${FUENTE_JSON} as fuente
    from fuente f
   where f.id in (select fuente_id from votacion where camara = $1 union select fuente_id from ley)`;

type Ajustada = Pick<Votacion, "actaId" | "fechaHora" | "titulo" | "resultado" | "afirmativos" | "negativos" | "abstenciones" | "ausentes">;

// La usan /api y el MCP.
export async function lineaDeTiempo(camara: Camara) {
  const desdes = PRESIDENCIAS.map((presidencia) => presidencia.desde);
  const [{ rows: conteos }, { rows: ajustadas }, { rows: [cobertura] }, { rows: fuentes }] = await Promise.all([
    pool.query<{ orden: number; votaciones: number; afirmativas: number; negativas: number; leyes: number }>(POR_PRESIDENCIA, [camara, desdes]),
    pool.query<Ajustada & { orden: number }>(MAS_AJUSTADAS, [camara, desdes]),
    pool.query<{ votacionesDesde: string | null; leyesDesde: string | null }>(COBERTURA, [camara]),
    pool.query<{ fuente: Fuente }>(FUENTES, [camara]),
  ]);
  const presidencias = PRESIDENCIAS.map((presidencia, i) => {
    const hasta = PRESIDENCIAS[i + 1]?.desde ?? null;
    const { orden: _orden, ...conteo } = conteos[i];
    return {
      ...presidencia,
      interino: presidencia.interino ?? false,
      hasta,
      ...conteo,
      masAjustadas: ajustadas
        .filter((votacion) => votacion.orden === i + 1)
        .map(({ orden: _orden, ...votacion }) => ({ ...votacion, urlActaOficial: URL_ACTA_OFICIAL[camara](votacion.actaId) })),
    };
  });
  return {
    camara,
    ...cobertura,
    presidencias,
    criterio:
      `Votaciones más ajustadas: las ${AJUSTADAS} de cada presidencia con menor diferencia entre votos a favor y en contra ` +
      "(a igual diferencia, las de más votos emitidos). No es una selección de leyes importantes: es una regla automática.",
    fuentes: [...fuentes.map((fila) => fila.fuente), ...FUENTES_PRESIDENCIAS],
  };
}

export const presidenciasRouter = Router();

presidenciasRouter.get("/", async (req, res) => {
  const camara = leerCamara(req.query.camara);
  if (!camara) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?camara=diputados|senado" });
    return;
  }
  res.json(await lineaDeTiempo(camara));
});
