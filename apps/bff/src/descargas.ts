// Datos abiertos: cada conjunto en CSV y JSON, con licencia CC BY 4.0 y la fuente oficial de cada fila.
// Los archivos se generan a disco una vez por versión de datos: una descarga no es una consulta a la base.
import { Router } from "express";
import { stat } from "node:fs/promises";
import type { Fuente } from "./comun.js";
import { pool } from "./db.js";
import { conFuentes } from "./fuentes.js";
import { guardarPregenerado, pregenerado, rutaPregenerada, versionDeDatos } from "./pregenerado.js";
import { URL_PUBLICA, urlLegislador, urlLey, urlVotacion } from "./urls.js";
import { CAMARAS, URL_ACTA_OFICIAL, type Camara } from "./votaciones.js";

export const LICENCIA = {
  nombre: "CC BY 4.0",
  url: "https://creativecommons.org/licenses/by/4.0/",
  cita: "Cita sugerida: CULE (cule.ar), con datos de la fuente oficial indicada en cada fila.",
};

interface Columna {
  nombre: string;
  descripcion: string;
}

type Fila = Record<string, unknown>;

interface Conjunto {
  id: string;
  titulo: string;
  descripcion: string;
  // Un archivo por cámara y, si corresponde, por año (para que cada archivo sea manejable).
  porCamara: boolean;
  porAnio: boolean;
  columnas: Columna[];
  filas: (filtro: { camara: Camara; anio: number }) => Promise<Fila[]>;
}

const ANIO_ARGENTINA = `extract(year from v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::int`;
const FECHA_HORA_ARGENTINA = `to_char(v.fecha_hora at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD"T"HH24:MI:SS"-03:00"')`;

const consultar = async (sql: string, parametros: unknown[]) => (await pool.query<Fila>(sql, parametros)).rows;
// Para conjuntos con fuente por fila: la consulta trae fuenteId y cada fila sale con el nombre y la URL de su fuente.
const consultarConFuente = async (sql: string, parametros: unknown[]) =>
  (await conFuentes((await pool.query<Fila & { fuenteId: number }>(sql, parametros)).rows)).map(conFuente);
const conFuente = ({ fuente, ...fila }: Fila & { fuente: Fuente }): Fila => ({ ...fila, fuente: fuente.nombre, fuente_url: fuente.url });

const COLUMNA_FUENTE: Columna[] = [
  { nombre: "fuente", descripcion: "Nombre de la fuente original del dato" },
  { nombre: "fuente_url", descripcion: "Dirección de la fuente original" },
];

// Viajes: la url de la ficha va después del id, y la fuente al final como en todos los conjuntos.
const conUrlDelDiputado = (fila: Fila) => {
  const { legislador, archivo, fuente, fuente_url, ...resto } = fila;
  const url_cule = legislador ? `${URL_PUBLICA}${urlLegislador("diputados", fila.legislador_id as number, legislador as string)}` : null;
  return { ...resto, url_cule, archivo, fuente, fuente_url };
};

