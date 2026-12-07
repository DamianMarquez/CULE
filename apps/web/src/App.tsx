import { useState } from "react";
import { usePedido, type ResumenVotaciones } from "./api";
import { SelectorAnios } from "./componentes/SelectorAnios";
import { anioActualArgentina } from "./formato";
import { DetalleVotaciones } from "./secciones/DetalleVotaciones";
import { MedidasPendientes } from "./secciones/MedidasPendientes";
import { Portada } from "./secciones/Portada";
import { Votaciones } from "./secciones/Votaciones";

const ANIO_ACTUAL = anioActualArgentina();

// Del primer año con datos hasta el actual, sin huecos: un año sin datos se ve como tal, no desaparece.
function aniosDisponibles(resumen: ResumenVotaciones | null): number[] {
  const primero = Math.min(ANIO_ACTUAL, ...(resumen?.anios.map((fila) => fila.anio) ?? []));
  return Array.from({ length: ANIO_ACTUAL - primero + 1 }, (_, i) => primero + i);
}

export function App() {
  const [seleccionados, setSeleccionados] = useState([ANIO_ACTUAL]);
  const resumen = usePedido<ResumenVotaciones>("/api/votaciones/resumen");
  const datos = resumen.estado === "listo" ? resumen.datos : null;

  const filas = datos?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
  const aniosSinDatos = seleccionados.filter((anio) => !filas.some((fila) => fila.anio === anio));

  return (
    <>
      <header className="barra">
        <a className="marca" href="#">Cule.ar</a>
        <SelectorAnios disponibles={aniosDisponibles(datos)} seleccionados={seleccionados} anioActual={ANIO_ACTUAL} onCambio={setSeleccionados} />
      </header>

      <main>
        {resumen.estado === "error" && (
          <p className="aviso aviso--error">No pudimos traer los datos. Probá de nuevo en un rato.</p>
        )}
        <Portada anios={seleccionados} filas={filas} />
        {datos && (
          <Votaciones filas={filas} aniosSinDatos={aniosSinDatos} aclaracion={datos.aclaracion} variosAnios={seleccionados.length > 1} />
        )}
        <MedidasPendientes />
        <DetalleVotaciones anios={seleccionados} />
      </main>

      <footer className="pie">
        Cule.ar usa solo datos públicos y criterios objetivos. Cada número muestra de dónde sale; las fuentes no oficiales
        están marcadas y se validan contra la oficial.
      </footer>
    </>
  );
}
