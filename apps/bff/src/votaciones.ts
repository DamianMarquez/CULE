import { Router, type Request, type Response } from "express";
import { anioActualArgentina, FUENTE_JSON, leerAnios, leerId, palabrasParaBuscar, SIN_TILDES, type Fuente } from "./comun.js";
import { pool } from "./db.js";
import { viajesDe } from "./viajes.js";

export const CAMARAS = ["diputados", "senado"] as const;
export type Camara = (typeof CAMARAS)[number];

// El id del acta es el de cada cámara: Consulta de Votaciones de la HCDN y detalle de actas del Senado.
export const URL_ACTA_OFICIAL: Record<Camara, (actaId: number) => string> = {
  diputados: (actaId) => `https://votaciones.hcdn.gob.ar/pdf/acta/${actaId}`,
  senado: (actaId) => `https://www.senado.gob.ar/votaciones/detalleActa/${actaId}`,
};

export interface Votacion {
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
  urlActaOficial: string;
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

// Un voto sin bloque en el acta se agrupa aparte, con un nombre que deja claro que el dato falta.
const SIN_BLOQUE = "Sin bloque informado";
const BLOQUE = `coalesce(vo.bloque, '${SIN_BLOQUE}')`;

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
// Por sesión: faltó a todas sus votaciones (ausente a la sesión) o solo a algunas (llegó tarde o se fue antes).
// Con el último bloque y la provincia por la que figura, para filtrar el ranking.
const PRESENTISMO = `
  with por_sesion as (
    select vo.legislador_id,
           count(*) as votaciones,
           count(*) filter (where vo.voto = 'ausente') as ausencias,
           max(v.fecha_hora) as ultima,
           (array_agg(${BLOQUE} order by v.fecha_hora desc))[1] as bloque,
           mode() within group (order by vo.distrito) as distrito
      from voto vo
      join votacion v on v.id = vo.votacion_id
     where v.camara = $1
       and ${ANIO_ARGENTINA} = any($2)
     group by vo.legislador_id, v.sesion_id
  )
  select l.id::int as id,
         l.nombre,
         (array_agg(p.bloque order by p.ultima desc))[1] as "ultimoBloque",
         mode() within group (order by p.distrito) as distrito,
         sum(p.votaciones)::int as votaciones,
         sum(p.ausencias)::int as ausencias,
         count(*)::int as sesiones,
         count(*) filter (where p.ausencias = p.votaciones)::int as "sesionesAusente",
         count(*) filter (where p.ausencias > 0 and p.ausencias < p.votaciones)::int as "sesionesParcial"
    from por_sesion p
    join legislador l on l.id = p.legislador_id
   group by l.id, l.nombre
   order by l.nombre`;

interface PresentismoLegislador {
  id: number;
  nombre: string;
  ultimoBloque: string;
  distrito: string | null;
  votaciones: number;
  ausencias: number;
  sesiones: number;
  sesionesAusente: number;
  sesionesParcial: number;
}

export function leerCamara(valor: unknown): Camara | null {
  if (valor === undefined) return "diputados";
  return CAMARAS.find((camara) => camara === valor) ?? null;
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
  const votaciones: Votacion[] = rows.map((fila) => ({ ...fila, urlActaOficial: URL_ACTA_OFICIAL[camara](fila.actaId) }));
  res.json({ camara, anio: anio[0], aclaracion: ACLARACION, votaciones });
});

votacionesRouter.get("/resumen", async (req, res) => {
  const camara = leerCamara(req.query.camara);
  const anios = leerAnios(req.query.anios);
  if (!camara || anios === undefined) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?camara=diputados|senado&anios=2024,2025" });
    return;
  }

  res.json(await resumenVotaciones(camara, anios));
});

// Por año: votaciones nominales, sesiones con votación, afirmativas y negativas. anios null = todos. La usan /api y el MCP.
export async function resumenVotaciones(camara: Camara, anios: number[] | null) {
  const { rows } = await pool.query<Omit<ResumenAnio, "enCurso">>(RESUMEN_POR_ANIO, [camara, anios]);
  const anioActual = anioActualArgentina();
  const resumen: ResumenAnio[] = rows.map((fila) => ({ ...fila, enCurso: fila.anio === anioActual }));
  return { camara, aclaracion: ACLARACION, anios: resumen };
}