const CONJUNTOS: Conjunto[] = [
  {
    id: "votaciones",
    titulo: "Votaciones nominales",
    descripcion: "Una fila por votación nominal: resultado y cuántos votaron a favor, en contra, se abstuvieron o estuvieron ausentes.",
    porCamara: true,
    porAnio: true,
    columnas: [
      { nombre: "acta_id", descripcion: "Número del acta en la cámara" },
      { nombre: "fecha_hora", descripcion: "Fecha y hora de la votación, hora argentina (ISO 8601)" },
      { nombre: "periodo", descripcion: "Período parlamentario" },
      { nombre: "reunion", descripcion: "Número de reunión en el período" },
      { nombre: "titulo", descripcion: "Qué se votó, como figura en el acta" },
      { nombre: "resultado", descripcion: "afirmativo o negativo (vacío si el acta no lo informa)" },
      { nombre: "tipo_mayoria", descripcion: "Mayoría requerida" },
      { nombre: "afirmativos", descripcion: "Votos afirmativos" },
      { nombre: "negativos", descripcion: "Votos negativos" },
      { nombre: "abstenciones", descripcion: "Abstenciones" },
      { nombre: "ausentes", descripcion: "Ausentes" },
      { nombre: "url_acta_oficial", descripcion: "Acta en el sitio oficial de la cámara" },
      { nombre: "url_cule", descripcion: "Página de la votación en cule.ar" },
      ...COLUMNA_FUENTE,
    ],
    filas: async ({ camara, anio }) =>
      (
        await consultarConFuente(
          `select v.acta_id, ${FECHA_HORA_ARGENTINA} as fecha_hora, s.periodo, s.reunion, v.titulo, v.resultado, v.tipo_mayoria,
                  v.afirmativos, v.negativos, v.abstenciones, v.ausentes, v.fuente_id as "fuenteId"
             from votacion v
             join sesion s on s.id = v.sesion_id
            where v.camara = $1 and ${ANIO_ARGENTINA} = $2
            order by v.fecha_hora, v.numero`,
          [camara, anio],
        )
      ).map((fila) => {
        const actaId = fila.acta_id as number;
        const { fuente, fuente_url, ...resto } = fila;
        return { ...resto, url_acta_oficial: URL_ACTA_OFICIAL[camara](actaId), url_cule: `${URL_PUBLICA}${urlVotacion(camara, actaId)}`, fuente, fuente_url };
      }),
  },
  {
    id: "votos",
    titulo: "Votos por legislador",
    descripcion: "Una fila por voto: cómo votó cada legislador en cada votación nominal, con el bloque y la provincia que figuran en el acta.",
    porCamara: true,
    porAnio: true,
    columnas: [
      { nombre: "acta_id", descripcion: "Número del acta (une con el archivo de votaciones)" },
      { nombre: "fecha_hora", descripcion: "Fecha y hora de la votación, hora argentina" },
      { nombre: "legislador_id", descripcion: "Identificador del legislador en cule.ar (une con el archivo de legisladores)" },
      { nombre: "legislador", descripcion: "Nombre como lo publica la fuente" },
      { nombre: "bloque", descripcion: "Bloque al momento de votar (vacío si el acta no lo informa)" },
      { nombre: "distrito", descripcion: "Provincia por la que figura" },
      { nombre: "voto", descripcion: "afirmativo, negativo, abstencion, ausente, presidente o sin_votar" },
    ],
    // El archivo más grande: los votos salen de la base solo con ids, y el acta, la fecha y el nombre se completan acá.
    filas: async ({ camara, anio }) => {
      const [votaciones, legisladores, votos] = await Promise.all([
        consultar(
          `select v.id::int, v.acta_id, ${FECHA_HORA_ARGENTINA} as fecha_hora
             from votacion v
            where v.camara = $1 and ${ANIO_ARGENTINA} = $2
            order by v.fecha_hora, v.numero`,
          [camara, anio],
        ),
        consultar("select id::int, nombre from legislador where camara = $1", [camara]),
        consultar(
          `select vo.votacion_id::int, vo.legislador_id::int, vo.bloque, vo.distrito, vo.voto
             from voto vo
             join votacion v on v.id = vo.votacion_id
            where v.camara = $1 and ${ANIO_ARGENTINA} = $2`,
          [camara, anio],
        ),
      ]);
      const orden = new Map(votaciones.map(({ id, acta_id, fecha_hora }, i) => [id, { acta_id, fecha_hora, i }]));
      const nombres = new Map(legisladores.map(({ id, nombre }) => [id, nombre as string]));
      return votos
        .map(({ votacion_id, legislador_id, ...voto }) => {
          const { acta_id, fecha_hora, i } = orden.get(votacion_id)!;
          return { i, acta_id, fecha_hora, legislador_id, legislador: nombres.get(legislador_id as number)!, ...voto };
        })
        .sort((a, b) => a.i - b.i || a.legislador.localeCompare(b.legislador, "es"))
        .map(({ i: _i, ...fila }) => fila);
    },
  },
  {
    id: "legisladores",
    titulo: "Legisladores",
    descripcion: "Quienes figuran en las votaciones nominales de la cámara, con su primera y última votación registrada.",
    porCamara: true,
    porAnio: false,
    columnas: [
      { nombre: "legislador_id", descripcion: "Identificador en cule.ar" },
      { nombre: "nombre", descripcion: "Nombre como lo publica la fuente" },
      { nombre: "primera_votacion", descripcion: "Fecha de su primera votación registrada" },
      { nombre: "ultima_votacion", descripcion: "Fecha de su última votación registrada" },
      { nombre: "votaciones", descripcion: "Votaciones nominales en las que figura" },
      { nombre: "url_cule", descripcion: "Su ficha en cule.ar" },
    ],
    filas: async ({ camara }) =>
      (
        await consultar(
          `select l.id::int as legislador_id, l.nombre,
                  to_char(min(p.primera) at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD') as primera_votacion,
                  to_char(max(p.ultima) at time zone 'America/Argentina/Buenos_Aires', 'YYYY-MM-DD') as ultima_votacion,
                  sum(p.votaciones)::int as votaciones
             from legislador l
             join presentismo_anio p on p.legislador_id = l.id
            where l.camara = $1
            group by l.id, l.nombre
            order by l.nombre`,
          [camara],
        )
      ).map((fila) => ({ ...fila, url_cule: `${URL_PUBLICA}${urlLegislador(camara, fila.legislador_id as number, fila.nombre as string)}` })),
  },
  {
    id: "misiones-oficiales",
    titulo: "Misiones oficiales de diputados",
    descripcion:
      "Viajes al exterior de diputados autorizados por la Cámara, desde 2015: una fila por diputado y viaje. Lugar, motivo y viáticos como los publica cada archivo de la HCDN.",
    porCamara: false,
    porAnio: false,
    columnas: [
      { nombre: "inicio", descripcion: "Fecha de inicio" },
      { nombre: "fin", descripcion: "Fecha de fin" },
      { nombre: "nombre", descripcion: "Diputado, como figura en la fuente" },
      { nombre: "bloque", descripcion: "Bloque, como figura en la fuente" },
      { nombre: "lugar", descripcion: "Destino" },
      { nombre: "motivo", descripcion: "Motivo del viaje" },
      { nombre: "invita", descripcion: "Institución que invita (no figura en 2015-2017)" },
      { nombre: "viaticos_otorgados", descripcion: "Viáticos otorgados, texto como lo publica la fuente" },
      { nombre: "viaticos_consumidos", descripcion: "Viáticos consumidos, texto como lo publica la fuente" },
      { nombre: "legislador_id", descripcion: "Id del diputado en cule.ar (vacío si no se pudo unir con las actas)" },
      { nombre: "url_cule", descripcion: "Ficha del diputado en cule.ar" },
      { nombre: "archivo", descripcion: "Archivo de la fuente donde figura" },
      ...COLUMNA_FUENTE,
    ],
    filas: async () =>
      (
        await consultarConFuente(
          `select m.inicio::text, m.fin::text, m.nombre, m.bloque, m.lugar, m.motivo, m.invita, m.viaticos_otorgados,
                  m.viaticos_consumidos, m.legislador_id, l.nombre as legislador, m.archivo, m.fuente_id as "fuenteId"
             from mision_oficial m
             left join legislador l on l.id = m.legislador_id
            order by m.inicio, m.nombre`,
          [],
        )
      ).map(conUrlDelDiputado),
  },
  {
    id: "viajes-nacionales",
    titulo: "Viajes nacionales de diputados",
    descripcion:
      "Pasajes dentro del país pagados por la Cámara, desde 2018, agrupados por diputado, mes (semestre en 2018-2019), tipo, origen y destino. La mayoría son idas y vueltas entre la Ciudad de Buenos Aires y la provincia de cada diputado: dependen de la distancia.",
    porCamara: false,
    porAnio: false,
    columnas: [
      { nombre: "desde", descripcion: "Primer día del mes (o del semestre en 2018-2019)" },
      { nombre: "hasta", descripcion: "Último día del mes (o del semestre)" },
      { nombre: "nombre", descripcion: "Diputado, como figura en la fuente" },
      { nombre: "tipo", descripcion: "aereo o terrestre (vacío en 2018-2019)" },
      { nombre: "origen", descripcion: "Origen, como figura en la fuente" },
      { nombre: "destino", descripcion: "Destino, como figura en la fuente" },
      { nombre: "tramos", descripcion: "Pasajes de ida o de vuelta con esos datos" },
      { nombre: "legislador_id", descripcion: "Id del diputado en cule.ar (vacío si no se pudo unir con las actas)" },
      { nombre: "url_cule", descripcion: "Ficha del diputado en cule.ar" },
      { nombre: "archivo", descripcion: "Archivo de la fuente donde figura" },
      ...COLUMNA_FUENTE,
    ],
    filas: async () =>
      (
        await consultarConFuente(
          `select n.desde::text, n.hasta::text, n.nombre, n.tipo, n.origen, n.destino, n.tramos, n.legislador_id,
                  l.nombre as legislador, n.archivo, n.fuente_id as "fuenteId"
             from viaje_nacional n
             left join legislador l on l.id = n.legislador_id
            order by n.desde, n.nombre, n.origen, n.destino`,
          [],
        )
      ).map(conUrlDelDiputado),
  },
  {
    id: "leyes",
    titulo: "Leyes sancionadas",
    descripcion:
      "Leyes sancionadas y publicadas en el Boletín Oficial. Los artículos son los del texto sancionado, sin el artículo final de forma ni los anexos.",
    porCamara: false,
    porAnio: false,
    columnas: [
      { nombre: "numero", descripcion: "Número de ley" },
      { nombre: "fecha_sancion", descripcion: "Fecha de sanción" },
      { nombre: "fecha_boletin", descripcion: "Fecha de publicación en el Boletín Oficial" },
      { nombre: "titulo", descripcion: "Título" },
      { nombre: "resumen", descripcion: "Resumen oficial" },
      { nombre: "articulos", descripcion: "Artículos propios (vacío si el texto no se pudo leer)" },
      { nombre: "contado_por_numeracion", descripcion: "true si no se encontró el artículo de forma y se contó por la numeración" },
      { nombre: "url_texto", descripcion: "Texto original en el sitio oficial" },
      { nombre: "url_cule", descripcion: "Página de la ley en cule.ar" },
      ...COLUMNA_FUENTE,
    ],
    filas: async () =>
      (
        await consultarConFuente(
          `select l.numero, to_char(l.fecha_sancion, 'YYYY-MM-DD') as fecha_sancion, to_char(l.fecha_boletin, 'YYYY-MM-DD') as fecha_boletin,
                  l.titulo, l.resumen, l.articulos, not l.termina_en_comuniquese as contado_por_numeracion, l.url_texto, l.fuente_id as "fuenteId"
             from ley l
            order by l.numero`,
          [],
        )
      ).map((fila) => {
        const { fuente, fuente_url, ...resto } = fila;
        return { ...resto, url_cule: `${URL_PUBLICA}${urlLey(fila.numero as number)}`, fuente, fuente_url };
      }),
  },
  {
    id: "gasto",
    titulo: "Gasto del Poder Legislativo",
    descripcion:
      "Crédito vigente, devengado y pagado por año, servicio e inciso, en pesos corrientes, según la ejecución del presupuesto nacional. " +
      "El grupo separa las cámaras, los servicios comunes a las dos y los organismos externos (control y defensorías).",
    porCamara: false,
    porAnio: false,
    columnas: [
      { nombre: "anio", descripcion: "Año" },
      { nombre: "servicio_id", descripcion: "Código del servicio en el presupuesto nacional" },
      { nombre: "servicio", descripcion: "Nombre del servicio" },
      { nombre: "grupo", descripcion: "camara, servicio_comun u organismo_externo" },
      { nombre: "camara", descripcion: "diputados o senado (solo grupo camara)" },
      { nombre: "inciso_id", descripcion: "Inciso (1 Personal, 2 Bienes de consumo, 3 Servicios no personales, 4 Bienes de uso, 5 Transferencias…)" },
      { nombre: "inciso", descripcion: "Nombre del inciso" },
      { nombre: "credito_vigente", descripcion: "Lo autorizado a gastar, con modificaciones (pesos corrientes)" },
      { nombre: "credito_devengado", descripcion: "Lo efectivamente gastado (pesos corrientes)" },
      { nombre: "credito_pagado", descripcion: "Lo pagado (pesos corrientes)" },
      ...COLUMNA_FUENTE,
    ],
    filas: async () =>
      (
        await consultarConFuente(
          `select g.anio::int, s.id::int as servicio_id, s.nombre as servicio, s.grupo, s.camara, g.inciso_id::int, g.inciso,
                  g.credito_vigente::float8, g.credito_devengado::float8, g.credito_pagado::float8, g.fuente_id as "fuenteId"
             from gasto g
             join servicio_presupuestario s on s.id = g.servicio_id
            order by g.anio, s.id, g.inciso_id`,
          [],
        )
      ),
  },
];

