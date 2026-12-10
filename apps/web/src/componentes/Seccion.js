import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Fuentes } from "./Fuentes";
export function Seccion({ id, titulo, bajada, fuentes = [], children }) {
    return (_jsxs("section", { className: "seccion", id: id, "aria-labelledby": `${id}-titulo`, children: [_jsx("h2", { id: `${id}-titulo`, children: titulo }), bajada && _jsx("p", { className: "seccion__bajada", children: bajada }), children, _jsx(Fuentes, { fuentes: fuentes })] }));
}