// Buscadores: por título en todos los años (o los pedidos), y legisladores por nombre en las dos cámaras.
// Mínimo 2 letras, para no devolver media base por una letra suelta.
const leerTexto = (valor: unknown) => (typeof valor === "string" && valor.trim().length >= 2 && valor.length <= 200 ? valor : null);
const leerResultado = (valor: unknown) => (valor === "afirmativo" || valor === "negativo" ? valor : null);
const LIMITE_BUSQUEDA = 200;

votacionesRouter.get("/buscar", async (req, res) => {
  const camara = req.query.camara === undefined ? null : leerCamara(req.query.camara);
  const texto = leerTexto(req.query.texto);
  const anios = leerAnios(req.query.anios);
  const limite = Math.min(leerId(req.query.limite) ?? LIMITE_BUSQUEDA, LIMITE_BUSQUEDA);
  if ((req.query.camara !== undefined && !camara) || !texto || anios === undefined || (req.query.resultado !== undefined && !leerResultado(req.query.resultado))) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?texto=presupuesto&camara=diputados|senado&resultado=afirmativo|negativo&anios=2024,2025" });
    return;
  }
  res.json(await buscarVotaciones({ camara, anios, texto, resultado: leerResultado(req.query.resultado), limite }));
});

votacionesRouter.get("/legisladores/buscar", async (req, res) => {
  const texto = leerTexto(req.query.texto);
  if (!texto) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?texto=apellido" });
    return;
  }
  res.json(await buscarLegisladores(null, texto));
});

// Las más recientes de la cámara, sin importar los años elegidos (portada del tablero).
votacionesRouter.get("/ultimas", async (req, res) => {
  const camara = leerCamara(req.query.camara);
  const limite = leerId(req.query.limite);
  if (!camara || limite === null || limite > 30) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?camara=diputados|senado&limite=6 (hasta 30)" });
    return;
  }
  res.json({ camara, votaciones: await ultimasVotaciones(camara, limite) });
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
    pool.query<PresentismoLegislador>(PRESENTISMO, [camara, anios]),
    fuentesDeAnios(camara, anios),
  ]);
  res.json({ camara, anios, legisladores, fuentes });
});

// --- Por votación, por bloque y por legislador ---

const EMITIDO = `vo.voto in ('afirmativo', 'negativo', 'abstencion')`;

// Votos de la cámara ($1) en los años pedidos ($2), con el bloque al votar. `extra` acota más (siempre texto fijo, nunca datos del pedido).
const votosDeAnios = (extra = "") => `
  votos as (
    select vo.votacion_id, vo.legislador_id, ${BLOQUE} as bloque, vo.distrito, vo.voto
      from voto vo
      join votacion v on v.id = vo.votacion_id
     where v.camara = $1
       and ${ANIO_ARGENTINA} = any($2)
       ${extra}
  )`;

// Cuántos votos de cada opción emitió cada bloque en cada votación. Necesita el CTE votos.
const CONTEO_POR_BLOQUE = `
  conteo as (
    select votacion_id,
           bloque,
           count(*)::int as votos,
           count(*) filter (where voto = 'ausente')::int as ausencias,
           count(*) filter (where voto = 'afirmativo')::int as afirmativos,
           count(*) filter (where voto = 'negativo')::int as negativos,
           count(*) filter (where voto = 'abstencion')::int as abstenciones
      from votos
     group by 1, 2
  )`;

// Postura de cada bloque en cada votación: lo que votó la mayoría de sus presentes (afirmativo, negativo o abstención).
// Si las dos opciones más votadas empatan, el bloque se partió y no tiene postura.
const POSTURA = `case
    when c.afirmativos > greatest(c.negativos, c.abstenciones) then 'afirmativo'
    when c.negativos > greatest(c.afirmativos, c.abstenciones) then 'negativo'
    when c.abstenciones > greatest(c.afirmativos, c.negativos) then 'abstencion'
  end::tipo_voto`;
const PRESENTES = "(c.afirmativos + c.negativos + c.abstenciones)";

// Postura y presentes de cada bloque en cada votación. Necesita el CTE votos.
const POSTURA_BLOQUE = `${CONTEO_POR_BLOQUE},
  postura as (
    select c.votacion_id, c.bloque, ${PRESENTES} as presentes, ${POSTURA} as voto
      from conteo c
  )`;

