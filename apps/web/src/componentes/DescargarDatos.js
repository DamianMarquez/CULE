import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { bajarArchivo, csvDe, nombreDePlanilla, xlsxDe } from "./planilla";
import { useSeccion } from "./Seccion";
// "CSV" y "Excel" con los mismos datos que se ven en pantalla. El Excel suma una hoja con la fuente y los filtros.
export function DescargarDatos({ titulo, detalle = "", datos, fuentes }) {
    const seccion = useSeccion();
    const completo = [seccion.titulo !== titulo && seccion.titulo, detalle].filter(Boolean).join(" · ");
    const nombre = [titulo, detalle].filter(Boolean).join(" ");
    return (_jsxs("span", { className: "acciones-grafico", children: [_jsx("button", { type: "button", className: "atajo", onClick: () => bajarArchivo(csvDe(datos()), nombreDePlanilla(nombre, "csv")), children: "Bajar CSV" }), _jsx("button", { type: "button", className: "atajo", onClick: () => bajarArchivo(xlsxDe(datos(), { titulo, detalle: completo, fuentes: fuentes ?? seccion.fuentes }), nombreDePlanilla(nombre, "xlsx")), children: "Bajar Excel" })] }));
}
