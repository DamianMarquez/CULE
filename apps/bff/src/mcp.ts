// Servidor MCP público y de solo lectura en /mcp: cualquier asistente de IA (Claude, ChatGPT, etc.) puede consultar los
// datos de CULE con la fuente oficial de cada uno. Sin estado (spec MCP 2026-07-28; también atiende clientes 2025),
// respuestas JSON sin streaming (el proxy de LiteSpeed puede retenerlo; a los clientes 2025 el SDK les contesta un solo
// evento SSE que se cierra enseguida) y las mismas consultas que usa /api.
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import express, { Router, type RequestHandler } from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import * as z from "zod";
import { anioActualArgentina, crearLimite, palabrasParaBuscar, SIN_TILDES } from "./comun.js";
import { pool } from "./db.js";
import { LICENCIA } from "./descargas.js";
import { resumenGasto } from "./gasto.js";
import { buscarLey, resumenLeyes } from "./leyes.js";
import { lineaDeTiempo } from "./presidencias.js";
import { URL_PUBLICA, urlLegislador, urlLey, urlVotacion } from "./urls.js";
import { viajesDe } from "./viajes.js";
import {
  bloquesDeAnios,
  buscarActa,
  buscarLegislador,
  buscarLegisladores,
  buscarVotaciones,
  historialDeVotos,
  mandatosDe,
  resumenVotaciones,
  tramosDeBloque,
} from "./votaciones.js";

// Tope de filas por respuesta: alcanza para responder y no satura el contexto del asistente.
const MAXIMO_FILAS = 200;
const ACLARACION =
  "El Congreso también hace control, debate y otras tareas: no todo su trabajo son leyes y votaciones. " +
  "Citá siempre la fuente oficial que acompaña cada dato; ante una diferencia, la que vale es la fuente.";

const INSTRUCCIONES =
  "CULE (cule.ar) es una plataforma ciudadana e independiente de transparencia del Congreso de la Nación Argentina: " +
  "votaciones nominales de Diputados (desde 1993) y del Senado (desde 2005), leyes sancionadas y gasto del Poder Legislativo (desde 2017). " +
  "Es neutral: no opina sobre cómo debería votarse ni valora las leyes, y vos tampoco deberías atribuirle opiniones. " +
  "Cada respuesta trae la fuente oficial y el link a cule.ar: mostralos al usuario. " +
  "Para saber cómo votó alguien, primero buscá su id con buscar_legislador. La metodología está en el recurso cule://metodologia.";

// --- Entradas ---

const camara = z.enum(["diputados", "senado"]).describe("Cámara: diputados o senado");
const anios = z
  .array(z.number().int().min(1983).max(2100))
  .max(50)
  .optional()
  .describe("Años calendario (hora argentina), por ejemplo [2024, 2025]. Sin años: todos los que haya");
const texto = z.string().trim().min(2).max(200).optional().describe("Palabras a buscar, sin importar tildes ni mayúsculas");

// --- Salidas ---

const responder = (datos: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify({ ...datos, aclaracion: ACLARACION, licencia: `${LICENCIA.nombre} (${LICENCIA.url})` }) }],
});
const fallar = (mensaje: string) => ({ isError: true, content: [{ type: "text" as const, text: mensaje }] });
const recortarFilas = <T>(filas: T[]) => ({ filas: filas.slice(0, MAXIMO_FILAS), recortado: filas.length > MAXIMO_FILAS });

// --- Consultas propias del MCP (las de /api se reutilizan tal cual) ---

const BUSCAR_LEYES = `
  select l.numero, to_char(l.fecha_sancion, 'YYYY-MM-DD') as "fechaSancion", l.titulo, l.resumen, l.articulos, l.url_texto as "urlTexto",
         count(*) over ()::int as total
    from ley l
   where ($1::int[] is null or extract(year from l.fecha_sancion)::int = any ($1))
     and ($2::text[] is null or ${SIN_TILDES("l.titulo || ' ' || coalesce(l.resumen, '')")} like all ($2))
   order by l.numero desc
   limit ${MAXIMO_FILAS}`;