// Un voto cuenta para "votó con su bloque" si fue emitido, el bloque tuvo al menos 2 presentes (uno solo coincide siempre consigo mismo) y una postura clara.
const COMPARABLE = `${EMITIDO} and po.presentes >= 2 and po.voto is not null`;
const JOIN_POSTURA = `
  left join postura po on po.votacion_id = vo.votacion_id and po.bloque = vo.bloque`;

const ACTA = `
  select v.id,
         v.acta_id as "actaId",
         v.fecha_hora as "fechaHora",
         v.titulo,
         v.resultado,
         v.tipo_mayoria as "tipoMayoria",
         v.presidente,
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
     and v.acta_id = $2`;

const VOTOS_DEL_ACTA = `
  select l.id::int as id, l.nombre, ${BLOQUE} as bloque, vo.distrito, vo.voto
    from voto vo
    join legislador l on l.id = vo.legislador_id
   where vo.votacion_id = $1
   order by 3, l.nombre`;

// Cohesión, medida de tres formas (siempre con 2 o más presentes del bloque):
// - alineados / emitidos: de los votos emitidos por sus integrantes, cuántos coincidieron con su postura. Un bloque empatado no
//   tiene postura: esa votación le baja la cohesión.
// - unanimes / votacionesComparables: en cuántas votaciones todos sus presentes votaron lo mismo.
// - rice: índice de Rice, promedio de |afirmativos - negativos| / (afirmativos + negativos). 1 = todos igual, 0 = mitad y mitad.
//   Es la medida clásica de la ciencia política; no cuenta las abstenciones.
const BLOQUES = `
  with ${votosDeAnios()}, ${CONTEO_POR_BLOQUE},
  integrantes as (
    select bloque, count(distinct legislador_id)::int as integrantes
      from votos
     group by bloque
  ),
  por_bloque as (
    select c.bloque,
           count(*)::int as votaciones,
           sum(c.votos)::int as votos,
           sum(c.ausencias)::int as ausencias,
           coalesce(sum(${PRESENTES}) filter (where ${PRESENTES} >= 2), 0)::int as emitidos,
           coalesce(sum(greatest(c.afirmativos, c.negativos, c.abstenciones)) filter (where ${PRESENTES} >= 2 and ${POSTURA} is not null), 0)::int as alineados,
           count(*) filter (where ${PRESENTES} >= 2)::int as "votacionesComparables",
           count(*) filter (where ${PRESENTES} >= 2 and greatest(c.afirmativos, c.negativos, c.abstenciones) = ${PRESENTES})::int as unanimes,
           round(avg(abs(c.afirmativos - c.negativos)::numeric / (c.afirmativos + c.negativos)) filter (where c.afirmativos + c.negativos >= 2), 3)::float as rice
      from conteo c
     group by c.bloque
  )
  select b.bloque as nombre,
         i.integrantes,
         b.votaciones,
         round(b.votos::numeric / b.votaciones, 1)::float as "bancasPromedio",
         b.votos,
         b.ausencias,
         b.emitidos,
         b.alineados,
         b."votacionesComparables",
         b.unanimes,
         b.rice
    from por_bloque b
    join integrantes i using (bloque)
   order by b.votos desc, b.bloque`;

// Integrantes de un bloque ($3) en los años pedidos, con su presentismo y cuánto votaron con el bloque.
const INTEGRANTES_BLOQUE = `
  with ${votosDeAnios(`and ${BLOQUE} = $3`)}, ${POSTURA_BLOQUE}
  select l.id::int as id,
         l.nombre,
         mode() within group (order by vo.distrito) as distrito,
         count(*)::int as votaciones,
         count(*) filter (where vo.voto = 'ausente')::int as ausencias,
         count(*) filter (where ${COMPARABLE})::int as comparables,
         count(*) filter (where ${COMPARABLE} and vo.voto = po.voto)::int as "conSuBloque"
    from votos vo
    join legislador l on l.id = vo.legislador_id
    ${JOIN_POSTURA}
   group by l.id, l.nombre
   order by l.nombre`;

