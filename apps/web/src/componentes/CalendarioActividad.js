import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useRef, useState } from "react";
import { AccionesGrafico } from "./AccionesGrafico";
import { formatearNumero } from "../formato";
// Escala secuencial de un solo tono: cuantas más votaciones en el día, más intenso.
export const NIVELES = [
    { desde: 1, nombre: "1 a 2" },
    { desde: 3, nombre: "3 a 5" },
    { desde: 6, nombre: "6 a 10" },
    { desde: 11, nombre: "11 o más" },
];
const nivelDe = (votaciones) => NIVELES.findLastIndex((nivel) => votaciones >= nivel.desde);
const CELDA = 12;
const PASO = CELDA + 2;
const MARGEN_IZQ = 22;
const MARGEN_SUP = 16;
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const DIAS = ["L", "", "M", "", "V", "", ""];
const fechaLarga = new Intl.DateTimeFormat("es-AR", { dateStyle: "full", timeZone: "UTC" });
const claveDe = (dia) => dia.toISOString().slice(0, 10);
// Una columna por semana (de lunes a domingo), como un almanaque.
function diasDelAnio(anio) {
    const primero = Date.UTC(anio, 0, 1);
    const corrimiento = (new Date(primero).getUTCDay() + 6) % 7;
    const cantidad = (Date.UTC(anio + 1, 0, 1) - primero) / 86_400_000;
    return Array.from({ length: cantidad }, (_, i) => {
        const fecha = new Date(primero + i * 86_400_000);
        return { fecha, semana: Math.floor((i + corrimiento) / 7), diaSemana: (i + corrimiento) % 7 };
    });
}
export function CalendarioActividad({ anio, titulo, porDia }) {
    const lienzo = useRef(null);
    const [enfocado, setEnfocado] = useState(null);
    const dias = diasDelAnio(anio);
    const semanas = dias[dias.length - 1].semana + 1;
    const total = [...porDia.values()].reduce((suma, valor) => suma + valor, 0);
    return (_jsxs("figure", { className: "calendario", children: [_jsxs("figcaption", { className: "calendario__encabezado", children: [_jsx("h3", { children: anio }), _jsx("span", { className: "nota", children: enfocado
                            ? `${fechaLarga.format(enfocado.fecha)}: ${enfocado.votaciones === 0 ? "sin votaciones" : `${formatearNumero(enfocado.votaciones)} votaciones`}`
                            : `${formatearNumero(total)} votaciones en ${formatearNumero(porDia.size)} días` }), _jsx(AccionesGrafico, { lienzo: lienzo, titulo: `${titulo} en ${anio}`, detalle: `${formatearNumero(total)} votaciones en ${formatearNumero(porDia.size)} días. Cuanto más intenso el color, más votaciones ese día`, leyenda: NIVELES.map((nivel, i) => ({ nombre: nivel.nombre, clase: `calendario__dia--${i}` })), datos: () => ({ columnas: ["Fecha", "Votaciones"], filas: [...porDia].sort().map(([dia, votaciones]) => [dia, votaciones]) }) })] }), _jsx("div", { className: "calendario__lienzo", ref: lienzo, children: _jsxs("svg", { viewBox: `0 0 ${MARGEN_IZQ + semanas * PASO} ${MARGEN_SUP + 7 * PASO}`, role: "img", "aria-label": `Votaciones por día en ${anio}: ${total} votaciones en ${porDia.size} días`, onMouseLeave: () => setEnfocado(null), children: [MESES.map((mes, i) => {
                            const semana = dias.find((dia) => dia.fecha.getUTCMonth() === i).semana;
                            return (_jsx("text", { x: MARGEN_IZQ + semana * PASO, y: 11, className: "calendario__texto", children: mes }, mes));
                        }), DIAS.map((dia, i) => dia && (_jsx("text", { x: 0, y: MARGEN_SUP + i * PASO + CELDA - 2, className: "calendario__texto", children: dia }, i))), dias.map(({ fecha, semana, diaSemana }) => {
                            const votaciones = porDia.get(claveDe(fecha)) ?? 0;
                            return (_jsx("rect", { x: MARGEN_IZQ + semana * PASO, y: MARGEN_SUP + diaSemana * PASO, width: CELDA, height: CELDA, rx: 3, className: `calendario__dia calendario__dia--${votaciones === 0 ? "vacio" : nivelDe(votaciones)}`, onMouseEnter: () => setEnfocado({ fecha, votaciones }) }, semana * 7 + diaSemana));
                        })] }) })] }));
}