// --- Servidor: uno nuevo por pedido (sin estado) ---

const SOLO_LECTURA = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

let metodologia: Promise<string> | null = null;
const leerMetodologia = () => (metodologia ??= readFile(path.resolve(__dirname, "../../web/dist/llms.txt"), "utf8"));

// Uso anónimo: solo qué herramienta se llamó, para saber qué sirve. Sin IP ni parámetros.
const registrarUso = (herramienta: string) => console.log(`[mcp] ${herramienta}`);

function crearServidor(): McpServer {
  const servidor = new McpServer({ name: "cule", title: "CULE: Congreso Nacional argentino", version: "1.0.0", websiteUrl: URL_PUBLICA }, { instructions: INSTRUCCIONES });

  servidor.registerResource(
    "metodologia",
    "cule://metodologia",
    { title: "Qué es CULE y cómo leer cada dato", mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: await leerMetodologia() }] }),
  );

  servidor.registerTool(
    "buscar_legislador",
    {
      title: "Buscar legislador",
      description: "Busca diputados o senadores por nombre (apellido, nombre o parte). Devuelve su id (para votos_de_legislador), último bloque y período en que votó.",
      inputSchema: z.object({ nombre: z.string().trim().min(2).max(100).describe("Apellido y/o nombre"), camara: camara.optional() }),
      annotations: SOLO_LECTURA,
    },
    async ({ nombre, camara: deCamara }) => {
      registrarUso("buscar_legislador");
      const { legisladores, hayMas } = await buscarLegisladores(deCamara ?? null, nombre);
      return responder({
        legisladores: legisladores.map((fila) => ({ ...fila, urlCule: `${URL_PUBLICA}${urlLegislador(fila.camara, fila.id, fila.nombre)}` })),
        nota: hayMas ? "Hay más coincidencias: precisá el nombre." : undefined,
      });
    },
  );

  servidor.registerTool(
    "votos_de_legislador",
    {
      title: "Cómo votó un legislador",
      description:
        "Bloques por los que pasó y su voto en cada votación nominal (afirmativo, negativo, abstención, ausente), sus mandatos (período, partido o alianza, presentismo), si coincidió con su bloque, qué votó la mayoría de los bloques más grandes (posturas: partido = empató, ausente = nadie presente) y el acta oficial. Filtrable por años y por palabras del título.",
      inputSchema: z.object({ camara, legislador_id: z.number().int().positive().describe("id de buscar_legislador"), anios, texto }),
      annotations: SOLO_LECTURA,
    },
    async ({ camara: deCamara, legislador_id: id, anios: pedidos, texto: buscado }) => {
      registrarUso("votos_de_legislador");
      const legislador = await buscarLegislador(deCamara, id);
      if (!legislador) return fallar(`No existe el legislador ${id} en ${deCamara}. Buscalo con buscar_legislador.`);
      const [tramos, { mandatos, fuentesMandatos }] = await Promise.all([tramosDeBloque(deCamara, id), mandatosDe(deCamara, id)]);
      const desde = tramos.length > 0 ? new Date(tramos[0].desde).getFullYear() : anioActualArgentina();
      const hasta = tramos.length > 0 ? new Date(tramos[tramos.length - 1].hasta).getFullYear() : anioActualArgentina();
      const aniosDeConsulta = pedidos ?? Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
      const { historial, fuentes } = await historialDeVotos(deCamara, aniosDeConsulta, id);
      const palabras = palabrasParaBuscar(buscado)?.map((palabra) => palabra.slice(1, -1)) ?? [];
      const sinTildes = (valor: string) => valor.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
      const votos = historial.filter((voto) => palabras.every((palabra) => sinTildes(voto.titulo).includes(palabra)));
      const cuenta = (valor: string) => votos.filter((voto) => voto.voto === valor).length;
      return responder({
        legislador: { ...legislador, camara: deCamara, urlCule: `${URL_PUBLICA}${urlLegislador(deCamara, id, legislador.nombre)}` },
        bloques: tramos,
        mandatos,
        totales: { votaciones: votos.length, afirmativo: cuenta("afirmativo"), negativo: cuenta("negativo"), abstencion: cuenta("abstencion"), ausente: cuenta("ausente") },
        votos: recortarFilas(votos),
        fuentes: [...fuentes, ...fuentesMandatos],
        nota:
          "El bloque es el que figura en el acta al momento de votar. Votos de la más nueva a la más vieja. Mandatos según la nómina oficial " +
          "(Diputados desde 2007): votaciones y ausencias de cada mandato cuentan desde que asumió hasta que dejó la banca.",
      });
    },
  );

  servidor.registerTool(
    "votaciones_por_presidencia",
    {
      title: "Votaciones y leyes por presidencia",
      description:
        "Cada mandato presidencial (según la nómina oficial) con las votaciones nominales de la cámara, cuántas se aprobaron, las leyes sancionadas por el Congreso en ese tiempo y las 5 votaciones más ajustadas (menor diferencia entre a favor y en contra: regla automática, no una selección).",
      inputSchema: z.object({ camara }),
      annotations: SOLO_LECTURA,
    },
    async ({ camara: deCamara }) => {
      registrarUso("votaciones_por_presidencia");
      return responder({
        ...(await lineaDeTiempo(deCamara)),
        nota:
          "Ubica las votaciones en el tiempo: no dice que las haya impulsado el Presidente. Antes de votacionesDesde y leyesDesde no hay datos cargados " +
          "(no son ceros). Las leyes las sanciona el Congreso, no la cámara sola.",
      });
    },
  );

  servidor.registerTool(
    "viajes_de_diputado",
    {
      title: "Viajes de un diputado pagados por la cámara",
      description:
        "Misiones oficiales al exterior (desde 2015: fechas, lugar, motivo, quién invita, viáticos) y pasajes dentro del país (desde 2018: mes, aéreo o terrestre, origen, destino, cantidad de tramos) de un diputado, según los datos abiertos de la HCDN. Solo Diputados publica estos datos.",
      inputSchema: z.object({ legislador_id: z.number().int().positive().describe("id de buscar_legislador (cámara diputados)") }),
      annotations: SOLO_LECTURA,
    },
    async ({ legislador_id: id }) => {
      registrarUso("viajes_de_diputado");
      const legislador = await buscarLegislador("diputados", id);
      if (!legislador) return fallar(`No existe el diputado ${id}. Buscalo con buscar_legislador.`);
      const { misiones, viajesNacionales, fuentesViajes } = await viajesDe("diputados", id);
      return responder({
        legislador: { ...legislador, camara: "diputados", urlCule: `${URL_PUBLICA}${urlLegislador("diputados", id, legislador.nombre)}` },
        misiones: recortarFilas(misiones),
        viajesNacionales: recortarFilas(viajesNacionales),
        fuentes: fuentesViajes,
        nota:
          "Lugares, motivos y viáticos van como los publica cada archivo de la HCDN (el formato cambia de un año a otro). " +
          "Los viajes nacionales son pasajes pagados por la cámara: la mayoría son idas y vueltas entre la Ciudad de Buenos Aires y " +
          "la provincia que representa, así que dependen de la distancia y no sirven para comparar diputados entre sí. " +
          "En 2018 y 2019 la fuente no informa el mes: desde y hasta son el semestre.",
      });
    },
  );

  servidor.registerTool(
    "buscar_votaciones",
    {
      title: "Buscar votaciones",
      description: "Votaciones nominales de una cámara, filtrables por años, palabras del título y resultado. Devuelve el número de acta para ver_votacion.",
      inputSchema: z.object({ camara, anios, texto, resultado: z.enum(["afirmativo", "negativo"]).optional() }),
      annotations: SOLO_LECTURA,
    },
    async ({ camara: deCamara, anios: pedidos, texto: buscado, resultado }) => {
      registrarUso("buscar_votaciones");
      const { total, votaciones } = await buscarVotaciones({ camara: deCamara, anios: pedidos ?? null, texto: buscado, resultado: resultado ?? null, limite: MAXIMO_FILAS });
      return responder({
        total,
        votaciones: votaciones.map((fila) => ({ ...fila, urlCule: `${URL_PUBLICA}${urlVotacion(deCamara, fila.actaId)}` })),
        nota: `Solo votaciones nominales, de la más nueva a la más vieja (hasta ${MAXIMO_FILAS}).`,
      });
    },
  );

  servidor.registerTool(
    "ver_votacion",
    {
      title: "Ver una votación",
      description: "Detalle de una votación nominal: resultado, cómo votó cada bloque y cada legislador, con el acta oficial.",
      inputSchema: z.object({ camara, acta_id: z.number().int().positive().describe("Número de acta de la cámara") }),
      annotations: SOLO_LECTURA,
    },
    async ({ camara: deCamara, acta_id: actaId }) => {
      registrarUso("ver_votacion");
      const acta = await buscarActa(deCamara, actaId);
      if (!acta) return fallar(`No existe el acta ${actaId} en ${deCamara}. Buscala con buscar_votaciones.`);
      return responder({ ...acta, urlCule: `${URL_PUBLICA}${urlVotacion(deCamara, actaId)}` });
    },
  );

  servidor.registerTool(
    "bloques",
    {
      title: "Bloques de una cámara",
      description: "Bloques que votaron en los años pedidos: integrantes, bancas promedio, ausencias y cohesión (votos que coincidieron con la mayoría del bloque).",
      inputSchema: z.object({ camara, anios }),
      annotations: SOLO_LECTURA,
    },
    async ({ camara: deCamara, anios: pedidos }) => {
      registrarUso("bloques");
      return responder({
        ...(await bloquesDeAnios(deCamara, pedidos ?? [anioActualArgentina()])),
        nota:
          "El bloque es el que figura en el acta al momento de votar. Cohesión de tres formas: alineados / emitidos (votos con la mayoría del bloque), unanimes / votacionesComparables (votaciones en que votó todo junto) y rice (índice de Rice: promedio de |afirmativos - negativos| / (afirmativos + negativos), de 0 a 1). Solo cuentan votaciones con 2 o más presentes del bloque.",
      });
    },
  );

  servidor.registerTool(
    "leyes_sancionadas",
    {
      title: "Leyes sancionadas",
      description: "Leyes sancionadas y publicadas en el Boletín Oficial, filtrables por año de sanción y palabras del título o resumen. Con cantidad de artículos y texto oficial.",
      inputSchema: z.object({ anios, texto }),
      annotations: SOLO_LECTURA,
    },
    async ({ anios: pedidos, texto: buscado }) => {
      registrarUso("leyes_sancionadas");
      const { rows } = await pool.query<{ numero: number; total: number }>(BUSCAR_LEYES, [pedidos ?? null, palabrasParaBuscar(buscado)]);
      return responder({
        total: rows[0]?.total ?? 0,
        leyes: rows.map(({ total: _total, ...ley }) => ({ ...ley, urlCule: `${URL_PUBLICA}${urlLey(ley.numero)}` })),
        nota: "Artículos del texto sancionado, sin el artículo final de forma ni los anexos. Fuente: InfoLEG (Ministerio de Justicia).",
      });
    },
  );

  servidor.registerTool(
    "ver_ley",
    {
      title: "Ver una ley",
      description: "Ficha de una ley por número: título, resumen, fechas de sanción y publicación, artículos y texto oficial.",
      inputSchema: z.object({ numero: z.number().int().positive().describe("Número de ley, por ejemplo 27430") }),
      annotations: SOLO_LECTURA,
    },
    async ({ numero }) => {
      registrarUso("ver_ley");
      const ley = await buscarLey(numero);
      if (!ley) return fallar(`La ley ${numero} no está entre las publicadas que tiene CULE.`);
      return responder({ ...ley, urlCule: `${URL_PUBLICA}${urlLey(numero)}` });
    },
  );

  servidor.registerTool(
    "gasto_congreso",
    {
      title: "Gasto del Congreso",
      description:
        "Gasto del Poder Legislativo por año (desde 2017), en pesos corrientes: Congreso (cámaras y servicios comunes) vigente y devengado, por cámara, por inciso y por servicio; organismos externos aparte. Incluye el factor para pasar a pesos constantes y el dólar oficial, el PBI y el gasto total del Estado de cada año.",
      inputSchema: z.object({ anios }),
      annotations: SOLO_LECTURA,
    },
    async ({ anios: pedidos }) => {
      registrarUso("gasto_congreso");
      return responder({ ...(await resumenGasto(pedidos ?? null)), urlCule: `${URL_PUBLICA}/` });
    },
  );

  servidor.registerTool(
    "resumen_anio",
    {
      title: "Resumen de un año",
      description: "Lo mismo que la portada de cule.ar para un año: gasto devengado del Congreso, leyes y artículos sancionados, y votaciones nominales y sesiones de cada cámara.",
      inputSchema: z.object({ anio: z.number().int().min(1983).max(2100) }),
      annotations: SOLO_LECTURA,
    },
    async ({ anio }) => {
      registrarUso("resumen_anio");
      const [gasto, leyes, diputados, senado] = await Promise.all([
        resumenGasto([anio]),
        resumenLeyes([anio]),
        resumenVotaciones("diputados", [anio]),
        resumenVotaciones("senado", [anio]),
      ]);
      const delAnio = gasto.anios[0];
      return responder({
        anio,
        enCurso: anio === anioActualArgentina(),
        gasto: delAnio ? { congresoDevengado: delAnio.congreso.devengado, porCamara: delAnio.porCamara, moneda: "pesos corrientes" } : null,
        leyes: leyes.anios[0] ?? null,
        votaciones: { diputados: diputados.anios[0] ?? null, senado: senado.anios[0] ?? null },
        fuentes: { gasto: gasto.fuentes, leyes: leyes.fuentes, votaciones: [...(diputados.anios[0]?.fuentes ?? []), ...(senado.anios[0]?.fuentes ?? [])] },
        nota: "Si muestran costo por ley, por artículo y por sesión, que sea juntos: uno solo cuenta una historia engañosa. El gasto existe desde 2017.",
        urlCule: `${URL_PUBLICA}/?anios=${anio}`,
      });
    },
  );

  return servidor;
}

