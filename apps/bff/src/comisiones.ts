// Comisiones: agenda de reuniones de las dos cámaras y actividad de cada comisión de Diputados. Lee el esquema tramite
// (migraciones 0011 a 0013), que por ahora solo existe en el Postgres local: ver docs/recorrido-proyectos.md.
import { Router } from "express";
import { anioActualArgentina, leerAnios, SIN_TILDES, type Fuente } from "./comun.js";
import { pool } from "./db.js";

const ORGANISMOS = { diputados: "Honorable Cámara de Diputados de la Nación", senado: "Honorable Senado de la Nación" };
const URL_COMISION = { permanente: "https://www.hcdn.gob.ar/comisiones/permanentes/", especial: "https://www.hcdn.gob.ar/comisiones/especiales/" };

interface Cobertura {
  fuente: string;
  desde: string | null;
  hasta: string | null;
}

// Cada carga del esquema tramite como fuente para mostrar, con desde y hasta qué fecha hay datos.
const COBERTURA = `
  select fuente,
         nombre,
         url,
         to_char(actualizado_en, 'YYYY-MM-DD"T"HH24:MI:SS') as "descargadoEn",
         to_char(desde, 'YYYY-MM-DD') as desde,
         to_char(hasta, 'YYYY-MM-DD') as hasta
    from tramite.cobertura
   where fuente = any($1)`;

async function cobertura(fuentes: string[]) {
  const { rows } = await pool.query<Cobertura & { nombre: string; url: string; descargadoEn: string }>(COBERTURA, [fuentes]);
  return {
    cobertura: rows.map(({ fuente, desde, hasta }): Cobertura => ({ fuente, desde, hasta })),
    fuentes: rows.map(
      ({ fuente, nombre, url, descargadoEn }): Fuente => ({
        nombre,
        organismo: ORGANISMOS[fuente.includes("senado") ? "senado" : "diputados"],
        url,
        esOficial: true,
        descargadoEn,
      }),
    ),
  };
}

const COLUMNAS_REUNION = `
         r.camara,
         r.id_fuente as id,
         to_char(r.fecha, 'YYYY-MM-DD') as fecha,
         to_char(r.hora, 'HH24:MI') as hora,
         r.lugar,
         r.suspendida,
         r.titulo,
         r.temario,
         r.citacion_url as "citacionUrl",
         r.expedientes`;

const HOY = `(now() at time zone 'America/Argentina/Buenos_Aires')::date`;

const PROXIMAS = `
  select ${COLUMNAS_REUNION}
    from tramite.reunion_comision r
   where r.fecha >= ${HOY}
   order by r.fecha, r.hora nulls last, r.titulo`;

// Por comisión, en los años pedidos: reuniones con parte, proyectos que estudió, proyectos que dictaminó y proyectos que
// le giraron (presentados esos años). Los giros del CSV nombran la comisión: se unen por nombre sin tildes.
const ACTIVIDAD = `
  with partes as (
    select comision, id_fuente, fecha, extract(year from fecha)::int as anio
      from tramite.parte_comision
     where $1::int[] is null or extract(year from fecha)::int = any($1)
  ), actividad as (
    select p.comision, p.anio,
           count(distinct p.id_fuente)::int as reuniones,
           count(distinct pr.expediente) filter (where pr.seccion <> 'dictamen')::int as estudiados,
           count(distinct pr.expediente) filter (where pr.seccion = 'dictamen')::int as dictaminados,
           max(p.fecha) as ultima
      from partes p
      left join tramite.parte_comision_proyecto pr using (comision, id_fuente)
     group by 1, 2
  ), girados as (
    select c.slug as comision, extract(year from pd.publicacion_fecha)::int as anio, count(distinct g.proyecto_id)::int as girados
      from tramite.giro_diputados g
      join tramite.proyecto_diputados pd using (proyecto_id)
      join tramite.comision_diputados c on ${SIN_TILDES("upper(g.comision)")} = ${SIN_TILDES("c.nombre")}
     where $1::int[] is null or extract(year from pd.publicacion_fecha)::int = any($1)
     group by 1, 2
  )
  select coalesce(a.comision, g.comision) as comision,
         coalesce(a.anio, g.anio) as anio,
         coalesce(a.reuniones, 0) as reuniones,
         coalesce(a.estudiados, 0) as estudiados,
         coalesce(a.dictaminados, 0) as dictaminados,
         coalesce(g.girados, 0) as girados,
         to_char(a.ultima, 'YYYY-MM-DD') as ultima
    from actividad a
    full join girados g using (comision, anio)
   where $2::text is null or coalesce(a.comision, g.comision) = $2`;

interface Actividad {
  comision: string;
  anio: number;
  reuniones: number;
  estudiados: number;
  dictaminados: number;
  girados: number;
  ultima: string | null;
}

const COMISIONES = `
  select c.slug,
         c.nombre,
         c.tipo,
         (select count(*) from tramite.comision_integrante i where i.comision = c.slug)::int as integrantes,
         (select a.nombre from tramite.comision_autoridad a where a.comision = c.slug and a.cargo = 'Presidente' limit 1) as presidente
    from tramite.comision_diputados c
   where $1::text is null or c.slug = $1
   order by c.tipo desc, c.nombre`;

