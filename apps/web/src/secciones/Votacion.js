import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { usePedido } from "../api";
import { BarraVotos, LeyendaVotos, NOMBRE_VOTO, ORDEN_VOTOS } from "../componentes/BarraVotos";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { Hemiciclo } from "../componentes/Hemiciclo";
import { Fuentes } from "../componentes/Fuentes";
import { CAMARAS } from "../camaras";
import { formatearFecha, formatearNumero, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { FlujoVotacion } from "../componentes/FlujoVotacion";
import { cambiarLink, legisladorEnLink } from "../navegacion";
const cerrar = () => cambiarLink({ acta: null });
const SIN_VOTOS = { afirmativo: 0, negativo: 0, abstencion: 0, ausente: 0, presidente: 0, sin_votar: 0 };
const totalDe = (grupo) => Object.values(grupo).reduce((suma, valor) => suma + valor, 0);
// Mismo conteo que por bloque, pero por la provincia por la que figura cada uno, de la más grande a la más chica.
function porProvincia(votos) {
    const grupos = new Map();
    for (const { distrito, voto } of votos) {
        const nombre = distrito ?? "Sin provincia informada";
        const grupo = grupos.get(nombre) ?? { nombre, ...SIN_VOTOS };
        grupo[voto] += 1;
        grupos.set(nombre, grupo);
    }
    return [...grupos.values()].sort((a, b) => totalDe(b) - totalDe(a) || a.nombre.localeCompare(b.nombre));
}
const AGRUPAR = {
    bloque: { nombre: "Por bloque", nota: "El bloque es el que figura en el acta al momento de votar. El largo de cada barra es el tamaño del bloque." },
    provincia: { nombre: "Por provincia", nota: "La provincia por la que figura cada uno en el acta. El largo de cada barra es cuántas bancas tiene." },
};
// Vista por votación, en una ventana sobre el tablero: resultado, cómo votó cada bloque y cada legislador, y el acta oficial.
// El acta queda en el link (/votacion/diputados/4512), así se puede compartir.
export function Votacion({ camara, actaId }) {
    const ventana = useRef(null);
    const [busqueda, setBusqueda] = useState("");
    const [agrupar, setAgrupar] = useState("bloque");
    const pedido = usePedido(`/api/votaciones/acta/${actaId}?camara=${camara}`);
    const textos = CAMARAS[camara];
    useEffect(() => {
        ventana.current?.showModal();
    }, []);
    const datos = pedido.estado === "listo" ? pedido.datos : null;
    const grupos = datos ? (agrupar === "bloque" ? datos.bloques : porProvincia(datos.votos)) : [];
    const masGrande = Math.max(1, ...grupos.map(totalDe));
    const enTotal = datos?.bloques.reduce((suma, bloque) => {
        for (const voto of Object.keys(SIN_VOTOS))
            suma[voto] += bloque[voto];
        return suma;
    }, { ...SIN_VOTOS });
    const filtro = normalizar(busqueda.trim());
    const votos = (datos?.votos ?? []).filter((voto) => !filtro || normalizar(`${voto.nombre} ${voto.bloque} ${voto.distrito ?? ""}`).includes(filtro));
    return (_jsxs("dialog", { ref: ventana, className: "ventana", "aria-labelledby": "votacion-titulo", onClose: cerrar, children: [_jsxs("header", { className: "ventana__encabezado", children: [_jsx("h2", { id: "votacion-titulo", children: datos ? datos.votacion.titulo : `Votación ${actaId}` }), _jsx("button", { type: "button", className: "atajo", onClick: () => ventana.current?.close(), "aria-label": "Cerrar", children: "\u2715" })] }), pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando la votaci\u00F3n\u2026" }), pedido.estado === "error" && _jsxs("p", { className: "aviso aviso--error", children: ["No encontramos esa votaci\u00F3n ", textos.enLaCamara, "."] }), datos && (_jsxs(_Fragment, { children: [_jsxs("p", { className: "nota", children: [formatearFecha(datos.votacion.fechaHora), " \u00B7 Per\u00EDodo ", datos.votacion.periodo, ", reuni\u00F3n ", datos.votacion.reunion, datos.votacion.tipoMayoria && ` · Mayoría: ${datos.votacion.tipoMayoria}`, datos.votacion.presidente && ` · Presidió: ${datos.votacion.presidente}`, " \u00B7", " ", _jsxs("a", { href: datos.votacion.urlActaOficial, target: "_blank", rel: "noreferrer", children: ["Acta oficial ", datos.votacion.actaId, " \u2197"] }), " · ", _jsx("a", { href: `/poroteo?camara=${camara}&acta=${actaId}`, children: "Usar como punto de partida del poroteo" })] }), _jsxs("p", { className: `resultado resultado--${datos.votacion.resultado ?? "sin-dato"}`, children: [datos.votacion.resultado === "afirmativo" && "✓ Aprobada (resultado afirmativo)", datos.votacion.resultado === "negativo" && "✗ Rechazada (resultado negativo)", datos.votacion.resultado === null && "Resultado sin dato en el acta", _jsxs("span", { children: [formatearNumero(datos.votacion.afirmativos), " a favor \u00B7 ", formatearNumero(datos.votacion.negativos), " en contra \u00B7", " ", formatearNumero(datos.votacion.abstenciones), " abstenciones \u00B7 ", formatearNumero(datos.votacion.ausentes), " ausentes"] })] }), enTotal && (_jsxs(_Fragment, { children: [_jsx("h3", { className: "ventana__subtitulo", children: "Qui\u00E9nes estaban y c\u00F3mo votaron" }), _jsx(FlujoVotacion, { conteo: enTotal }), _jsx("h3", { className: "ventana__subtitulo", children: "Banca por banca" }), _jsx(Hemiciclo, { titulo: datos.votacion.titulo, bloques: datos.bloques, votos: datos.votos, fuentes: [datos.votacion.fuente], columna: textos.columna })] })), _jsxs("div", { className: "ventana__titulo-con-opciones", children: [_jsxs("h3", { className: "ventana__subtitulo", children: ["C\u00F3mo vot\u00F3 cada ", agrupar === "bloque" ? "bloque" : "provincia"] }), _jsx("div", { className: "opciones", role: "group", "aria-label": "Agrupar los votos", children: Object.keys(AGRUPAR).map((opcion) => (_jsx("button", { type: "button", className: "chip", "aria-pressed": agrupar === opcion, onClick: () => setAgrupar(opcion), children: AGRUPAR[opcion].nombre }, opcion))) })] }), _jsx("p", { className: "nota", children: AGRUPAR[agrupar].nota }), _jsx(DescargarDatos, { titulo: `${datos.votacion.titulo} ${AGRUPAR[agrupar].nombre.toLowerCase()}`, detalle: `Acta ${datos.votacion.actaId} ${textos.deLaCamara}`, datos: () => ({
                            columnas: [agrupar === "bloque" ? "Bloque" : "Provincia", ...ORDEN_VOTOS.map((voto) => NOMBRE_VOTO[voto])],
                            filas: grupos.map((grupo) => [grupo.nombre, ...ORDEN_VOTOS.map((voto) => grupo[voto])]),
                        }), fuentes: [datos.votacion.fuente] }), _jsx(LeyendaVotos, {}), _jsx("ul", { className: "bloques-votacion", children: grupos.map((bloque) => (_jsxs("li", { children: [_jsxs("span", { className: "bloques-votacion__nombre", children: [bloque.nombre, _jsx("small", { children: [
                                                `${formatearNumero(bloque.afirmativo)} afirm.`,
                                                `${formatearNumero(bloque.negativo)} neg.`,
                                                bloque.abstencion > 0 && `${formatearNumero(bloque.abstencion)} abst.`,
                                                bloque.ausente > 0 && `${formatearNumero(bloque.ausente)} aus.`,
                                            ]
                                                .filter(Boolean)
                                                .join(" · ") })] }), _jsx(BarraVotos, { conteo: bloque, proporcion: totalDe(bloque) / masGrande })] }, bloque.nombre))) }), _jsx(ComoLeer, { children: _jsxs("p", { children: ["Cada fila es un ", agrupar === "bloque" ? "bloque" : "provincia", " y su largo, cu\u00E1ntas bancas tiene: la m\u00E1s larga es la m\u00E1s grande. Los colores muestran c\u00F3mo se repartieron sus votos. Una fila de un solo color vot\u00F3 toda igual; una con varios colores se parti\u00F3."] }) }), _jsxs("details", { className: "desplegable", children: [_jsxs("summary", { children: ["C\u00F3mo vot\u00F3 cada ", textos.legislador, " (", formatearNumero(datos.votos.length), ")"] }), _jsxs("div", { className: "filtros", children: [_jsxs("label", { className: "filtros__busqueda", children: ["Buscar", " ", _jsx("input", { type: "search", value: busqueda, onChange: (evento) => setBusqueda(evento.target.value), placeholder: "nombre, bloque o provincia" })] }), _jsx(DescargarDatos, { titulo: `${datos.votacion.titulo} voto por voto`, detalle: [`Acta ${datos.votacion.actaId} ${textos.deLaCamara}`, filtro && `"${busqueda.trim()}"`].filter(Boolean).join(" · "), datos: () => ({
                                            columnas: [textos.columna, "Bloque", "Provincia", "Voto"],
                                            filas: votos.map((voto) => [voto.nombre, voto.bloque, voto.distrito, NOMBRE_VOTO[voto.voto]]),
                                        }), fuentes: [datos.votacion.fuente] })] }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: textos.columna }), _jsx("th", { children: "Bloque" }), _jsx("th", { children: "Provincia" }), _jsx("th", { children: "Voto" })] }) }), _jsx("tbody", { children: votos.map((voto) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx(EnlaceTablero, { cambios: { legislador: legisladorEnLink(voto.id, voto.nombre), acta: null }, children: voto.nombre }) }), _jsx("td", { children: voto.bloque }), _jsx("td", { children: voto.distrito ?? "—" }), _jsxs("td", { children: [_jsx("span", { className: `leyenda__marca voto--${voto.voto}` }), " ", NOMBRE_VOTO[voto.voto]] })] }, voto.id))) })] }) })] }), _jsx(Fuentes, { fuentes: [datos.votacion.fuente] })] }))] }));
}
