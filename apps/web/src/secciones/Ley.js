import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef } from "react";
import { usePedido } from "../api";
import { Fuentes } from "../componentes/Fuentes";
import { fechaDeDia, formatearNumero } from "../formato";
import { cambiarLink } from "../navegacion";
const cerrar = () => cambiarLink({ ley: null });
// Ficha de una ley, en una ventana sobre el tablero. Queda en el link (/ley/27702), así se puede compartir y buscar.
export function Ley({ numero }) {
    const ventana = useRef(null);
    const pedido = usePedido(`/api/leyes/${numero}`);
    useEffect(() => {
        ventana.current?.showModal();
    }, []);
    const ley = pedido.estado === "listo" ? pedido.datos : null;
    return (_jsxs("dialog", { ref: ventana, className: "ventana", "aria-labelledby": "ley-titulo", onClose: cerrar, children: [_jsxs("header", { className: "ventana__encabezado", children: [_jsxs("h2", { id: "ley-titulo", children: ["Ley ", formatearNumero(numero), ley && `: ${ley.titulo}`] }), _jsx("button", { type: "button", className: "atajo", onClick: () => ventana.current?.close(), "aria-label": "Cerrar", children: "\u2715" })] }), pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando la ley\u2026" }), pedido.estado === "error" && _jsxs("p", { className: "aviso aviso--error", children: ["No encontramos la ley ", formatearNumero(numero), " entre las publicadas."] }), ley && (_jsxs(_Fragment, { children: [ley.resumen && _jsx("p", { children: ley.resumen }), _jsxs("p", { className: "nota", children: ["Sancionada el ", fechaDeDia(ley.fechaSancion), " \u00B7", " ", ley.fechaBoletin ? `Publicada en el Boletín Oficial el ${fechaDeDia(ley.fechaBoletin)}` : "Sin fecha de publicación", " \u00B7", " ", ley.articulos === null ? "Artículos sin dato" : `${formatearNumero(ley.articulos)} artículos`, ley.terminaEnComuniquese === false && " (contados por la numeración: revisalo en el texto oficial)"] }), _jsx("p", { children: _jsx("a", { href: ley.urlTexto, target: "_blank", rel: "noreferrer", children: "Texto original sancionado \u2197" }) }), _jsx(Fuentes, { fuentes: [ley.fuente] })] }))] }));
}