const AUTORIDADES = `
  select cargo, nombre, bloque, distrito
    from tramite.comision_autoridad
   where comision = $1
   order by case when cargo = 'Presidente' then 0 when cargo like 'Vice%' then 1 else 2 end, cargo, nombre`;

const INTEGRANTES = `
  select nombre, bloque, distrito
    from tramite.comision_integrante
   where comision = $1
   order by bloque nulls last, nombre`;

// Partes de la comisión en los años pedidos, del más nuevo al más viejo: cuántos proyectos por sección y los dictaminados.
const PARTES = `
  select p.id_fuente as id,
         to_char(p.fecha, 'YYYY-MM-DD') as fecha,
         p.conjunta,
         p.comisiones,
         p.varios,
         count(pr.*) filter (where pr.seccion = 'iniciacion')::int as iniciados,
         count(pr.*) filter (where pr.seccion = 'continuacion')::int as continuados,
         count(pr.*) filter (where pr.seccion = 'competencia_mixta')::int as mixtos,
         coalesce(jsonb_agg(jsonb_build_object('expediente', pr.expediente, 'titulo', pr.titulo, 'resultado', pr.resultado)
                            order by pr.posicion) filter (where pr.seccion = 'dictamen'), '[]') as dictamenes
    from tramite.parte_comision p
    left join tramite.parte_comision_proyecto pr using (comision, id_fuente)
   where p.comision = $1 and ($2::int[] is null or extract(year from p.fecha)::int = any($2))
   group by p.comision, p.id_fuente
   order by p.fecha desc
   limit 200`;

// Citaciones de la comisión (sola o conjunta), por su nombre en el título de la reunión.
const CITACIONES = `
  select ${COLUMNAS_REUNION}
    from tramite.reunion_comision r
   where r.camara = 'diputados'
     and ${SIN_TILDES("r.titulo")} like '%' || ${SIN_TILDES("$1")} || '%'
     and ($2::int[] is null or extract(year from r.fecha)::int = any($2) or r.fecha >= ${HOY})
   order by r.fecha desc, r.hora desc nulls last
   limit 100`;

const FUENTES_LISTA = ["diputados_partes_comision", "diputados_integrantes_comision", "diputados_proyecto_diputados"];
const FUENTES_AGENDA = ["agenda_diputados", "agenda_senado"];

// Años del link; sin años, el año en curso.
const aniosPedidos = (valor: unknown) => {
  const anios = leerAnios(valor);
  return anios === null ? [anioActualArgentina()] : anios;
};

export const comisionesRouter = Router();

comisionesRouter.get("/agenda", async (_req, res) => {
  const [{ rows: reuniones }, extra] = await Promise.all([pool.query(PROXIMAS), cobertura(FUENTES_AGENDA)]);
  res.json({ reuniones, ...extra });
});

comisionesRouter.get("/", async (req, res) => {
  const anios = aniosPedidos(req.query.anios);
  if (anios === undefined) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?anios=2024,2025" });
    return;
  }
  const [{ rows: comisiones }, { rows: actividad }, extra] = await Promise.all([
    pool.query<{ slug: string }>(COMISIONES, [null]),
    pool.query<Actividad>(ACTIVIDAD, [anios, null]),
    cobertura(FUENTES_LISTA),
  ]);
  const suma = (slug: string, campo: "reuniones" | "estudiados" | "dictaminados" | "girados") =>
    actividad.filter((fila) => fila.comision === slug).reduce((total, fila) => total + fila[campo], 0);
  res.json({
    anios,
    comisiones: comisiones.map((comision) => ({
      ...comision,
      reuniones: suma(comision.slug, "reuniones"),
      estudiados: suma(comision.slug, "estudiados"),
      dictaminados: suma(comision.slug, "dictaminados"),
      girados: suma(comision.slug, "girados"),
    })),
    ...extra,
  });
});

comisionesRouter.get("/:slug", async (req, res) => {
  const anios = aniosPedidos(req.query.anios);
  const slug = req.params.slug;
  if (anios === undefined || !/^[a-z0-9]{1,40}$/.test(slug)) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: /api/comisiones/cpyhacienda?anios=2024,2025" });
    return;
  }
  const {
    rows: [comision],
  } = await pool.query<{ slug: string; nombre: string; tipo: keyof typeof URL_COMISION }>(COMISIONES, [slug]);
  if (!comision) {
    res.status(404).json({ error: "No existe esa comisión" });
    return;
  }
  const [{ rows: autoridades }, { rows: integrantes }, { rows: actividad }, { rows: partes }, { rows: citaciones }, extra] = await Promise.all([
    pool.query(AUTORIDADES, [slug]),
    pool.query(INTEGRANTES, [slug]),
    pool.query<Actividad>(ACTIVIDAD, [null, slug]),
    pool.query(PARTES, [slug, anios]),
    pool.query(CITACIONES, [comision.nombre, anios]),
    cobertura([...FUENTES_LISTA, "agenda_diputados"]),
  ]);
  res.json({
    anios,
    comision: { ...comision, url: `${URL_COMISION[comision.tipo]}${slug}/` },
    autoridades,
    integrantes,
    actividad: actividad.map(({ comision: _comision, ...fila }) => fila).sort((a, b) => a.anio - b.anio),
    partes,
    citaciones,
    ...extra,
  });
});
