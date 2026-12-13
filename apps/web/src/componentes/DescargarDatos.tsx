import type { Fuente } from "../api";
import { bajarArchivo, csvDe, nombreDePlanilla, xlsxDe, type Planilla } from "./planilla";
import { useSeccion } from "./Seccion";

interface Props {
  titulo: string;
  // Filtros con los que se ven los datos (cámara, años, bloque…): van en el nombre del archivo y en la hoja "Fuente".
  detalle?: string;
  // Se arma recién al tocar el botón: algunas tablas tienen miles de filas.
  datos: () => Planilla;
  // Solo si está fuera de una sección o tiene fuentes propias (la ficha de un legislador, una votación).
  fuentes?: Fuente[];
}

// "CSV" y "Excel" con los mismos datos que se ven en pantalla. El Excel suma una hoja con la fuente y los filtros.
export function DescargarDatos({ titulo, detalle = "", datos, fuentes }: Props) {
  const seccion = useSeccion();
  const completo = [seccion.titulo !== titulo && seccion.titulo, detalle].filter(Boolean).join(" · ");
  const nombre = [titulo, detalle].filter(Boolean).join(" ");

  return (
    <span className="acciones-grafico">
      <button type="button" className="atajo" onClick={() => bajarArchivo(csvDe(datos()), nombreDePlanilla(nombre, "csv"))}>
        Bajar CSV
      </button>
      <button
        type="button"
        className="atajo"
        onClick={() =>
          bajarArchivo(xlsxDe(datos(), { titulo, detalle: completo, fuentes: fuentes ?? seccion.fuentes }), nombreDePlanilla(nombre, "xlsx"))
        }
      >
        Bajar Excel
      </button>
    </span>
  );
}
