import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { formatearMonto, formatearNumero } from "../formato";
import { useMontos } from "./montos";
import { useCambioDeEscala } from "./useCambioDeEscala";
import { useNumeroAnimado } from "./useNumeroAnimado";
export function NumeroGrande({ etiqueta, valor, detalle, sufijo = "", formato = formatearNumero, moneda }) {
    const animado = useNumeroAnimado(valor);
    const { completos } = useMontos();
    const enCambio = useCambioDeEscala(valor, completos);
    const mostrado = moneda && enCambio !== null ? formatearMonto(enCambio, moneda, true) : formato(animado);
    // Con todos los dígitos, la letra se ajusta al ancho de la tarjeta para que el número entre entero.
    const largo = moneda !== undefined && (completos || enCambio !== null);
    return (_jsxs("div", { className: "numero-grande", children: [_jsx("span", { className: "numero-grande__etiqueta", children: etiqueta }), _jsxs("span", { className: `numero-grande__valor${largo ? " numero-grande__valor--largo" : ""}`, "aria-label": `${formato(valor)}${sufijo}`, children: [mostrado, sufijo] }), detalle && _jsx("span", { className: "numero-grande__detalle", children: detalle })] }));
}
