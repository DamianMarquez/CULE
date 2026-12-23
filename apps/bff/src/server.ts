import express, { type ErrorRequestHandler } from "express";
import path from "node:path";
import { cacheDeLectura } from "./cache.js";
import { comisionesRouter } from "./comisiones.js";
import { contactoRouter } from "./contacto.js";
import { descargasRouter } from "./descargas.js";
import { FALTA_DATABASE_URL, pool } from "./db.js";
import { gastoRouter } from "./gasto.js";
import { leyesRouter } from "./leyes.js";
import { mcpRouter } from "./mcp.js";
import { servirPagina } from "./paginas.js";
import { poroteoRouter } from "./poroteo.js";
import { presidenciasRouter } from "./presidencias.js";
import { sitemapRouter } from "./sitemap.js";
import { votacionesRouter } from "./votaciones.js";

const app = express();
app.disable("x-powered-by");
// El hosting pone un proxy adelante: la IP real llega en X-Forwarded-For (se usa para limitar el spam del contacto).
app.set("trust proxy", 1);

app.get("/api/salud", async (_req, res) => {
  if (FALTA_DATABASE_URL) {
    res.status(500).json({ estado: "error", error: "Falta la variable de entorno DATABASE_URL" });
    return;
  }
  await pool.query("select 1");
  res.json({ estado: "ok" });
});

// Todo lo demás de /api solo lee: respuestas guardadas en memoria un rato (cache.ts).
app.use("/api", cacheDeLectura);
app.use("/api/votaciones", votacionesRouter);
app.use("/api/gasto", gastoRouter);
app.use("/api/leyes", leyesRouter);
app.use("/api/presidencias", presidenciasRouter);
app.use("/api/poroteo", poroteoRouter);
app.use("/api/comisiones", comisionesRouter);
app.use("/api/contacto", express.json({ limit: "20kb" }), contactoRouter);
// Descargas (/datos/*.csv|json) y su catálogo (/api/datos).
app.use(descargasRouter);
// Servidor MCP público de solo lectura (/mcp) para asistentes de IA.
app.use(mcpRouter);
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "No existe" });
});

// El front compilado (apps/web/dist): archivos con hash en el nombre. index.html no se sirve directo, lo arma paginas.ts.
const FRONT = path.resolve(__dirname, "../../web/dist");
// Los de /assets cambian de nombre en cada build: el navegador los guarda un año y no los vuelve a pedir (página más rápida).
app.use("/assets", express.static(path.join(FRONT, "assets"), { index: false, immutable: true, maxAge: "1y" }));
app.use(express.static(FRONT, { index: false }));

app.use(sitemapRouter);

// Cualquier otra ruta (/, /senado, /votacion/..., /legislador/..., /ley/..., /acerca...): HTML con el contenido de la página.
app.use(servirPagina);

const manejarError: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "Error interno" });
};
app.use(manejarError);

// En Plesk, Passenger intercepta listen() y asigna el puerto; PORT sirve para correrlo local.
const puerto = Number(process.env.PORT ?? 3000);
app.listen(puerto, () => console.log(`BFF de Cule.ar escuchando en el puerto ${puerto}`));
