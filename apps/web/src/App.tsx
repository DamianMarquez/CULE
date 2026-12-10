import { useEffect } from "react";
import { usePedido, type ResumenGasto, type ResumenLeyes, type ResumenVotaciones } from "./api";
import { OpcionesMontos } from "./componentes/OpcionesMontos";
import { SelectorAnios } from "./componentes/SelectorAnios";
import { anioActualArgentina } from "./formato";
import { cambiarAniosDelLink, rutaDe, useAniosDelLink, usePantalla, type Pantalla } from "./navegacion";
import { Actividad } from "./secciones/Actividad";
import { AvisoLegal } from "./secciones/AvisoLegal";
import { Contacto } from "./secciones/Contacto";
import { DetalleLeyes } from "./secciones/DetalleLeyes";
import { DetalleVotaciones } from "./secciones/DetalleVotaciones";
import { Gasto } from "./secciones/Gasto";
import { Leyes } from "./secciones/Leyes";
import { Portada } from "./secciones/Portada";
import { Presentismo } from "./secciones/Presentismo";
import { Proximamente } from "./secciones/Proximamente";
import { Votaciones } from "./secciones/Votaciones";

const ANIO_ACTUAL = anioActualArgentina();

const MENU: { pantalla: Pantalla; nombre: string }[] = [
  { pantalla: "tablero", nombre: "Tablero" },
  { pantalla: "proximamente", nombre: "Próximamente" },
  { pantalla: "contacto", nombre: "Contacto" },
  { pantalla: "aviso-legal", nombre: "Aviso legal" },
];

// Del primer año con datos hasta el actual, sin huecos: un año sin datos se ve como tal, no desaparece.
function aniosDisponibles(...conDatos: ({ anios: { anio: number }[] } | null)[]): number[] {
  const primero = Math.min(ANIO_ACTUAL, ...conDatos.flatMap((resumen) => resumen?.anios.map((fila) => fila.anio) ?? []));
  return Array.from({ length: ANIO_ACTUAL - primero + 1 }, (_, i) => primero + i);
}

function Tablero() {
  // Los años viven en el link; sin años válidos, el año en curso.
  const delLink = useAniosDelLink().filter((anio) => anio <= ANIO_ACTUAL);
  const seleccionados = delLink.length > 0 ? delLink : [ANIO_ACTUAL];
  const resumen = usePedido<ResumenVotaciones>("/api/votaciones/resumen");
  const datos = resumen.estado === "listo" ? resumen.datos : null;
  const pedidoGasto = usePedido<ResumenGasto>("/api/gasto/resumen");
  const gasto = pedidoGasto.estado === "listo" ? pedidoGasto.datos : null;
  const gastoSeleccionado = gasto?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
  const primerAnioGasto = gasto?.anios[0]?.anio ?? null;
  const pedidoLeyes = usePedido<ResumenLeyes>("/api/leyes/resumen");
  const leyes = pedidoLeyes.estado === "listo" ? pedidoLeyes.datos : null;
  const elegirAnio = (anio: number) => cambiarAniosDelLink([anio]);

  const filas = datos?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
  const aniosSinDatos = seleccionados.filter((anio) => !filas.some((fila) => fila.anio === anio));

  return (
    <>
      <div className="filtro-anios">
        <SelectorAnios disponibles={aniosDisponibles(datos, gasto, leyes)} seleccionados={seleccionados} anioActual={ANIO_ACTUAL} onCambio={cambiarAniosDelLink} />
        <OpcionesMontos />
      </div>
      {[resumen, pedidoGasto, pedidoLeyes].some((pedido) => pedido.estado === "error") && (
        <p className="aviso aviso--error">No pudimos traer los datos. Probá de nuevo en un rato.</p>
      )}
      <Portada
        anios={seleccionados}
        filas={filas}
        gasto={gastoSeleccionado}
        primerAnioGasto={primerAnioGasto}
        leyes={leyes?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? []}
        fuentesLeyes={leyes?.fuentes ?? []}
        fuentesGasto={gasto?.fuentes ?? []}
        fuentesIpc={gasto?.fuentesIndicadores.ipc ?? []}
        pesosConstantesDe={gasto?.pesosConstantesDe ?? null}
      />
      {gasto && <Gasto resumen={gasto} anios={seleccionados} onElegirAnio={elegirAnio} />}
      {leyes && (
        <Leyes
          leyes={leyes}
          gasto={gastoSeleccionado}
          primerAnioGasto={primerAnioGasto}
          votaciones={filas}
          pesosConstantesDe={gasto?.pesosConstantesDe ?? null}
          anios={seleccionados}
          onElegirAnio={elegirAnio}
        />
      )}
      {datos && (
        <Votaciones
          filas={filas}
          aniosSinDatos={aniosSinDatos}
          aclaracion={datos.aclaracion}
          variosAnios={seleccionados.length > 1}
          onElegirAnio={elegirAnio}
        />
      )}
      <Actividad anios={seleccionados} />
      <Presentismo anios={seleccionados} />
      <DetalleLeyes anios={seleccionados} />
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
        {pantalla === "contacto" && <Contacto />}
        {pantalla === "aviso-legal" && <AvisoLegal />}
      </main>

      <footer className="pie">
        Cule.ar es un proyecto independiente que solo muestra información pública. Cada dato tiene el link a su fuente
        original, que es la que vale. <a href={rutaDe("aviso-legal")}>Aviso legal</a>.
      </footer>
    </>
  );
}