// --- Catálogo: qué archivos hay ---

export interface Archivo {
  nombre: string; // sin extensión, ej. votaciones-senado-2024
  camara: Camara | null;
  anio: number | null;
}

export interface ConjuntoEnCatalogo extends Omit<Conjunto, "filas"> {
  archivos: Archivo[];
}

const ANIOS_POR_CAMARA = `
  select camara::text as camara, array_agg(anio order by anio) as anios
    from resumen_votaciones_anio
   group by camara`;

// Se arma una vez por versión de datos (pregenerado.ts).
export async function leerCatalogo(): Promise<ConjuntoEnCatalogo[]> {
  return JSON.parse(await pregenerado("catalogo.json", async () => JSON.stringify(await armarCatalogo())));
}

async function armarCatalogo(): Promise<ConjuntoEnCatalogo[]> {
  const { rows } = await pool.query<{ camara: Camara; anios: number[] }>(ANIOS_POR_CAMARA);
  const aniosDe = (camara: Camara) => rows.find((fila) => fila.camara === camara)?.anios ?? [];
  return CONJUNTOS.map(({ filas: _filas, ...conjunto }) => {
    const camaras = conjunto.porCamara ? CAMARAS.filter((camara) => aniosDe(camara).length > 0) : [null];
    const archivos = camaras.flatMap((camara): Archivo[] => {
      if (!camara) return [{ nombre: conjunto.id, camara: null, anio: null }];
      if (!conjunto.porAnio) return [{ nombre: `${conjunto.id}-${camara}`, camara, anio: null }];
      return aniosDe(camara).map((anio) => ({ nombre: `${conjunto.id}-${camara}-${anio}`, camara, anio }));
    });
    return { ...conjunto, archivos };
  });
}

