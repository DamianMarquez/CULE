import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { usePedido } from "../api";
import { NOMBRE_VOTO } from "../componentes/BarraVotos";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { Fuentes } from "../componentes/Fuentes";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS } from "../camaras";
import { describirAnios, fechaDeDia, fechaParaPlanilla, formatearFecha, formatearNumero, formatearPorcentaje, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { Misiones, ViajesNacionales } from "./ViajesDiputado";
import { cambiarAniosDelLink, cambiarLink, idDelLegislador, irASeccion, legisladorEnLink, useParametroDelLink } from "../navegacion";
// El historial puede tener miles de votos: se muestran de a tramos para no trabar la página.
const DE_A = 100;
const MAXIMO_SUGERENCIAS = 8;
// Años en que votó, según los tramos de su trayectoria (del primero al último, sin huecos).
function aniosDeTrayectoria(tramos) {
    const desde = Math.min(...tramos.map((tramo) => new Date(tramo.desde).getFullYear()));
    const hasta = Math.max(...tramos.map((tramo) => new Date(tramo.hasta).getFullYear()));
    return Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
}
const CON_SU_BLOQUE = (valor) => (valor === null ? "—" : valor ? "Sí" : "No");
const NOMBRE_POSTURA = {
    afirmativo: "Afirmativo",
    negativo: "Negativo",
    abstencion: "Abstención",
    partido: "Partido",
    ausente: "Ausente",
};
// Filtros del historial. "Distinto a su bloque": votos emitidos que no coincidieron con la mayoría de su bloque.
const FILTROS_VOTO = {
    todos: { nombre: "Todos", cumple: () => true },
    afirmativo: { nombre: "Afirmativo", cumple: (voto) => voto === "afirmativo" },
    negativo: { nombre: "Negativo", cumple: (voto) => voto === "negativo" },
    abstencion: { nombre: "Abstención", cumple: (voto) => voto === "abstencion" },
    ausente: { nombre: "Ausente", cumple: (voto) => voto === "ausente" },
    distinto: { nombre: "Distinto a su bloque", cumple: (_voto, conSuBloque) => conSuBloque === false },
};
// Mandatos según la nómina oficial de la cámara: período legal, cuándo asumió o dejó la banca si fue distinto, con qué
// partido o bloques, y su presentismo en las votaciones de ese período.
function Mandatos({ camara, nombre, mandatos, fuentes }) {
    const textos = CAMARAS[camara];
    const desde = camara === "diputados" ? " Diputados publica los mandatos desde 2007." : "";
    if (mandatos.length === 0) {
        return _jsxs("p", { className: "nota", children: ["La n\u00F3mina oficial no tiene mandatos que podamos unir con este nombre.", desde] });
    }
    const paginaOficial = mandatos[mandatos.length - 1].urlOficial;
    const detalle = (mandato) => [mandato.asumio && `Asumió el ${fechaDeDia(mandato.asumio)}`, mandato.cese && `Dejó la banca el ${fechaDeDia(mandato.cese)}`]
        .filter(Boolean)
        .join(" · ");
    const conQue = (mandato) => mandato.partido ?? (mandato.bloques.map((bloque) => bloque.nombre).join(" → ") || "—");
    return (_jsxs(_Fragment, { children: [_jsxs("p", { className: "nota", children: ["Seg\u00FAn la n\u00F3mina oficial ", textos.deLaCamara, ".", desde, " Votaciones y ausencias de cada mandato cuentan desde que asumi\u00F3 hasta que dej\u00F3 la banca.", paginaOficial && (_jsxs(_Fragment, { children: [" ", _jsx("a", { href: paginaOficial, target: "_blank", rel: "noreferrer", children: "Su p\u00E1gina en el sitio del Senado \u2197" })] }))] }), _jsx(DescargarDatos, { titulo: `Mandatos de ${nombre}`, detalle: textos.nombre, datos: () => ({
                    columnas: ["Inicio legal", "Fin legal", "Asumió", "Dejó la banca", "Provincia", camara === "senado" ? "Partido o alianza" : "Bloques", "Votaciones", "Ausencias", "Observaciones"],
                    filas: mandatos.map((mandato) => [
                        mandato.inicio,
                        mandato.fin,
                        mandato.asumio,
                        mandato.cese,
                        mandato.distrito,
                        conQue(mandato),
                        mandato.votaciones,
                        mandato.ausencias,
                        mandato.observaciones,
                    ]),
                }), fuentes: fuentes }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Per\u00EDodo" }), _jsx("th", { children: "Provincia" }), _jsx("th", { children: camara === "senado" ? "Partido o alianza" : "Bloques" }), _jsx("th", { className: "tabla__numero", children: "Votaciones" }), _jsx("th", { className: "tabla__numero", children: "Ausente" })] }) }), _jsx("tbody", { children: mandatos.map((mandato) => (_jsxs("tr", { children: [_jsxs("td", { children: [fechaDeDia(mandato.inicio), " \u2013 ", fechaDeDia(mandato.fin), detalle(mandato) && _jsx("small", { className: "tabla__extra", children: detalle(mandato) }), mandato.observaciones && _jsx("small", { className: "tabla__extra", children: mandato.observaciones })] }), _jsx("td", { children: mandato.distrito ?? "—" }), _jsx("td", { children: conQue(mandato) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(mandato.votaciones) }), _jsx("td", { className: "tabla__numero", children: mandato.votaciones === 0 ? "—" : formatearPorcentaje(mandato.ausencias, mandato.votaciones) })] }, `${mandato.idOficial}-${mandato.inicio}-${mandato.asumio}`))) })] }) })] }));
}
function Ficha({ camara, anios, id }) {
    const textos = CAMARAS[camara];
    const [mostrados, setMostrados] = useState(DE_A);
    const [filtroVoto, setFiltroVoto] = useState("todos");
    const [busqueda, setBusqueda] = useState("");
    const pedido = usePedido(`/api/votaciones/legisladores/${id}?camara=${camara}&anios=${anios.join(",")}`);
    // Se abre desde otras secciones o entrando directo a /legislador/...: la ficha queda a la vista.
    useEffect(() => irASeccion("legisladores"), []);
    if (pedido.estado === "cargando")
        return _jsx("p", { className: "aviso", children: "Cargando la ficha\u2026" });
    if (pedido.estado === "error")
        return _jsxs("p", { className: "aviso aviso--error", children: ["No encontramos a ese ", textos.legislador, "."] });
    const { legislador, bloques, bloquesGrandes, mandatos, misiones, viajesNacionales, historial, fuentes } = pedido.datos;
    const ausencias = historial.filter((voto) => voto.voto === "ausente").length;
    const comparables = historial.filter((voto) => voto.conSuBloque !== null);
    const conSuBloque = comparables.filter((voto) => voto.conSuBloque).length;
    const filtro = normalizar(busqueda.trim());
    const filtrados = historial.filter((voto) => FILTROS_VOTO[filtroVoto].cumple(voto.voto, voto.conSuBloque) && (!filtro || normalizar(voto.titulo).includes(filtro)));
    // Al cambiar un filtro se vuelve a mostrar desde el principio.
    const filtrar = (cambiar) => {
        cambiar();
        setMostrados(DE_A);
    };
    return (_jsxs("div", { className: "panel", children: [_jsxs("header", { className: "panel__encabezado", children: [_jsx("h3", { children: legislador.nombre }), _jsx("button", { type: "button", className: "atajo", onClick: () => cambiarLink({ legislador: null }), children: "Cerrar \u2715" })] }), _jsx("h4", { className: "panel__subtitulo", children: "Bloques por los que pas\u00F3" }), _jsxs("p", { className: "nota", children: ["Toda su trayectoria ", textos.enLaCamara, " seg\u00FAn las actas, no solo los a\u00F1os elegidos."] }), _jsx("ol", { className: "trayectoria", children: bloques.map((tramo) => (_jsxs("li", { children: [_jsx("strong", { children: tramo.nombre }), _jsxs("span", { className: "nota", children: [formatearFecha(tramo.desde), " \u2013 ", formatearFecha(tramo.hasta), " \u00B7 ", formatearNumero(tramo.votaciones), " votaciones", tramo.distrito && ` · ${tramo.distrito}`] })] }, `${tramo.nombre}-${tramo.desde}`))) }), _jsx("h4", { className: "panel__subtitulo", children: "Mandatos" }), _jsx(Mandatos, { camara: camara, nombre: legislador.nombre, mandatos: mandatos, fuentes: fuentes }), camara === "diputados" && (_jsxs(_Fragment, { children: [_jsx("h4", { className: "panel__subtitulo", children: "Misiones oficiales al exterior" }), _jsx(Misiones, { nombre: legislador.nombre, misiones: misiones, fuentes: fuentes }), _jsx("h4", { className: "panel__subtitulo", children: "Viajes dentro del pa\u00EDs" }), _jsx(ViajesNacionales, { nombre: legislador.nombre, viajesNacionales: viajesNacionales, fuentes: fuentes })] })), historial.length === 0 ? (_jsxs("p", { className: "aviso", children: ["No figura en votaciones nominales de ", describirAnios(anios), ".", " ", bloques.length > 0 ? (_jsx("button", { type: "button", className: "enlace", onClick: () => cambiarAniosDelLink(aniosDeTrayectoria(bloques)), children: "Ver sus a\u00F1os en la c\u00E1mara" })) : ("Elegí otros años arriba para ver su historial.")] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "numeros", children: [_jsx(NumeroGrande, { etiqueta: "Votaciones", valor: historial.length, detalle: `Nominales, en ${describirAnios(anios)}` }), _jsx(NumeroGrande, { etiqueta: "Ausente", valor: Math.round((ausencias / historial.length) * 100), sufijo: "%", detalle: `${formatearNumero(ausencias)} de ${formatearNumero(historial.length)} votaciones` }), comparables.length > 0 && (_jsx(NumeroGrande, { etiqueta: "Vot\u00F3 con su bloque", valor: Math.round((conSuBloque / comparables.length) * 100), sufijo: "%", detalle: "De sus votos emitidos, cu\u00E1ntos coincidieron con la mayor\u00EDa de su bloque" }))] }), _jsx("h4", { className: "panel__subtitulo", children: "Historial de votos" }), _jsxs("div", { className: "filtros", children: [_jsxs("label", { children: ["Su voto", " ", _jsx("select", { value: filtroVoto, onChange: (evento) => filtrar(() => setFiltroVoto(evento.target.value)), children: Object.entries(FILTROS_VOTO).map(([id, opcion]) => (_jsx("option", { value: id, children: opcion.nombre }, id))) })] }), _jsxs("label", { className: "filtros__busqueda", children: ["Buscar en el t\u00EDtulo", " ", _jsx("input", { type: "search", value: busqueda, onChange: (evento) => filtrar(() => setBusqueda(evento.target.value)), placeholder: "ej. presupuesto" })] })] }), _jsxs("p", { className: "nota", children: [formatearNumero(Math.min(mostrados, filtrados.length)), " de ", formatearNumero(filtrados.length), " votaciones", filtrados.length < historial.length && ` (de ${formatearNumero(historial.length)} en total)`, ", de la m\u00E1s nueva a la m\u00E1s vieja. \"\u2014\" en \"con su bloque\": no vot\u00F3, o su bloque estaba partido o era de una persona.", bloquesGrandes.length > 0 &&
                                ` A la derecha, qué votó la mayoría de los ${bloquesGrandes.length} bloques con más votos en estas votaciones: "Partido" si empató, vacío si ese bloque no existía.`] }), _jsx(DescargarDatos, { titulo: `Votos de ${legislador.nombre}`, detalle: [describirAnios(anios), filtroVoto !== "todos" && FILTROS_VOTO[filtroVoto].nombre, filtro && `"${busqueda.trim()}"`]
                            .filter(Boolean)
                            .join(" · "), datos: () => ({
                            columnas: ["Acta", "Fecha y hora", "Título", "Resultado", "Su voto", "Bloque", "Con su bloque", ...bloquesGrandes, "Acta oficial"],
                            filas: filtrados.map((voto) => [
                                voto.actaId,
                                fechaParaPlanilla(voto.fechaHora),
                                voto.titulo,
                                voto.resultado,
                                NOMBRE_VOTO[voto.voto],
                                voto.bloque,
                                CON_SU_BLOQUE(voto.conSuBloque),
                                ...bloquesGrandes.map((bloque) => {
                                    const postura = voto.posturas[bloque];
                                    return postura ? NOMBRE_POSTURA[postura] : null;
                                }),
                                voto.urlActaOficial,
                            ]),
                        }), fuentes: fuentes }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Fecha" }), _jsx("th", { children: "T\u00EDtulo" }), _jsx("th", { children: "Su voto" }), _jsx("th", { children: "Bloque" }), _jsx("th", { children: "Con su bloque" }), bloquesGrandes.map((bloque) => (_jsx("th", { className: "tabla__postura", children: bloque }, bloque))), _jsx("th", { children: "Votaci\u00F3n" })] }) }), _jsx("tbody", { children: filtrados.slice(0, mostrados).map((voto) => (_jsxs("tr", { children: [_jsx("td", { className: "tabla__fecha", children: formatearFecha(voto.fechaHora) }), _jsx("td", { children: voto.titulo }), _jsxs("td", { className: "tabla__postura", children: [_jsx("span", { className: `leyenda__marca voto--${voto.voto}` }), " ", NOMBRE_VOTO[voto.voto]] }), _jsx("td", { children: voto.bloque }), _jsx("td", { children: CON_SU_BLOQUE(voto.conSuBloque) }), bloquesGrandes.map((bloque) => {
                                                const postura = voto.posturas[bloque];
                                                return (_jsx("td", { className: "tabla__postura", children: postura && (_jsxs(_Fragment, { children: [_jsx("span", { className: `leyenda__marca voto--${postura === "partido" ? "sin_votar" : postura}` }), " ", NOMBRE_POSTURA[postura]] })) }, bloque));
                                            }), _jsxs("td", { className: "tabla__acta", children: [_jsx(EnlaceTablero, { cambios: { acta: String(voto.actaId) }, children: "Por bloque" }), " · ", _jsx("a", { href: voto.urlActaOficial, target: "_blank", rel: "noreferrer", children: "Acta \u2197" })] })] }, voto.actaId))) })] }) }), mostrados < filtrados.length && (_jsxs("button", { type: "button", className: "atajo", onClick: () => setMostrados(mostrados + DE_A), children: ["Mostrar ", DE_A, " m\u00E1s"] }))] })), _jsx(Fuentes, { fuentes: fuentes })] }));
}
// Vista por legislador: buscador sobre quienes votaron en los años elegidos y su ficha (queda en el link, /legislador/...).
export function Legisladores({ camara, anios }) {
    const textos = CAMARAS[camara];
    const [busqueda, setBusqueda] = useState("");
    const elegido = idDelLegislador(useParametroDelLink("legislador"));
    const pedido = usePedido(`/api/votaciones/legisladores?camara=${camara}&anios=${anios.join(",")}`);
    const legisladores = pedido.estado === "listo" ? pedido.datos.legisladores : [];
    const filtro = normalizar(busqueda.trim());
    const coincidencias = filtro
        ? legisladores.filter((legislador) => normalizar(`${legislador.nombre} ${legislador.distrito ?? ""}`).includes(filtro))
        : [];
    return (_jsxs(Seccion, { id: "legisladores", titulo: `Buscá un ${textos.legislador}`, bajada: "Su recorrido por los bloques y c\u00F3mo vot\u00F3 en cada votaci\u00F3n nominal de los a\u00F1os elegidos, con el link al acta oficial de cada una.", children: [_jsx("div", { className: "filtros", children: _jsxs("label", { className: "filtros__busqueda", children: ["Nombre o provincia", " ", _jsx("input", { type: "search", value: busqueda, onChange: (evento) => setBusqueda(evento.target.value), placeholder: "ej. apellido", "aria-describedby": "legisladores-cuantos" })] }) }), pedido.estado === "cargando" && _jsxs("p", { className: "aviso", children: ["Cargando ", textos.legisladores, "\u2026"] }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer la lista. Prob\u00E1 de nuevo en un rato." }), pedido.estado === "listo" && (_jsxs("p", { className: "nota", id: "legisladores-cuantos", children: [formatearNumero(legisladores.length), " ", textos.legisladores, " votaron en ", describirAnios(anios), ".", filtro && ` ${formatearNumero(coincidencias.length)} coinciden con la búsqueda.`] })), coincidencias.length > 0 && (_jsx("ul", { className: "sugerencias", children: coincidencias.slice(0, MAXIMO_SUGERENCIAS).map((legislador) => (_jsxs("li", { children: [_jsx(EnlaceTablero, { cambios: { legislador: legisladorEnLink(legislador.id, legislador.nombre) }, alElegir: () => setBusqueda(""), children: legislador.nombre }), _jsxs("span", { className: "nota", children: [legislador.ultimoBloque, legislador.distrito && ` · ${legislador.distrito}`, " \u00B7 ", formatearNumero(legislador.votaciones), " votaciones"] })] }, legislador.id))) })), elegido !== null && _jsx(Ficha, { camara: camara, anios: anios, id: elegido }, `${camara}-${elegido}`)] }));
}
