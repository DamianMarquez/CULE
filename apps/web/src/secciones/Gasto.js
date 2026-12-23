import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useRef, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { AccionesGrafico } from "../componentes/AccionesGrafico";
import { ComoLeer } from "../componentes/ComoLeer";
import { TOOLTIP } from "../componentes/estiloGraficos";
import { GraficoPorAnio } from "../componentes/GraficoPorAnio";
import { useMontos } from "../componentes/montos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { aniosAntesDelGasto, explicarCoberturaGasto } from "../componentes/coberturaGasto";
import { armarVistas } from "../componentes/vistasGasto";
import { describirAnios, formatearPorcentaje } from "../formato";
const COLORES = ["var(--serie-1)", "var(--serie-2)", "var(--serie-3)", "var(--serie-4)"];
// La torta muestra los tres incisos más grandes y junta el resto, para no pasar de cuatro colores.
const INCISOS_VISIBLES = 3;
const unDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const diasDelAnio = (anio) => (Date.UTC(anio + 1, 0, 1) - Date.UTC(anio, 0, 1)) / 86_400_000;
function detalleTotal(fila, vista, valor) {
    if (fila.enCurso)
        return `Año en curso: lleva gastado el ${formatearPorcentaje(fila.congreso.devengado, fila.congreso.vigente)} de lo autorizado`;
    if (vista.id === "estado")
        return `De cada $1.000 que gasta el Estado nacional, $${unDecimal.format(valor * 1000)} van al Congreso`;
    return "Devengado en el año";
}
function DesgloseAnio({ fila, vista }) {
    const ver = (pesos) => vista.convertir(pesos, fila) ?? 0;
    const incisos = fila.porInciso.slice(0, INCISOS_VISIBLES).map((inciso) => ({ ...inciso }));
    const resto = fila.porInciso.slice(INCISOS_VISIBLES).reduce((total, inciso) => total + inciso.devengado, 0);
    if (resto > 0)
        incisos.push({ nombre: "Otros", devengado: resto });
    const externos = fila.porServicio.filter((servicio) => servicio.grupo === "organismo_externo");
    const total = ver(fila.congreso.devengado);
    const moneda = vista.moneda ?? undefined;
    const lienzo = useRef(null);
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "numeros", children: [_jsx(NumeroGrande, { etiqueta: "Gasto del Congreso", valor: total, formato: vista.formato, moneda: moneda, detalle: detalleTotal(fila, vista, total) }), _jsx(NumeroGrande, { etiqueta: "Diputados", valor: ver(fila.porCamara.diputados), formato: vista.formato, moneda: moneda }), _jsx(NumeroGrande, { etiqueta: "Senado", valor: ver(fila.porCamara.senado), formato: vista.formato, moneda: moneda }), vista.moneda && !fila.enCurso && (_jsx(NumeroGrande, { etiqueta: "Por d\u00EDa", valor: total / diasDelAnio(fila.anio), formato: vista.formato, moneda: moneda, detalle: `Gasto del año dividido ${diasDelAnio(fila.anio)} días (cálculo propio)` }))] }), _jsxs("div", { className: "graficos", children: [_jsxs("figure", { className: "grafico", children: [_jsxs("figcaption", { className: "grafico__encabezado", children: [_jsx("h3", { children: "En qu\u00E9 se va la plata" }), _jsx(AccionesGrafico, { lienzo: lienzo, titulo: `En qué se va la plata del Congreso (${fila.anio})`, detalle: fila.enCurso ? "Año en curso: lo gastado hasta hoy" : "Gasto devengado en el año, por inciso", leyenda: incisos.map((inciso, i) => ({ nombre: `${inciso.nombre}: ${formatearPorcentaje(inciso.devengado, fila.congreso.devengado)}`, color: COLORES[i] })), datos: () => ({
                                            columnas: ["Inciso", `Devengado (${vista.nombre.toLowerCase()})`, "Parte del gasto del Congreso"],
                                            filas: fila.porInciso.map((inciso) => [inciso.nombre, ver(inciso.devengado), inciso.devengado / fila.congreso.devengado]),
                                        }) })] }), _jsx("div", { ref: lienzo, children: _jsx(ResponsiveContainer, { width: "100%", height: 240, children: _jsxs(PieChart, { children: [_jsx(Pie, { data: incisos, dataKey: "devengado", nameKey: "nombre", innerRadius: "55%", outerRadius: "90%", stroke: "var(--superficie)", strokeWidth: 2, children: incisos.map((inciso, i) => (_jsx(Cell, { fill: COLORES[i] }, inciso.nombre))) }), _jsx(Tooltip, { ...TOOLTIP, formatter: (valor) => vista.formato(ver(Number(valor))) })] }) }) }), _jsx(ComoLeer, { children: _jsxs("p", { children: ["El anillo completo es todo lo que gast\u00F3 el Congreso en ", fila.anio, " y cada porci\u00F3n es un inciso, la forma en que el presupuesto agrupa el gasto: personal (sueldos y dietas), bienes de consumo, servicios, obras y equipos, transferencias. Muestra en qu\u00E9 se gasta, no si se gasta bien o mal."] }) })] }), _jsx("ul", { className: "leyenda leyenda--columna", children: incisos.map((inciso, i) => (_jsxs("li", { children: [_jsx("span", { className: "leyenda__marca", style: { background: COLORES[i] } }), _jsxs("span", { children: [_jsx("strong", { children: inciso.nombre }), ": ", formatearPorcentaje(inciso.devengado, fila.congreso.devengado), vista.moneda && ` (${vista.formato(ver(inciso.devengado))})`] })] }, inciso.nombre))) })] }), externos.length > 0 && (_jsxs("details", { className: "desplegable", children: [_jsxs("summary", { children: ["Aparte: organismos que dependen del Congreso pero no son el Congreso, ", vista.formato(ver(fila.organismosExternos))] }), _jsx("table", { className: "tabla", children: _jsx("tbody", { children: externos.map((servicio) => (_jsxs("tr", { children: [_jsx("td", { children: servicio.nombre }), _jsx("td", { className: "tabla__numero", children: vista.formato(ver(servicio.devengado)) })] }, servicio.nombre))) }) })] }))] }));
}
// Gasto devengado del Congreso. Con un año, el desglose; con varios, la evolución por cámara.
export function Gasto({ resumen, anios, onElegirAnio }) {
    const { completos } = useMontos();
    const vistas = armarVistas(resumen, completos);
    const [idVista, setIdVista] = useState(resumen.pesosConstantesDe ? "pesos-hoy" : "pesos-corrientes");
    const vista = vistas.find((opcion) => opcion.id === idVista);
    const filas = resumen.anios.filter((fila) => anios.includes(fila.anio));
    const primerAnio = resumen.anios[0]?.anio ?? null;
    const anteriores = aniosAntesDelGasto(anios, primerAnio);
    // Huecos después del primer año (no deberían pasar): se avisan aparte.
    const aniosSinGasto = anios.filter((anio) => (primerAnio === null || anio >= primerAnio) && !filas.some((fila) => fila.anio === anio));
    // Un año sin el dato que pide la vista (ej. PBI del año en curso) queda afuera y avisado, en vez de mostrarse en otra unidad.
    const conDato = filas.filter((fila) => vista.convertir(fila.congreso.devengado, fila) !== null);
    const sinDato = filas.filter((fila) => !conDato.includes(fila)).map((fila) => fila.anio);
    const fuentes = vista.indicador ? [...resumen.fuentes, ...resumen.fuentesIndicadores[vista.indicador]] : resumen.fuentes;
    return (_jsxs(Seccion, { id: "gasto", titulo: anios.length > 1 ? "Cuánto gastó el Congreso por año" : "Cuánto gastó el Congreso", bajada: primerAnio === null ? resumen.aclaracion : `${resumen.aclaracion} ${explicarCoberturaGasto(primerAnio)}`, fuentes: fuentes, children: [_jsxs("div", { className: "filtros", children: [_jsxs("label", { children: ["Ver en", " ", _jsx("select", { value: idVista, onChange: (evento) => setIdVista(evento.target.value), children: vistas.map((opcion) => (_jsx("option", { value: opcion.id, children: opcion.nombre }, opcion.id))) })] }), _jsx("span", { className: "nota", children: vista.nota })] }), anteriores.length > 0 && _jsxs("p", { className: "aviso", children: ["Sin gasto para ", describirAnios(anteriores), ": no hay datos anteriores a ", primerAnio, "."] }), aniosSinGasto.length > 0 && _jsxs("p", { className: "aviso", children: ["Sin gasto cargado para ", aniosSinGasto.join(", "), "."] }), sinDato.length > 0 && (_jsxs("p", { className: "aviso", children: ["Sin ", vista.faltante, " para ", sinDato.join(", "), ": ", sinDato.length > 1 ? "esos años no se muestran" : "ese año no se muestra", " en esta vista."] })), anios.length > 1 ? (_jsx(GraficoPorAnio, { titulo: "Gasto devengado por a\u00F1o", filas: conDato.map((fila) => ({
                    anio: fila.anio,
                    enCurso: fila.enCurso,
                    diputados: vista.convertir(fila.porCamara.diputados, fila),
                    senado: vista.convertir(fila.porCamara.senado, fila),
                    comunes: vista.convertir(fila.porCamara.serviciosComunes, fila),
                })), series: [
                    { clave: "diputados", nombre: "Diputados", color: "var(--serie-1)" },
                    { clave: "senado", nombre: "Senado", color: "var(--serie-2)" },
                    { clave: "comunes", nombre: "Servicios comunes", color: "var(--serie-3)" },
                ], formato: vista.formato, formatoEje: vista.formatoEje, detalle: `En ${vista.nombre.toLowerCase()}`, onElegirAnio: onElegirAnio, comoLeer: _jsx("p", { children: "Cada barra es un a\u00F1o, apilada en lo que se gast\u00F3 (devengado) en Diputados, en el Senado y en los servicios que comparten las dos c\u00E1maras, como la Biblioteca y la Imprenta del Congreso. \"Ver en\" cambia la unidad: en pesos de hoy o en d\u00F3lares los a\u00F1os se pueden comparar; en pesos de cada a\u00F1o, no, porque la inflaci\u00F3n los agranda." }) })) : (conDato.map((fila) => _jsx(DesgloseAnio, { fila: fila, vista: vista }, fila.anio)))] }));
}
