import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { usePedido } from "../api";
import { CAMARAS } from "../camaras";
import { formatearFecha, formatearNumero } from "../formato";
import { legisladorEnLink, urlConCambios } from "../navegacion";
import { useDemorado } from "./useDemorado";
const MINIMO_LETRAS = 2;
const VOTACIONES_A_MOSTRAR = 8;
const RESULTADO = { afirmativo: "Aprobada", negativo: "Rechazada" };
const anioDe = (dia) => Number(dia.slice(0, 4));
const rango = (desde, hasta) => Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i).join(",");
// Atajo de teclado: Ctrl+K (⌘K en Mac) o "/" fuera de un campo de texto.
const ATAJO = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";
const esCampoDeTexto = (elemento) => elemento instanceof HTMLElement && (elemento.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(elemento.tagName));
// Buscador de todo el sitio, siempre a mano en la barra: diputados y senadores de todos los años, y votaciones por título.
// Cada resultado es un link real a su página (ficha del legislador con sus años, o la votación).
export function Buscador() {
    const [texto, setTexto] = useState("");
    const [abierto, setAbierto] = useState(false);
    const caja = useRef(null);
    const campo = useRef(null);
    const buscado = useDemorado(texto.trim());
    const consulta = buscado.length >= MINIMO_LETRAS ? encodeURIComponent(buscado) : null;
    const legisladores = usePedido(consulta && `/api/votaciones/legisladores/buscar?texto=${consulta}`);
    const votaciones = usePedido(consulta && `/api/votaciones/buscar?texto=${consulta}&limite=${VOTACIONES_A_MOSTRAR}`);
    useEffect(() => {
        const atajo = (evento) => {
            const conModificador = (evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === "k";
            if (conModificador || (evento.key === "/" && !esCampoDeTexto(evento.target))) {
                evento.preventDefault();
                campo.current?.focus();
            }
        };
        const clicAfuera = (evento) => {
            if (!caja.current?.contains(evento.target))
                setAbierto(false);
        };
        document.addEventListener("keydown", atajo);
        document.addEventListener("mousedown", clicAfuera);
        return () => {
            document.removeEventListener("keydown", atajo);
            document.removeEventListener("mousedown", clicAfuera);
        };
    }, []);
    // Flechas para moverse entre los resultados; Escape cierra.
    const moverse = (evento) => {
        if (evento.key === "Escape") {
            setAbierto(false);
            campo.current?.focus();
            return;
        }
        if (evento.key !== "ArrowDown" && evento.key !== "ArrowUp")
            return;
        const enlaces = [...(caja.current?.querySelectorAll(".buscador__resultados a") ?? [])];
        if (enlaces.length === 0)
            return;
        evento.preventDefault();
        const actual = enlaces.indexOf(document.activeElement);
        const siguiente = evento.key === "ArrowDown" ? actual + 1 : actual - 1;
        if (siguiente < 0)
            campo.current?.focus();
        else
            enlaces[Math.min(siguiente, enlaces.length - 1)].focus();
    };
    const elegir = () => {
        setAbierto(false);
        setTexto("");
    };
    const listos = legisladores.estado === "listo" && votaciones.estado === "listo";
    const sinResultados = listos && legisladores.datos.legisladores.length === 0 && votaciones.datos.votaciones.length === 0;
    return (_jsxs("div", { className: "buscador", ref: caja, onKeyDown: moverse, children: [_jsxs("label", { className: "buscador__campo", children: [_jsx("span", { className: "visualmente-oculto", children: "Buscar un legislador o una votaci\u00F3n" }), _jsx("input", { ref: campo, type: "search", value: texto, placeholder: "Buscar legislador o votaci\u00F3n", onChange: (evento) => {
                            setTexto(evento.target.value);
                            setAbierto(true);
                        }, onFocus: () => setAbierto(true), "aria-controls": "buscador-resultados", "aria-expanded": abierto && consulta !== null }), _jsx("kbd", { "aria-hidden": "true", children: ATAJO })] }), abierto && consulta !== null && (_jsxs("div", { className: "buscador__resultados", id: "buscador-resultados", "aria-live": "polite", children: [(legisladores.estado === "cargando" || votaciones.estado === "cargando") && _jsx("p", { className: "nota", children: "Buscando\u2026" }), (legisladores.estado === "error" || votaciones.estado === "error") && _jsx("p", { className: "aviso aviso--error", children: "No pudimos buscar. Prob\u00E1 de nuevo en un rato." }), sinResultados && _jsxs("p", { className: "nota", children: ["No encontramos legisladores ni votaciones con \u201C", buscado, "\u201D."] }), legisladores.estado === "listo" && legisladores.datos.legisladores.length > 0 && (_jsxs("section", { children: [_jsx("h3", { children: "Diputados y senadores" }), _jsx("ul", { children: legisladores.datos.legisladores.map((legislador) => (_jsx("li", { children: _jsxs("a", { href: urlConCambios({
                                            camara: legislador.camara,
                                            legislador: legisladorEnLink(legislador.id, legislador.nombre),
                                            anios: rango(anioDe(legislador.primeraVotacion), anioDe(legislador.ultimaVotacion)),
                                            acta: null,
                                            ley: null,
                                            bloque: null,
                                            tema: null,
                                        }), onClick: elegir, children: [_jsx("strong", { children: legislador.nombre }), _jsxs("span", { className: "nota", children: [CAMARAS[legislador.camara].nombre, " \u00B7 ", legislador.ultimoBloque, legislador.distrito && ` · ${legislador.distrito}`, " \u00B7 vot\u00F3 de ", anioDe(legislador.primeraVotacion), " a", " ", anioDe(legislador.ultimaVotacion)] })] }) }, `${legislador.camara}-${legislador.id}`))) }), legisladores.datos.hayMas && _jsx("p", { className: "nota", children: "Hay m\u00E1s coincidencias: escrib\u00ED tambi\u00E9n el nombre." })] })), votaciones.estado === "listo" && votaciones.datos.votaciones.length > 0 && (_jsxs("section", { children: [_jsx("h3", { children: "Votaciones" }), _jsx("ul", { children: votaciones.datos.votaciones.map((votacion) => (_jsx("li", { children: _jsxs("a", { href: urlConCambios({ camara: votacion.camara, acta: String(votacion.actaId), legislador: null, ley: null, bloque: null }), onClick: elegir, children: [_jsx("strong", { children: votacion.titulo }), _jsxs("span", { className: "nota", children: [CAMARAS[votacion.camara].nombre, " \u00B7 ", formatearFecha(votacion.fechaHora), votacion.resultado && ` · ${RESULTADO[votacion.resultado]}`] })] }) }, `${votacion.camara}-${votacion.actaId}`))) }), votaciones.datos.total > votaciones.datos.votaciones.length && (_jsxs("p", { className: "nota", children: ["Mostramos las ", VOTACIONES_A_MOSTRAR, " m\u00E1s nuevas de ", formatearNumero(votaciones.datos.total), ". Para ver todas, us\u00E1 \u201CTodos los a\u00F1os\u201D en el detalle de votaciones del tablero."] }))] }))] }))] }));
}
