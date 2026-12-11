import { Router } from "express";
import { crearLimite } from "./comun.js";
import { poolContacto } from "./db.js";

const TIPOS = ["error_en_datos", "dato_nuevo", "sugerencia", "prensa", "otro"] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Límite contra el spam: 5 mensajes cada 10 minutos por IP y 100 por hora en total.
const superaElLimite = crearLimite({ ventanaIpMs: 10 * 60_000, maximoPorIp: 5, ventanaTotalMs: 60 * 60_000, maximoTotal: 100 });

// Texto opcional: recortado, null si viene vacío, undefined si no es texto o se pasa del largo.
function textoOpcional(valor: unknown, largoMaximo: number): string | null | undefined {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") return undefined;
  const limpio = valor.trim();
  if (limpio === "") return null;
  return limpio.length <= largoMaximo ? limpio : undefined;
}

export const contactoRouter = Router();

// POST /api/contacto { tipo, mensaje, nombre?, email?, pagina?, sitio? }. "sitio" es un campo trampa oculto: solo lo llenan los bots.
contactoRouter.post("/", async (req, res) => {
  const { tipo, mensaje, nombre, email, pagina, sitio } = req.body ?? {};
  if (typeof sitio === "string" && sitio !== "") {
    res.status(201).json({ ok: true });
    return;
  }

  const textoMensaje = typeof mensaje === "string" ? mensaje.trim() : "";
  const datos = {
    nombre: textoOpcional(nombre, 120),
    email: textoOpcional(email, 200),
    pagina: textoOpcional(pagina, 500),
  };
  if (!TIPOS.includes(tipo) || textoMensaje.length < 10 || textoMensaje.length > 5000) {
    res.status(400).json({ error: "Elegí un motivo y escribí un mensaje de entre 10 y 5000 caracteres." });
    return;
  }
  if (datos.nombre === undefined || datos.email === undefined || datos.pagina === undefined || (datos.email && !EMAIL.test(datos.email))) {
    res.status(400).json({ error: "Revisá el nombre y el email." });
    return;
  }
  if (superaElLimite(req.ip ?? "")) {
    res.status(429).json({ error: "Recibimos muchos mensajes seguidos. Probá de nuevo en un rato." });
    return;
  }

  await poolContacto.query("insert into contacto (tipo, mensaje, nombre, email, pagina) values ($1, $2, $3, $4, $5)", [
    tipo,
    textoMensaje,
    datos.nombre,
    datos.email,
    datos.pagina,
  ]);
  res.status(201).json({ ok: true });
});
