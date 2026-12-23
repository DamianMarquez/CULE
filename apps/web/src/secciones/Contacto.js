import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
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
// Formulario que guarda el mensaje en la base (POST /api/contacto). Nombre y email son opcionales.
export function Contacto() {
    const [estado, setEstado] = useState({ tipo: "editando" });
    const [largo, setLargo] = useState(0);
    async function enviar(evento) {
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
        }
        catch {
            setEstado({ tipo: "error", mensaje: "No pudimos conectarnos. Revisá tu conexión y probá de nuevo." });
        }
    }
    if (estado.tipo === "enviado") {
        return (_jsxs("section", { className: "pagina pagina--texto", "aria-labelledby": "contacto-titulo", children: [_jsx("h1", { id: "contacto-titulo", children: "\u00A1Gracias!" }), _jsx("p", { className: "pagina__bajada", role: "status", children: "Recibimos tu mensaje. Si nos dejaste un email y hace falta, te respondemos ah\u00ED." }), _jsxs("p", { children: [_jsx("a", { href: rutaDe("tablero"), children: "Volver al tablero" }), " \u00B7", " ", _jsx("button", { type: "button", className: "atajo", onClick: () => setEstado({ tipo: "editando" }), children: "Mandar otro mensaje" })] })] }));
    }
    return (_jsxs("section", { className: "pagina pagina--texto", "aria-labelledby": "contacto-titulo", children: [_jsx("h1", { id: "contacto-titulo", children: "Contacto" }), _jsx("p", { className: "pagina__bajada", children: "\u00BFViste un dato que no coincide con la fuente, conoc\u00E9s una fuente que nos falta o ten\u00E9s una sugerencia? Contanos. Leemos todos los mensajes." }), _jsxs("form", { className: "formulario", onSubmit: enviar, children: [_jsxs("label", { children: ["Motivo", _jsxs("select", { name: "tipo", required: true, defaultValue: "", children: [_jsx("option", { value: "", disabled: true, children: "Eleg\u00ED una opci\u00F3n" }), MOTIVOS.map((motivo) => (_jsx("option", { value: motivo.valor, children: motivo.nombre }, motivo.valor)))] })] }), _jsxs("label", { children: ["Mensaje", _jsx("textarea", { name: "mensaje", required: true, minLength: MINIMO, maxLength: MAXIMO, rows: 7, placeholder: "Si es sobre un dato, decinos cu\u00E1l, de qu\u00E9 a\u00F1o y d\u00F3nde lo viste en la fuente.", onChange: (evento) => setLargo(evento.target.value.length) }), _jsxs("span", { className: "nota", children: [largo, " de ", MAXIMO, " caracteres"] })] }), _jsxs("div", { className: "formulario__fila", children: [_jsxs("label", { children: [_jsxs("span", { children: ["Nombre ", _jsx("span", { className: "nota", children: "(opcional)" })] }), _jsx("input", { name: "nombre", maxLength: 120, autoComplete: "name" })] }), _jsxs("label", { children: [_jsxs("span", { children: ["Email ", _jsx("span", { className: "nota", children: "(opcional, para responderte)" })] }), _jsx("input", { name: "email", type: "email", maxLength: 200, autoComplete: "email" })] })] }), _jsxs("label", { className: "formulario__trampa", "aria-hidden": "true", children: ["Sitio web", _jsx("input", { name: "sitio", tabIndex: -1, autoComplete: "off" })] }), estado.tipo === "error" && _jsx("p", { className: "aviso aviso--error", role: "alert", children: estado.mensaje }), _jsx("div", { children: _jsx("button", { type: "submit", className: "boton", disabled: estado.tipo === "enviando", children: estado.tipo === "enviando" ? "Enviando…" : "Enviar" }) }), _jsxs("p", { className: "nota", children: ["Guardamos solo lo que escrib\u00EDs ac\u00E1, para leerlo y responderte. No lo publicamos. M\u00E1s en el", " ", _jsx("a", { href: rutaDe("aviso-legal"), children: "aviso legal" }), "."] })] })] }));
}
