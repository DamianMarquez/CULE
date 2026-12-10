import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePedido } from "../api";
import { EJE_X, EJE_Y, TOOLTIP } from "../componentes/estiloGraficos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { formatearNumero, formatearPorcentaje, normalizar } from "../formato";
// Dos formas de medir: faltar a una votación no es lo mismo que faltar a la sesión entera.
const MEDIDAS = {
    votaciones: {
        nombre: "Votaciones",
        proporcion: (legislador) => legislador.ausencias / legislador.votaciones,
        base: (legislador) => legislador.votaciones,
        // Con pocas votaciones o sesiones el porcentaje no dice mucho (alguien que asumió en diciembre): quedan fuera del gráfico.
        minimo: 20,
        unidad: "votaciones",
    },
    sesiones: {
        nombre: "Sesiones",
        proporcion: (legislador) => legislador.sesionesAusente / legislador.sesiones,
        base: (legislador) => legislador.sesiones,
        minimo: 5,
        unidad: "sesiones",
    },
};
const TRAMOS = Array.from({ length: 10 }, (_, i) => `${i * 10}–${i * 10 + 10}%`);
const mediana = (valores) => {
    const orden = [...valores].sort((a, b) => a - b);
    const medio = Math.floor(orden.length / 2);
    return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};
const sumar = (legisladores, clave) => legisladores.reduce((total, legislador) => total + legislador[clave], 0);
export function Presentismo({ anios }) {
    const [busqueda, setBusqueda] = useState("");
    const [idMedida, setIdMedida] = useState("votaciones");
    const medida = MEDIDAS[idMedida];
    const pedido = usePedido(`/api/votaciones/presentismo?anios=${anios.join(",")}`);
    const datos = pedido.estado === "listo" ? pedido.datos : null;
    const legisladores = (datos?.legisladores ?? [])
        .map((legislador) => ({ ...legislador, proporcion: medida.proporcion(legislador) }))
        .sort((a, b) => b.proporcion - a.proporcion);
    const comparables = legisladores.filter((legislador) => medida.base(legislador) >= medida.minimo);
    const distribucion = TRAMOS.map((tramo, i) => ({
        tramo,
        legisladores: comparables.filter((legislador) => Math.min(Math.floor(legislador.proporcion * 10), 9) === i).length,
    }));
    const filtro = normalizar(busqueda.trim());
    const visibles = filtro ? legisladores.filter((legislador) => normalizar(legislador.nombre).includes(filtro)) : legisladores;
    return (_jsxs(Seccion, { id: "presentismo", titulo: "Ausencias en votaciones y sesiones", bajada: "Faltar a una votación no es lo mismo que faltar a la sesión. Ausente a la sesión: no votó en ninguna de sus votaciones. " +
            "A medias: votó en algunas y en otras no, por ejemplo porque llegó tarde o se fue antes. " +
            "Ausente es lo que registra el acta, que no siempre distingue licencias ni misiones oficiales: revisá el caso en la fuente antes de sacar conclusiones.", fuentes: datos?.fuentes, children: [pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando ausencias\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer las ausencias. Prob\u00E1 de nuevo en un rato." }), datos && (_jsx("div", { className: "filtros", children: _jsxs("label", { children: ["Medir por", " ", _jsx("select", { value: idMedida, onChange: (evento) => setIdMedida(evento.target.value), children: Object.entries(MEDIDAS).map(([id, opcion]) => (_jsx("option", { value: id, children: opcion.nombre }, id))) })] }) })), datos && comparables.length > 0 && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "numeros", children: [_jsx(NumeroGrande, { etiqueta: `Ausencia mediana a ${medida.unidad}`, valor: Math.round(mediana(comparables.map((legislador) => legislador.proporcion)) * 100), sufijo: "%", detalle: "La mitad de los diputados est\u00E1 por debajo" }), _jsx(NumeroGrande, { etiqueta: "Diputados con m\u00E1s del 30% de ausencias", valor: comparables.filter((legislador) => legislador.proporcion > 0.3).length, detalle: `De ${formatearNumero(comparables.length)} con al menos ${medida.minimo} ${medida.unidad}` }), _jsx(NumeroGrande, { etiqueta: "Sesiones a medias", valor: Math.round((sumar(comparables, "sesionesParcial") / sumar(comparables, "sesiones")) * 100), sufijo: "%", detalle: "De las veces que un diputado estuvo en una sesi\u00F3n, cu\u00E1ntas vot\u00F3 solo una parte" })] }), _jsxs("figure", { className: "grafico", children: [_jsx("figcaption", { className: "grafico__encabezado", children: _jsxs("h3", { children: ["Cu\u00E1ntos diputados hay en cada tramo de ausencias a ", medida.unidad] }) }), _jsx(ResponsiveContainer, { width: "100%", height: 240, children: _jsxs(BarChart, { data: distribucion, margin: { top: 8, right: 8, bottom: 0, left: 0 }, children: [_jsx(CartesianGrid, { vertical: false, stroke: "var(--grilla)" }), _jsx(XAxis, { dataKey: "tramo", ...EJE_X, interval: 0, fontSize: 11 }), _jsx(YAxis, { ...EJE_Y, allowDecimals: false }), _jsx(Tooltip, { ...TOOLTIP, formatter: (valor) => [formatearNumero(Number(valor)), "Diputados"] }), _jsx(Bar, { dataKey: "legisladores", name: "Diputados", fill: "var(--serie-1)", radius: [4, 4, 0, 0], maxBarSize: 48 })] }) })] })] })), datos && (_jsxs(_Fragment, { children: [_jsx("div", { className: "filtros", children: _jsxs("label", { className: "filtros__busqueda", children: ["Buscar diputado", " ", _jsx("input", { type: "search", value: busqueda, onChange: (evento) => setBusqueda(evento.target.value), placeholder: "ej. apellido" })] }) }), _jsxs("p", { className: "nota", children: ["Ordenado de m\u00E1s a menos ausencias a ", medida.unidad, ". Solo cuentan las sesiones con votaci\u00F3n nominal: una sesi\u00F3n que se cae por falta de qu\u00F3rum no tiene acta y no aparece. Los nombres todav\u00EDa no est\u00E1n unificados entre fuentes (hasta 2019 los publica Diputados y desde 2020 ArgentinaDatos), as\u00ED que alguien puede aparecer dos veces."] }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Diputado" }), _jsx("th", { className: "tabla__numero", children: "Votaciones" }), _jsx("th", { className: "tabla__numero", children: "% ausente" }), _jsx("th", { className: "tabla__numero", children: "Sesiones" }), _jsx("th", { className: "tabla__numero", children: "Ausente a la sesi\u00F3n" }), _jsx("th", { className: "tabla__numero", children: "A medias" })] }) }), _jsx("tbody", { children: visibles.map((legislador) => (_jsxs("tr", { children: [_jsx("td", { children: legislador.nombre }), _jsx("td", { className: "tabla__numero", children: formatearNumero(legislador.votaciones) }), _jsx("td", { className: "tabla__numero", children: formatearPorcentaje(legislador.ausencias, legislador.votaciones) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(legislador.sesiones) }), _jsxs("td", { className: "tabla__numero", children: [formatearNumero(legislador.sesionesAusente), " (", formatearPorcentaje(legislador.sesionesAusente, legislador.sesiones), ")"] }), _jsx("td", { className: "tabla__numero", children: formatearNumero(legislador.sesionesParcial) })] }, legislador.nombre))) })] }) })] }))] }));
}
