import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// Lugar reservado para una medida que todavía no tiene datos cargados.
export function DatosPendientes({ titulo, queMuestra, fuenteEsperada }) {
    return (_jsxs("article", { className: "pendiente", children: [_jsxs("header", { children: [_jsx("h3", { children: titulo }), _jsx("span", { className: "etiqueta", children: "Datos pendientes" })] }), _jsx("p", { children: queMuestra }), _jsxs("p", { className: "pendiente__fuente", children: ["Fuente prevista: ", fuenteEsperada] })] }));
}
