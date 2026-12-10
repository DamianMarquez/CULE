import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { avisoSinGasto } from "../componentes/coberturaGasto";
import { Fuentes } from "../componentes/Fuentes";
import { useMontos } from "../componentes/montos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { describirAnios, formatearNumero } from "../formato";
const sumar = (filas, clave) => filas.reduce((total, fila) => total + fila[clave], 0);
// Lo primero que ve el ciudadano: pocos números grandes para los años elegidos.
export function Portada({ anios, filas, gasto, primerAnioGasto, leyes, fuentesLeyes, fuentesGasto, fuentesIpc, pesosConstantesDe }) {
    // Pesos de años distintos solo se suman ajustados por inflación. Sin IPC para algún año, se muestra el último elegido.
    const { completos, formatoDe } = useMontos();
    const enMillones = completos ? "" : ". M = millones de pesos";
    const ultimoGasto = gasto[gasto.length - 1];
    const sumable = gasto.length > 1 && pesosConstantesDe !== null && gasto.every((fila) => fila.factorPesosConstantes !== null);
    const totalAjustado = gasto.reduce((total, fila) => total + fila.congreso.devengado * (fila.factorPesosConstantes ?? 0), 0);
    const enCurso = filas.some((fila) => fila.enCurso);
    const sinGasto = avisoSinGasto(anios, primerAnioGasto);
    const periodo = `${describirAnios(anios)}${enCurso ? " (año en curso)" : ""}`;
    return (_jsxs("section", { className: "portada", "aria-labelledby": "portada-titulo", children: [_jsx("h1", { id: "portada-titulo", children: "\u00BFCu\u00E1nto cuesta el Congreso y qu\u00E9 produce?" }), _jsxs("p", { className: "portada__bajada", children: [periodo, ". Datos p\u00FAblicos, cada uno con su fuente a la vista."] }), _jsxs("div", { className: "numeros", children: [sumable && (_jsx(NumeroGrande, { etiqueta: `Gasto del Congreso ${describirAnios(gasto.map((fila) => fila.anio))}`, valor: totalAjustado, formato: formatoDe("$"), moneda: "$", detalle: `Suma de los años ajustada por inflación, en pesos de ${pesosConstantesDe.anio}${enMillones}` })), ultimoGasto && !sumable && (_jsx(NumeroGrande, { etiqueta: `Gasto del Congreso en ${ultimoGasto.anio}`, valor: ultimoGasto.congreso.devengado, formato: formatoDe("$"), moneda: "$", detalle: `${ultimoGasto.enCurso ? "Año en curso: lo gastado hasta hoy" : "Senado, Diputados y servicios comunes"}${enMillones}` })), _jsx(NumeroGrande, { etiqueta: "Leyes sancionadas", valor: leyes.reduce((total, fila) => total + fila.leyes, 0), detalle: `Con ${formatearNumero(leyes.reduce((total, fila) => total + fila.articulos, 0))} artículos en total` }), _jsx(NumeroGrande, { etiqueta: "Votaciones nominales", valor: sumar(filas, "votaciones"), detalle: "En Diputados, con registro de c\u00F3mo vot\u00F3 cada uno" }), _jsx(NumeroGrande, { etiqueta: "Sesiones con votaci\u00F3n", valor: sumar(filas, "sesiones"), detalle: "Reuniones de Diputados en las que se vot\u00F3" })] }), sinGasto && _jsx("p", { className: "aviso", children: sinGasto }), _jsx(Fuentes, { fuentes: [...fuentesGasto, ...(leyes.length > 0 ? fuentesLeyes : []), ...(sumable ? fuentesIpc : []), ...filas.flatMap((fila) => fila.fuentes)] }), _jsx("p", { className: "aclaracion", children: "El Congreso no solo hace leyes: tambi\u00E9n controla al Poder Ejecutivo, debate, trabaja en comisiones y aprueba declaraciones y resoluciones. Estos n\u00FAmeros miden solo una parte de su trabajo." })] }));
}
