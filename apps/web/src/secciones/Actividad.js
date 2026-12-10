import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { usePedido } from "../api";
import { NIVELES, CalendarioActividad } from "../componentes/CalendarioActividad";
import { Seccion } from "../componentes/Seccion";
// Cada año como un almanaque: qué días hubo votaciones nominales y cuántas.
export function Actividad({ anios }) {
    const pedido = usePedido(`/api/votaciones/actividad?anios=${anios.join(",")}`);
    const datos = pedido.estado === "listo" ? pedido.datos : null;
    const porAnio = new Map(anios.map((anio) => [anio, new Map()]));
    for (const dia of datos?.dias ?? []) {
        porAnio.get(Number(dia.fecha.slice(0, 4)))?.set(dia.fecha, dia.votaciones);
    }
    return (_jsxs(Seccion, { id: "actividad", titulo: "Qu\u00E9 d\u00EDas se vot\u00F3", bajada: "Cada cuadradito es un d\u00EDa. Cuanto m\u00E1s oscuro, m\u00E1s votaciones nominales hubo ese d\u00EDa en Diputados. Pas\u00E1 el mouse para ver la fecha. El trabajo en comisiones no aparece ac\u00E1.", fuentes: datos?.fuentes, children: [pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando el calendario\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer el calendario. Prob\u00E1 de nuevo en un rato." }), datos && (_jsxs(_Fragment, { children: [_jsx("ul", { className: "leyenda", "aria-label": "Votaciones por d\u00EDa", children: NIVELES.map((nivel, i) => (_jsxs("li", { children: [_jsx("span", { className: `leyenda__marca calendario__dia--${i}` }), nivel.nombre] }, nivel.nombre))) }), _jsx("div", { className: "calendarios", children: [...anios].reverse().map((anio) => (_jsx(CalendarioActividad, { anio: anio, porDia: porAnio.get(anio) }, anio))) })] }))] }));
}
