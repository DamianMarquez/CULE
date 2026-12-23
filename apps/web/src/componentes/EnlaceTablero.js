import { jsx as _jsx } from "react/jsx-runtime";
import { useUrlConCambios } from "../navegacion";
// Link real (con href) a otra vista del tablero: los buscadores lo siguen y se puede abrir en otra pestaña.
export function EnlaceTablero({ cambios, children, alElegir }) {
    return (_jsx("a", { className: "enlace", href: useUrlConCambios(cambios), onClick: alElegir, children: children }));
}
