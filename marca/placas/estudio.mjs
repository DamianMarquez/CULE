// Estudio local de posteos: editar, ver las placas por red y descargarlas para subirlas a mano.
// Corre solo en tu compu (127.0.0.1). Uso: npm run estudio  →  http://localhost:4321
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { AQUI, POSTEOS, REDES, SALIDA, SERIES, generar, leerPosteo, paginas, revisar, textosParaCopiar } from "./placas.mjs";

const PUERTO = Number(process.env.PUERTO ?? 4321);
const TIPOS = { ".html": "text/html; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".txt": "text/plain; charset=utf-8", ".json": "application/json" };
const NOMBRE_VALIDO = /^[\w-]+$/;

// Ruta dentro de una carpeta base, sin salirse de ella.
function dentroDe(base, ruta) {
  const completa = resolve(base, ruta);
  return completa.startsWith(base + sep) ? completa : null;
}

const leerCuerpo = async (req) => {
  const partes = [];
  for await (const parte of req) partes.push(parte);
  return Buffer.concat(partes);
};

function responder(res, estado, cuerpo, tipo = "application/json") {
  res.writeHead(estado, { "Content-Type": tipo, "Cache-Control": "no-store" });
  res.end(tipo === "application/json" ? JSON.stringify(cuerpo) : cuerpo);
}

function archivo(res, ruta) {
  if (!ruta || !existsSync(ruta)) return responder(res, 404, { error: "No existe" });
  responder(res, 200, readFileSync(ruta), TIPOS[extname(ruta).toLowerCase()] ?? "application/octet-stream");
}

function listarPosteos() {
  return readdirSync(POSTEOS)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const nombre = f.replace(/\.json$/, "");
      const { serie, fecha } = leerPosteo(nombre);
      return { nombre, serie, fecha };
    })
    .sort((a, b) => b.nombre.localeCompare(a.nombre));
}

const generados = (nombre) => {
  const carpeta = join(SALIDA, nombre);
  return existsSync(carpeta) ? readdirSync(carpeta).sort() : [];
};

async function atender(req, res) {
  const url = new URL(req.url, "http://localhost");
  const [, seccion, a, b] = url.pathname.split("/").map(decodeURIComponent);

  if (req.method === "GET" && url.pathname === "/") return archivo(res, join(AQUI, "estudio.html"));
  if (req.method === "GET" && seccion === "imagenes") return archivo(res, dentroDe(POSTEOS, decodeURIComponent(url.pathname.slice("/imagenes/".length))));
  if (req.method === "GET" && seccion === "salida" && NOMBRE_VALIDO.test(a)) return archivo(res, dentroDe(join(SALIDA, a), b ?? ""));
  if (seccion !== "api") return responder(res, 404, { error: "No existe" });

  if (req.method === "GET" && a === "inicio") return responder(res, 200, { posteos: listarPosteos(), series: SERIES, redes: REDES });

  if (a === "posteos" && NOMBRE_VALIDO.test(b ?? "")) {
    if (req.method === "GET") return responder(res, 200, { posteo: leerPosteo(b), generados: generados(b) });
    if (req.method === "PUT") {
      const posteo = JSON.parse(await leerCuerpo(req));
      writeFileSync(join(POSTEOS, `${b}.json`), JSON.stringify(posteo, null, 2) + "\n");
      return responder(res, 200, { posteos: listarPosteos() });
    }
  }

  if (req.method === "POST" && a === "vista") {
    const { posteo, red } = JSON.parse(await leerCuerpo(req));
    if (!REDES[red]) return responder(res, 400, { error: "Red desconocida" });
    return responder(res, 200, {
      paginas: paginas(posteo, red, (ruta) => `/imagenes/${ruta}`),
      errores: revisar(posteo),
      textos: textosParaCopiar(posteo),
    });
  }

  if (req.method === "POST" && a === "generar" && NOMBRE_VALIDO.test(b ?? "")) {
    try {
      await generar(b);
      return responder(res, 200, { generados: generados(b) });
    } catch (error) {
      return responder(res, 400, { error: error.message });
    }
  }

  if (req.method === "POST" && a === "imagenes") {
    const nombre = (url.searchParams.get("nombre") ?? "").toLowerCase().replace(/[^\w.-]/g, "-");
    if (![".png", ".jpg", ".jpeg"].includes(extname(nombre))) return responder(res, 400, { error: "Solo PNG o JPG" });
    mkdirSync(join(POSTEOS, "imagenes"), { recursive: true });
    writeFileSync(join(POSTEOS, "imagenes", nombre), await leerCuerpo(req));
    return responder(res, 200, { ruta: `imagenes/${nombre}` });
  }

  if (req.method === "POST" && a === "abrir" && NOMBRE_VALIDO.test(b ?? "")) {
    const comando = { darwin: "open", win32: "explorer" }[process.platform] ?? "xdg-open";
    execFile(comando, [join(SALIDA, b)]);
    return responder(res, 200, {});
  }

  responder(res, 404, { error: "No existe" });
}

createServer((req, res) => atender(req, res).catch((error) => responder(res, 500, { error: error.message })))
  .listen(PUERTO, "127.0.0.1", () => console.log(`Estudio de posteos en http://localhost:${PUERTO}`));
