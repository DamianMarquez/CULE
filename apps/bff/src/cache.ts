// Respuestas de /api pregeneradas: cada una se consulta a la base una vez por versión de datos (pregenerado.ts) y después se
// lee del disco. El navegador además guarda la suya un rato, así volver a un año ya visto no pide nada.
import type { RequestHandler } from "express";
import { guardarPregenerado, leerPregenerado, nombreDe, rutaPregenerada, versionDeDatos } from "./pregenerado.js";

const EN_NAVEGADOR = "public, max-age=300";

export const cacheDeLectura: RequestHandler = async (req, res, next) => {
  // Las búsquedas por texto no se guardan: cada una es distinta (llenarían el disco) y son consultas chicas.
  if ((req.method !== "GET" && req.method !== "HEAD") || req.query.texto !== undefined) return next();
  const ruta = rutaPregenerada(await versionDeDatos(), `api/${nombreDe(req.originalUrl)}.json`);
  const guardada = await leerPregenerado(ruta);
  if (guardada !== null) {
    res.set("Cache-Control", EN_NAVEGADOR).type("json").send(guardada);
    return;
  }

  // Solo se guardan las respuestas correctas: un error (o la base caída) se vuelve a intentar en el próximo pedido.
  const enviar = res.json.bind(res);
  res.json = (datos: unknown) => {
    if (res.statusCode !== 200) return enviar(datos);
    const cuerpo = JSON.stringify(datos);
    void guardarPregenerado(ruta, cuerpo);
    return res.set("Cache-Control", EN_NAVEGADOR).type("json").send(cuerpo);
  };
  next();
};
