import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { irASeccion, rutaDe, rutaDeTema } from "../navegacion";
// Íconos propios, de trazo, que toman el color del texto.
const icono = (trazos) => (_jsx("svg", { className: "pilar__icono", viewBox: "0 0 24 24", "aria-hidden": "true", children: trazos }));
const PILARES = [
    {
        numero: "01",
        pregunta: "¿Qué votan?",
        icono: icono(_jsx("path", { d: "M4 11h16v9H4zM8 11V4h8v7M10.5 7.5h3M4 14h16" })),
        destino: { ruta: rutaDeTema("votaciones", "diputados") },
        irA: "Ver votaciones",
        hay: [
            "Votaciones nominales de Diputados (desde 1993) y del Senado (desde 2005)",
            "Votos afirmativos, negativos, abstenciones y ausencias",
            "Cómo votó cada bloque y cada legislador",
            "Ausencias en votaciones y sesiones",
        ],
        falta: [],
    },
    {
        numero: "02",
        pregunta: "¿Qué leyes aprueban?",
        icono: icono(_jsx("path", { d: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7" })),
        destino: { ruta: rutaDeTema("leyes", "diputados") },
        irA: "Ver leyes",
        hay: ["Leyes sancionadas por año", "Cantidad de artículos de cada ley, con el link a su texto oficial"],
        falta: ["Recorrido de cada proyecto", "Estado de cada ley: promulgada o vetada", "Artículos que modifican otras leyes"],
    },
    {
        numero: "03",
        pregunta: "¿Cuánto cuesta?",
        icono: icono(_jsxs(_Fragment, { children: [_jsx("circle", { cx: "12", cy: "12", r: "9" }), _jsx("path", { d: "M12 6v12M15 9.3c-.6-.8-1.6-1.3-3-1.3-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.4-.5-3-1.3" })] })),
        destino: { ruta: rutaDeTema("costo", "diputados") },
        irA: "Ver gasto",
        hay: [
            "Gasto del Congreso por año, desde 2017",
            "Evolución ajustada por inflación, en dólares y frente al gasto del Estado y al PBI",
            "Costo por ley, por artículo y por sesión",
        ],
        falta: ["Sueldos y dietas de cada legislador"],
    },
    {
        numero: "04",
        pregunta: "¿Quiénes nos representan?",
        icono: icono(_jsxs(_Fragment, { children: [_jsx("circle", { cx: "9", cy: "8", r: "3" }), _jsx("path", { d: "M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" }), _jsx("circle", { cx: "17", cy: "9", r: "2.5" }), _jsx("path", { d: "M16.5 14.1c2.6.4 4.5 2.8 4.5 5.9" })] })),
        destino: { seccion: "legisladores" },
        irA: "Buscar un legislador",
        hay: [
            "Ficha de cada diputado y senador, con su historial de votaciones",
            "Sus mandatos y el presentismo de cada uno",
            "Viajes de cada diputado pagados por la cámara",
            "Bloques por los que pasó cada uno",
            "Cohesión y presentismo de cada bloque",
        ],
        falta: [],
    },
];
function IrA({ destino, texto }) {
    if ("ruta" in destino) {
        return (_jsxs("a", { className: "pilar__ir", href: destino.ruta, children: [texto, " \u2192"] }));
    }
    return (_jsxs("button", { type: "button", className: "pilar__ir", onClick: () => irASeccion(destino.seccion), children: [texto, " \u2192"] }));
}
// Arriba de todo: qué es CULE, para qué sirve y qué se puede consultar hoy.
export function Presentacion() {
    return (_jsxs("section", { className: "presentacion", "aria-labelledby": "presentacion-titulo", children: [_jsxs("p", { className: "presentacion__nombre", children: [_jsx("strong", { children: "CULE.AR" }), " \u00B7 Control Unificado Legislativo y Econ\u00F3mico"] }), _jsx("h1", { id: "presentacion-titulo", children: "Lo que votan. Lo que cuesta." }), _jsx("p", { className: "presentacion__bajada", children: "Plataforma ciudadana de transparencia legislativa. CULE.AR te permite conocer qu\u00E9 hacen los diputados y senadores, c\u00F3mo votan las leyes y cu\u00E1nto cuesta mantener el Congreso argentino." }), _jsxs("p", { className: "presentacion__cierre", children: ["La informaci\u00F3n es p\u00FAblica. Entenderla tambi\u00E9n deber\u00EDa serlo.", " ", _jsx("a", { href: rutaDe("acerca"), children: "C\u00F3mo trabajamos" })] }), _jsx("div", { className: "pilares", children: PILARES.map((pilar) => (_jsxs("article", { className: "pilar", "aria-labelledby": `pilar-${pilar.numero}`, children: [_jsxs("header", { className: "pilar__encabezado", children: [pilar.icono, _jsx("span", { className: "pilar__numero", children: pilar.numero })] }), _jsx("h2", { id: `pilar-${pilar.numero}`, children: pilar.pregunta }), _jsxs("ul", { className: "pilar__lista", children: [pilar.hay.map((item) => (_jsx("li", { children: item }, item))), pilar.falta.map((item) => (_jsxs("li", { className: "pilar__falta", children: [item, " ", _jsx("a", { className: "etiqueta", href: rutaDe("proximamente"), children: "Pr\u00F3ximamente" })] }, item)))] }), _jsx(IrA, { destino: pilar.destino, texto: pilar.irA })] }, pilar.numero))) })] }));
}
