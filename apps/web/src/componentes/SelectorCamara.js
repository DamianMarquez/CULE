import { jsx as _jsx } from "react/jsx-runtime";
import { CAMARAS } from "../camaras";
// Qué cámara mirar: votaciones, bloques, legisladores y costo por sesión cambian con esta elección.
export function SelectorCamara({ camara, onCambio }) {
    return (_jsx("div", { className: "selector-camara", role: "group", "aria-label": "Eleg\u00ED la c\u00E1mara", children: Object.keys(CAMARAS).map((opcion) => (_jsx("button", { type: "button", className: "chip", "aria-pressed": opcion === camara, onClick: () => onCambio(opcion), children: CAMARAS[opcion].nombre }, opcion))) }));
}