// Para el buscador: quiénes votaron en los años pedidos, con el último bloque y la provincia por la que figuran.
const LEGISLADORES = `
  select l.id::int as id,
         l.nombre,
         (array_agg(${BLOQUE} order by v.fecha_hora desc))[1] as "ultimoBloque",
         mode() within group (order by vo.distrito) as distrito,
         count(*)::int as votaciones
    from voto vo
    join votacion v on v.id = vo.votacion_id
    join legislador l on l.id = vo.legislador_id
   where v.camara = $1
     and ${ANIO_ARGENTINA} = any($2)
   group by l.id, l.nombre
   order by l.nombre`;

const LEGISLADOR = `select id::int as id, nombre from legislador where camara = $1 and id = $2`;

// Bloques por los que pasó en toda su carrera, en orden: si vuelve a un bloque anterior, es un tramo nuevo.
const TRAMOS_DE_BLOQUE = `
  with suyos as (
    select ${BLOQUE} as bloque,
           vo.distrito,
           v.fecha_hora,
           v.numero,
           case when ${BLOQUE} is distinct from lag(${BLOQUE}) over (order by v.fecha_hora, v.numero) then 1 else 0 end as cambio
      from voto vo
      join votacion v on v.id = vo.votacion_id
     where v.camara = $1
       and vo.legislador_id = $2
  ),
  tramos as (
    select *, sum(cambio) over (order by fecha_hora, numero) as tramo
      from suyos
  )
  select bloque as nombre,
         mode() within group (order by distrito) as distrito,
         min(fecha_hora) as desde,
         max(fecha_hora) as hasta,
         count(*)::int as votaciones
    from tramos
   group by tramo, bloque
   order by tramo`;

// Mandatos de un legislador con el presentismo de cada uno y el link a su página oficial (solo el Senado tiene una por id).
// La usan /api y el MCP.
export async function mandatosDe(camara: Camara, id: number) {
  const { rows } = await pool.query<{ idOficial: string; fuente: Fuente }>(MANDATOS, [camara, id]);
  const fuentesMandatos = [...new Map(rows.map(({ fuente }) => [fuente.url, fuente])).values()];
  return {
    mandatos: rows.map(({ fuente: _fuente, ...mandato }) => ({
      ...mandato,
      urlOficial: camara === "senado" ? `https://www.senado.gob.ar/senadores/senador/${mandato.idOficial}` : null,
    })),
    fuentesMandatos,
  };
}

// Su voto en cada votación de los años pedidos y si coincidió con la postura de su bloque (null si no aplica).
// Además, qué votó la mayoría de cada uno de los bloques más grandes en esas votaciones (por cantidad de votos): "partido" si
// empató, "ausente" si no hubo nadie presente; sin clave si ese bloque no estaba en esa votación.
const BLOQUES_GRANDES = 4;
const HISTORIAL = `
  with ${votosDeAnios("and vo.votacion_id in (select votacion_id from voto where legislador_id = $3)")}, ${POSTURA_BLOQUE},
  grandes as (
    select bloque, count(*) as votos from votos group by bloque order by 2 desc, bloque limit ${BLOQUES_GRANDES}
  )
  select v.acta_id as "actaId",
         v.fecha_hora as "fechaHora",
         v.titulo,
         v.resultado,
         vo.voto,
         vo.bloque,
         case when ${COMPARABLE} then vo.voto = po.voto end as "conSuBloque",
         (select array_agg(bloque order by votos desc, bloque) from grandes) as grandes,
         (select jsonb_object_agg(p2.bloque, case when p2.presentes = 0 then 'ausente' when p2.voto is null then 'partido' else p2.voto::text end)
            from postura p2
            join grandes g using (bloque)
           where p2.votacion_id = vo.votacion_id) as posturas,
         ${FUENTE_JSON} as fuente
    from votos vo
    join votacion v on v.id = vo.votacion_id
    join fuente f on f.id = v.fuente_id
    ${JOIN_POSTURA}
   where vo.legislador_id = $3
   order by v.fecha_hora desc, v.numero desc`;

