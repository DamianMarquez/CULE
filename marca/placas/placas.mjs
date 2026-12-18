// Armado de placas de Cule.ar: lo usan el generador por línea de comandos (generar.mjs) y el estudio local (estudio.mjs).
import { chromium } from "playwright";
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const AQUI = dirname(fileURLToPath(import.meta.url));
export const POSTEOS = join(AQUI, "posteos");
export const SALIDA = join(AQUI, "salida");
const LOGO = join(AQUI, "..", "logo");

export const REDES = {
  ig: { ancho: 1080, alto: 1350, nombre: "Instagram" },
  tiktok: { ancho: 1080, alto: 1920, nombre: "TikTok" },
  x: { ancho: 1600, alto: 900, nombre: "X" },
};

export const SERIES = ["Cómo se votó", "Ley en números", "Cuánto cuesta", "Tu provincia", "Cómo leer", "¿Sabías que?"];

// Palabras que valoran en vez de medir (reglas de neutralidad, marca/README.md).
const PROHIBIDAS = [
  "escandal", "vergonz", "vergüenza", "históric", "increíble", "indignante", "insólit", "brutal",
  "polémic", "se borraron", "liquidó", "aplastó", "humill", "traición", "traidor", "casta", "curro",
  "robo", "afanan", "atropell", "a las apuradas",
].map((p) => ({ palabra: p, patron: new RegExp(`(?<!\\p{L})${p}`, "iu") }));

const LEMA = "Lo que votan. Lo que cuesta.";
const CSS = readFileSync(join(AQUI, "plantilla.css"), "utf8");

export function revisar(posteo) {
  const errores = [];
  for (const campo of ["serie", "fuente", "link", "fecha", "placas"]) {
    if (!posteo[campo] || (Array.isArray(posteo[campo]) && posteo[campo].length === 0)) errores.push(`Falta "${campo}".`);
  }
  if (posteo.link && !posteo.link.startsWith("cule.ar")) errores.push('"link" tiene que ser una página de cule.ar.');
  const todo = JSON.stringify([posteo.placas, posteo.textos]);
  for (const { palabra, patron } of PROHIBIDAS) if (patron.test(todo)) errores.push(`Palabra valorativa: "${palabra}".`);
  return errores;
}

const escapar = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fechaCorta = (iso = "") => iso.split("-").reverse().join("/");
const tema = (posteo) => (posteo.tema === "oscuro" ? "oscuro" : "claro");
const logo = (archivo, posteo) => readFileSync(join(LOGO, `cule-${archivo}-${tema(posteo)}.svg`), "utf8");

function cuerpoPlaca(placa, urlImagen) {
  return [
    placa.cifra && `<div class="cifra">${escapar(placa.cifra)}</div>`,
    placa.titulo && `<div class="titulo">${escapar(placa.titulo)}</div>`,
    placa.imagen && `<img class="imagen" src="${urlImagen(placa.imagen)}">`,
    placa.texto && `<div class="texto">${escapar(placa.texto)}</div>`,
  ].filter(Boolean).join("");
}

function cuerpoCierre(posteo) {
  return `<div class="cierre"><div class="logo">${logo("logo", posteo)}</div><div class="lema">${LEMA}</div>
<div class="texto">Datos, gráficos y fuentes en <b>${escapar(posteo.link)}</b></div>
<div class="aclaracion">El Congreso también controla al Ejecutivo y debate: no todo su trabajo son leyes.</div></div>`;
}

// Una página HTML por placa (la de cierre incluida) para la red pedida.
// urlImagen convierte la ruta de una imagen del JSON (relativa a posteos/) en una URL que el navegador pueda cargar.
export function paginas(posteo, red, urlImagen) {
  const cuerpos = [...(posteo.placas ?? []).map((p) => cuerpoPlaca(p, urlImagen)), cuerpoCierre(posteo)];
  const { ancho, alto } = REDES[red];
  return cuerpos.map((cuerpo, i) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head>
<body class="${tema(posteo)} ${red}" style="width:${ancho}px;height:${alto}px">
<header><span>${escapar(posteo.serie)}</span><span>${i + 1}/${cuerpos.length}</span></header>
<main>${cuerpo}</main>
<footer><span class="fuente">Fuente: ${escapar(posteo.fuente)} · ${fechaCorta(posteo.fecha)}</span><span class="marca">${logo("marca", posteo)}</span></footer>
</body></html>`);
}

export const leerPosteo = (nombre) => JSON.parse(readFileSync(join(POSTEOS, `${nombre}.json`), "utf8"));

// Genera salida/<nombre>/<red>-NN.png y textos.txt. Devuelve los nombres de los archivos generados.
export async function generar(nombre, redes = Object.keys(REDES)) {
  const posteo = leerPosteo(nombre);
  const errores = revisar(posteo);
  if (errores.length) throw new Error(errores.join("\n"));
  const salida = join(SALIDA, nombre);
  mkdirSync(salida, { recursive: true });
  const urlImagen = (ruta) => pathToFileURL(resolve(POSTEOS, ruta)).href;
  const archivos = [];
  const navegador = await chromium.launch();
  for (const red of redes) {
    const { ancho, alto } = REDES[red];
    for (const [i, html] of paginas(posteo, red, urlImagen).entries()) {
      const archivo = `${red}-${String(i + 1).padStart(2, "0")}.png`;
      const temporal = join(salida, `${archivo}.html`);
      writeFileSync(temporal, html);
      const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto } });
      await pagina.goto(pathToFileURL(temporal).href, { waitUntil: "networkidle" });
      await pagina.evaluate(() => document.fonts.ready);
      await pagina.screenshot({ path: join(salida, archivo) });
      await pagina.close();
      unlinkSync(temporal);
      archivos.push(archivo);
    }
  }
  await navegador.close();
  writeFileSync(join(salida, "textos.txt"), textosParaCopiar(posteo) + "\n");
  return [...archivos, "textos.txt"];
}

export function textosParaCopiar(posteo) {
  return Object.entries(posteo.textos ?? {})
    .map(([red, texto]) => `## ${red}\n${texto}\n\nFuente: ${posteo.fuente} · ${posteo.link}`)
    .join("\n\n");
}

export async function exportarLogo() {
  const navegador = await chromium.launch();
  for (const svg of readdirSync(LOGO).filter((f) => f.endsWith(".svg"))) {
    const contenido = readFileSync(join(LOGO, svg), "utf8");
    const [, ancho, alto] = contenido.match(/width="(\d+)" height="(\d+)"/).map(Number);
    const escala = svg.includes("avatar") ? 1 : 3;
    const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: escala });
    await pagina.setContent(`<body style="margin:0">${contenido}</body>`);
    await pagina.screenshot({ path: join(LOGO, svg.replace(".svg", ".png")), omitBackground: true });
    await pagina.close();
  }
  await navegador.close();
  return LOGO;
}
