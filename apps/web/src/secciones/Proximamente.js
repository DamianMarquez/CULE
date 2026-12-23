import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { DatosPendientes } from "../componentes/DatosPendientes";
// Gasto, leyes y costo por ley ya están en el tablero; estas medidas esperan sus datos.
const MEDIDAS = [
    {
        titulo: "Recorrido de los proyectos",
        queMuestra: "Qué pasa con cada proyecto: ingresa, pasa a comisión, se vota, se aprueba o se rechaza, o queda sin tratar.",
        fuenteEsperada: "Datos abiertos de Diputados (proyectos) y sitio del Senado.",
    },
    {
        titulo: "Estado de las leyes sancionadas",
        queMuestra: "Promulgada, promulgada de forma tácita (10 días hábiles sin veto), vetada en parte o en su totalidad, y si el Congreso insistió y rechazó el veto.",
        fuenteEsperada: "Boletín Oficial, que confirma promulgaciones, vetos y fechas.",
    },
    {
        titulo: "Artículos que modifican otras leyes",
        queMuestra: "Qué leyes anteriores cambia cada ley sancionada y cuántos de sus artículos son modificaciones.",
        fuenteEsperada: "InfoLEG, que registra las normas que modifica o complementa cada ley.",
    },
    {
        titulo: "Sueldos y dietas de cada legislador",
        queMuestra: "Cuánto cobra cada diputado y senador (dieta, gastos de representación y desarraigo), y ese costo cruzado con su presentismo.",
        fuenteEsperada: "Datos abiertos de Diputados (dietas y escala salarial) y sitio del Senado (dietas).",
    },
];
export function Proximamente() {
    return (_jsxs("section", { className: "pagina", "aria-labelledby": "proximamente-titulo", children: [_jsx("h1", { id: "proximamente-titulo", children: "Pr\u00F3ximamente" }), _jsx("p", { className: "pagina__bajada", children: "Estas medidas se suman al tablero cuando tengamos los datos de la fuente oficial. No publicamos n\u00FAmeros estimados." }), _jsx("div", { className: "pendientes", children: MEDIDAS.map((medida) => (_jsx(DatosPendientes, { ...medida }, medida.titulo))) })] }));
}