// --- Archivos ---

const celdaCsv = (valor: unknown) => {
  if (valor === null || valor === undefined) return "";
  const texto = String(valor);
  return /[",\n\r]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
};

// Con BOM, para que Excel lea bien las tildes.
const aCsv = (columnas: Columna[], filas: Fila[]) =>
  "﻿" + [columnas.map((columna) => columna.nombre), ...filas.map((fila) => columnas.map((columna) => fila[columna.nombre]))]
    .map((valores) => valores.map(celdaCsv).join(","))
    .join("\r\n") + "\r\n";

const aJson = (conjunto: Conjunto, archivo: Archivo, filas: Fila[]) =>
  JSON.stringify({
    conjunto: conjunto.titulo,
    descripcion: conjunto.descripcion,
    camara: archivo.camara,
    anio: archivo.anio,
    generado: new Date().toISOString(),
    licencia: LICENCIA,
    columnas: conjunto.columnas,
    filas: filas.map((fila) => Object.fromEntries(conjunto.columnas.map((columna) => [columna.nombre, fila[columna.nombre] ?? null]))),
  });

// Los archivos se generan una vez por versión de datos (pregenerado.ts): bajar uno no es una consulta a la base.
const enCurso = new Map<string, Promise<void>>();

async function generar(version: string, conjunto: Conjunto, archivo: Archivo): Promise<void> {
  const filas = await conjunto.filas({ camara: archivo.camara ?? "diputados", anio: archivo.anio ?? 0 });
  await guardarPregenerado(rutaPregenerada(version, `datos/${archivo.nombre}.csv`), aCsv(conjunto.columnas, filas));
  await guardarPregenerado(rutaPregenerada(version, `datos/${archivo.nombre}.json`), aJson(conjunto, archivo, filas));
}

export const descargasRouter = Router();

descargasRouter.get("/datos/:archivo", async (req, res) => {
  const [, nombre, extension] = /^([a-z0-9-]+)\.(csv|json)$/.exec(req.params.archivo) ?? [];
  const enCatalogo = (nombre ? await leerCatalogo() : []).find((candidato) => candidato.archivos.some((archivo) => archivo.nombre === nombre));
  const conjunto = CONJUNTOS.find((candidato) => candidato.id === enCatalogo?.id);
  const archivo = enCatalogo?.archivos.find((candidato) => candidato.nombre === nombre);
  if (!conjunto || !archivo) {
    res.status(404).type("text/plain").send("No existe ese archivo. El catálogo está en /datos");
    return;
  }

  const version = await versionDeDatos();
  const ruta = rutaPregenerada(version, `datos/${archivo.nombre}.${extension}`);
  if (!(await stat(ruta).catch(() => null))) {
    const clave = `${version}/${archivo.nombre}`;
    const pendiente = enCurso.get(clave) ?? generar(version, conjunto, archivo).finally(() => enCurso.delete(clave));
    enCurso.set(clave, pendiente);
    await pendiente;
  }
  res.set("Cache-Control", "public, max-age=3600").attachment(`cule-${archivo.nombre}.${extension}`).sendFile(ruta);
});

// Catálogo para la página /datos del front.
descargasRouter.get("/api/datos", async (_req, res) => {
  res.json({ licencia: LICENCIA, conjuntos: await leerCatalogo() });
});
