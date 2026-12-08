import { Router, type Request, type Response } from "express";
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

// Fuentes de las votaciones de los años pedidos, para mostrarlas debajo de cada gráfico.
const FUENTES_DE_ANIOS = `
  select distinct ${FUENTE_JSON} as fuente
    from votacion v
    join fuente f on f.id = v.fuente_id
   where v.camara = $1
     and ${ANIO_ARGENTINA} = any($2)`;

const VOTACIONES_POR_DIA = `
  select to_char(v.fecha_hora at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD') as fecha,
         count(*)::int as votaciones
    from votacion v
   where v.camara = $1
     and ${ANIO_ARGENTINA} = any($2)
   group by 1
   order by 1`;

// "Ausente" es lo que registra el acta: no votó en esa votación nominal.
const PRESENTISMO = `
  select l.nombre,
         count(*)::int as votaciones,
         count(*) filter (where vo.voto = 'ausente')::int as ausencias
    from voto vo
    join votacion v on v.id = vo.votacion_id
    join legislador l on l.id = vo.legislador_id
   where v.camara = $1
     and ${ANIO_ARGENTINA} = any($2)
   group by l.id, l.nombre
   order by l.nombre`;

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

// Para las rutas que exigen años: responde 400 y devuelve null si faltan o son inválidos.
function leerCamaraYAnios(req: Request, res: Response): { camara: Camara; anios: number[] } | null {
  const camara = leerCamara(req.query.camara);
  const anios = leerAnios(req.query.anios);
  if (!camara || !anios) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?camara=diputados|senado&anios=2024,2025" });
    return null;
  }
  return { camara, anios };
}

async function fuentesDeAnios(camara: Camara, anios: number[]): Promise<Fuente[]> {
  const { rows } = await pool.query<{ fuente: Fuente }>(FUENTES_DE_ANIOS, [camara, anios]);
  return rows.map((fila) => fila.fuente);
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

// Calendario de actividad: cuántas votaciones hubo cada día de los años pedidos.
votacionesRouter.get("/actividad", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;

  const [{ rows: dias }, fuentes] = await Promise.all([
    pool.query<{ fecha: string; votaciones: number }>(VOTACIONES_POR_DIA, [camara, anios]),
    fuentesDeAnios(camara, anios),
  ]);
  res.json({ camara, anios, dias, fuentes });
});

// Ausencias por legislador en las votaciones nominales de los años pedidos.
votacionesRouter.get("/presentismo", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;

  const [{ rows: legisladores }, fuentes] = await Promise.all([
    pool.query<{ nombre: string; votaciones: number; ausencias: number }>(PRESENTISMO, [camara, anios]),
    fuentesDeAnios(camara, anios),
  ]);
  res.json({ camara, anios, legisladores, fuentes });
});
