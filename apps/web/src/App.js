import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect } from "react";
import { usePedido } from "./api";
import { Buscador } from "./componentes/Buscador";
import { OpcionesMontos } from "./componentes/OpcionesMontos";
import { DatosPendientes } from "./componentes/DatosPendientes";
import { Seccion } from "./componentes/Seccion";
import { SelectorAnios } from "./componentes/SelectorAnios";
import { SelectorCamara } from "./componentes/SelectorCamara";
import { SelectorTema } from "./componentes/SelectorTema";
import { avisoAniosSinVotaciones, avisoCoberturaVotaciones, CAMARAS } from "./camaras";
import { anioActualArgentina } from "./formato";
import { PAGINAS_DE_TEMA, cambiarAniosDelLink, cambiarCamaraDelLink, rutaDe, useAniosDelLink, useCamaraDelLink, usePantalla, useParametroDelLink, useTemaDelLink, } from "./navegacion";
import { Acerca } from "./secciones/Acerca";
import { Actividad } from "./secciones/Actividad";
import { Bloques } from "./secciones/Bloques";
import { Comisiones } from "./secciones/Comisiones";
import { AvisoLegal } from "./secciones/AvisoLegal";
import { Contacto } from "./secciones/Contacto";
import { Datos } from "./secciones/Datos";
import { DetalleLeyes } from "./secciones/DetalleLeyes";
import { DetalleVotaciones } from "./secciones/DetalleVotaciones";
import { Gasto } from "./secciones/Gasto";
import { IntroTema } from "./secciones/IntroTema";
import { Legisladores } from "./secciones/Legisladores";
import { Ley } from "./secciones/Ley";
import { Leyes } from "./secciones/Leyes";
import { Portada } from "./secciones/Portada";
import { Poroteo } from "./secciones/Poroteo";
import { Presentacion } from "./secciones/Presentacion";
import { Presentismo } from "./secciones/Presentismo";
import { Presidencias } from "./secciones/Presidencias";
import { Proximamente } from "./secciones/Proximamente";
import { UltimasVotaciones } from "./secciones/UltimasVotaciones";
import { Votacion } from "./secciones/Votacion";
import { Votaciones } from "./secciones/Votaciones";
const ANIO_ACTUAL = anioActualArgentina();
const MENU = [
    { pantalla: "tablero", nombre: "Tablero" },
    { pantalla: "comisiones", nombre: "Comisiones" },
    { pantalla: "poroteo", nombre: "Poroteo" },
    { pantalla: "datos", nombre: "Datos abiertos" },
    { pantalla: "acerca", nombre: "Acerca de" },
    { pantalla: "proximamente", nombre: "Próximamente" },
    { pantalla: "contacto", nombre: "Contacto" },
    { pantalla: "aviso-legal", nombre: "Aviso legal" },
];
// Del primer año con datos hasta el actual, sin huecos: un año sin datos se ve como tal, no desaparece.
// Los años elegidos siempre quedan en la lista, aunque la cámara elegida no tenga datos en ellos.
function aniosDisponibles(seleccionados, ...conDatos) {
    const primero = Math.min(ANIO_ACTUAL, ...seleccionados, ...conDatos.flatMap((resumen) => resumen?.anios.map((fila) => fila.anio) ?? []));
    return Array.from({ length: ANIO_ACTUAL - primero + 1 }, (_, i) => primero + i);
}
// Mientras una cámara no tiene votaciones cargadas, se dice qué va a aparecer y de dónde sale.
function VotacionesPendientes({ camara }) {
    const textos = CAMARAS[camara];
    return (_jsx(Seccion, { id: "votaciones", titulo: `Votaciones ${textos.deLaCamara}`, children: _jsx("div", { className: "pendientes", children: _jsx(DatosPendientes, { titulo: `Votaciones, bloques y ${textos.legisladores}`, queMuestra: `Cada votación nominal ${textos.deLaCamara} con cómo votó cada bloque y cada ${textos.legislador}, la cohesión de los bloques y la ficha de cada ${textos.legislador}.`, fuenteEsperada: camara === "senado"
                    ? "Senado de la Nación, detalle de cada acta de votación (senado.gob.ar/votaciones), con el bloque al momento de votar."
                    : "Cámara de Diputados, Consulta de Votaciones (votaciones.hcdn.gob.ar)." }) }) }));
}
const SECCIONES_DE_TEMA = {
    costo: ["portada", "gasto", "leyes"],
    leyes: ["leyes", "detalleLeyes"],
    votaciones: ["votaciones"],
};
function Tablero() {
    // Los años viven en el link; sin años válidos, el año en curso.
    const delLink = useAniosDelLink().filter((anio) => anio <= ANIO_ACTUAL);
    const seleccionados = delLink.length > 0 ? delLink : [ANIO_ACTUAL];
    const camara = useCamaraDelLink();
    const actaElegida = Number(useParametroDelLink("acta")) || null;
    const leyElegida = Number(useParametroDelLink("ley")) || null;
    const tema = useTemaDelLink();
    const muestra = (seccion) => tema === null || SECCIONES_DE_TEMA[tema].includes(seccion);
    const resumen = usePedido(`/api/votaciones/resumen?camara=${camara}`);
    const datos = resumen.estado === "listo" ? resumen.datos : null;
    const pedidoGasto = usePedido("/api/gasto/resumen");
    const gasto = pedidoGasto.estado === "listo" ? pedidoGasto.datos : null;
    const gastoSeleccionado = gasto?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
    const primerAnioGasto = gasto?.anios[0]?.anio ?? null;
    const pedidoLeyes = usePedido("/api/leyes/resumen");
    const leyes = pedidoLeyes.estado === "listo" ? pedidoLeyes.datos : null;
    const elegirAnio = (anio) => cambiarAniosDelLink([anio]);
    const filas = datos?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
    // Una cámara sin ninguna votación cargada se muestra como pendiente, nunca como ceros.
    const camaraConDatos = datos !== null && datos.anios.length > 0;
    const avisos = datos
        ? [avisoAniosSinVotaciones(camara, datos.anios, seleccionados), avisoCoberturaVotaciones(camara, datos.anios, seleccionados)].filter((aviso) => aviso !== null)
        : [];
    return (_jsxs(_Fragment, { children: [tema ? _jsx(IntroTema, { tema: tema, camara: camara }) : _jsx(Presentacion, {}), _jsxs("div", { className: "filtro-anios", children: [_jsx(SelectorCamara, { camara: camara, onCambio: cambiarCamaraDelLink }), _jsx(SelectorAnios, { disponibles: aniosDisponibles(seleccionados, datos, gasto, leyes), seleccionados: seleccionados, anioActual: ANIO_ACTUAL, onCambio: cambiarAniosDelLink }), _jsx(OpcionesMontos, {})] }), [resumen, pedidoGasto, pedidoLeyes].some((pedido) => pedido.estado === "error") && (_jsx("p", { className: "aviso aviso--error", children: "No pudimos traer los datos. Prob\u00E1 de nuevo en un rato." })), muestra("portada") && (_jsx(Portada, { anios: seleccionados, camara: camara, filas: datos && !camaraConDatos ? null : filas, gasto: gastoSeleccionado, primerAnioGasto: primerAnioGasto, leyes: leyes?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [], fuentesLeyes: leyes?.fuentes ?? [], fuentesGasto: gasto?.fuentes ?? [], fuentesIpc: gasto?.fuentesIndicadores.ipc ?? [], pesosConstantesDe: gasto?.pesosConstantesDe ?? null })), camaraConDatos && muestra("votaciones") && _jsx(UltimasVotaciones, { camara: camara }), gasto && muestra("gasto") && _jsx(Gasto, { resumen: gasto, anios: seleccionados, onElegirAnio: elegirAnio }), leyes && muestra("leyes") && (_jsx(Leyes, { leyes: leyes, gasto: gastoSeleccionado, primerAnioGasto: primerAnioGasto, votaciones: filas, camara: camara, pesosConstantesDe: gasto?.pesosConstantesDe ?? null, anios: seleccionados, onElegirAnio: elegirAnio })), datos && !camaraConDatos && muestra("votaciones") && _jsx(VotacionesPendientes, { camara: camara }), camaraConDatos && muestra("votaciones") && (_jsxs(_Fragment, { children: [_jsx(Votaciones, { filas: filas, camara: camara, avisos: avisos, aclaracion: datos.aclaracion, variosAnios: seleccionados.length > 1, onElegirAnio: elegirAnio }), _jsx(Bloques, { camara: camara, anios: seleccionados }), _jsx(Legisladores, { camara: camara, anios: seleccionados }), _jsx(Actividad, { camara: camara, anios: seleccionados }), _jsx(Presentismo, { camara: camara, anios: seleccionados }), _jsx(Presidencias, { camara: camara })] })), muestra("detalleLeyes") && _jsx(DetalleLeyes, { anios: seleccionados }), camaraConDatos && muestra("votaciones") && _jsx(DetalleVotaciones, { camara: camara, anios: seleccionados }), actaElegida !== null && _jsx(Votacion, { camara: camara, actaId: actaElegida }, `${camara}-${actaElegida}`), leyElegida !== null && _jsx(Ley, { numero: leyElegida }, leyElegida)] }));
}
export function App() {
    const pantalla = usePantalla();
    useEffect(() => {
        window.scrollTo(0, 0);
    }, [pantalla]);
    return (_jsxs(_Fragment, { children: [_jsxs("header", { className: "barra", children: [_jsx("a", { className: "marca", href: rutaDe("tablero"), children: "Cule.ar" }), _jsx(Buscador, {}), _jsxs("nav", { className: "menu", "aria-label": "Secciones del sitio", children: [MENU.map((item) => (_jsx("a", { href: rutaDe(item.pantalla), "aria-current": item.pantalla === pantalla ? "page" : undefined, children: item.nombre }, item.pantalla))), _jsx(SelectorTema, {})] })] }), _jsxs("main", { children: [pantalla === "tablero" && _jsx(Tablero, {}), pantalla === "comisiones" && _jsx(Comisiones, {}), pantalla === "poroteo" && _jsx(Poroteo, {}), pantalla === "datos" && _jsx(Datos, {}), pantalla === "acerca" && _jsx(Acerca, {}), pantalla === "proximamente" && _jsx(Proximamente, {}), pantalla === "contacto" && _jsx(Contacto, {}), pantalla === "aviso-legal" && _jsx(AvisoLegal, {}), pantalla === "no-encontrada" && (_jsxs("section", { className: "pagina pagina--texto", children: [_jsx("h1", { children: "No encontramos esta p\u00E1gina" }), _jsxs("p", { children: ["Puede que el link est\u00E9 mal copiado. ", _jsx("a", { href: rutaDe("tablero"), children: "Volver al tablero" }), "."] })] }))] }), _jsxs("footer", { className: "pie", children: [_jsx("nav", { className: "pie__temas", "aria-label": "Temas", children: PAGINAS_DE_TEMA.map((pagina) => (_jsx("a", { href: pagina.ruta, children: pagina.nombre }, pagina.ruta))) }), "CULE.AR es un proyecto independiente, sin v\u00EDnculo con ning\u00FAn partido pol\u00EDtico, que solo muestra informaci\u00F3n p\u00FAblica. Cada dato tiene el link a su fuente original, que es la que vale. ", _jsx("a", { href: rutaDe("aviso-legal"), children: "Aviso legal" }), "."] })] }));
}