// Mandatos según la nómina oficial (tabla mandato), con su presentismo en las votaciones de cada período: desde que
// asumió hasta que dejó la banca o terminó el período legal.
const MANDATOS = `
  select m.id_oficial as "idOficial",
         m.distrito,
         m.inicio::text,
         m.fin::text,
         m.asumio::text,
         m.cese::text,
         m.partido,
         m.bloques,
         m.observaciones,
         c.votaciones,
         c.ausencias,
         ${FUENTE_JSON} as fuente
    from mandato m
    join fuente f on f.id = m.fuente_id
    cross join lateral (
      select count(*)::int as votaciones, count(*) filter (where vo.voto = 'ausente')::int as ausencias
        from voto vo
        join votacion v on v.id = vo.votacion_id
       where vo.legislador_id = m.legislador_id
         and (v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::date between coalesce(m.asumio, m.inicio) and coalesce(m.cese, m.fin)
    ) c
   where m.camara = $1 and m.legislador_id = $2
   order by m.inicio, coalesce(m.asumio, m.inicio)`;

export type Voto = "afirmativo" | "negativo" | "abstencion" | "ausente" | "presidente" | "sin_votar";
type PosturaDeBloque = "afirmativo" | "negativo" | "abstencion" | "partido" | "ausente";

interface VotoDelActa {
  id: number;
  nombre: string;
  bloque: string;
  distrito: string | null;
  voto: Voto;
}

const totalDe = (conteo: Record<Voto, number>) => Object.values(conteo).reduce((total, n) => total + n, 0);

// Una votación: resultado, cómo votó cada bloque y cada legislador, con el link al acta oficial. null si no existe.
// La usan /api y las páginas (paginas.ts).
export async function buscarActa(camara: Camara, actaId: number) {
  const { rows } = await pool.query<Omit<Votacion, "urlActaOficial"> & { id: number; presidente: string | null }>(ACTA, [camara, actaId]);
  if (rows.length === 0) return null;
  const { id, ...votacion } = rows[0];
  const { rows: votos } = await pool.query<VotoDelActa>(VOTOS_DEL_ACTA, [id]);

  const porBloque = new Map<string, Record<Voto, number>>();
  for (const { bloque, voto } of votos) {
    const conteo = porBloque.get(bloque) ?? { afirmativo: 0, negativo: 0, abstencion: 0, ausente: 0, presidente: 0, sin_votar: 0 };
    conteo[voto] += 1;
    porBloque.set(bloque, conteo);
  }
  const bloques = [...porBloque]
    .map(([nombre, conteo]) => ({ nombre, ...conteo }))
    .sort((a, b) => totalDe(b) - totalDe(a) || a.nombre.localeCompare(b.nombre));

  return { camara, votacion: { ...votacion, urlActaOficial: URL_ACTA_OFICIAL[camara](actaId) }, bloques, votos };
}

votacionesRouter.get("/acta/:actaId", async (req, res) => {
  const camara = leerCamara(req.query.camara);
  const actaId = leerId(req.params.actaId);
  if (!camara || actaId === null) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: /acta/5786?camara=diputados|senado" });
    return;
  }
  const acta = await buscarActa(camara, actaId);
  if (!acta) {
    res.status(404).json({ error: "No existe esa votación" });
    return;
  }
  res.json(acta);
});

// Bloques que votaron en los años pedidos: tamaño, presentismo y cohesión.
votacionesRouter.get("/bloques", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;

  res.json(await bloquesDeAnios(camara, anios));
});

// Bloques que votaron en los años pedidos: tamaño, presentismo y cohesión. La usan /api y el MCP.
export async function bloquesDeAnios(camara: Camara, anios: number[]) {
  const [{ rows: bloques }, fuentes] = await Promise.all([pool.query(BLOQUES, [camara, anios]), fuentesDeAnios(camara, anios)]);
  return { camara, anios, bloques, fuentes };
}

votacionesRouter.get("/bloques/integrantes", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;
  const nombre = leerBloque(req.query.nombre);
  if (!nombre) {
    res.status(400).json({ error: "Falta el nombre del bloque: ?nombre=" });
    return;
  }

  const [{ rows: integrantes }, fuentes] = await Promise.all([
    pool.query(INTEGRANTES_BLOQUE, [camara, anios, nombre]),
    fuentesDeAnios(camara, anios),
  ]);
  res.json({ camara, anios, nombre, integrantes, fuentes });
});

// Coincidencia entre bloques: en cuántas votaciones la mayoría de cada par de bloques votó lo mismo. Solo cuentan las votaciones
// en que los dos estuvieron y tuvieron postura (un bloque empatado o sin presentes no compara).
const COINCIDENCIA = `
  with ${votosDeAnios()}, ${POSTURA_BLOQUE}
  select a.bloque as "bloqueA",
         b.bloque as "bloqueB",
         count(*)::int as votaciones,
         count(*) filter (where a.voto = b.voto)::int as coinciden
    from postura a
    join postura b on b.votacion_id = a.votacion_id and b.bloque > a.bloque
   where a.voto is not null
     and b.voto is not null
   group by 1, 2`;