// --- HTTP ---

const manejador = toNodeHandler(createMcpHandler(crearServidor, { responseMode: "json", legacy: "stateless", onerror: (error) => console.error("[mcp]", error) }));

// 60 pedidos por minuto por IP y 3.000 por hora en total; a lo sumo 4 a la vez, para no afectar al sitio.
const superaElLimite = crearLimite({ ventanaIpMs: 60_000, maximoPorIp: 60, ventanaTotalMs: 60 * 60_000, maximoTotal: 3000 });
const MAXIMO_A_LA_VEZ = 4;
let enCurso = 0;

const errorJsonRpc = (mensaje: string) => ({ jsonrpc: "2.0", error: { code: -32000, message: mensaje }, id: null });

const atender: RequestHandler = async (req, res) => {
  if (superaElLimite(req.ip ?? "")) {
    res.status(429).set("Retry-After", "60").json(errorJsonRpc("Demasiados pedidos: probá de nuevo en un minuto."));
    return;
  }
  if (enCurso >= MAXIMO_A_LA_VEZ) {
    res.status(503).set("Retry-After", "5").json(errorJsonRpc("Servidor ocupado: probá de nuevo en unos segundos."));
    return;
  }
  enCurso += 1;
  try {
    await manejador(req, res, req.body);
  } finally {
    enCurso -= 1;
  }
};

export const mcpRouter = Router();

mcpRouter.post("/mcp", express.json({ limit: "64kb" }), atender);
// GET y DELETE son operaciones de sesión de clientes MCP viejos (el SDK responde 405). Un navegador que abre /mcp va a cómo conectarlo.
mcpRouter.get("/mcp", (req, res, next) =>
  req.accepts("html") && !req.get("accept")?.includes("text/event-stream") ? res.redirect(302, "/datos#mcp") : atender(req, res, next),
);
mcpRouter.delete("/mcp", atender);
