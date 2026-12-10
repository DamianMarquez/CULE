import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMontos } from "./montos";
// Junto al filtro de años: ver la plata resumida en millones o con todos sus ceros, y si el cambio suena.
export function OpcionesMontos() {
    const { completos, conSonido, cambiarCompletos, cambiarSonido } = useMontos();
    return (_jsxs("div", { className: "opciones-montos", children: [_jsxs("label", { className: "opciones-montos__completos", children: [_jsx("input", { type: "checkbox", checked: completos, onChange: (evento) => cambiarCompletos(evento.target.checked) }), "Ver montos completos"] }), _jsx("button", { type: "button", className: "atajo", "aria-pressed": conSonido, title: conSonido ? "Silenciar el sonido al cambiar" : "Activar el sonido al cambiar", onClick: () => cambiarSonido(!conSonido), children: conSonido ? "🔊 Con sonido" : "🔇 Sin sonido" })] }));
}
