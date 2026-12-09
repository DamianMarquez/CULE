import express, { type ErrorRequestHandler } from "express";
import { pool } from "./db.js";
import { gastoRouter } from "./gasto.js";
import { leyesRouter } from "./leyes.js";
import { votacionesRouter } from "./votaciones.js";

const app = express();
app.disable("x-powered-by");

app.get("/api/salud", async (_req, res) => {
  await pool.query("select 1");
  res.json({ estado: "ok" });
});

app.use("/api/votaciones", votacionesRouter);
app.use("/api/gasto", gastoRouter);
app.use("/api/leyes", leyesRouter);

const manejarError: ErrorRequestHandler = (error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "Error interno" });
};
app.use(manejarError);

// En Plesk, Passenger intercepta listen() y asigna el puerto; PORT sirve para correrlo local.
const puerto = Number(process.env.PORT ?? 3000);
app.listen(puerto, () => console.log(`BFF de Cule.ar escuchando en el puerto ${puerto}`));