// Las votaciones de un par de bloques ($3, $4) con la postura de cada uno, para ver en cuáles coincidieron y en cuáles no.
const VOTACIONES_DE_PAR = `
  with ${votosDeAnios(`and ${BLOQUE} in ($3, $4)`)}, ${POSTURA_BLOQUE}
  select v.acta_id as "actaId", v.fecha_hora as "fechaHora", v.titulo, v.resultado, a.voto as "votoA", b.voto as "votoB"
    from postura a
    join postura b on b.votacion_id = a.votacion_id and b.bloque = $4
    join votacion v on v.id = a.votacion_id
   where a.bloque = $3
     and a.voto is not null
     and b.voto is not null
   order by (a.voto = b.voto), v.fecha_hora desc, v.numero desc`;

// Votaciones en que un bloque ($3) no votó todo junto (con 2 o más presentes), de la más partida a la menos.
const PARTIDAS = `
  with ${votosDeAnios(`and ${BLOQUE} = $3`)}, ${CONTEO_POR_BLOQUE}
  select v.acta_id as "actaId", v.fecha_hora as "fechaHora", v.titulo, v.resultado,
         c.afirmativos, c.negativos, c.abstenciones, c.ausencias
    from conteo c
    join votacion v on v.id = c.votacion_id
   where ${PRESENTES} >= 2
     and greatest(c.afirmativos, c.negativos, c.abstenciones) < ${PRESENTES}
   order by greatest(c.afirmativos, c.negativos, c.abstenciones)::numeric / ${PRESENTES}, v.fecha_hora desc
   limit 200`;

// Por provincia: cuántos legisladores votaron con cada bloque en los años pedidos (alguien que cambió de bloque cuenta en los dos).
const PROVINCIAS = `
  with ${votosDeAnios()}
  select coalesce(distrito, 'Sin provincia informada') as provincia,
         bloque,
         count(distinct legislador_id)::int as legisladores,
         count(*)::int as votos
    from votos
   group by 1, 2
   order by 1, 4 desc`;

const leerBloque = (valor: unknown) => (typeof valor === "string" && valor.length > 0 && valor.length <= 200 ? valor : null);

votacionesRouter.get("/bloques/coincidencia", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;
  const [{ rows: pares }, fuentes] = await Promise.all([pool.query(COINCIDENCIA, [camara, anios]), fuentesDeAnios(camara, anios)]);
  res.json({ camara, anios, pares, fuentes });
});

votacionesRouter.get("/bloques/coincidencia/votaciones", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;
  const [a, b] = [leerBloque(req.query.a), leerBloque(req.query.b)];
  if (!a || !b || a === b) {
    res.status(400).json({ error: "Faltan los dos bloques: ?a=&b=" });
    return;
  }
  const { rows } = await pool.query(VOTACIONES_DE_PAR, [camara, anios, a, b]);
  res.json({ camara, anios, a, b, votaciones: rows });
});

votacionesRouter.get("/bloques/partidas", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;
  const nombre = leerBloque(req.query.nombre);
  if (!nombre) {
    res.status(400).json({ error: "Falta el nombre del bloque: ?nombre=" });
    return;
  }
  const { rows } = await pool.query(PARTIDAS, [camara, anios, nombre]);
  res.json({ camara, anios, nombre, votaciones: rows });
});

votacionesRouter.get("/bloques/provincias", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;
  const [{ rows }, fuentes] = await Promise.all([
    pool.query<{ provincia: string; bloque: string; legisladores: number; votos: number }>(PROVINCIAS, [camara, anios]),
    fuentesDeAnios(camara, anios),
  ]);
  const provincias = new Map<string, { provincia: string; bloques: { nombre: string; legisladores: number }[] }>();
  for (const { provincia, bloque, legisladores } of rows) {
    const fila = provincias.get(provincia) ?? { provincia, bloques: [] };
    fila.bloques.push({ nombre: bloque, legisladores });
    provincias.set(provincia, fila);
  }
  res.json({ camara, anios, provincias: [...provincias.values()], fuentes });
});

