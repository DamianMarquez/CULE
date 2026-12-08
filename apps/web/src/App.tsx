import { useEffect, useState } from "react";
import { usePedido, type ResumenVotaciones } from "./api";
import { SelectorAnios } from "./componentes/SelectorAnios";
import { anioActualArgentina } from "./formato";
import { rutaDe, usePantalla, type Pantalla } from "./navegacion";
import { AvisoLegal } from "./secciones/AvisoLegal";
import { DetalleVotaciones } from "./secciones/DetalleVotaciones";
import { Portada } from "./secciones/Portada";
import { Proximamente } from "./secciones/Proximamente";
import { Votaciones } from "./secciones/Votaciones";

const ANIO_ACTUAL = anioActualArgentina();

const MENU: { pantalla: Pantalla; nombre: string }[] = [
  { pantalla: "tablero", nombre: "Tablero" },
  { pantalla: "proximamente", nombre: "Próximamente" },
  { pantalla: "aviso-legal", nombre: "Aviso legal" },
];

// Del primer año con datos hasta el actual, sin huecos: un año sin datos se ve como tal, no desaparece.
function aniosDisponibles(resumen: ResumenVotaciones | null): number[] {
  const primero = Math.min(ANIO_ACTUAL, ...(resumen?.anios.map((fila) => fila.anio) ?? []));
  return Array.from({ length: ANIO_ACTUAL - primero + 1 }, (_, i) => primero + i);
}

function Tablero() {
  const [seleccionados, setSeleccionados] = useState([ANIO_ACTUAL]);
  const resumen = usePedido<ResumenVotaciones>("/api/votaciones/resumen");
  const datos = resumen.estado === "listo" ? resumen.datos : null;

  const filas = datos?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
  const aniosSinDatos = seleccionados.filter((anio) => !filas.some((fila) => fila.anio === anio));

  return (
    <>
      <div className="filtro-anios">
        <SelectorAnios disponibles={aniosDisponibles(datos)} seleccionados={seleccionados} anioActual={ANIO_ACTUAL} onCambio={setSeleccionados} />
      </div>
      {resumen.estado === "error" && <p className="aviso aviso--error">No pudimos traer los datos. Probá de nuevo en un rato.</p>}
      <Portada anios={seleccionados} filas={filas} />
      {datos && (
        <Votaciones filas={filas} aniosSinDatos={aniosSinDatos} aclaracion={datos.aclaracion} variosAnios={seleccionados.length > 1} />
      )}
      <DetalleVotaciones anios={seleccionados} />
    </>
  );
}

export function App() {
  const pantalla = usePantalla();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pantalla]);

  return (
    <>
      <header className="barra">
        <a className="marca" href={rutaDe("tablero")}>Cule.ar</a>
        <nav className="menu" aria-label="Secciones del sitio">
          {MENU.map((item) => (
            <a key={item.pantalla} href={rutaDe(item.pantalla)} aria-current={item.pantalla === pantalla ? "page" : undefined}>
              {item.nombre}
            </a>
          ))}
        </nav>
      </header>

      <main>
        {pantalla === "tablero" && <Tablero />}
        {pantalla === "proximamente" && <Proximamente />}
        {pantalla === "aviso-legal" && <AvisoLegal />}
      </main>

      <footer className="pie">
        Cule.ar es un proyecto independiente que solo muestra información pública. Cada dato tiene el link a su fuente
        original, que es la que vale. <a href={rutaDe("aviso-legal")}>Aviso legal</a>.
      </footer>
    </>
  );
}
