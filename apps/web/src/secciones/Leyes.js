import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { avisoSinGasto } from "../componentes/coberturaGasto";
import { GraficoPorAnio } from "../componentes/GraficoPorAnio";
import { useMontos } from "../componentes/montos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { formatearMontoCorto, formatearNumero } from "../formato";
// Se muestran siempre los tres juntos: cada división sola cuenta una historia parcial.
const COSTOS = [
    {
        clave: "porLey",
        nombre: "Costo por ley",
        detalle: "Gasto del Congreso dividido las leyes sancionadas",
        calcular: (fila) => dividir(fila.gastoCongreso, fila.leyes),
    },
    {
        clave: "porArticulo",
        nombre: "Costo por artículo",
        detalle: "Gasto del Congreso dividido los artículos de esas leyes",
        calcular: (fila) => dividir(fila.gastoCongreso, fila.articulos),
    },
    {
        clave: "porSesion",
        nombre: "Costo por sesión de Diputados",
        detalle: "Gasto de Diputados dividido sus sesiones con votación nominal",
        calcular: (fila) => dividir(fila.gastoDiputados, fila.sesionesDiputados),
    },
];
const dividir = (monto, divisor) => (monto === null || divisor === 0 ? null : monto / divisor);
function armarFilas({ leyes, gasto, votaciones, anios }) {
    return leyes.anios
        .filter((fila) => anios.includes(fila.anio))
        .map((fila) => {
        const delAnio = gasto.find((otra) => otra.anio === fila.anio);
        const factor = delAnio?.factorPesosConstantes ?? null;
        return {
            ...fila,
            gastoCongreso: delAnio && factor !== null ? delAnio.congreso.devengado * factor : null,
            gastoDiputados: delAnio && factor !== null ? delAnio.porCamara.diputados * factor : null,
            sesionesDiputados: votaciones.find((otra) => otra.anio === fila.anio)?.sesiones ?? 0,
        };
    });
}
function DesgloseAnio({ fila, conGasto }) {
    const { formatoDe } = useMontos();
    const promedio = fila.leyes - fila.sinConteo === 0 ? 0 : fila.articulos / (fila.leyes - fila.sinConteo);
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "numeros", children: [_jsx(NumeroGrande, { etiqueta: "Leyes sancionadas", valor: fila.leyes, detalle: fila.enCurso ? "Año en curso: las publicadas hasta hoy" : "Publicadas en el Boletín Oficial" }), _jsx(NumeroGrande, { etiqueta: "Art\u00EDculos", valor: fila.articulos, detalle: `${formatearNumero(promedio)} por ley en promedio` })] }), _jsx("div", { className: "numeros", children: COSTOS.map((costo) => {
                    const valor = costo.calcular(fila);
                    return valor === null ? null : (_jsx(NumeroGrande, { etiqueta: costo.nombre, valor: valor, formato: formatoDe("$"), moneda: "$", detalle: costo.detalle }, costo.clave));
                }) }), conGasto && fila.gastoCongreso === null && _jsxs("p", { className: "aviso", children: ["Sin gasto ajustado por inflaci\u00F3n para ", fila.anio, ": no calculamos el costo."] })] }));
}
// Leyes del año, sus artículos y lo que cuesta cada una: el cruce de plata contra resultados.
export function Leyes(props) {
    const { leyes, anios, primerAnioGasto, pesosConstantesDe, onElegirAnio } = props;
    const sinGasto = avisoSinGasto(anios, primerAnioGasto);
    const { formatoDe } = useMontos();
    const filas = armarFilas(props);
    const aniosSinLeyes = anios.filter((anio) => !filas.some((fila) => fila.anio === anio));
    const sinPublicar = filas.flatMap((fila) => fila.sinPublicar);
    const sinConteo = filas.reduce((total, fila) => total + fila.sinConteo, 0);
    // Cada gráfico de costo muestra solo los años en los que se puede calcular (con gasto y con divisor).
    const filasDe = (costo) => filas.flatMap((fila) => {
        const valor = costo.calcular(fila);
        return valor === null ? [] : [{ anio: fila.anio, enCurso: fila.enCurso, valor }];
    });
    return (_jsxs(Seccion, { id: "leyes", titulo: anios.length > 1 ? "Leyes y costo por ley a lo largo del tiempo" : "Leyes sancionadas y cuánto cuesta cada una", bajada: _jsxs(_Fragment, { children: [leyes.aclaracion, " El costo es el gasto de todo el a\u00F1o dividido, en pesos de ", pesosConstantesDe?.anio ?? "hoy", ": el Congreso tambi\u00E9n controla, debate y trabaja en comisiones, as\u00ED que no todo ese gasto es para hacer leyes. En el detalle, cada ley tiene el link a su texto oficial."] }), fuentes: leyes.fuentes, children: [sinGasto && _jsxs("p", { className: "aviso", children: [sinGasto, " Por eso no calculamos el costo por ley de esos a\u00F1os."] }), aniosSinLeyes.length > 0 && _jsxs("p", { className: "aviso", children: ["Sin leyes cargadas para ", aniosSinLeyes.join(", "), "."] }), anios.length > 1 ? (_jsxs("div", { className: "graficos", children: [_jsx(GraficoPorAnio, { titulo: "Leyes sancionadas por a\u00F1o", filas: filas, series: [{ clave: "leyes", nombre: "Leyes", color: "var(--serie-1)" }], onElegirAnio: onElegirAnio }), _jsx(GraficoPorAnio, { titulo: "Art\u00EDculos sancionados por a\u00F1o", filas: filas, series: [{ clave: "articulos", nombre: "Artículos", color: "var(--serie-3)" }], onElegirAnio: onElegirAnio }), COSTOS.map((costo) => (_jsx(GraficoPorAnio, { titulo: `${costo.nombre} (pesos de ${pesosConstantesDe?.anio ?? "hoy"})`, filas: filasDe(costo), series: [{ clave: "valor", nombre: costo.nombre, color: "var(--serie-2)" }], formato: formatoDe("$"), formatoEje: formatearMontoCorto, onElegirAnio: onElegirAnio }, costo.clave)))] })) : (filas.map((fila) => _jsx(DesgloseAnio, { fila: fila, conGasto: primerAnioGasto !== null && fila.anio >= primerAnioGasto }, fila.anio))), sinPublicar.length > 0 && (_jsxs("p", { className: "nota", children: ["N\u00FAmeros de ley sancionados que no figuran publicados: ", sinPublicar.join(", "), ". Una ley recibe n\u00FAmero al sancionarse; si el Poder Ejecutivo la veta por completo, no se publica y no se cuenta ac\u00E1."] })), sinConteo > 0 && (_jsxs("p", { className: "nota", children: [sinConteo === 1 ? "Una ley no tiene" : `${sinConteo} leyes no tienen`, " su texto disponible en la fuente: cuentan como ley pero no suman art\u00EDculos."] }))] }));
}
