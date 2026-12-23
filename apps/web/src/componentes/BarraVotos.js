import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { formatearNumero } from "../formato";
export const NOMBRE_VOTO = {
    afirmativo: "Afirmativo",
    negativo: "Negativo",
    abstencion: "Abstención",
    ausente: "Ausente",
    presidente: "Presidente",
    sin_votar: "Sin votar",
};
// Orden fijo en la barra: primero lo que se votó, después quienes no votaron.
export const ORDEN_VOTOS = ["afirmativo", "negativo", "abstencion", "ausente", "presidente", "sin_votar"];
// Una fila de votos (de un bloque o de toda la cámara) partida por opción, con texto alternativo para lectores de pantalla.
// `proporcion` (0 a 1) achica la barra según el tamaño del bloque frente al más grande, para que se vea cuánto pesa cada uno.
export function BarraVotos({ conteo, proporcion = 1 }) {
    const partes = ORDEN_VOTOS.filter((voto) => conteo[voto] > 0);
    return (_jsx("div", { className: "barra-votos", style: { width: `${proporcion * 100}%` }, role: "img", "aria-label": partes.map((voto) => `${NOMBRE_VOTO[voto]}: ${formatearNumero(conteo[voto])}`).join(", "), children: partes.map((voto) => (_jsx("span", { className: `barra-votos__parte voto--${voto}`, style: { flexGrow: conteo[voto] }, title: `${NOMBRE_VOTO[voto]}: ${formatearNumero(conteo[voto])}` }, voto))) }));
}
export function LeyendaVotos() {
    return (_jsxs("ul", { className: "leyenda leyenda--envolver", children: [ORDEN_VOTOS.slice(0, 4).map((voto) => (_jsxs("li", { children: [_jsx("span", { className: `leyenda__marca voto--${voto}` }), NOMBRE_VOTO[voto]] }, voto))), _jsxs("li", { children: [_jsx("span", { className: "leyenda__marca voto--presidente" }), "Presidente o sin votar"] })] }));
}
