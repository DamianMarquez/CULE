import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { usePedido } from "../api";
import { BarraVotos, LeyendaVotos } from "../componentes/BarraVotos";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS } from "../camaras";
import { describirAnios, fechaParaPlanilla, formatearFecha, formatearIndice, formatearNumero, formatearPorcentaje } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { cambiarLink, irASeccion, legisladorEnLink, useParametroDelLink } from "../navegacion";
import { BloquesPorProvincia } from "./BloquesPorProvincia";
import { CoincidenciaBloques } from "./CoincidenciaBloques";
// Barra chica dentro de una celda, para comparar porcentajes de un vistazo sin perder el número. `texto` reemplaza al
// porcentaje cuando la medida se escribe de otra forma (un índice de 0 a 1).
function Medidor({ parte, total, texto }) {
    if (total === 0)
        return _jsx("span", { className: "nota", children: "Sin dato" });
    return (_jsxs("span", { className: "medidor", children: [_jsx("span", { className: "medidor__barra", children: _jsx("span", { style: { width: `${(parte / total) * 100}%` } }) }), texto ?? formatearPorcentaje(parte, total)] }));
}
const DE_A = 20;
// Votaciones en que el bloque no votó todo junto, de la más partida a la menos.
function Partidas({ camara, anios, nombre }) {
    const [mostradas, setMostradas] = useState(DE_A);
    const pedido = usePedido(`/api/votaciones/bloques/partidas?camara=${camara}&anios=${anios.join(",")}&nombre=${encodeURIComponent(nombre)}`);
    if (pedido.estado === "cargando")
        return _jsx("p", { className: "aviso", children: "Cargando votaciones\u2026" });
    if (pedido.estado === "error")
        return _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer las votaciones. Prob\u00E1 de nuevo en un rato." });
    const { votaciones } = pedido.datos;
    if (votaciones.length === 0)
        return _jsxs("p", { className: "nota", children: ["En ", describirAnios(anios), " vot\u00F3 todo junto cada vez que tuvo 2 o m\u00E1s presentes."] });
    return (_jsxs(_Fragment, { children: [_jsxs("p", { className: "nota", children: [formatearNumero(votaciones.length), votaciones.length === 200 && " o más", " votaciones en que sus integrantes presentes no votaron todos igual, de la m\u00E1s partida a la menos. La barra muestra c\u00F3mo se repartieron sus votos."] }), _jsx(LeyendaVotos, {}), _jsx(DescargarDatos, { titulo: `Votaciones en que se partió ${nombre}`, detalle: `${CAMARAS[camara].nombre} · ${describirAnios(anios)}`, datos: () => ({
                    columnas: ["Acta", "Fecha y hora", "Título", "Resultado", "Afirmativos del bloque", "Negativos del bloque", "Abstenciones del bloque", "Ausentes del bloque"],
                    filas: votaciones.map((votacion) => [
                        votacion.actaId,
                        fechaParaPlanilla(votacion.fechaHora),
                        votacion.titulo,
                        votacion.resultado,
                        votacion.afirmativos,
                        votacion.negativos,
                        votacion.abstenciones,
                        votacion.ausencias,
                    ]),
                }) }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Fecha" }), _jsx("th", { children: "T\u00EDtulo" }), _jsx("th", { children: "Votos del bloque" }), _jsx("th", { children: "Votaci\u00F3n" })] }) }), _jsx("tbody", { children: votaciones.slice(0, mostradas).map((votacion) => {
                                const conteo = {
                                    afirmativo: votacion.afirmativos,
                                    negativo: votacion.negativos,
                                    abstencion: votacion.abstenciones,
                                    ausente: votacion.ausencias,
                                    presidente: 0,
                                    sin_votar: 0,
                                };
                                return (_jsxs("tr", { children: [_jsx("td", { className: "tabla__fecha", children: formatearFecha(votacion.fechaHora) }), _jsx("td", { children: votacion.titulo }), _jsxs("td", { className: "tabla__barra", children: [_jsx(BarraVotos, { conteo: conteo }), _jsxs("small", { className: "tabla__extra", children: [votacion.afirmativos, " afirm. \u00B7 ", votacion.negativos, " neg.", votacion.abstenciones > 0 && ` · ${votacion.abstenciones} abst.`] })] }), _jsx("td", { className: "tabla__acta", children: _jsx(EnlaceTablero, { cambios: { acta: String(votacion.actaId) }, children: "Ver" }) })] }, votacion.actaId));
                            }) })] }) }), mostradas < votaciones.length && (_jsxs("button", { type: "button", className: "atajo", onClick: () => setMostradas(mostradas + DE_A), children: ["Mostrar ", DE_A, " m\u00E1s"] }))] }));
}
function Integrantes({ camara, anios, nombre }) {
    const textos = CAMARAS[camara];
    const pedido = usePedido(`/api/votaciones/bloques/integrantes?camara=${camara}&anios=${anios.join(",")}&nombre=${encodeURIComponent(nombre)}`);
    return (_jsxs("div", { className: "panel", id: "bloque-elegido", children: [_jsxs("header", { className: "panel__encabezado", children: [_jsxs("h3", { children: [nombre, " en ", describirAnios(anios)] }), _jsx("button", { type: "button", className: "atajo", onClick: () => cambiarLink({ bloque: null }), children: "Cerrar \u2715" })] }), pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando integrantes\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer los integrantes. Prob\u00E1 de nuevo en un rato." }), pedido.estado === "listo" && (_jsxs(_Fragment, { children: [_jsxs("p", { className: "nota", children: [formatearNumero(pedido.datos.integrantes.length), " ", textos.legisladores, " votaron con este bloque. Toc\u00E1 un nombre para ver su historial completo. \"Con su bloque\": de sus votos emitidos, cu\u00E1ntos coincidieron con la mayor\u00EDa del bloque."] }), _jsx(DescargarDatos, { titulo: `Integrantes de ${nombre}`, detalle: `${textos.nombre} · ${describirAnios(anios)}`, datos: () => ({
                            columnas: [textos.columna, "Provincia", "Votaciones", "Ausencias", "Votos emitidos comparables", "Con su bloque"],
                            filas: pedido.datos.integrantes.map((integrante) => [
                                integrante.nombre,
                                integrante.distrito,
                                integrante.votaciones,
                                integrante.ausencias,
                                integrante.comparables,
                                integrante.conSuBloque,
                            ]),
                        }), fuentes: pedido.datos.fuentes }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: textos.columna }), _jsx("th", { children: "Provincia" }), _jsx("th", { className: "tabla__numero", children: "Votaciones" }), _jsx("th", { children: "Presente" }), _jsx("th", { children: "Con su bloque" })] }) }), _jsx("tbody", { children: pedido.datos.integrantes.map((integrante) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx(EnlaceTablero, { cambios: { legislador: legisladorEnLink(integrante.id, integrante.nombre) }, children: integrante.nombre }) }), _jsx("td", { children: integrante.distrito ?? "—" }), _jsx("td", { className: "tabla__numero", children: formatearNumero(integrante.votaciones) }), _jsx("td", { children: _jsx(Medidor, { parte: integrante.votaciones - integrante.ausencias, total: integrante.votaciones }) }), _jsx("td", { children: _jsx(Medidor, { parte: integrante.conSuBloque, total: integrante.comparables }) })] }, integrante.id))) })] }) })] })), _jsx("h4", { className: "panel__subtitulo", children: "En qu\u00E9 votaciones se parti\u00F3" }), _jsx(Partidas, { camara: camara, anios: anios, nombre: nombre })] }));
}
const VISTAS = {
    lista: "Lista de bloques",
    coincidencia: "Coincidencia entre bloques",
    provincias: "Por provincia",
};
// Vista por bloque: quiénes votaron juntos, cuánto se mantuvieron unidos y cuánto estuvieron presentes.
export function Bloques({ camara, anios }) {
    const textos = CAMARAS[camara];
    const elegido = useParametroDelLink("bloque");
    const [vista, setVista] = useState("lista");
    const pedido = usePedido(`/api/votaciones/bloques?camara=${camara}&anios=${anios.join(",")}`);
    const datos = pedido.estado === "listo" ? pedido.datos : null;
    const bloques = datos?.bloques ?? [];
    const emitidos = bloques.reduce((total, bloque) => total + bloque.emitidos, 0);
    const alineados = bloques.reduce((total, bloque) => total + bloque.alineados, 0);
    const comparables = bloques.reduce((total, bloque) => total + bloque.votacionesComparables, 0);
    const unanimes = bloques.reduce((total, bloque) => total + bloque.unanimes, 0);
    const elegir = (nombre) => {
        cambiarLink({ bloque: nombre === elegido ? null : nombre });
        if (nombre !== elegido)
            irASeccion("bloque-elegido");
    };
    return (_jsxs(Seccion, { id: "bloques", titulo: `Bloques ${textos.deLaCamara}`, bajada: `El bloque es el que figura en el acta al momento de votar, no el partido por el que fue electo cada ${textos.legislador}: ` +
            "si alguien se cambió de bloque, sus votos cuentan para el bloque de cada momento. Los nombres cambian con los años y se " +
            "muestran como los publica la Cámara.", fuentes: datos?.fuentes, children: [pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando bloques\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer los bloques. Prob\u00E1 de nuevo en un rato." }), datos && bloques.length > 0 && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "numeros", children: [_jsx(NumeroGrande, { etiqueta: "Bloques que votaron", valor: bloques.length, detalle: `En ${describirAnios(anios)}` }), _jsx(NumeroGrande, { etiqueta: "Bloques de una sola persona", valor: bloques.filter((bloque) => bloque.integrantes === 1).length, detalle: "Unipersonales" }), _jsx(NumeroGrande, { etiqueta: "Votos con la mayor\u00EDa de su bloque", valor: Math.round((alineados / Math.max(emitidos, 1)) * 100), sufijo: "%", detalle: "De los votos emitidos, cu\u00E1ntos coincidieron con lo que vot\u00F3 la mayor\u00EDa de su bloque" }), _jsx(NumeroGrande, { etiqueta: "Votaciones en que un bloque vot\u00F3 todo junto", valor: Math.round((unanimes / Math.max(comparables, 1)) * 100), sufijo: "%", detalle: "Contando cada bloque con 2 o m\u00E1s presentes en cada votaci\u00F3n" })] }), _jsx("div", { className: "opciones", role: "group", "aria-label": "Qu\u00E9 ver de los bloques", children: Object.keys(VISTAS).map((opcion) => (_jsx("button", { type: "button", className: "chip", "aria-pressed": vista === opcion, onClick: () => setVista(opcion), children: VISTAS[opcion] }, opcion))) }), vista === "coincidencia" && _jsx(CoincidenciaBloques, { camara: camara, anios: anios, bloques: bloques }), vista === "provincias" && _jsx(BloquesPorProvincia, { camara: camara, anios: anios }), vista === "lista" && (_jsxs(_Fragment, { children: [_jsx("p", { className: "nota", children: "Toc\u00E1 un bloque para ver sus integrantes y en qu\u00E9 votaciones se parti\u00F3." }), _jsx(DescargarDatos, { titulo: `Bloques ${textos.deLaCamara}`, detalle: describirAnios(anios), datos: () => ({
                                    columnas: [
                                        "Bloque",
                                        "Bancas promedio",
                                        "Integrantes",
                                        "Votaciones",
                                        "Votos emitidos",
                                        "Votos con la mayoría del bloque",
                                        "Votaciones con 2 o más presentes",
                                        "Votaciones en que votó todo junto",
                                        "Índice de Rice",
                                        "Votos",
                                        "Ausencias",
                                    ],
                                    filas: bloques.map((bloque) => [
                                        bloque.nombre,
                                        Math.round(bloque.bancasPromedio * 10) / 10,
                                        bloque.integrantes,
                                        bloque.votaciones,
                                        bloque.emitidos,
                                        bloque.alineados,
                                        bloque.votacionesComparables,
                                        bloque.unanimes,
                                        bloque.rice,
                                        bloque.votos,
                                        bloque.ausencias,
                                    ]),
                                }) }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Bloque" }), _jsx("th", { className: "tabla__numero", title: "Bancas que tuvo en promedio en cada votaci\u00F3n", children: "Bancas" }), _jsx("th", { className: "tabla__numero", title: `${textos.legisladores} distintos que votaron con el bloque`, children: "Integrantes" }), _jsx("th", { className: "tabla__numero", children: "Votaciones" }), _jsx("th", { title: "De los votos emitidos por sus integrantes, cu\u00E1ntos coincidieron con la mayor\u00EDa del bloque", children: "Votos con la mayor\u00EDa" }), _jsx("th", { title: "De las votaciones con 2 o m\u00E1s presentes, en cu\u00E1ntas todos votaron igual", children: "Vot\u00F3 todo junto" }), _jsx("th", { title: "Promedio de |afirmativos \u2212 negativos| / (afirmativos + negativos): 1 = todos igual, 0 = mitad y mitad", children: "\u00CDndice de Rice" }), _jsx("th", { children: "Presente" })] }) }), _jsx("tbody", { children: bloques.map((bloque) => (_jsxs("tr", { className: bloque.nombre === elegido ? "tabla__fila--elegida" : undefined, children: [_jsx("td", { children: _jsx("button", { type: "button", className: "enlace", "aria-pressed": bloque.nombre === elegido, onClick: () => elegir(bloque.nombre), children: bloque.nombre }) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(Math.round(bloque.bancasPromedio)) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(bloque.integrantes) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(bloque.votaciones) }), _jsx("td", { children: _jsx(Medidor, { parte: bloque.alineados, total: bloque.emitidos }) }), _jsx("td", { children: _jsx(Medidor, { parte: bloque.unanimes, total: bloque.votacionesComparables }) }), _jsx("td", { children: bloque.rice === null ? _jsx("span", { className: "nota", children: "Sin dato" }) : _jsx(Medidor, { parte: bloque.rice, total: 1, texto: formatearIndice(bloque.rice) }) }), _jsx("td", { children: _jsx(Medidor, { parte: bloque.votos - bloque.ausencias, total: bloque.votos }) })] }, bloque.nombre))) })] }) }), _jsxs(ComoLeer, { titulo: "\u00BFC\u00F3mo leer la cohesi\u00F3n?", children: [_jsx("p", { children: "Hay tres formas de medir cu\u00E1n unido vota un bloque, y cada una cuenta algo distinto. Todas usan solo las votaciones en que el bloque tuvo 2 o m\u00E1s integrantes presentes: los bloques de una sola persona no tienen cohesi\u00F3n." }), _jsxs("ul", { children: [_jsxs("li", { children: [_jsx("strong", { children: "Votos con la mayor\u00EDa" }), ": de todos los votos emitidos (afirmativo, negativo o abstenci\u00F3n) por sus integrantes, qu\u00E9 parte coincidi\u00F3 con lo que vot\u00F3 la mayor\u00EDa del bloque. Un bloque grande con pocos disidentes queda alto."] }), _jsxs("li", { children: [_jsx("strong", { children: "Vot\u00F3 todo junto" }), ": en qu\u00E9 parte de las votaciones todos sus presentes votaron igual. Es la m\u00E1s exigente: un solo voto distinto ya cuenta como partido."] }), _jsxs("li", { children: [_jsx("strong", { children: "\u00CDndice de Rice" }), ": la medida que usa la ciencia pol\u00EDtica. En cada votaci\u00F3n, la diferencia entre afirmativos y negativos dividida por su suma (1 = todos igual, 0 = mitad y mitad), promediada. No cuenta abstenciones."] })] }), _jsx("p", { children: "Que un bloque vote unido no es bueno ni malo: tambi\u00E9n depende de qu\u00E9 se vot\u00F3 y de cu\u00E1ntas votaciones salieron por unanimidad." })] }), elegido && _jsx(Integrantes, { camara: camara, anios: anios, nombre: elegido }, elegido)] }))] })), datos && bloques.length === 0 && _jsxs("p", { className: "aviso", children: ["Sin votaciones nominales ", textos.enLaCamara, " en ", describirAnios(anios), "."] })] }));
}
