import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createContext, useContext } from "react";
import { Fuentes } from "./Fuentes";
const ContextoSeccion = createContext({ titulo: "", fuentes: [] });
export const useSeccion = () => useContext(ContextoSeccion);
export function Seccion({ id, titulo, bajada, fuentes = [], children }) {
    return (_jsxs("section", { className: "seccion", id: id, "aria-labelledby": `${id}-titulo`, children: [_jsx("h2", { id: `${id}-titulo`, children: titulo }), bajada && _jsx("p", { className: "seccion__bajada", children: bajada }), _jsx(ContextoSeccion.Provider, { value: { titulo, fuentes }, children: children }), _jsx(Fuentes, { fuentes: fuentes })] }));
}
