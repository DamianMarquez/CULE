// Genera las placas de un posteo de Cule.ar para Instagram, TikTok y X a partir de un JSON.
//
//   node generar.mjs posteos/2026-12-18-codigo-civil.json            (todas las redes)
//   node generar.mjs posteos/2026-12-18-codigo-civil.json ig,x       (solo algunas)
//   node generar.mjs logo                                            (exporta los PNG del logo desde los SVG)
//
// Salida: salida/<nombre del json>/<red>-NN.png y textos.txt con el texto de cada red.
// El formato del JSON y las reglas están en marca/README.md.
import { chromium } from "playwright";
import { mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const LOGO = join(AQUI, "..", "logo");

const REDES = {
  ig: { ancho: 1080, alto: 1350, nombre: "Instagram (4:5)" },
  tiktok: { ancho: 1080, alto: 1920, nombre: "TikTok (9:16)" },
  x: { ancho: 1600, alto: 900, nombre: "X (16:9)" },
};

// Palabras que valoran en vez de medir (reglas de neutralidad, marca/README.md).
const PROHIBIDAS = [
  "escandal", "vergonz", "vergüenza", "históric", "increíble", "indignante", "insólit", "brutal",
  "polémic", "se borraron", "liquidó", "aplastó", "humill", "traición", "traidor", "casta", "curro",
  "robo", "afanan", "atropell", "a las apuradas",
].map((p) => ({ palabra: p, patron: new RegExp(`(?<!\\p{L})${p}`, "iu") }));

const LEMA = "Lo que votan. Lo que cuesta.";

function revisar(posteo) {
  const errores = [];
  for (const campo of ["serie", "fuente", "link", "fecha", "placas"]) {
    if (!posteo[campo] || (Array.isArray(posteo[campo]) && posteo[campo].length === 0)) errores.push(`Falta "${campo}".`);
  }
  if (posteo.link && !posteo.link.startsWith("cule.ar")) errores.push('"link" tiene que ser una página de cule.ar.');
  const todo = JSON.stringify([posteo.placas, posteo.textos]);
  for (const { palabra, patron } of PROHIBIDAS) if (patron.test(todo)) errores.push(`Palabra valorativa: "${palabra}".`);
  return errores;
}

const escapar = (s = "") => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const fechaLarga = (iso) => iso.split("-").reverse().join("/");

function placaHtml(placa, carpeta) {
  const partes = [];
  if (placa.cifra) partes.push(`<div class="cifra">${escapar(placa.cifra)}</div>`);
  if (placa.titulo) partes.push(`<div class="titulo">${escapar(placa.titulo)}</div>`);
  if (placa.imagen) partes.push(`<img class="imagen" src="${pathToFileURL(resolve(carpeta, placa.imagen))}">`);
  if (placa.texto) partes.push(`<div class="texto">${escapar(placa.texto)}</div>`);
  return partes.join("");
}

function paginaHtml(posteo, red, indice, total, cuerpo, tema) {
  const marca = readFileSync(join(LOGO, `cule-marca-${tema}.svg`), "utf8");
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="${pathToFileURL(join(AQUI, "plantilla.css"))}">
</head><body class="${tema} ${red}" style="width:${REDES[red].ancho}px;height:${REDES[red].alto}px">
<header><span>${escapar(posteo.serie)}</span><span>${indice}/${total}</span></header>
<main>${cuerpo}</main>
<footer><span class="fuente">Fuente: ${escapar(posteo.fuente)} · ${fechaLarga(posteo.fecha)}</span><span class="marca">${marca}</span></footer>
</body></html>`;
}

function cierreHtml(posteo, tema) {
  const logo = readFileSync(join(LOGO, `cule-logo-${tema}.svg`), "utf8");
  return `<div class="cierre"><div class="logo">${logo}</div><div class="lema">${LEMA}</div>
<div class="texto">Datos, gráficos y fuentes en <b>${escapar(posteo.link)}</b></div>
<div class="aclaracion">El Congreso también controla al Ejecutivo y debate: no todo su trabajo son leyes.</div></div>`;
}

async function capturar(navegador, html, archivo, { ancho, alto }) {
  const temporal = archivo.replace(/\.png$/, ".html");
  writeFileSync(temporal, html);
  const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto } });
  await pagina.goto(pathToFileURL(temporal).href, { waitUntil: "networkidle" });
  await pagina.evaluate(() => document.fonts.ready);
  await pagina.screenshot({ path: archivo });
  await pagina.close();
  unlinkSync(temporal);
}

async function generarPosteo(rutaJson, redes) {
  const posteo = JSON.parse(readFileSync(rutaJson, "utf8"));
  const errores = revisar(posteo);
  if (errores.length) {
    console.error(`No se generó ${rutaJson}:\n- ${errores.join("\n- ")}`);
    process.exit(1);
  }
  const tema = posteo.tema === "oscuro" ? "oscuro" : "claro";
  const carpeta = dirname(resolve(rutaJson));
  const salida = join(AQUI, "salida", basename(rutaJson, ".json"));
  mkdirSync(salida, { recursive: true });

  const cuerpos = [...posteo.placas.map((p) => placaHtml(p, carpeta)), cierreHtml(posteo, tema)];
  const navegador = await chromium.launch();
  for (const red of redes) {
    for (const [i, cuerpo] of cuerpos.entries()) {
      const archivo = join(salida, `${red}-${String(i + 1).padStart(2, "0")}.png`);
      await capturar(navegador, paginaHtml(posteo, red, i + 1, cuerpos.length, cuerpo, tema), archivo, REDES[red]);
    }
  }
  await navegador.close();

  const textos = Object.entries(posteo.textos ?? {})
    .map(([red, texto]) => `## ${red}\n${texto}\n\nFuente: ${posteo.fuente} · ${posteo.link}`)
    .join("\n\n");
  writeFileSync(join(salida, "textos.txt"), textos + "\n");
  console.log(`Listo: ${salida}`);
}

async function exportarLogo() {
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
  console.log(`PNG del logo actualizados en ${LOGO}`);
}

const [argumento, redes = Object.keys(REDES).join(",")] = process.argv.slice(2);
if (!argumento) {
  console.error("Uso: node generar.mjs posteos/<archivo>.json [ig,tiktok,x]  |  node generar.mjs logo");
  process.exit(1);
}
if (argumento === "logo") await exportarLogo();
else await generarPosteo(argumento, redes.split(",").filter((r) => REDES[r]));
