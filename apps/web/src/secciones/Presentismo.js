import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePedido } from "../api";
import { AccionesGrafico } from "../componentes/AccionesGrafico";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { EJE_X, EJE_Y, TOOLTIP } from "../componentes/estiloGraficos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS } from "../camaras";
import { describirAnios, formatearNumero, formatearPorcentaje, mediana, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { legisladorEnLink } from "../navegacion";
// Dos formas de medir: faltar a una votación no es lo mismo que faltar a la sesión entera.
const MEDIDAS = {
    votaciones: {
        nombre: "Votaciones",
        proporcion: (legislador) => legislador.ausencias / legislador.votaciones,
        base: (legislador) => legislador.votaciones,
        // Con pocas votaciones o sesiones el porcentaje no dice mucho (alguien que asumió en diciembre): quedan fuera del gráfico.
        minimo: 20,
        unidad: "votaciones",
    },
    sesiones: {
        nombre: "Sesiones",
        proporcion: (legislador) => legislador.sesionesAusente / legislador.sesiones,
        base: (legislador) => legislador.sesiones,
        minimo: 5,
        unidad: "sesiones",
    },
};
// Columnas del ranking: cada una sabe cómo ordenar. Por defecto, de más a menos ausencias según la medida elegida.
const COLUMNAS = {
    nombre: { valor: (legislador) => legislador.nombre, numero: false },
    bloque: { valor: (legislador) => legislador.ultimoBloque, numero: false },
    provincia: { valor: (legislador) => legislador.distrito ?? "", numero: false },
    votaciones: { valor: (legislador) => legislador.votaciones, numero: true },
    ausenteVotaciones: { valor: MEDIDAS.votaciones.proporcion, numero: true },
    sesiones: { valor: (legislador) => legislador.sesiones, numero: true },
    ausenteSesiones: { valor: MEDIDAS.sesiones.proporcion, numero: true },
    aMedias: { valor: (legislador) => legislador.sesionesParcial, numero: true },
};
const COLUMNA_DE_MEDIDA = { votaciones: "ausenteVotaciones", sesiones: "ausenteSesiones" };
function ordenar(legisladores, columna, descendente) {
    const { valor } = COLUMNAS[columna];
    const comparar = (a, b) => {
        const [x, y] = [valor(a), valor(b)];
        return typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "es");
    };
    return [...legisladores].sort((a, b) => (descendente ? comparar(b, a) : comparar(a, b)) || a.nombre.localeCompare(b.nombre, "es"));
}
const opcionesDe = (valores) => [...new Set(valores.filter((valor) => Boolean(valor)))].sort((a, b) => a.localeCompare(b, "es"));
const TRAMOS = Array.from({ length: 10 }, (_, i) => `${i * 10}–${i * 10 + 10}%`);
const sumar = (legisladores, clave) => legisladores.reduce((total, legislador) => total + legislador[clave], 0);
export function Presentismo({ camara, anios }) {
    const textos = CAMARAS[camara];
    const [busqueda, setBusqueda] = useState("");
    const [bloque, setBloque] = useState("");
    const [provincia, setProvincia] = useState("");
    const [idMedida, setIdMedida] = useState("votaciones");
    // Sin columna elegida, se ordena por la medida de ausencias elegida arriba.
    const [orden, setOrden] = useState(null);
    const medida = MEDIDAS[idMedida];
    const lienzo = useRef(null);
    const pedido = usePedido(`/api/votaciones/presentismo?camara=${camara}&anios=${anios.join(",")}`);
    const datos = pedido.estado === "listo" ? pedido.datos : null;
    const legisladores = datos?.legisladores ?? [];
    const comparables = legisladores
        .filter((legislador) => medida.base(legislador) >= medida.minimo)
        .map((legislador) => ({ ...legislador, proporcion: medida.proporcion(legislador) }));
    const distribucion = TRAMOS.map((tramo, i) => ({
        tramo,
        legisladores: comparables.filter((legislador) => Math.min(Math.floor(legislador.proporcion * 10), 9) === i).length,
    }));
    const filtro = normalizar(busqueda.trim());
    const { columna, descendente } = orden ?? { columna: COLUMNA_DE_MEDIDA[idMedida], descendente: true };
    const visibles = ordenar(legisladores.filter((legislador) => (!filtro || normalizar(legislador.nombre).includes(filtro)) &&
        (!bloque || legislador.ultimoBloque === bloque) &&
        (!provincia || legislador.distrito === provincia)), columna, descendente);
    // Primer clic en una columna: números de mayor a menor, textos de la A a la Z. Segundo clic, al revés.
    const ordenarPor = (nueva) => setOrden({ columna: nueva, descendente: nueva === columna ? !descendente : COLUMNAS[nueva].numero });
    const encabezado = (id, nombre) => (_jsx("th", { className: COLUMNAS[id].numero ? "tabla__numero" : undefined, "aria-sort": id === columna ? (descendente ? "descending" : "ascending") : "none", children: _jsxs("button", { type: "button", className: "tabla__orden", onClick: () => ordenarPor(id), children: [nombre, _jsx("span", { "aria-hidden": "true", children: id === columna ? (descendente ? " ▼" : " ▲") : "" })] }) }, id));
    return (_jsxs(Seccion, { id: "presentismo", titulo: "Ausencias en votaciones y sesiones", bajada: "Faltar a una votación no es lo mismo que faltar a la sesión. Ausente a la sesión: no votó en ninguna de sus votaciones. " +
            "A medias: votó en algunas y en otras no, por ejemplo porque llegó tarde o se fue antes. " +
            "Ausente es lo que registra el acta, que no siempre distingue licencias ni misiones oficiales: revisá el caso en la fuente antes de sacar conclusiones.", fuentes: datos?.fuentes, children: [pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando ausencias\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer las ausencias. Prob\u00E1 de nuevo en un rato." }), datos && (_jsx("div", { className: "filtros", children: _jsxs("label", { children: ["Medir por", " ", _jsx("select", { value: idMedida, onChange: (evento) => {
                                setIdMedida(evento.target.value);
                                setOrden(null);
                            }, children: Object.entries(MEDIDAS).map(([id, opcion]) => (_jsx("option", { value: id, children: opcion.nombre }, id))) })] }) })), datos && comparables.length > 0 && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "numeros", children: [_jsx(NumeroGrande, { etiqueta: `Ausencia mediana a ${medida.unidad}`, valor: Math.round(mediana(comparables.map((legislador) => legislador.proporcion)) * 100), sufijo: "%", detalle: `La mitad de los ${textos.legisladores} está por debajo` }), _jsx(NumeroGrande, { etiqueta: `${textos.columnaPlural} con más del 30% de ausencias`, valor: comparables.filter((legislador) => legislador.proporcion > 0.3).length, detalle: `De ${formatearNumero(comparables.length)} con al menos ${medida.minimo} ${medida.unidad}` }), _jsx(NumeroGrande, { etiqueta: "Sesiones a medias", valor: Math.round((sumar(comparables, "sesionesParcial") / sumar(comparables, "sesiones")) * 100), sufijo: "%", detalle: `De las veces que un ${textos.legislador} estuvo en una sesión, cuántas votó solo una parte` })] }), _jsxs("figure", { className: "grafico", children: [_jsxs("figcaption", { className: "grafico__encabezado", children: [_jsxs("h3", { children: ["Cu\u00E1ntos ", textos.legisladores, " hay en cada tramo de ausencias a ", medida.unidad] }), _jsx(AccionesGrafico, { lienzo: lienzo, titulo: `Cuántos ${textos.legisladores} hay en cada tramo de ausencias a ${medida.unidad}`, detalle: `${describirAnios(anios)} · Con al menos ${medida.minimo} ${medida.unidad}`, datos: () => ({
                                            columnas: [`Ausencias a ${medida.unidad}`, textos.columnaPlural],
                                            filas: distribucion.map((fila) => [fila.tramo, fila.legisladores]),
                                        }) })] }), _jsx("div", { ref: lienzo, children: _jsx(ResponsiveContainer, { width: "100%", height: 240, children: _jsxs(BarChart, { data: distribucion, margin: { top: 8, right: 8, bottom: 0, left: 0 }, children: [_jsx(CartesianGrid, { vertical: false, stroke: "var(--grilla)" }), _jsx(XAxis, { dataKey: "tramo", ...EJE_X, interval: 0, fontSize: 11 }), _jsx(YAxis, { ...EJE_Y, allowDecimals: false }), _jsx(Tooltip, { ...TOOLTIP, formatter: (valor) => [formatearNumero(Number(valor)), textos.columnaPlural] }), _jsx(Bar, { dataKey: "legisladores", name: textos.columnaPlural, fill: "var(--serie-1)", radius: [4, 4, 0, 0], maxBarSize: 48 })] }) }) }), _jsx(ComoLeer, { children: _jsxs("p", { children: ["Cada barra junta a los ", textos.legisladores, " seg\u00FAn qu\u00E9 parte de ", medida.unidad, " faltaron: la primera, de 0 a 10%; la \u00FAltima, de 90 a 100%. La altura es cu\u00E1ntos ", textos.legisladores, " caen en ese tramo. Quedan afuera quienes tuvieron menos de", " ", medida.minimo, " ", medida.unidad, " (por ejemplo, quien asumi\u00F3 hace poco), porque con tan pocas el porcentaje no dice mucho. Para ver qui\u00E9n es qui\u00E9n, us\u00E1 el ranking de abajo."] }) })] })] })), datos && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "seccion__subtitulo-con-acciones", children: [_jsxs("h3", { className: "seccion__subtitulo", children: ["Ranking de ", textos.legisladores] }), _jsx(DescargarDatos, { titulo: `Ausencias de ${textos.legisladores}`, detalle: [describirAnios(anios), bloque, provincia, filtro && `"${busqueda.trim()}"`].filter(Boolean).join(" · "), datos: () => ({
                                    columnas: [textos.columna, "Bloque", "Provincia", "Votaciones", "Ausente a votaciones", "Sesiones", "Ausente a la sesión", "A medias"],
                                    filas: visibles.map((legislador) => [
                                        legislador.nombre,
                                        legislador.ultimoBloque,
                                        legislador.distrito,
                                        legislador.votaciones,
                                        legislador.ausencias,
                                        legislador.sesiones,
                                        legislador.sesionesAusente,
                                        legislador.sesionesParcial,
                                    ]),
                                }) })] }), _jsxs("div", { className: "filtros", children: [_jsxs("label", { className: "filtros__busqueda", children: ["Buscar ", textos.legislador, " ", _jsx("input", { type: "search", value: busqueda, onChange: (evento) => setBusqueda(evento.target.value), placeholder: "ej. apellido" })] }), _jsxs("label", { children: ["Bloque", " ", _jsxs("select", { value: bloque, onChange: (evento) => setBloque(evento.target.value), children: [_jsx("option", { value: "", children: "Todos" }), opcionesDe(legisladores.map((legislador) => legislador.ultimoBloque)).map((opcion) => (_jsx("option", { children: opcion }, opcion)))] })] }), _jsxs("label", { children: ["Provincia", " ", _jsxs("select", { value: provincia, onChange: (evento) => setProvincia(evento.target.value), children: [_jsx("option", { value: "", children: "Todas" }), opcionesDe(legisladores.map((legislador) => legislador.distrito)).map((opcion) => (_jsx("option", { children: opcion }, opcion)))] })] })] }), _jsxs("p", { className: "nota", children: [formatearNumero(visibles.length), " ", textos.legisladores, ". Toc\u00E1 el t\u00EDtulo de una columna para ordenar. Bloque y provincia: los \u00FAltimos con que vot\u00F3 en los a\u00F1os elegidos. Solo cuentan las sesiones con votaci\u00F3n nominal: una sesi\u00F3n que se cae por falta de qu\u00F3rum no tiene acta y no aparece. Todos los a\u00F1os salen de la misma fuente oficial de la C\u00E1mara, con el nombre que publica."] }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [encabezado("nombre", textos.columna), encabezado("bloque", "Bloque"), encabezado("provincia", "Provincia"), encabezado("votaciones", "Votaciones"), encabezado("ausenteVotaciones", "% ausente"), encabezado("sesiones", "Sesiones"), encabezado("ausenteSesiones", "Ausente a la sesión"), encabezado("aMedias", "A medias")] }) }), _jsx("tbody", { children: visibles.map((legislador) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx(EnlaceTablero, { cambios: { legislador: legisladorEnLink(legislador.id, legislador.nombre) }, children: legislador.nombre }) }), _jsx("td", { children: legislador.ultimoBloque }), _jsx("td", { children: legislador.distrito ?? "—" }), _jsx("td", { className: "tabla__numero", children: formatearNumero(legislador.votaciones) }), _jsx("td", { className: "tabla__numero", children: formatearPorcentaje(legislador.ausencias, legislador.votaciones) }), _jsx("td", { className: "tabla__numero", children: formatearNumero(legislador.sesiones) }), _jsxs("td", { className: "tabla__numero", children: [formatearNumero(legislador.sesionesAusente), " (", formatearPorcentaje(legislador.sesionesAusente, legislador.sesiones), ")"] }), _jsx("td", { className: "tabla__numero", children: formatearNumero(legislador.sesionesParcial) })] }, legislador.id))) })] }) })] }))] }));
}
