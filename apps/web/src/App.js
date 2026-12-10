import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect } from "react";
import { usePedido } from "./api";
import { OpcionesMontos } from "./componentes/OpcionesMontos";
import { SelectorAnios } from "./componentes/SelectorAnios";
import { anioActualArgentina } from "./formato";
import { cambiarAniosDelLink, rutaDe, useAniosDelLink, usePantalla } from "./navegacion";
import { Actividad } from "./secciones/Actividad";
import { AvisoLegal } from "./secciones/AvisoLegal";
import { DetalleLeyes } from "./secciones/DetalleLeyes";
import { DetalleVotaciones } from "./secciones/DetalleVotaciones";
import { Gasto } from "./secciones/Gasto";
import { Leyes } from "./secciones/Leyes";
import { Portada } from "./secciones/Portada";
import { Presentismo } from "./secciones/Presentismo";
import { Proximamente } from "./secciones/Proximamente";
import { Votaciones } from "./secciones/Votaciones";
const ANIO_ACTUAL = anioActualArgentina();
const MENU = [
    { pantalla: "tablero", nombre: "Tablero" },
    { pantalla: "proximamente", nombre: "Próximamente" },
    { pantalla: "aviso-legal", nombre: "Aviso legal" },
];
// Del primer año con datos hasta el actual, sin huecos: un año sin datos se ve como tal, no desaparece.
function aniosDisponibles(...conDatos) {
    const primero = Math.min(ANIO_ACTUAL, ...conDatos.flatMap((resumen) => resumen?.anios.map((fila) => fila.anio) ?? []));
    return Array.from({ length: ANIO_ACTUAL - primero + 1 }, (_, i) => primero + i);
}
function Tablero() {
    // Los años viven en el link; sin años válidos, el año en curso.
    const delLink = useAniosDelLink().filter((anio) => anio <= ANIO_ACTUAL);
    const seleccionados = delLink.length > 0 ? delLink : [ANIO_ACTUAL];
    const resumen = usePedido("/api/votaciones/resumen");
    const datos = resumen.estado === "listo" ? resumen.datos : null;
    const pedidoGasto = usePedido("/api/gasto/resumen");
    const gasto = pedidoGasto.estado === "listo" ? pedidoGasto.datos : null;
    const gastoSeleccionado = gasto?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
    const primerAnioGasto = gasto?.anios[0]?.anio ?? null;
    const pedidoLeyes = usePedido("/api/leyes/resumen");
    const leyes = pedidoLeyes.estado === "listo" ? pedidoLeyes.datos : null;
    const elegirAnio = (anio) => cambiarAniosDelLink([anio]);
    const filas = datos?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
    const aniosSinDatos = seleccionados.filter((anio) => !filas.some((fila) => fila.anio === anio));
    return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "filtro-anios", children: [_jsx(SelectorAnios, { disponibles: aniosDisponibles(datos, gasto, leyes), seleccionados: seleccionados, anioActual: ANIO_ACTUAL, onCambio: cambiarAniosDelLink }), _jsx(OpcionesMontos, {})] }), [resumen, pedidoGasto, pedidoLeyes].some((pedido) => pedido.estado === "error") && (_jsx("p", { className: "aviso aviso--error", children: "No pudimos traer los datos. Prob\u00E1 de nuevo en un rato." })), _jsx(Portada, { anios: seleccionados, filas: filas, gasto: gastoSeleccionado, primerAnioGasto: primerAnioGasto, leyes: leyes?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [], fuentesLeyes: leyes?.fuentes ?? [], fuentesGasto: gasto?.fuentes ?? [], fuentesIpc: gasto?.fuentesIndicadores.ipc ?? [], pesosConstantesDe: gasto?.pesosConstantesDe ?? null }), gasto && _jsx(Gasto, { resumen: gasto, anios: seleccionados, onElegirAnio: elegirAnio }), leyes && (_jsx(Leyes, { leyes: leyes, gasto: gastoSeleccionado, primerAnioGasto: primerAnioGasto, votaciones: filas, pesosConstantesDe: gasto?.pesosConstantesDe ?? null, anios: seleccionados, onElegirAnio: elegirAnio })), datos && (_jsx(Votaciones, { filas: filas, aniosSinDatos: aniosSinDatos, aclaracion: datos.aclaracion, variosAnios: seleccionados.length > 1, onElegirAnio: elegirAnio })), _jsx(Actividad, { anios: seleccionados }), _jsx(Presentismo, { anios: seleccionados }), _jsx(DetalleLeyes, { anios: seleccionados }), _jsx(DetalleVotaciones, { anios: seleccionados })] }));
}
export function App() {
    const pantalla = usePantalla();
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [pantalla]);
    return (_jsxs(_Fragment, { children: [_jsxs("header", { className: "barra", children: [_jsx("a", { className: "marca", href: rutaDe("tablero"), children: "Cule.ar" }), _jsx("nav", { className: "menu", "aria-label": "Secciones del sitio", children: MENU.map((item) => (_jsx("a", { href: rutaDe(item.pantalla), "aria-current": item.pantalla === pantalla ? "page" : undefined, children: item.nombre }, item.pantalla))) })] }), _jsxs("main", { children: [pantalla === "tablero" && _jsx(Tablero, {}), pantalla === "proximamente" && _jsx(Proximamente, {}), pantalla === "aviso-legal" && _jsx(AvisoLegal, {})] }), _jsxs("footer", { className: "pie", children: ["Cule.ar es un proyecto independiente que solo muestra informaci\u00F3n p\u00FAblica. Cada dato tiene el link a su fuente original, que es la que vale. ", _jsx("a", { href: rutaDe("aviso-legal"), children: "Aviso legal" }), "."] })] }));
}
