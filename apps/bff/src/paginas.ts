// Páginas del sitio con el contenido principal ya escrito en el HTML. Los buscadores y las IA (que no ejecutan JavaScript)
// leen así cada votación, legislador y ley; después React monta encima y la reemplaza por la vista interactiva.
// Las rutas son las mismas que reconoce el front (apps/web/src/navegacion.ts). El contenido es igual para personas y robots.
import type { RequestHandler } from "express";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Fuente } from "./comun.js";
import { leerCatalogo, LICENCIA } from "./descargas.js";
import { buscarLey, ultimasLeyes, type Ley } from "./leyes.js";
import { URL_PUBLICA, urlLegislador, urlLey, urlTablero, urlVotacion } from "./urls.js";
import {
  buscarActa,
  buscarLegislador,
  CAMARAS,
  tramosDeBloque,
  ultimasVotaciones,
  ultimosVotos,
  URL_ACTA_OFICIAL,
  type Camara,
  type Voto,
} from "./votaciones.js";

const INDEX_HTML = path.resolve(__dirname, "../../web/dist/index.html");

type Pagina =
  | { estado: 200 | 404; titulo: string; descripcion: string; camino: string; cuerpo: string; datos?: DatoEstructurado[] }
  | { estado: 301; camino: string };

// --- Texto ---

