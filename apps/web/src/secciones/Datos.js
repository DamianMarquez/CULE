import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect } from "react";
import { usePedido } from "../api";
import { CAMARAS } from "../camaras";
const URL_MCP = `${window.location.origin}/mcp`;
const Enlaces = ({ archivo, texto }) => (_jsxs(_Fragment, { children: [texto, " (", _jsx("a", { href: `/datos/${archivo.nombre}.csv`, download: true, children: "CSV" }), " \u00B7 ", _jsx("a", { href: `/datos/${archivo.nombre}.json`, download: true, children: "JSON" }), ")"] }));
// Datos abiertos: cada conjunto en CSV y JSON, agrupado por cámara, con sus columnas y la licencia.
export function Datos() {
    const pedido = usePedido("/api/datos");
    const listo = pedido.estado === "listo";
    // /datos#mcp: el ancla existe recién cuando llega el catálogo.
    useEffect(() => {
        if (listo && window.location.hash)
            document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
    }, [listo]);
    return (_jsxs("section", { className: "pagina pagina--texto", "aria-labelledby": "datos-titulo", children: [_jsx("h1", { id: "datos-titulo", children: "Datos abiertos" }), pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando el cat\u00E1logo\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer el cat\u00E1logo. Prob\u00E1 de nuevo en un rato." }), pedido.estado === "listo" && (_jsxs(_Fragment, { children: [_jsxs("p", { className: "pagina__bajada", children: ["Todo lo que muestra CULE, para descargar en CSV (se abre en Excel) o JSON. Licencia", " ", _jsx("a", { href: pedido.datos.licencia.url, target: "_blank", rel: "noreferrer license", children: pedido.datos.licencia.nombre }), ": usalos libremente citando a CULE y a la fuente oficial."] }), _jsxs("p", { children: [pedido.datos.licencia.cita, " Se actualizan una vez por d\u00EDa y cada fila trae la fuente original, que es la que vale."] }), pedido.datos.conjuntos.map((conjunto) => {
                        const camaras = [...new Set(conjunto.archivos.map((archivo) => archivo.camara))];
                        return (_jsxs("div", { children: [_jsx("h2", { children: conjunto.titulo }), _jsx("p", { children: conjunto.descripcion }), _jsx("ul", { children: camaras.map((camara) => (_jsxs("li", { children: [camara && `${CAMARAS[camara].nombre}: `, conjunto.archivos
                                                .filter((archivo) => archivo.camara === camara)
                                                .map((archivo, i) => (_jsxs("span", { children: [i > 0 && ", ", _jsx(Enlaces, { archivo: archivo, texto: archivo.anio ? String(archivo.anio) : "todo" })] }, archivo.nombre)))] }, camara ?? "todo"))) }), _jsxs("details", { className: "desplegable", children: [_jsx("summary", { children: "Columnas" }), _jsx("div", { className: "tabla-contenedor", children: _jsxs("table", { className: "tabla", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Columna" }), _jsx("th", { children: "Qu\u00E9 es" })] }) }), _jsx("tbody", { children: conjunto.columnas.map((columna) => (_jsxs("tr", { children: [_jsx("td", { children: _jsx("code", { children: columna.nombre }) }), _jsx("td", { children: columna.descripcion })] }, columna.nombre))) })] }) })] })] }, conjunto.id));
                    }), _jsx("h2", { id: "mcp", children: "Para asistentes de IA (MCP)" }), _jsxs("p", { children: ["Claude, ChatGPT y otros asistentes pueden consultar estos datos directamente, con la fuente oficial de cada uno, conect\u00E1ndose a", " ", _jsx("code", { children: URL_MCP }), " (servidor MCP p\u00FAblico, de solo lectura y sin registro)."] }), _jsxs("ul", { children: [_jsx("li", { children: "Claude: Configuraci\u00F3n \u203A Conectores \u203A Agregar conector personalizado, y peg\u00E1 la direcci\u00F3n." }), _jsx("li", { children: "ChatGPT: con el modo desarrollador activado, cre\u00E1 una aplicaci\u00F3n con esa direcci\u00F3n." }), _jsxs("li", { children: ["Claude Code: ", _jsxs("code", { children: ["claude mcp add --transport http cule ", URL_MCP] })] })] }), _jsx("p", { children: "Permite buscar legisladores y c\u00F3mo votaron, votaciones, bloques, leyes y el gasto del Congreso. Hasta 60 consultas por minuto." })] }))] }));
}