votacionesRouter.get("/legisladores", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;

  res.json({ camara, anios, legisladores: await legisladoresDeAnios(camara, anios) });
});

export interface LegisladorDeAnios {
  id: number;
  nombre: string;
  ultimoBloque: string;
  distrito: string | null;
  votaciones: number;
}

// Quiénes votaron en los años pedidos, por nombre. La usan /api y las páginas (paginas.ts).
export async function legisladoresDeAnios(camara: Camara, anios: number[]): Promise<LegisladorDeAnios[]> {
  const { rows } = await pool.query<LegisladorDeAnios>(LEGISLADORES, [camara, anios]);
  return rows;
}

// Ficha de un legislador: bloques por los que pasó (toda su carrera) y su historial de votos en los años pedidos.
votacionesRouter.get("/legisladores/:id", async (req, res) => {
  const filtro = leerCamaraYAnios(req, res);
  if (!filtro) return;
  const { camara, anios } = filtro;
  const id = leerId(req.params.id);
  if (id === null) {
    res.status(400).json({ error: "Id de legislador inválido" });
    return;
  }

  const legislador = await buscarLegislador(camara, id);
  if (!legislador) {
    res.status(404).json({ error: "No existe ese legislador en esta cámara" });
    return;
  }
  const [bloques, votos, { mandatos, fuentesMandatos }, { misiones, viajesNacionales, fuentesViajes }] = await Promise.all([
    tramosDeBloque(camara, id),
    historialDeVotos(camara, anios, id),
    mandatosDe(camara, id),
    viajesDe(camara, id),
  ]);
  res.json({
    camara,
    anios,
    legislador,
    bloques,
    ...votos,
    mandatos,
    misiones,
    viajesNacionales,
    fuentes: [...votos.fuentes, ...fuentesMandatos, ...fuentesViajes],
  });
});

// Su voto en cada votación de los años pedidos, si coincidió con su bloque y el link al acta. La usan /api y el MCP.
export async function historialDeVotos(camara: Camara, anios: number[], id: number) {
  const { rows: historial } = await pool.query<
    VotoBreve & Pick<Votacion, "resultado"> & { conSuBloque: boolean | null; grandes: string[]; posturas: Record<string, PosturaDeBloque> | null; fuente: Fuente }
  >(HISTORIAL, [camara, anios, id]);
  const fuentes = [...new Map(historial.map(({ fuente }) => [fuente.url, fuente])).values()];
  return {
    bloquesGrandes: historial[0]?.grandes ?? [],
    historial: historial.map(({ fuente: _fuente, grandes: _grandes, posturas, ...voto }) => ({
      ...voto,
      posturas: posturas ?? {},
      urlActaOficial: URL_ACTA_OFICIAL[camara](voto.actaId),
    })),
    fuentes,
  };
}

// --- Para las páginas (paginas.ts) ---

export async function buscarLegislador(camara: Camara, id: number): Promise<{ id: number; nombre: string } | null> {
  const { rows } = await pool.query<{ id: number; nombre: string }>(LEGISLADOR, [camara, id]);
  return rows[0] ?? null;
}

export interface TramoDeBloque {
  nombre: string;
  distrito: string | null;
  desde: string;
  hasta: string;
  votaciones: number;
}

export async function tramosDeBloque(camara: Camara, id: number): Promise<TramoDeBloque[]> {
  const { rows } = await pool.query<TramoDeBloque>(TRAMOS_DE_BLOQUE, [camara, id]);
  return rows;
}

const BUSCAR_VOTACIONES = `
  select v.camara,
         v.acta_id as "actaId",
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
         ${FUENTE_JSON} as fuente,
         count(*) over ()::int as total
    from votacion v
    join sesion s on s.id = v.sesion_id
    join fuente f on f.id = v.fuente_id
   where ($1::camara is null or v.camara = $1)
     and ($2::int[] is null or ${ANIO_ARGENTINA} = any ($2))
     and ($3::text[] is null or ${SIN_TILDES("v.titulo")} like all ($3))
     and ($4::resultado_votacion is null or v.resultado = $4)
   order by v.fecha_hora desc, v.numero desc
   limit $5`;

interface Busqueda {
  camara: Camara | null;
  anios: number[] | null;
  texto: string | undefined;
  resultado: Votacion["resultado"];
  limite: number;
}

