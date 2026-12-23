import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatearNumero } from "../formato";
import { AccionesGrafico } from "./AccionesGrafico";
import { ComoLeer } from "./ComoLeer";
import { DescargarDatos } from "./DescargarDatos";
import { EJE_X, EJE_Y, TOOLTIP } from "./estiloGraficos";
const marcarEnCurso = (fila) => `${fila.anio}${fila.enCurso ? "*" : ""}`;
// Evolución por año en barras (apiladas si hay más de una serie), con vista de tabla para quien quiera los números exactos.
export function GraficoPorAnio({ titulo, filas, series, onElegirAnio, formato = formatearNumero, formatoEje = formato, detalle, comoLeer, }) {
    const [verTabla, setVerTabla] = useState(false);
    const lienzo = useRef(null);
    const datos = filas.map((fila) => ({ ...fila, etiqueta: marcarEnCurso(fila) }));
    const hayEnCurso = filas.some((fila) => fila.enCurso);
    const planilla = () => ({
        columnas: ["Año", ...series.map((serie) => serie.nombre), "Año en curso"],
        filas: filas.map((fila) => [fila.anio, ...series.map((serie) => Number(fila[serie.clave])), fila.enCurso ? "Sí" : "No"]),
    });
    return (_jsxs("figure", { className: "grafico", children: [_jsxs("figcaption", { className: "grafico__encabezado", children: [_jsx("h3", { children: titulo }), _jsxs("span", { className: "grafico__acciones", children: [!verTabla && (_jsx(AccionesGrafico, { lienzo: lienzo, titulo: titulo, detalle: [detalle, hayEnCurso && "* Año en curso: todavía no cerró"].filter(Boolean).join(" · "), leyenda: series.length > 1 ? series.map(({ nombre, color }) => ({ nombre, color })) : [] })), _jsx(DescargarDatos, { titulo: titulo, detalle: detalle, datos: planilla }), _jsx("button", { type: "button", className: "atajo", onClick: () => setVerTabla(!verTabla), children: verTabla ? "Ver gráfico" : "Ver tabla" })] })] }), verTabla ? (_jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "A\u00F1o" }), series.map((serie) => (_jsx("th", { children: serie.nombre }, serie.clave)))] }) }), _jsx("tbody", { children: datos.map((fila) => (_jsxs("tr", { children: [_jsx("td", { children: fila.etiqueta }), series.map((serie) => (_jsx("td", { className: "tabla__numero", children: formato(Number(fila[serie.clave])) }, serie.clave)))] }, fila.anio))) })] })) : (_jsx("div", { ref: lienzo, children: _jsx(ResponsiveContainer, { width: "100%", height: 280, children: _jsxs(BarChart, { data: datos, margin: { top: 8, right: 8, bottom: 0, left: 0 }, children: [_jsx(CartesianGrid, { vertical: false, stroke: "var(--grilla)" }), _jsx(XAxis, { dataKey: "etiqueta", ...EJE_X }), _jsx(YAxis, { ...EJE_Y, tickFormatter: formatoEje, width: formatoEje === formatearNumero ? 40 : 80 }), _jsx(Tooltip, { ...TOOLTIP, formatter: (valor) => formato(Number(valor)) }), series.length > 1 && _jsx(Legend, { iconType: "square", wrapperStyle: { fontSize: 13 }, formatter: (nombre) => _jsx("span", { className: "leyenda-grafico", children: nombre }) }), series.map((serie, i) => (_jsx(Bar, { dataKey: String(serie.clave), name: serie.nombre, stackId: "anio", fill: serie.color, stroke: "var(--superficie)", strokeWidth: 1, radius: i === series.length - 1 ? [4, 4, 0, 0] : 0, maxBarSize: 48, cursor: onElegirAnio ? "pointer" : undefined, onClick: onElegirAnio ? (dato) => onElegirAnio(dato.payload.anio) : undefined }, serie.clave)))] }) }) })), onElegirAnio && !verTabla && _jsx("p", { className: "nota", children: "Toc\u00E1 una barra para ver el desglose de ese a\u00F1o." }), hayEnCurso && _jsx("p", { className: "nota", children: "* A\u00F1o en curso: todav\u00EDa no cerr\u00F3, los n\u00FAmeros van a crecer." }), _jsx(ComoLeer, { children: comoLeer })] }));
}