const ZONA_ARGENTINA = "America/Argentina/Buenos_Aires";
const numero = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: ZONA_ARGENTINA });
const formatearFecha = (iso: string | Date) => fecha.format(new Date(iso));
// Días sin hora de la base: al mediodía, para que la zona horaria no los corra.
const fechaDeDia = (dia: string) => formatearFecha(`${dia}T12:00:00-03:00`);

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const e = (texto: string | number) => String(texto).replace(/[&<>"']/g, (caracter) => ESCAPES[caracter]);
const recortar = (texto: string, largo: number) => (texto.length > largo ? `${texto.slice(0, largo - 1).trimEnd()}…` : texto);

const TEXTOS: Record<Camara, { camara: string; laCamara: string; legislador: string; legisladores: string; cargo: string }> = {
  diputados: { camara: "Diputados", laCamara: "la Cámara de Diputados", legislador: "diputado", legisladores: "diputados", cargo: "Diputado/a nacional" },
  senado: { camara: "Senado", laCamara: "el Senado", legislador: "senador", legisladores: "senadores", cargo: "Senador/a nacional" },
};

const NOMBRE_VOTO: Record<Voto, string> = {
  afirmativo: "Afirmativo",
  negativo: "Negativo",
  abstencion: "Abstención",
  ausente: "Ausente",
  presidente: "Presidente",
  sin_votar: "No votó",
};

const RESULTADO = { afirmativo: "Aprobada", negativo: "Rechazada" } as const;
const resultadoDe = (resultado: "afirmativo" | "negativo" | null) => (resultado ? RESULTADO[resultado] : "Resultado sin dato");

const ACLARACION = "El Congreso también hace control, debate y otras tareas: no todo su trabajo son leyes y votaciones.";

const enlaceExterno = (url: string, texto: string) => `<a href="${e(url)}" rel="noreferrer">${e(texto)}</a>`;
const fuenteHtml = (fuente: Fuente) =>
  `<p class="nota">Fuente: ${enlaceExterno(fuente.url, `${fuente.nombre} (${fuente.organismo})`)}${fuente.esOficial ? "" : " · No oficial"}</p>`;


// --- Datos estructurados (schema.org, JSON-LD): qué es cada página, para Google y otros buscadores ---

type DatoEstructurado = Record<string, unknown>;

const ORGANIZACION: DatoEstructurado = {
  "@type": "Organization",
  "@id": `${URL_PUBLICA}/#cule`,
  name: "CULE",
  alternateName: "Control Unificado Legislativo y Económico",
  slogan: "Lo que votan. Lo que cuesta.",
  url: `${URL_PUBLICA}/`,
  logo: `${URL_PUBLICA}/compartir.png`,
};
const DE_CULE = { "@id": ORGANIZACION["@id"] };
const CONGRESO = { "@type": "Organization", name: "Congreso de la Nación Argentina" };
const CAMARA_ORG: Record<Camara, DatoEstructurado> = {
  diputados: { "@type": "Organization", name: "Honorable Cámara de Diputados de la Nación", url: "https://www.hcdn.gob.ar" },
  senado: { "@type": "Organization", name: "Honorable Senado de la Nación", url: "https://www.senado.gob.ar" },
};

// Los conjuntos de datos que muestra el tablero, con la fuente oficial de la que salen. Aparecen en Google Dataset Search.
// `archivos`: descargas de /datos con todo el conjunto en un solo archivo (CSV y JSON).
const conjunto = (nombre: string, descripcion: string, cobertura: string, fuentes: string[], archivos: string[] = []): DatoEstructurado => ({
  "@type": "Dataset",
  name: nombre,
  description: descripcion,
  url: `${URL_PUBLICA}/datos`,
  license: LICENCIA.url,
  distribution: archivos.flatMap((archivo) =>
    (["csv", "json"] as const).map((extension) => ({
      "@type": "DataDownload",
      encodingFormat: extension === "csv" ? "text/csv" : "application/json",
      contentUrl: `${URL_PUBLICA}/datos/${archivo}.${extension}`,
    })),
  ),
  inLanguage: "es-AR",
  spatialCoverage: "Argentina",
  temporalCoverage: cobertura,
  isBasedOn: fuentes,
  creator: DE_CULE,
  isAccessibleForFree: true,
});
const CONJUNTOS = [
  conjunto(
    "Votaciones nominales del Congreso de la Nación Argentina",
    "Cada votación nominal de la Cámara de Diputados y del Senado: resultado, votos afirmativos, negativos, abstenciones y ausencias, y cómo votó cada bloque y cada legislador, con el acta oficial.",
    "1993/..",
    ["https://votaciones.hcdn.gob.ar", "https://www.senado.gob.ar/votaciones/actas"],
  ),
  conjunto(
    "Leyes sancionadas por el Congreso de la Nación Argentina",
    "Leyes sancionadas y publicadas en el Boletín Oficial, con fechas de sanción y publicación y cantidad de artículos del texto original.",
    "2010/..",
    ["https://www.argentina.gob.ar/normativa"],
    ["leyes"],
  ),
  conjunto(
    "Gasto del Congreso de la Nación Argentina",
    "Crédito vigente y devengado del Poder Legislativo por año, por cámara, por inciso y por servicio, según la ejecución presupuestaria oficial.",
    "2017/..",
    ["https://www.presupuestoabierto.gob.ar/sici/"],
    ["gasto"],
  ),
];

const migas = (pasos: { nombre: string; camino: string }[]): DatoEstructurado => ({
  "@type": "BreadcrumbList",
  itemListElement: pasos.map((paso, i) => ({ "@type": "ListItem", position: i + 1, name: paso.nombre, item: `${URL_PUBLICA}${paso.camino}` })),
});
const migasDeCamara = (camara: Camara, ultimo: { nombre: string; camino: string }) =>
  migas([{ nombre: "Inicio", camino: "/" }, { nombre: TEXTOS[camara].camara, camino: urlTablero(camara) }, ultimo]);

// --- Páginas ---

async function tablero(camara: Camara): Promise<Pagina> {
  const textos = TEXTOS[camara];
  const [votaciones, leyes] = await Promise.all([ultimasVotaciones(camara, 20), ultimasLeyes(20)]);
  const otra: Camara = camara === "diputados" ? "senado" : "diputados";
  return {
    estado: 200,
    camino: urlTablero(camara),
    titulo:
      camara === "diputados"
        ? "CULE · Lo que votan. Lo que cuesta. Congreso de la Nación Argentina"
        : "Senado de la Nación: votaciones, bloques y senadores · CULE",
    descripcion:
      "Cuánto cuesta el Congreso Nacional y qué produce: gasto, leyes sancionadas y votaciones nominales de Diputados y Senado, con la fuente oficial de cada dato.",
    cuerpo: `
      <h1>CULE: Control Unificado Legislativo y Económico</h1>
      <p>Lo que votan. Lo que cuesta. Gasto del Congreso Nacional, leyes sancionadas y votaciones nominales de ${e(textos.laCamara)}, con la fuente oficial de cada dato.</p>
      <p>Ver también <a href="${urlTablero(otra)}">${e(TEXTOS[otra].camara)}</a> · <a href="/acerca">Acerca de CULE</a></p>
      <h2>Últimas votaciones en ${e(textos.laCamara)}</h2>
      <ul>${votaciones
        .map(
          (votacion) =>
            `<li><a href="${urlVotacion(camara, votacion.actaId)}">${e(votacion.titulo)}</a>: ${e(formatearFecha(votacion.fechaHora))}, ${e(resultadoDe(votacion.resultado))} (${numero.format(votacion.afirmativos)} a favor, ${numero.format(votacion.negativos)} en contra)</li>`,
        )
        .join("")}</ul>
      <h2>Últimas leyes sancionadas</h2>
      <ul>${leyes.map((ley) => `<li><a href="${urlLey(ley.numero)}">Ley ${numero.format(ley.numero)}: ${e(ley.titulo)}</a>, sancionada el ${e(fechaDeDia(ley.fechaSancion))}</li>`).join("")}</ul>
      <p class="nota">${e(ACLARACION)}</p>`,
    datos:
      camara === "diputados"
        ? [{ "@type": "WebSite", "@id": `${URL_PUBLICA}/#sitio`, name: "CULE", url: `${URL_PUBLICA}/`, inLanguage: "es-AR", publisher: DE_CULE }, ORGANIZACION, ...CONJUNTOS]
        : [migas([{ nombre: "Inicio", camino: "/" }, { nombre: textos.camara, camino: urlTablero(camara) }])],
  };
}

async function votacion(camara: Camara, actaId: number): Promise<Pagina | null> {
  const acta = await buscarActa(camara, actaId);
  if (!acta) return null;
  const textos = TEXTOS[camara];
  const { votacion: datos, bloques, votos } = acta;
  const cuando = formatearFecha(datos.fechaHora);
  const conteo = `${numero.format(datos.afirmativos)} a favor, ${numero.format(datos.negativos)} en contra, ${numero.format(datos.abstenciones)} abstenciones y ${numero.format(datos.ausentes)} ausentes`;
  return {
    estado: 200,
    camino: urlVotacion(camara, actaId),
    titulo: `${recortar(datos.titulo, 90)} · Votación en ${textos.camara}, ${cuando}`,
    descripcion: `${resultadoDe(datos.resultado)}: ${conteo}. Cómo votó cada bloque y cada ${textos.legislador}, con el acta oficial.`,
    cuerpo: `
      <h1>${e(datos.titulo)}</h1>
      <p>Votación nominal en ${e(textos.laCamara)}, ${e(cuando)}. Período ${datos.periodo}, reunión ${datos.reunion}${datos.tipoMayoria ? `. Mayoría: ${e(datos.tipoMayoria)}` : ""}.</p>
      <p><strong>${e(resultadoDe(datos.resultado))}</strong>: ${conteo}.</p>
      <h2>Cómo votó cada bloque</h2>
      <table>
        <thead><tr><th>Bloque</th><th>Afirmativo</th><th>Negativo</th><th>Abstención</th><th>Ausente</th></tr></thead>
        <tbody>${bloques
          .map((bloque) => `<tr><td>${e(bloque.nombre)}</td><td>${bloque.afirmativo}</td><td>${bloque.negativo}</td><td>${bloque.abstencion}</td><td>${bloque.ausente}</td></tr>`)
          .join("")}</tbody>
      </table>
      <h2>Cómo votó cada ${e(textos.legislador)}</h2>
      <table>
        <thead><tr><th>Nombre</th><th>Bloque</th><th>Provincia</th><th>Voto</th></tr></thead>
        <tbody>${votos
          .map(
            (voto) =>
              `<tr><td><a href="${urlLegislador(camara, voto.id, voto.nombre)}">${e(voto.nombre)}</a></td><td>${e(voto.bloque)}</td><td>${e(voto.distrito ?? "—")}</td><td>${NOMBRE_VOTO[voto.voto]}</td></tr>`,
          )
          .join("")}</tbody>
      </table>
      <p>${enlaceExterno(datos.urlActaOficial, `Acta oficial ${actaId}`)}</p>
      ${fuenteHtml(datos.fuente)}`,
    datos: [migasDeCamara(camara, { nombre: recortar(datos.titulo, 80), camino: urlVotacion(camara, actaId) })],
  };
}

async function legislador(camara: Camara, valor: string): Promise<Pagina | null> {
  const id = Number.parseInt(valor, 10);
  const persona = await buscarLegislador(camara, id);
  if (!persona) return null;
  const camino = urlLegislador(camara, id, persona.nombre);
  if (camino !== `/legislador/${camara}/${valor}`) return { estado: 301, camino };

  const textos = TEXTOS[camara];
  const [tramos, votos] = await Promise.all([tramosDeBloque(camara, id), ultimosVotos(camara, id, 50)]);
  const total = tramos.reduce((suma, tramo) => suma + tramo.votaciones, 0);
  const [desde, hasta] = [tramos.at(0)?.desde, tramos.at(-1)?.hasta].map((dia) => (dia ? new Date(dia).getFullYear() : null));
  const periodo = desde === null || hasta === null ? "" : desde === hasta ? `en ${desde}` : `entre ${desde} y ${hasta}`;
  return {
    estado: 200,
    camino,
    titulo: `${persona.nombre} · ${textos.cargo} · CULE`,
    descripcion: `Bloques por los que pasó y cómo votó en ${numero.format(total)} votaciones nominales de ${textos.laCamara}${periodo && ` ${periodo}`}, con el acta oficial de cada voto.`,
    cuerpo: `
      <h1>${e(persona.nombre)}</h1>
      <p>${e(textos.cargo)}. ${numero.format(total)} votaciones nominales registradas en ${e(textos.laCamara)}${periodo && ` ${periodo}`}.</p>
      <h2>Bloques por los que pasó</h2>
      <ol>${tramos
        .map(
          (tramo) =>
            `<li>${e(tramo.nombre)}: ${e(formatearFecha(tramo.desde))} a ${e(formatearFecha(tramo.hasta))}, ${numero.format(tramo.votaciones)} votaciones${tramo.distrito ? `, ${e(tramo.distrito)}` : ""}</li>`,
        )
        .join("")}</ol>
      <h2>Últimas votaciones</h2>
      <table>
        <thead><tr><th>Fecha</th><th>Votación</th><th>Su voto</th><th>Bloque</th><th>Acta</th></tr></thead>
        <tbody>${votos
          .map(
            (voto) =>
              `<tr><td>${e(formatearFecha(voto.fechaHora))}</td><td><a href="${urlVotacion(camara, voto.actaId)}">${e(voto.titulo)}</a></td><td>${NOMBRE_VOTO[voto.voto]}</td><td>${e(voto.bloque)}</td><td>${enlaceExterno(URL_ACTA_OFICIAL[camara](voto.actaId), "Acta oficial")}</td></tr>`,
          )
          .join("")}</tbody>
      </table>
      <p class="nota">El bloque es el que figura en el acta al momento de votar. Fuente: actas de votación de ${e(textos.laCamara)}.</p>`,
    datos: [
      {
        "@type": "Person",
        name: persona.nombre,
        jobTitle: textos.cargo,
        url: `${URL_PUBLICA}${camino}`,
        memberOf: [CAMARA_ORG[camara], ...(tramos.length > 0 ? [{ "@type": "Organization", name: tramos[tramos.length - 1].nombre }] : [])],
      },
      migasDeCamara(camara, { nombre: persona.nombre, camino }),
    ],
  };
}

async function ley(numeroLey: number): Promise<Pagina | null> {
  const datos: Ley | null = await buscarLey(numeroLey);
  if (!datos) return null;
  const articulos = datos.articulos === null ? "artículos sin dato" : `${numero.format(datos.articulos)} artículos`;
  return {
    estado: 200,
    camino: urlLey(numeroLey),
    titulo: `Ley ${numero.format(numeroLey)}: ${recortar(datos.titulo, 100)} · CULE`,
    descripcion: `${datos.resumen ? `${recortar(datos.resumen, 160)} ` : ""}Sancionada el ${fechaDeDia(datos.fechaSancion)}, ${articulos}. Texto original en el sitio oficial.`,
    cuerpo: `
      <h1>Ley ${numero.format(numeroLey)}: ${e(datos.titulo)}</h1>
      ${datos.resumen ? `<p>${e(datos.resumen)}</p>` : ""}
      <p>Sancionada el ${e(fechaDeDia(datos.fechaSancion))}. ${datos.fechaBoletin ? `Publicada en el Boletín Oficial el ${e(fechaDeDia(datos.fechaBoletin))}.` : "Sin fecha de publicación."} ${e(articulos)}, sin contar el artículo final de forma ni los anexos.</p>
      <p>${enlaceExterno(datos.urlTexto, "Texto original sancionado")}</p>
      ${fuenteHtml(datos.fuente)}`,
    datos: [
      {
        "@type": "Legislation",
        name: `Ley ${numeroLey}: ${datos.titulo}`,
        legislationIdentifier: `Ley ${numeroLey}`,
        legislationType: "Ley",
        legislationJurisdiction: "AR",
        legislationDate: datos.fechaSancion,
        ...(datos.fechaBoletin && { datePublished: datos.fechaBoletin }),
        ...(datos.resumen && { abstract: datos.resumen }),
        legislationPassedBy: CONGRESO,
        inLanguage: "es",
        url: `${URL_PUBLICA}${urlLey(numeroLey)}`,
        sameAs: datos.urlTexto,
      },
      migas([{ nombre: "Inicio", camino: "/" }, { nombre: `Ley ${numero.format(numeroLey)}`, camino: urlLey(numeroLey) }]),
    ],
  };
}

// Catálogo de descargas: un link por archivo, agrupados por cámara.
async function datos(): Promise<Pagina> {
  const conjuntos = await leerCatalogo();
  const enlaces = (nombre: string, texto: string) =>
    `${e(texto)} (<a href="/datos/${nombre}.csv" download>CSV</a> · <a href="/datos/${nombre}.json" download>JSON</a>)`;
  const archivosHtml = (archivos: (typeof conjuntos)[number]["archivos"]) =>
    [...new Set(archivos.map((archivo) => archivo.camara))]
      .map((camara) => {
        const deLaCamara = archivos.filter((archivo) => archivo.camara === camara);
        const titulo = camara ? `${TEXTOS[camara].camara}: ` : "";
        return `<li>${e(titulo)}${deLaCamara.map((archivo) => enlaces(archivo.nombre, archivo.anio ? String(archivo.anio) : "todo")).join(", ")}</li>`;
      })
      .join("");
  return {
    estado: 200,
    camino: "/datos",
    titulo: "Datos abiertos del Congreso: votaciones, leyes y gasto en CSV y JSON · CULE",
    descripcion:
      "Descargá las votaciones nominales, los votos de cada legislador, las leyes sancionadas y el gasto del Congreso Nacional en CSV y JSON, con licencia CC BY 4.0 y la fuente oficial de cada fila.",
    cuerpo: `
      <h1>Datos abiertos</h1>
      <p>Todo lo que muestra CULE, para descargar en CSV (se abre en Excel) o JSON. Licencia <a href="${LICENCIA.url}" rel="noreferrer license">${LICENCIA.nombre}</a>: usalos libremente citando a CULE y a la fuente oficial. ${e(LICENCIA.cita)}</p>
      <p>Se actualizan una vez por día. Cada fila trae la fuente original, que es la que vale.</p>
      ${conjuntos
        .map(
          (conjunto) => `
      <h2>${e(conjunto.titulo)}</h2>
      <p>${e(conjunto.descripcion)}</p>
      <ul>${archivosHtml(conjunto.archivos)}</ul>
      <details><summary>Columnas</summary><table><thead><tr><th>Columna</th><th>Qué es</th></tr></thead><tbody>${conjunto.columnas
        .map((columna) => `<tr><td><code>${e(columna.nombre)}</code></td><td>${e(columna.descripcion)}</td></tr>`)
        .join("")}</tbody></table></details>`,
        )
        .join("")}
      <h2 id="mcp">Para asistentes de IA (MCP)</h2>
      <p>Claude, ChatGPT y otros asistentes pueden consultar estos datos directamente, con la fuente oficial de cada uno, conectándose a <code>${URL_PUBLICA}/mcp</code> (servidor MCP público, de solo lectura y sin registro).</p>
      <ul>
        <li>Claude: Configuración › Conectores › Agregar conector personalizado, y pegá la dirección.</li>
        <li>ChatGPT: con el modo desarrollador activado, creá una aplicación con esa dirección.</li>
        <li>Claude Code: <code>claude mcp add --transport http cule ${URL_PUBLICA}/mcp</code></li>
      </ul>
      <p>Permite buscar legisladores y cómo votaron, votaciones, bloques, leyes y el gasto del Congreso. Hasta 60 consultas por minuto.</p>`,
    datos: [{ "@type": "DataCatalog", name: "Datos abiertos de CULE", url: `${URL_PUBLICA}/datos`, license: LICENCIA.url, publisher: DE_CULE, dataset: CONJUNTOS }],
  };
}

// Páginas fijas: el texto completo lo arma React; acá va lo esencial para los buscadores.
const FIJAS: Record<string, Omit<Extract<Pagina, { estado: 200 | 404 }>, "estado" | "camino">> = {
  acerca: {
    titulo: "Acerca de CULE · Control Unificado Legislativo y Económico",
    descripcion:
      "Plataforma ciudadana e independiente de transparencia legislativa. Principios: neutralidad, transparencia, claridad, contexto y trazabilidad.",
    cuerpo: `<h1>Acerca de CULE</h1><p>Control Unificado Legislativo y Económico. Lo que votan. Lo que cuesta.</p><p>CULE.AR es una plataforma ciudadana de transparencia legislativa que permite conocer, consultar y analizar la actividad del Congreso Nacional argentino y los recursos públicos que demanda su funcionamiento. Principios: neutralidad, transparencia, claridad, contexto y trazabilidad.</p>`,
  },
  proximamente: {
    titulo: "Próximamente · CULE",
    descripcion: "Medidas que se suman al tablero cuando haya datos de la fuente oficial: recorrido de proyectos, estado de las leyes, sueldos y mandatos.",
    cuerpo: `<h1>Próximamente</h1><p>Estas medidas se suman al tablero cuando tengamos los datos de la fuente oficial. No publicamos números estimados.</p>`,
  },
  contacto: {
    titulo: "Contacto · CULE",
    descripcion: "¿Viste un dato que no coincide con la fuente, conocés una fuente que nos falta o tenés una sugerencia? Contanos.",
    cuerpo: `<h1>Contacto</h1><p>¿Viste un dato que no coincide con la fuente, conocés una fuente que nos falta o tenés una sugerencia? Contanos.</p>`,
  },
  "aviso-legal": {
    titulo: "Aviso legal · CULE",
    descripcion: "CULE.AR es un proyecto independiente, sin vínculo con ningún partido político, que solo muestra información pública.",
    cuerpo: `<h1>Aviso legal</h1><p>CULE.AR es un proyecto independiente, sin vínculo con ningún partido político, que solo muestra información pública. Cada dato tiene el link a su fuente original, que es la que vale.</p>`,
  },
};

const NO_ENCONTRADA = (camino: string): Pagina => ({
  estado: 404,
  camino,
  titulo: "Página no encontrada · CULE",
  descripcion: "No encontramos esta página.",
  cuerpo: `<h1>No encontramos esta página</h1><p>Puede que el link esté mal copiado. <a href="/">Volver al tablero</a>.</p>`,
});

const esCamara = (valor: string | undefined): valor is Camara => CAMARAS.some((camara) => camara === valor);

// Mismas rutas que el front: lo que no reconoce es 404.
async function armarPagina(camino: string): Promise<Pagina> {
  const partes = camino.split("/").filter(Boolean);
  const [primera, segunda, tercera] = partes;
  let pagina: Pagina | null = null;
  if (partes.length === 0) pagina = await tablero("diputados");
  else if (partes.length === 1 && primera === "senado") pagina = await tablero("senado");
  else if (partes.length === 3 && primera === "votacion" && esCamara(segunda) && /^\d{1,9}$/.test(tercera)) pagina = await votacion(segunda, Number(tercera));
  else if (partes.length === 3 && primera === "legislador" && esCamara(segunda) && /^\d{1,9}(-[a-z0-9-]*)?$/.test(tercera)) pagina = await legislador(segunda, tercera);
  else if (partes.length === 2 && primera === "ley" && /^\d{1,6}$/.test(segunda)) pagina = await ley(Number(segunda));
  else if (partes.length === 1 && primera === "datos") pagina = await datos();
  else if (partes.length === 1 && Object.hasOwn(FIJAS, primera)) pagina = { estado: 200, camino: `/${primera}`, ...FIJAS[primera] };
  return pagina ?? NO_ENCONTRADA(camino);
}

// --- HTML ---

let plantilla: Promise<string> | null = null;
const leerPlantilla = () => (plantilla ??= readFile(INDEX_HTML, "utf8"));

function armarHtml(base: string, pagina: Extract<Pagina, { estado: 200 | 404 }>): string {
  const url = `${URL_PUBLICA}${pagina.camino}`;
  const cabecera = [
    `<title>${e(pagina.titulo)}</title>`,
    `<meta name="description" content="${e(pagina.descripcion)}" />`,
    pagina.estado === 200 ? `<link rel="canonical" href="${e(url)}" />` : `<meta name="robots" content="noindex" />`,
    `<meta property="og:site_name" content="CULE" />`,
    `<meta property="og:locale" content="es_AR" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${e(pagina.titulo)}" />`,
    `<meta property="og:description" content="${e(pagina.descripcion)}" />`,
    `<meta property="og:url" content="${e(url)}" />`,
    // Imagen para compartir (apps/web/public/compartir.png). Por ahora la misma para todas las páginas.
    `<meta property="og:image" content="${URL_PUBLICA}/compartir.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="CULE: Congreso Nacional. Lo que votan. Lo que cuesta." />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    // "<" escapado para que un texto de la base no pueda cerrar el <script>.
    ...(pagina.datos
      ? [`<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": pagina.datos }).replace(/</g, "\\u003c")}</script>`]
      : []),
  ].join("\n    ");
  return base
    .replace(/<title>[\s\S]*?<\/title>\s*/, "")
    .replace(/<meta name="description"[^>]*>\s*/, "")
    .replace("</head>", `  ${cabecera}\n  </head>`)
    .replace('<div id="raiz"></div>', `<div id="raiz"><main class="pagina">${pagina.cuerpo}</main></div>`);
}

// Los datos cambian una vez por día: cada página se arma a lo sumo una vez por hora, así los robots no cargan la base.
const UNA_HORA = 60 * 60 * 1000;
const MAXIMO_EN_CACHE = 2000;
const cache = new Map<string, { pagina: Pagina; vence: number }>();

async function paginaConCache(camino: string): Promise<Pagina> {
  const guardada = cache.get(camino);
  if (guardada && guardada.vence > Date.now()) return guardada.pagina;
  const pagina = await armarPagina(camino);
  cache.delete(camino);
  if (cache.size >= MAXIMO_EN_CACHE) cache.delete(cache.keys().next().value!);
  cache.set(camino, { pagina, vence: Date.now() + UNA_HORA });
  return pagina;
}

export const servirPagina: RequestHandler = async (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  let base: string;
  try {
    base = await leerPlantilla();
  } catch (error) {
    plantilla = null;
    return next(error);
  }

  try {
    const pagina = await paginaConCache(req.path);
    if (pagina.estado === 301) {
      const consulta = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
      res.redirect(301, `${pagina.camino}${consulta}`);
      return;
    }
    res.status(pagina.estado).set("Cache-Control", "public, max-age=300").type("html").send(armarHtml(base, pagina));
  } catch (error) {
    // Sin base (por ejemplo, Supabase pausado): la app igual carga y muestra su aviso. 503 para que los buscadores reintenten.
    console.error(error);
    res.status(503).set("Retry-After", "600").type("html").send(base);
  }
};
