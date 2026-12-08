import { Router } from "express";
import { pool } from "./db.js";

const CAMARAS = ["diputados", "senado"] as const;
type Camara = (typeof CAMARAS)[number];

// El id del acta es el mismo en HCDN y ArgentinaDatos, y es el que usa el sitio oficial de votaciones.
const URL_ACTA_OFICIAL: Record<Camara, ((actaId: number) => string) | null> = {
  diputados: (actaId) => `https://votaciones.hcdn.gob.ar/pdf/acta/${actaId}`,
  senado: null,
};

interface Fuente {
  nombre: string;
  organismo: string;
  url: string;
  esOficial: boolean;
  descargadoEn: string;
}

interface Votacion {
  actaId: number;
  fechaHora: string;
  titulo: string;
  resultado: "afirmativo" | "negativo" | null;
  tipoMayoria: string | null;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  ausentes: number;
  periodo: number;
  reunion: number;
  fuente: Fuente;
  // PDF del acta en el sitio oficial de la Cámara, para que cualquiera revise el dato en el original.
  urlActaOficial: string | null;
}

interface ResumenAnio {
  anio: number;
  enCurso: boolean;
  votaciones: number;
  sesiones: number;
  afirmativas: number;
  negativas: number;
  fuentes: Fuente[];
}

const FUENTE_JSON = `jsonb_build_object(
    'nombre', f.nombre,
    'organismo', f.organismo,
    'url', f.url,
    'esOficial', f.es_oficial,
    'descargadoEn', f.descargado_en
  )`;

// Año calendario en hora argentina: una votación del 31/12 a las 23 h no se corre al año siguiente.
const ANIO_ARGENTINA = `extract(year from v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::int`;

const RESUMEN_POR_ANIO = `
  select ${ANIO_ARGENTINA} as anio,
         count(*)::int as votaciones,
         count(distinct v.sesion_id)::int as sesiones,
         count(*) filter (where v.resultado = 'afirmativo')::int as afirmativas,
         count(*) filter (where v.resultado = 'negativo')::int as negativas,
         jsonb_agg(distinct ${FUENTE_JSON}) as fuentes
    from votacion v
    join fuente f on f.id = v.fuente_id
   where v.camara = $1
   group by 1
  having $2::int[] is null
      or ${ANIO_ARGENTINA} = any($2)
   order by 1`;

const VOTACIONES_DEL_ANIO = `
  select v.acta_id as "actaId",
         v.fecha_hora as "fechaHora",
         v.titulo,
         v.resultado,
         v.tipo_mayoria as "tipoMayoria",
         v.afirmativos,
         v.negativos,
         v.abstenciones,
         v.ausentes,
         s.periodo,
         s.reunion,
         ${FUENTE_JSON} as fuente
    from votacion v
    join sesion s on s.id = v.sesion_id
    join fuente f on f.id = v.fuente_id
   where v.camara = $1
     and ${ANIO_ARGENTINA} = $2
   order by v.fecha_hora desc, v.numero desc`;

function leerCamara(valor: unknown): Camara | null {
  if (valor === undefined) return "diputados";
  return CAMARAS.find((camara) => camara === valor) ?? null;
}

// "2024,2025" -> [2024, 2025]; sin parámetro -> todos los años.
function leerAnios(valor: unknown): number[] | null | undefined {
  if (valor === undefined) return null;
  if (typeof valor !== "string" || !/^\d{4}(,\d{4})*$/.test(valor)) return undefined;
  return valor.split(",").map(Number);
}

function anioActualArgentina(): number {
  const anio = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  return Number(anio);
}

const ACLARACION = "Cuenta solo votaciones nominales (con registro de cómo votó cada legislador). El Congreso también hace control, debate y otras tareas.";

export const votacionesRouter = Router();

// Capa de detalle: todas las votaciones de un año, con su fuente.
votacionesRouter.get("/", async (req, res) => {
  const camara = leerCamara(req.query.camara);
  const anio = leerAnios(req.query.anio);
  if (!camara || !anio || anio.length !== 1) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?camara=diputados|senado&anio=2025" });
    return;
  }

  const { rows } = await pool.query<Omit<Votacion, "urlActaOficial">>(VOTACIONES_DEL_ANIO, [camara, anio[0]]);
  const urlActa = URL_ACTA_OFICIAL[camara];
  const votaciones: Votacion[] = rows.map((fila) => ({ ...fila, urlActaOficial: urlActa ? urlActa(fila.actaId) : null }));
  res.json({ camara, anio: anio[0], aclaracion: ACLARACION, votaciones });
});

votacionesRouter.get("/resumen", async (req, res) => {
  const camara = leerCamara(req.query.camara);
  const anios = leerAnios(req.query.anios);
  if (!camara || anios === undefined) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?camara=diputados|senado&anios=2024,2025" });
    return;
  }

  const { rows } = await pool.query<Omit<ResumenAnio, "enCurso">>(RESUMEN_POR_ANIO, [camara, anios]);
  const anioActual = anioActualArgentina();
  const resumen: ResumenAnio[] = rows.map((fila) => ({ ...fila, enCurso: fila.anio === anioActual }));

  res.json({
    camara,
    aclaracion: ACLARACION,
    anios: resumen,
  });
});
