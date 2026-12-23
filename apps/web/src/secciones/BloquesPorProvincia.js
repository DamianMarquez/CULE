import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { usePedido } from "../api";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { CAMARAS } from "../camaras";
import { describirAnios, formatearNumero } from "../formato";
// Columnas para los bloques con más legisladores; el resto se suma en "Otros" (en la descarga van todos).
const MAXIMO_COLUMNAS = 8;
// Cuántos legisladores de cada provincia votaron con cada bloque: una tabla de provincias por bloques.
export function BloquesPorProvincia({ camara, anios }) {
    const textos = CAMARAS[camara];
    const pedido = usePedido(`/api/votaciones/bloques/provincias?camara=${camara}&anios=${anios.join(",")}`);
    if (pedido.estado === "cargando")
        return _jsx("p", { className: "aviso", children: "Cargando bloques por provincia\u2026" });
    if (pedido.estado === "error")
        return _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer los bloques por provincia. Prob\u00E1 de nuevo en un rato." });
    const { provincias, fuentes } = pedido.datos;
    const totales = new Map();
    for (const { bloques } of provincias) {
        for (const { nombre, legisladores } of bloques)
            totales.set(nombre, (totales.get(nombre) ?? 0) + legisladores);
    }
    const todos = [...totales].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es")).map(([nombre]) => nombre);
    const columnas = todos.slice(0, MAXIMO_COLUMNAS);
    const hayOtros = todos.length > columnas.length;
    const filas = provincias.map(({ provincia, bloques }) => {
        const deBloque = new Map(bloques.map((bloque) => [bloque.nombre, bloque.legisladores]));
        const otros = bloques.filter((bloque) => !columnas.includes(bloque.nombre)).reduce((total, bloque) => total + bloque.legisladores, 0);
        return { provincia, valores: [...columnas.map((nombre) => deBloque.get(nombre) ?? 0), ...(hayOtros ? [otros] : [])], deBloque };
    });
    const maximo = Math.max(1, ...filas.flatMap((fila) => fila.valores));
    return (_jsxs(_Fragment, { children: [_jsxs("p", { className: "nota", children: ["Cu\u00E1ntos ", textos.legisladores, " de cada provincia votaron con cada bloque en ", describirAnios(anios), ". Si alguien cambi\u00F3 de bloque en esos a\u00F1os, cuenta en los dos."] }), _jsx(DescargarDatos, { titulo: `Bloques por provincia ${textos.enLaCamara}`, detalle: describirAnios(anios), datos: () => ({
                    columnas: ["Provincia", ...todos],
                    filas: filas.map((fila) => [fila.provincia, ...todos.map((nombre) => fila.deBloque.get(nombre) ?? 0)]),
                }), fuentes: fuentes }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "matriz matriz--provincias", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("td", {}), columnas.map((nombre) => (_jsx("th", { scope: "col", children: _jsx("span", { children: nombre }) }, nombre))), hayOtros && _jsx("th", { scope: "col", children: _jsxs("span", { children: ["Otros (", todos.length - columnas.length, ")"] }) })] }) }), _jsx("tbody", { children: filas.map((fila) => (_jsxs("tr", { children: [_jsx("th", { scope: "row", children: fila.provincia }), fila.valores.map((valor, i) => (_jsx("td", { children: _jsx("span", { className: `matriz__celda${valor === 0 ? " matriz__celda--cero" : ""}`, style: { "--intensidad": `${Math.round((valor / maximo) * 70)}%` }, children: valor === 0 ? "·" : formatearNumero(valor) }) }, i)))] }, fila.provincia))) })] }) }), _jsx(ComoLeer, { children: _jsxs("p", { children: ["Cada fila es una provincia y cada columna un bloque, de los que tuvieron m\u00E1s ", textos.legisladores, " a los que tuvieron menos. El n\u00FAmero es cu\u00E1ntas personas de esa provincia votaron con ese bloque; cuanto m\u00E1s intenso el color, m\u00E1s. Un punto quiere decir ninguna. Las provincias con m\u00E1s bancas tienen n\u00FAmeros m\u00E1s grandes: para comparar provincias, mir\u00E1 c\u00F3mo se reparte cada fila, no el n\u00FAmero suelto."] }) })] }));
}