// Votaciones por palabras del título, de la más nueva a la más vieja. total = todas las que coinciden, aunque se devuelvan menos.
// La usan /api (buscador del sitio) y el MCP.
export async function buscarVotaciones({ camara, anios, texto, resultado, limite }: Busqueda) {
  const { rows } = await pool.query<Omit<Votacion, "urlActaOficial"> & { camara: Camara; total: number }>(BUSCAR_VOTACIONES, [
    camara,
    anios,
    palabrasParaBuscar(texto),
    resultado,
    limite,
  ]);
  return {
    total: rows[0]?.total ?? 0,
    votaciones: rows.map(({ total: _total, ...fila }) => ({ ...fila, urlActaOficial: URL_ACTA_OFICIAL[fila.camara](fila.actaId) })),
  };
}

const MAXIMO_LEGISLADORES = 20;

// Por nombre, en una cámara o en las dos: primero quienes votaron más recientemente.
const BUSCAR_LEGISLADORES = `
  with candidatos as (
    select id, camara, nombre
      from legislador
     where ($1::camara is null or camara = $1)
       and nombre_clave like all ($2::text[])
     order by nombre
     limit ${MAXIMO_LEGISLADORES + 1}
  )
  select c.id::int as id, c.camara, c.nombre,
         count(*)::int as votaciones,
         to_char(min(v.fecha_hora) at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD') as "primeraVotacion",
         to_char(max(v.fecha_hora) at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD') as "ultimaVotacion",
         (array_agg(${BLOQUE} order by v.fecha_hora desc))[1] as "ultimoBloque",
         mode() within group (order by vo.distrito) as distrito
    from candidatos c
    join voto vo on vo.legislador_id = c.id
    join votacion v on v.id = vo.votacion_id
   group by c.id, c.camara, c.nombre
   order by max(v.fecha_hora) desc, c.nombre`;

export interface LegisladorEncontrado {
  id: number;
  camara: Camara;
  nombre: string;
  votaciones: number;
  primeraVotacion: string;
  ultimaVotacion: string;
  ultimoBloque: string;
  distrito: string | null;
}

// La usan /api (buscador del sitio) y el MCP. hayMas: más coincidencias que las devueltas, hay que precisar el nombre.
export async function buscarLegisladores(camara: Camara | null, texto: string) {
  const { rows } = await pool.query<LegisladorEncontrado>(BUSCAR_LEGISLADORES, [camara, palabrasParaBuscar(texto)]);
  return { legisladores: rows.slice(0, MAXIMO_LEGISLADORES), hayMas: rows.length > MAXIMO_LEGISLADORES };
}

const ULTIMAS_VOTACIONES = `
  select v.acta_id as "actaId", v.fecha_hora as "fechaHora", v.titulo, v.resultado, v.afirmativos, v.negativos, v.abstenciones, v.ausentes,
         ${FUENTE_JSON} as fuente
    from votacion v
    join fuente f on f.id = v.fuente_id
   where v.camara = $1
   order by v.fecha_hora desc, v.numero desc
   limit $2`;

export type VotacionBreve = Pick<Votacion, "actaId" | "fechaHora" | "titulo" | "resultado" | "afirmativos" | "negativos" | "abstenciones" | "ausentes" | "fuente">;

export async function ultimasVotaciones(camara: Camara, limite: number): Promise<VotacionBreve[]> {
  const { rows } = await pool.query<VotacionBreve>(ULTIMAS_VOTACIONES, [camara, limite]);
  return rows;
}

const ULTIMOS_VOTOS = `
  select v.acta_id as "actaId", v.fecha_hora as "fechaHora", v.titulo, vo.voto, ${BLOQUE} as bloque
    from voto vo
    join votacion v on v.id = vo.votacion_id
   where v.camara = $1
     and vo.legislador_id = $2
   order by v.fecha_hora desc, v.numero desc
   limit $3`;

export interface VotoBreve {
  actaId: number;
  fechaHora: string;
  titulo: string;
  voto: Voto;
  bloque: string;
}

export async function ultimosVotos(camara: Camara, id: number, limite: number): Promise<VotoBreve[]> {
  const { rows } = await pool.query<VotoBreve>(ULTIMOS_VOTOS, [camara, id, limite]);
  return rows;
}
