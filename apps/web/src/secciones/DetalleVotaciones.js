import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { usePedido } from "../api";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { Seccion } from "../componentes/Seccion";
import { useDemorado } from "../componentes/useDemorado";
import { CAMARAS } from "../camaras";
import { fechaParaPlanilla, formatearFecha, formatearNumero, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
const RESULTADOS = {
    afirmativo: "✓ Afirmativo",
    negativo: "✗ Negativo",
};
// "Todos los años" busca en el servidor (en toda la historia de la cámara); un año, en las votaciones de ese año ya traídas.
const TODOS = "todos";
const MINIMO_LETRAS = 2;
// Capa para periodistas: cada votación del año, con su fuente y búsqueda por título.
export function DetalleVotaciones({ camara, anios }) {
    const [anioElegido, setAnioElegido] = useState(null);
    const [busqueda, setBusqueda] = useState("");
    const [resultado, setResultado] = useState("todos");
    const enTodos = anioElegido === TODOS;
    const anio = typeof anioElegido === "number" && anios.includes(anioElegido) ? anioElegido : anios[anios.length - 1];
    const buscado = useDemorado(busqueda.trim(), 300);
    const consulta = new URLSearchParams({ camara, texto: buscado, ...(resultado !== "todos" && { resultado }) });
    const pedido = usePedido(enTodos ? (buscado.length >= MINIMO_LETRAS ? `/api/votaciones/buscar?${consulta}` : null) : `/api/votaciones?camara=${camara}&anio=${anio}`);
    const votaciones = pedido.estado === "listo" ? pedido.datos.votaciones : [];
    const filtro = normalizar(busqueda.trim());
    // En "Todos los años" el servidor ya filtró por título y resultado.
    const visibles = enTodos
        ? votaciones
        : votaciones.filter((votacion) => (resultado === "todos" || votacion.resultado === resultado) && (!filtro || normalizar(votacion.titulo).includes(filtro)));
    const deQue = enTodos ? "todos los años" : String(anio);
    const total = pedido.estado === "listo" ? (pedido.datos.total ?? votaciones.length) : 0;
    return (_jsxs(Seccion, { id: "detalle", titulo: "Detalle de votaciones", bajada: `Para periodistas y curiosos: cada votación nominal ${CAMARAS[camara].deLaCamara}. "Por bloque" muestra cómo votó cada bloque y cada ${CAMARAS[camara].legislador}; el acta oficial es el original en el sitio de la Cámara.`, fuentes: votaciones.map((votacion) => votacion.fuente), children: [_jsxs("div", { className: "filtros", children: [_jsxs("label", { children: ["A\u00F1o", " ", _jsxs("select", { value: enTodos ? TODOS : anio, onChange: (evento) => setAnioElegido(evento.target.value === TODOS ? TODOS : Number(evento.target.value)), children: [anios.map((opcion) => (_jsx("option", { value: opcion, children: opcion }, opcion))), _jsx("option", { value: TODOS, children: "Todos los a\u00F1os (buscar por t\u00EDtulo)" })] })] }), _jsxs("label", { children: ["Resultado", " ", _jsxs("select", { value: resultado, onChange: (evento) => setResultado(evento.target.value), children: [_jsx("option", { value: "todos", children: "Todos" }), Object.entries(RESULTADOS).map(([valor, nombre]) => (_jsx("option", { value: valor, children: nombre }, valor)))] })] }), _jsxs("label", { className: "filtros__busqueda", children: ["Buscar en el t\u00EDtulo", " ", _jsx("input", { type: "search", value: busqueda, onChange: (evento) => setBusqueda(evento.target.value), placeholder: "ej. presupuesto" })] })] }), pedido.estado === "inactivo" && _jsxs("p", { className: "nota", children: ["Escrib\u00ED al menos ", MINIMO_LETRAS, " letras del t\u00EDtulo para buscar en todos los a\u00F1os."] }), pedido.estado === "cargando" && _jsxs("p", { className: "aviso", children: ["Cargando votaciones de ", deQue, "\u2026"] }), pedido.estado === "error" && _jsxs("p", { className: "aviso aviso--error", children: ["No pudimos traer las votaciones de ", deQue, ". Prob\u00E1 de nuevo en un rato."] }), pedido.estado === "listo" && (_jsxs(_Fragment, { children: [_jsx("p", { className: "nota", children: enTodos
                            ? `${formatearNumero(total)} votaciones de todos los años coinciden${total > visibles.length ? `: mostramos las ${formatearNumero(visibles.length)} más nuevas` : ""}`
                            : `${formatearNumero(visibles.length)} de ${formatearNumero(votaciones.length)} votaciones de ${anio}` }), _jsx(DescargarDatos, { titulo: `Votaciones ${CAMARAS[camara].deLaCamara}`, detalle: [deQue, resultado !== "todos" && `resultado ${resultado}`, filtro && `"${busqueda.trim()}"`].filter(Boolean).join(" · "), datos: () => ({
                            columnas: ["Acta", "Fecha y hora", "Título", "Resultado", "Mayoría", "Afirmativos", "Negativos", "Abstenciones", "Ausentes", "Período", "Reunión", "Acta oficial"],
                            filas: visibles.map((votacion) => [
                                votacion.actaId,
                                fechaParaPlanilla(votacion.fechaHora),
                                votacion.titulo,
                                votacion.resultado,
                                votacion.tipoMayoria,
                                votacion.afirmativos,
                                votacion.negativos,
                                votacion.abstenciones,
                                votacion.ausentes,
                                votacion.periodo,
                                votacion.reunion,
                                votacion.urlActaOficial,
                            ]),
                        }) }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Fecha" }), _jsx("th", { children: "T\u00EDtulo" }), _jsx("th", { children: "Resultado" }), _jsx("th", { className: "tabla__numero", children: "Afirm." }), _jsx("th", { className: "tabla__numero", children: "Neg." }), _jsx("th", { className: "tabla__numero", children: "Abst." }), _jsx("th", { className: "tabla__numero", children: "Aus." }), _jsx("th", { children: "Votaci\u00F3n" })] }) }), _jsx("tbody", { children: visibles.map((votacion) => (_jsxs("tr", { children: [_jsx("td", { className: "tabla__fecha", children: formatearFecha(votacion.fechaHora) }), _jsxs("td", { children: [votacion.titulo, votacion.tipoMayoria && _jsxs("small", { className: "tabla__extra", children: ["Mayor\u00EDa: ", votacion.tipoMayoria] })] }), _jsx("td", { children: votacion.resultado ? RESULTADOS[votacion.resultado] : "Sin dato" }), _jsx("td", { className: "tabla__numero", children: formatearNumero(votacion.afirmativos) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(votacion.negativos) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(votacion.abstenciones) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(votacion.ausentes) }), _jsxs("td", { className: "tabla__acta", title: `Período ${votacion.periodo}, reunión ${votacion.reunion}`, children: [_jsx(EnlaceTablero, { cambios: { acta: String(votacion.actaId) }, children: "Por bloque" }), " · ", _jsxs("a", { href: votacion.urlActaOficial, target: "_blank", rel: "noreferrer", children: ["Acta ", votacion.actaId, " \u2197"] })] })] }, votacion.actaId))) })] }) })] }))] }));
}
