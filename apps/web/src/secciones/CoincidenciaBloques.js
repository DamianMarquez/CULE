import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { usePedido } from "../api";
import { NOMBRE_VOTO } from "../componentes/BarraVotos";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { CAMARAS } from "../camaras";
import { describirAnios, fechaParaPlanilla, formatearFecha, formatearNumero, formatearPorcentaje } from "../formato";
// Más de una docena de bloques no entra en pantalla: se muestran los más grandes, sin los de una sola persona.
const MAXIMO_BLOQUES = 12;
// Con menos votaciones en común el porcentaje cambia mucho por una sola: se muestra atenuado.
const POCAS_VOTACIONES = 10;
const DE_A = 50;
const clave = (a, b) => `${a}\u0000${b}`;
function VotacionesDelPar({ camara, anios, a, b }) {
    const [mostradas, setMostradas] = useState(DE_A);
    const pedido = usePedido(`/api/votaciones/bloques/coincidencia/votaciones?camara=${camara}&anios=${anios.join(",")}&a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`);
    if (pedido.estado === "cargando")
        return _jsxs("p", { className: "aviso", children: ["Cargando las votaciones de ", a, " y ", b, "\u2026"] });
    if (pedido.estado === "error")
        return _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer las votaciones. Prob\u00E1 de nuevo en un rato." });
    const { votaciones } = pedido.datos;
    const distintas = votaciones.filter((votacion) => votacion.votoA !== votacion.votoB).length;
    return (_jsxs("div", { className: "panel", id: "par-elegido", children: [_jsxs("h4", { className: "panel__subtitulo", children: [a, " y ", b] }), _jsxs("p", { className: "nota", children: ["Votaron distinto en ", formatearNumero(distintas), " de ", formatearNumero(votaciones.length), " votaciones en que los dos tuvieron postura. Primero las que no coincidieron, de la m\u00E1s nueva a la m\u00E1s vieja."] }), _jsx(DescargarDatos, { titulo: `Votaciones de ${a} y ${b}`, detalle: `${CAMARAS[camara].nombre} · ${describirAnios(anios)}`, datos: () => ({
                    columnas: ["Acta", "Fecha y hora", "Título", "Resultado", a, b, "Coinciden"],
                    filas: votaciones.map((votacion) => [
                        votacion.actaId,
                        fechaParaPlanilla(votacion.fechaHora),
                        votacion.titulo,
                        votacion.resultado,
                        NOMBRE_VOTO[votacion.votoA],
                        NOMBRE_VOTO[votacion.votoB],
                        votacion.votoA === votacion.votoB ? "Sí" : "No",
                    ]),
                }) }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Fecha" }), _jsx("th", { children: "T\u00EDtulo" }), _jsx("th", { children: a }), _jsx("th", { children: b }), _jsx("th", { children: "Votaci\u00F3n" })] }) }), _jsx("tbody", { children: votaciones.slice(0, mostradas).map((votacion) => (_jsxs("tr", { className: votacion.votoA !== votacion.votoB ? "tabla__fila--distinta" : undefined, children: [_jsx("td", { className: "tabla__fecha", children: formatearFecha(votacion.fechaHora) }), _jsx("td", { children: votacion.titulo }), _jsxs("td", { className: "tabla__postura", children: [_jsx("span", { className: `leyenda__marca voto--${votacion.votoA}` }), " ", NOMBRE_VOTO[votacion.votoA]] }), _jsxs("td", { className: "tabla__postura", children: [_jsx("span", { className: `leyenda__marca voto--${votacion.votoB}` }), " ", NOMBRE_VOTO[votacion.votoB]] }), _jsx("td", { className: "tabla__acta", children: _jsx(EnlaceTablero, { cambios: { acta: String(votacion.actaId) }, children: "Ver" }) })] }, votacion.actaId))) })] }) }), mostradas < votaciones.length && (_jsxs("button", { type: "button", className: "atajo", onClick: () => setMostradas(mostradas + DE_A), children: ["Mostrar ", DE_A, " m\u00E1s"] }))] }));
}
// Matriz de coincidencia: para cada par de bloques, en qué parte de las votaciones su mayoría votó lo mismo. Tocar una celda
// muestra esas votaciones.
export function CoincidenciaBloques({ camara, anios, bloques }) {
    const [elegido, setElegido] = useState(null);
    const pedido = usePedido(`/api/votaciones/bloques/coincidencia?camara=${camara}&anios=${anios.join(",")}`);
    const visibles = bloques
        .filter((bloque) => bloque.bancasPromedio >= 2)
        .sort((x, y) => y.bancasPromedio - x.bancasPromedio)
        .slice(0, MAXIMO_BLOQUES)
        .map((bloque) => bloque.nombre);
    if (pedido.estado === "cargando")
        return _jsx("p", { className: "aviso", children: "Cargando la coincidencia entre bloques\u2026" });
    if (pedido.estado === "error")
        return _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer la coincidencia. Prob\u00E1 de nuevo en un rato." });
    if (visibles.length < 2)
        return _jsx("p", { className: "aviso", children: "Hace falta al menos dos bloques de m\u00E1s de una persona para comparar." });
    // El orden alfabético de la base y el del navegador pueden no coincidir: cada par se guarda en los dos sentidos.
    const pares = new Map();
    for (const { bloqueA, bloqueB, ...par } of pedido.datos.pares) {
        pares.set(clave(bloqueA, bloqueB), par);
        pares.set(clave(bloqueB, bloqueA), par);
    }
    const elegir = (a, b) => {
        const mismo = elegido && clave(elegido.a, elegido.b) === clave(a, b);
        setElegido(mismo ? null : { a, b });
    };
    return (_jsxs(_Fragment, { children: [_jsxs("p", { className: "nota", children: ["Los ", visibles.length, " bloques con m\u00E1s bancas en ", describirAnios(anios), ", sin los de una sola persona. Toc\u00E1 una celda para ver en qu\u00E9 votaciones coincidieron y en cu\u00E1les no."] }), _jsx(DescargarDatos, { titulo: `Coincidencia entre bloques ${CAMARAS[camara].deLaCamara}`, detalle: describirAnios(anios), datos: () => ({
                    columnas: ["Bloque A", "Bloque B", "Votaciones en común", "Votaron lo mismo", "Coincidencia"],
                    filas: pedido.datos.pares.map((par) => [par.bloqueA, par.bloqueB, par.votaciones, par.coinciden, par.coinciden / par.votaciones]),
                }), fuentes: pedido.datos.fuentes }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "matriz", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("td", {}), visibles.map((nombre) => (_jsx("th", { scope: "col", children: _jsx("span", { children: nombre }) }, nombre)))] }) }), _jsx("tbody", { children: visibles.map((fila) => (_jsxs("tr", { children: [_jsx("th", { scope: "row", children: fila }), visibles.map((columna) => {
                                        if (fila === columna)
                                            return _jsx("td", { className: "matriz__diagonal", "aria-label": "El mismo bloque" }, columna);
                                        const par = pares.get(clave(fila, columna));
                                        if (!par || par.votaciones === 0)
                                            return _jsx("td", { className: "matriz__vacia", title: "No votaron juntos", children: "\u2014" }, columna);
                                        const proporcion = par.coinciden / par.votaciones;
                                        const activa = elegido && clave(elegido.a, elegido.b) === clave(fila, columna);
                                        return (_jsx("td", { children: _jsx("button", { type: "button", className: `matriz__celda${par.votaciones < POCAS_VOTACIONES ? " matriz__celda--pocas" : ""}`, style: { "--intensidad": `${Math.round(proporcion * 70)}%` }, "aria-pressed": Boolean(activa), title: `${fila} y ${columna}: votaron lo mismo en ${par.coinciden} de ${par.votaciones} votaciones`, onClick: () => elegir(fila, columna), children: formatearPorcentaje(par.coinciden, par.votaciones) }) }, columna));
                                    })] }, fila))) })] }) }), _jsx(ComoLeer, { children: _jsxs("p", { children: ["Cada celda cruza dos bloques. El porcentaje dice en qu\u00E9 parte de las votaciones la mayor\u00EDa de los dos vot\u00F3 lo mismo (afirmativo, negativo o abstenci\u00F3n); cuanto m\u00E1s intenso el color, m\u00E1s coincidieron. Solo cuentan las votaciones en que los dos bloques estuvieron y tuvieron una postura: si uno empat\u00F3 o no ten\u00EDa a nadie presente, esa votaci\u00F3n no compara. La matriz es sim\u00E9trica: la fila y la columna dicen lo mismo. Las celdas atenuadas tienen menos de ", POCAS_VOTACIONES, " votaciones en com\u00FAn y el porcentaje puede cambiar mucho con una sola. Que dos bloques coincidan no quiere decir que sean aliados: muchas votaciones salen casi por unanimidad."] }) }), elegido && _jsx(VotacionesDelPar, { camara: camara, anios: anios, ...elegido }, clave(elegido.a, elegido.b))] }));
}
