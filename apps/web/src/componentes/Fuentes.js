import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { formatearFecha } from "../formato";
// Siempre a la vista, debajo del dato. Las fuentes no oficiales se marcan para que nadie las tome como palabra final.
export function Fuentes({ fuentes }) {
    // Dos datasets pueden compartir la página del portal: se distinguen por nombre.
    const unicas = [...new Map(fuentes.map((fuente) => [`${fuente.url}|${fuente.nombre}`, fuente])).values()];
    if (unicas.length === 0)
        return null;
    return (_jsxs("footer", { className: "fuentes", children: [_jsxs("span", { className: "fuentes__titulo", children: [unicas.length > 1 ? "Fuentes originales" : "Fuente original", " (revis\u00E1 el dato ah\u00ED):"] }), _jsx("ul", { children: unicas.map((fuente) => (_jsxs("li", { children: [_jsxs("a", { href: fuente.url, target: "_blank", rel: "noreferrer", children: [fuente.nombre, " \u2197"] }), " ", "\u00B7 ", fuente.organismo, " \u00B7 descargado el ", formatearFecha(fuente.descargadoEn), !fuente.esOficial && (_jsx("span", { className: "etiqueta etiqueta--aviso", title: "Fuente no oficial: puede estar incompleta. La validamos contra la fuente oficial.", children: "No oficial" }))] }, `${fuente.url}|${fuente.nombre}`))) })] }));
}
