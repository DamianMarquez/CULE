// Las respuestas de la API solo cambian cuando se cargan datos nuevos (a lo sumo una vez por día). Se guardan en memoria un
// rato: el mismo pedido de otro visitante no vuelve a consultar la base, y el navegador reusa la suya al volver a un año ya visto.
import type { RequestHandler } from "express";

const DURACION_MS = 15 * 60 * 1000;
const MAXIMO_EN_CACHE = 300;
const EN_NAVEGADOR = "public, max-age=300";

const guardadas = new Map<string, { cuerpo: string; vence: number }>();

export const cacheDeLectura: RequestHandler = (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  const clave = req.originalUrl;
  const guardada = guardadas.get(clave);
  if (guardada && guardada.vence > Date.now()) {
    res.set("Cache-Control", EN_NAVEGADOR).type("json").send(guardada.cuerpo);
    return;
  }

  // Solo se guardan las respuestas correctas: un error (o la base caída) se vuelve a intentar en el próximo pedido.
  const enviar = res.json.bind(res);
  res.json = (datos: unknown) => {
    if (res.statusCode !== 200) return enviar(datos);
    const cuerpo = JSON.stringify(datos);
    guardadas.delete(clave);
    if (guardadas.size >= MAXIMO_EN_CACHE) guardadas.delete(guardadas.keys().next().value!);
    guardadas.set(clave, { cuerpo, vence: Date.now() + DURACION_MS });
    return res.set("Cache-Control", EN_NAVEGADOR).type("json").send(cuerpo);
  };
  next();
};
