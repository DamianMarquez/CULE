import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { usePedido } from "../api";
import { BarraVotos } from "../componentes/BarraVotos";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS } from "../camaras";
import { formatearFecha, formatearNumero } from "../formato";
const CANTIDAD = 6;
const RESULTADO = { afirmativo: "Aprobada", negativo: "Rechazada" };
// Lo último que se votó en la cámara, en tarjetas: no depende de los años elegidos arriba.
export function UltimasVotaciones({ camara }) {
    const pedido = usePedido(`/api/votaciones/ultimas?camara=${camara}&limite=${CANTIDAD}`);
    const votaciones = pedido.estado === "listo" ? pedido.datos.votaciones : [];
    if (pedido.estado === "listo" && votaciones.length === 0)
        return null;
    return (_jsxs(Seccion, { id: "ultimas", titulo: `Últimas votaciones ${CAMARAS[camara].enLaCamara}`, bajada: "Las m\u00E1s recientes, sin importar los a\u00F1os elegidos arriba. Toc\u00E1 una para ver c\u00F3mo vot\u00F3 cada bloque y cada provincia.", fuentes: votaciones.map((votacion) => votacion.fuente), children: [pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando las \u00FAltimas votaciones\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer las \u00FAltimas votaciones. Prob\u00E1 de nuevo en un rato." }), _jsx("ul", { className: "tarjetas", children: votaciones.map((votacion) => (_jsxs("li", { className: "tarjeta", children: [_jsxs("p", { className: "tarjeta__encabezado", children: [_jsx("span", { children: formatearFecha(votacion.fechaHora) }), votacion.resultado && _jsx("span", { className: `etiqueta etiqueta--${votacion.resultado}`, children: RESULTADO[votacion.resultado] })] }), _jsx(EnlaceTablero, { cambios: { acta: String(votacion.actaId) }, children: votacion.titulo }), _jsx(BarraVotos, { conteo: { afirmativo: votacion.afirmativos, negativo: votacion.negativos, abstencion: votacion.abstenciones, ausente: votacion.ausentes, presidente: 0, sin_votar: 0 } }), _jsxs("p", { className: "nota", children: [formatearNumero(votacion.afirmativos), " a favor \u00B7 ", formatearNumero(votacion.negativos), " en contra \u00B7 ", formatearNumero(votacion.abstenciones), " abst. \u00B7", " ", formatearNumero(votacion.ausentes), " aus."] })] }, votacion.actaId))) })] }));
}
