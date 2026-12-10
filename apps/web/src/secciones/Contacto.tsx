import { useState, type FormEvent } from "react";
import { leerVistaAnterior, rutaDe } from "../navegacion";

const MOTIVOS = [
  { valor: "error_en_datos", nombre: "Encontré un dato que no coincide con la fuente" },
  { valor: "dato_nuevo", nombre: "Tengo una fuente o un dato para sumar" },
  { valor: "sugerencia", nombre: "Sugerencia sobre el sitio" },
  { valor: "prensa", nombre: "Prensa" },
  { valor: "otro", nombre: "Otro" },
];
const MINIMO = 10;
const MAXIMO = 5000;

type Estado = { tipo: "editando" } | { tipo: "enviando" } | { tipo: "enviado" } | { tipo: "error"; mensaje: string };

// Formulario que guarda el mensaje en la base (POST /api/contacto). Nombre y email son opcionales.
export function Contacto() {
  const [estado, setEstado] = useState<Estado>({ tipo: "editando" });
  const [largo, setLargo] = useState(0);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = Object.fromEntries(new FormData(formulario));
    setEstado({ tipo: "enviando" });
    try {
      const respuesta = await fetch("/api/contacto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...datos, pagina: leerVistaAnterior() }),
      });
      if (!respuesta.ok) {
        const { error } = await respuesta.json().catch(() => ({ error: null }));
        setEstado({ tipo: "error", mensaje: error ?? "No pudimos guardar el mensaje. Probá de nuevo en un rato." });
        return;
      }
      formulario.reset();
      setLargo(0);
      setEstado({ tipo: "enviado" });
    } catch {
      setEstado({ tipo: "error", mensaje: "No pudimos conectarnos. Revisá tu conexión y probá de nuevo." });
    }
  }

  if (estado.tipo === "enviado") {
    return (
      <section className="pagina pagina--texto" aria-labelledby="contacto-titulo">
        <h1 id="contacto-titulo">¡Gracias!</h1>
        <p className="pagina__bajada" role="status">
          Recibimos tu mensaje. Si nos dejaste un email y hace falta, te respondemos ahí.
        </p>
        <p>
          <a href={rutaDe("tablero")}>Volver al tablero</a> ·{" "}
          <button type="button" className="atajo" onClick={() => setEstado({ tipo: "editando" })}>Mandar otro mensaje</button>
        </p>
      </section>
    );
  }

  return (
    <section className="pagina pagina--texto" aria-labelledby="contacto-titulo">
      <h1 id="contacto-titulo">Contacto</h1>
      <p className="pagina__bajada">
        ¿Viste un dato que no coincide con la fuente, conocés una fuente que nos falta o tenés una sugerencia? Contanos.
        Leemos todos los mensajes.
      </p>

      <form className="formulario" onSubmit={enviar}>
        <label>
          Motivo
          <select name="tipo" required defaultValue="">
            <option value="" disabled>Elegí una opción</option>
            {MOTIVOS.map((motivo) => (
              <option key={motivo.valor} value={motivo.valor}>{motivo.nombre}</option>
            ))}
          </select>
        </label>

        <label>
          Mensaje
          <textarea
            name="mensaje"
            required
            minLength={MINIMO}
            maxLength={MAXIMO}
            rows={7}
            placeholder="Si es sobre un dato, decinos cuál, de qué año y dónde lo viste en la fuente."
            onChange={(evento) => setLargo(evento.target.value.length)}
          />
          <span className="nota">{largo} de {MAXIMO} caracteres</span>
        </label>

        <div className="formulario__fila">
          <label>
            <span>Nombre <span className="nota">(opcional)</span></span>
            <input name="nombre" maxLength={120} autoComplete="name" />
          </label>
          <label>
            <span>Email <span className="nota">(opcional, para responderte)</span></span>
            <input name="email" type="email" maxLength={200} autoComplete="email" />
          </label>
        </div>

        {/* Campo trampa: invisible para las personas, los bots lo llenan y el BFF descarta el mensaje. */}
        <label className="formulario__trampa" aria-hidden="true">
          Sitio web
          <input name="sitio" tabIndex={-1} autoComplete="off" />
        </label>

        {estado.tipo === "error" && <p className="aviso aviso--error" role="alert">{estado.mensaje}</p>}

        <div>
          <button type="submit" className="boton" disabled={estado.tipo === "enviando"}>
            {estado.tipo === "enviando" ? "Enviando…" : "Enviar"}
          </button>
        </div>
        <p className="nota">
          Guardamos solo lo que escribís acá, para leerlo y responderte. No lo publicamos. Más en el{" "}
          <a href={rutaDe("aviso-legal")}>aviso legal</a>.
        </p>
      </form>
    </section>
  );
}
