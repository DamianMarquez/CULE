import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { usePedido } from "../api";
import { BarraVotos } from "../componentes/BarraVotos";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS } from "../camaras";
import { anioActualArgentina, fechaDeDia, formatearFecha, formatearNumero } from "../formato";
import { cambiarAniosDelLink } from "../navegacion";
const DIA = 24 * 60 * 60 * 1000;
const UN_ANIO = 365.25;
const unDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const RESULTADO = { afirmativo: "Aprobada", negativo: "Rechazada" };
const hoy = () => new Date().toISOString().slice(0, 10);
const dias = (desde, hasta) => Math.max(0, (Date.parse(hasta) - Date.parse(desde)) / DIA);
const apellido = (presidencia) => presidencia.nombre.replace(/ \(.*\)$/, "").split(" ").slice(-1)[0];
// Qué parte de la presidencia tiene datos cargados: desde la primera fecha con datos hasta hoy.
function cobertura(presidencia, datosDesde) {
    const fin = presidencia.hasta ?? hoy();
    if (datosDesde === null || fin <= datosDesde)
        return { estado: "sin_datos", anios: 0 };
    const inicio = presidencia.desde < datosDesde ? datosDesde : presidencia.desde;
    return { estado: presidencia.desde < datosDesde ? "parcial" : "completa", desde: inicio, anios: dias(inicio, fin) / UN_ANIO };
}
function Cantidad({ valor, datos }) {
    if (datos.estado === "sin_datos")
        return _jsx("span", { className: "nota", children: "Sin datos" });
    return (_jsxs(_Fragment, { children: [formatearNumero(valor), datos.estado === "parcial" && _jsxs("small", { className: "tabla__extra", children: ["desde ", formatearFecha(`${datos.desde}T12:00:00`)] })] }));
}
// Por año de datos, para comparar presidencias de distinta duración. Menos de medio año de datos: no se calcula.
const porAnio = (valor, datos) => (datos.anios >= 0.5 ? unDecimal.format(valor / datos.anios) : "—");
// Años del tablero que cubre la presidencia (los dos extremos, aunque empiece o termine a fin de año).
function aniosDe(presidencia, datosDesde) {
    const desde = Math.max(Number(presidencia.desde.slice(0, 4)), Number((datosDesde ?? presidencia.desde).slice(0, 4)));
    const hasta = presidencia.hasta ? Number(presidencia.hasta.slice(0, 4)) : anioActualArgentina();
    return Array.from({ length: Math.max(0, hasta - desde + 1) }, (_, i) => desde + i);
}
export function Presidencias({ camara }) {
    const textos = CAMARAS[camara];
    const pedido = usePedido(`/api/presidencias?camara=${camara}`);
    const [elegida, setElegida] = useState(null);
    const datos = pedido.estado === "listo" ? pedido.datos : null;
    return (_jsxs(Seccion, { id: "presidencias", titulo: `Votaciones ${textos.deLaCamara} por presidencia`, bajada: "Cada mandato presidencial seg\u00FAn la n\u00F3mina oficial, con lo que pas\u00F3 en el Congreso en ese tiempo. Ubica las votaciones en el tiempo: no dice que las haya impulsado el Presidente.", fuentes: datos?.fuentes ?? [], children: [pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando la l\u00EDnea de tiempo\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer la l\u00EDnea de tiempo. Prob\u00E1 de nuevo en un rato." }), datos && _jsx(Linea, { datos: datos, camara: camara, elegida: elegida ?? datos.presidencias.length - 1, onElegir: setElegida })] }));
}
function Linea({ datos, camara, elegida, onElegir }) {
    const { presidencias } = datos;
    const total = dias(presidencias[0].desde, hoy());
    const presidencia = presidencias[elegida];
    const votaciones = cobertura(presidencia, datos.votacionesDesde);
    const leyes = cobertura(presidencia, datos.leyesDesde);
    const anios = aniosDe(presidencia, datos.votacionesDesde);
    const linea = useRef(null);
    // En el celular la línea se desliza: arranca mostrando la presidencia actual, que es la de la derecha.
    useEffect(() => {
        if (linea.current)
            linea.current.scrollLeft = linea.current.scrollWidth;
    }, []);
    return (_jsxs(_Fragment, { children: [_jsx("div", { ref: linea, className: "linea-tiempo", role: "group", "aria-label": "Presidencias, de la m\u00E1s vieja a la actual", children: presidencias.map((p, i) => {
                    const ancho = (dias(p.desde, p.hasta ?? hoy()) / total) * 100;
                    const sinDatos = cobertura(p, datos.votacionesDesde).estado === "sin_datos";
                    return (_jsxs("button", { type: "button", className: `linea-tiempo__tramo${sinDatos ? " linea-tiempo__tramo--sin-datos" : ""}${p.interino ? " linea-tiempo__tramo--interino" : ""}`, style: { flexGrow: ancho }, "aria-pressed": i === elegida, title: `${p.nombre}: ${fechaDeDia(p.desde)} – ${p.hasta ? fechaDeDia(p.hasta) : "hoy"}`, onClick: () => onElegir(i), children: [ancho > 6 && _jsx("span", { children: apellido(p) }), ancho > 6 && _jsx("small", { children: p.desde.slice(0, 4) })] }, p.desde));
                }) }), _jsx("p", { className: "nota", children: "Toc\u00E1 una presidencia. Los tramos finos son los interinos de diciembre de 2001; en gris, los a\u00F1os sin votaciones cargadas de esta c\u00E1mara." }), _jsxs("div", { className: "panel", children: [_jsxs("header", { className: "panel__encabezado", children: [_jsxs("h3", { children: [presidencia.nombre, presidencia.interino && _jsx("span", { className: "etiqueta", children: "Interino" })] }), anios.length > 0 && votaciones.estado !== "sin_datos" && (_jsxs("button", { type: "button", className: "atajo", onClick: () => cambiarAniosDelLink(anios), children: ["Ver ", anios.length === 1 ? anios[0] : `${anios[0]}–${anios[anios.length - 1]}`, " en el tablero"] }))] }), _jsxs("p", { className: "nota", children: ["Del ", fechaDeDia(presidencia.desde), " ", presidencia.hasta ? `al ${fechaDeDia(presidencia.hasta)}` : "a hoy (en curso)", "."] }), votaciones.estado === "sin_datos" ? (_jsxs("p", { className: "aviso", children: ["No hay votaciones ", CAMARAS[camara].deLaCamara, " cargadas de esos a\u00F1os."] })) : (_jsxs(_Fragment, { children: [_jsxs("p", { children: [_jsx("strong", { children: formatearNumero(presidencia.votaciones) }), " votaciones nominales (", formatearNumero(presidencia.afirmativas), " aprobadas,", " ", formatearNumero(presidencia.negativas), " rechazadas)", leyes.estado !== "sin_datos" && (_jsxs(_Fragment, { children: [" ", "y ", _jsx("strong", { children: formatearNumero(presidencia.leyes) }), " leyes sancionadas por el Congreso"] })), (votaciones.estado === "parcial" || leyes.estado === "parcial") && " (solo el tramo con datos cargados)", "."] }), _jsx("h4", { className: "panel__subtitulo", children: "Las votaciones m\u00E1s ajustadas" }), _jsx("p", { className: "nota", children: datos.criterio }), _jsx("ol", { className: "lista-ajustadas", children: presidencia.masAjustadas.map((votacion) => (_jsxs("li", { children: [_jsxs("span", { className: "nota", children: [formatearFecha(votacion.fechaHora), votacion.resultado && _jsx("span", { className: `etiqueta etiqueta--${votacion.resultado}`, children: RESULTADO[votacion.resultado] })] }), _jsx(EnlaceTablero, { cambios: { acta: String(votacion.actaId) }, children: votacion.titulo }), _jsx(BarraVotos, { conteo: { afirmativo: votacion.afirmativos, negativo: votacion.negativos, abstencion: votacion.abstenciones, ausente: votacion.ausentes, presidente: 0, sin_votar: 0 } }), _jsxs("span", { className: "nota", children: [formatearNumero(votacion.afirmativos), " a favor \u00B7 ", formatearNumero(votacion.negativos), " en contra \u00B7 diferencia de", " ", formatearNumero(Math.abs(votacion.afirmativos - votacion.negativos))] })] }, votacion.actaId))) })] }))] }), _jsx("h3", { className: "panel__subtitulo", children: "Todas las presidencias" }), _jsx(DescargarDatos, { titulo: "Votaciones y leyes por presidencia", detalle: CAMARAS[camara].nombre, datos: () => ({
                    columnas: ["Presidencia", "Desde", "Hasta", "Interino", "Votaciones nominales", "Aprobadas", "Rechazadas", "Leyes sancionadas", "Datos de votaciones", "Datos de leyes"],
                    filas: presidencias.map((p) => {
                        const deVotaciones = cobertura(p, datos.votacionesDesde);
                        const deLeyes = cobertura(p, datos.leyesDesde);
                        const sinDatos = (estado) => estado === "sin_datos";
                        return [
                            p.nombre,
                            p.desde,
                            p.hasta,
                            p.interino ? "Sí" : "No",
                            sinDatos(deVotaciones.estado) ? null : p.votaciones,
                            sinDatos(deVotaciones.estado) ? null : p.afirmativas,
                            sinDatos(deVotaciones.estado) ? null : p.negativas,
                            sinDatos(deLeyes.estado) ? null : p.leyes,
                            deVotaciones.estado === "parcial" ? `desde ${deVotaciones.desde}` : deVotaciones.estado === "completa" ? "completa" : "sin datos",
                            deLeyes.estado === "parcial" ? `desde ${deLeyes.desde}` : deLeyes.estado === "completa" ? "completa" : "sin datos",
                        ];
                    }),
                }) }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Presidencia" }), _jsx("th", { className: "tabla__numero", children: "Votaciones" }), _jsx("th", { className: "tabla__numero", children: "Por a\u00F1o" }), _jsx("th", { className: "tabla__numero", children: "Aprobadas" }), _jsx("th", { className: "tabla__numero", children: "Leyes sancionadas" }), _jsx("th", { className: "tabla__numero", children: "Por a\u00F1o" })] }) }), _jsx("tbody", { children: presidencias.map((p, i) => {
                                const deVotaciones = cobertura(p, datos.votacionesDesde);
                                const deLeyes = cobertura(p, datos.leyesDesde);
                                return (_jsxs("tr", { className: i === elegida ? "tabla__fila--elegida" : undefined, children: [_jsxs("td", { children: [_jsx("button", { type: "button", className: "enlace", "aria-pressed": i === elegida, onClick: () => onElegir(i), children: p.nombre }), _jsxs("small", { className: "tabla__extra", children: [fechaDeDia(p.desde), " \u2013 ", p.hasta ? fechaDeDia(p.hasta) : "hoy"] })] }), _jsx("td", { className: "tabla__numero", children: _jsx(Cantidad, { valor: p.votaciones, datos: deVotaciones }) }), _jsx("td", { className: "tabla__numero", children: deVotaciones.estado === "sin_datos" ? "—" : porAnio(p.votaciones, deVotaciones) }), _jsx("td", { className: "tabla__numero", children: deVotaciones.estado === "sin_datos" || p.votaciones === 0 ? "—" : `${Math.round((p.afirmativas / p.votaciones) * 100)} %` }), _jsx("td", { className: "tabla__numero", children: _jsx(Cantidad, { valor: p.leyes, datos: deLeyes }) }), _jsx("td", { className: "tabla__numero", children: deLeyes.estado === "sin_datos" ? "—" : porAnio(p.leyes, deLeyes) })] }, p.desde));
                            }) })] }) }), _jsx(ComoLeer, { children: _jsx("p", { children: "Cada tramo de la l\u00EDnea es un mandato presidencial, con su largo real. Las votaciones y leyes de cada uno son las que hubo entre el d\u00EDa que asumi\u00F3 y el d\u00EDa que asumi\u00F3 el siguiente. \"Por a\u00F1o\" divide por los a\u00F1os con datos cargados, para comparar mandatos de distinta duraci\u00F3n. Las leyes las sanciona el Congreso (las dos c\u00E1maras), no el Presidente. En los primeros a\u00F1os de cada c\u00E1mara hay pocas actas publicadas, as\u00ED que las cantidades de esa \u00E9poca se quedan cortas." }) })] }));
}
