import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { usePedido } from "../api";
import { NIVELES, CalendarioActividad } from "../componentes/CalendarioActividad";
import { ComoLeer } from "../componentes/ComoLeer";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS } from "../camaras";
// Cada año como un almanaque: qué días hubo votaciones nominales y cuántas.
export function Actividad({ camara, anios }) {
    const pedido = usePedido(`/api/votaciones/actividad?camara=${camara}&anios=${anios.join(",")}`);
    const datos = pedido.estado === "listo" ? pedido.datos : null;
    const porAnio = new Map(anios.map((anio) => [anio, new Map()]));
    for (const dia of datos?.dias ?? []) {
        porAnio.get(Number(dia.fecha.slice(0, 4)))?.set(dia.fecha, dia.votaciones);
    }
    return (_jsxs(Seccion, { id: "actividad", titulo: "Qu\u00E9 d\u00EDas se vot\u00F3", bajada: `Cada cuadradito es un día. Cuanto más oscuro, más votaciones nominales hubo ese día ${CAMARAS[camara].enLaCamara}. Pasá el mouse para ver la fecha. El trabajo en comisiones no aparece acá.`, fuentes: datos?.fuentes, children: [pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando el calendario\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer el calendario. Prob\u00E1 de nuevo en un rato." }), datos && (_jsxs(_Fragment, { children: [_jsx("ul", { className: "leyenda", "aria-label": "Votaciones por d\u00EDa", children: NIVELES.map((nivel, i) => (_jsxs("li", { children: [_jsx("span", { className: `leyenda__marca calendario__dia--${i}` }), nivel.nombre] }, nivel.nombre))) }), _jsx("div", { className: "calendarios", children: [...anios].reverse().map((anio) => (_jsx(CalendarioActividad, { anio: anio, titulo: `Votaciones por día ${CAMARAS[camara].enLaCamara}`, porDia: porAnio.get(anio) }, anio))) }), _jsx(ComoLeer, { children: _jsx("p", { children: "Cada columna es una semana, de lunes (arriba) a domingo (abajo), y los meses van de izquierda a derecha. Un cuadradito con color es un d\u00EDa con votaciones nominales; cuanto m\u00E1s intenso, m\u00E1s votaciones hubo. Un d\u00EDa puede tener muchas votaciones porque una ley se vota en general y despu\u00E9s art\u00EDculo por art\u00EDculo. Los d\u00EDas sin color pueden tener sesiones sin votaci\u00F3n nominal, reuniones de comisi\u00F3n o trabajo que no queda en actas." }) })] }))] }));
}
