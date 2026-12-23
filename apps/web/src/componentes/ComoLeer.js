import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// Explicación plegada debajo de cada gráfico: qué es cada eje o color y qué no dice el gráfico.
export function ComoLeer({ children, titulo = "¿Cómo leer el gráfico?" }) {
    return (_jsxs("details", { className: "como-leer", children: [_jsx("summary", { children: titulo }), _jsx("div", { className: "como-leer__texto", children: children })] }));
}
