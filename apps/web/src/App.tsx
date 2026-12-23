import { useEffect } from "react";
import { usePedido, type ResumenGasto, type ResumenLeyes, type ResumenVotaciones } from "./api";
import { Buscador } from "./componentes/Buscador";
import { OpcionesMontos } from "./componentes/OpcionesMontos";
import { DatosPendientes } from "./componentes/DatosPendientes";
import { Seccion } from "./componentes/Seccion";
import { SelectorAnios } from "./componentes/SelectorAnios";
import { SelectorCamara } from "./componentes/SelectorCamara";
import { SelectorTema } from "./componentes/SelectorTema";
import { avisoAniosSinVotaciones, avisoCoberturaVotaciones, CAMARAS, type Camara } from "./camaras";
import { anioActualArgentina } from "./formato";
import {
  PAGINAS_DE_TEMA,
  cambiarAniosDelLink,
  cambiarCamaraDelLink,
  rutaDe,
  useAniosDelLink,
  useCamaraDelLink,
  usePantalla,
  useParametroDelLink,
  useTemaDelLink,
  type Pantalla,
  type Tema,
} from "./navegacion";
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

const MENU: { pantalla: Pantalla; nombre: string }[] = [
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
function aniosDisponibles(seleccionados: number[], ...conDatos: ({ anios: { anio: number }[] } | null)[]): number[] {
  const primero = Math.min(ANIO_ACTUAL, ...seleccionados, ...conDatos.flatMap((resumen) => resumen?.anios.map((fila) => fila.anio) ?? []));
  return Array.from({ length: ANIO_ACTUAL - primero + 1 }, (_, i) => primero + i);
}

// Mientras una cámara no tiene votaciones cargadas, se dice qué va a aparecer y de dónde sale.
function VotacionesPendientes({ camara }: { camara: Camara }) {
  const textos = CAMARAS[camara];
  return (
    <Seccion id="votaciones" titulo={`Votaciones ${textos.deLaCamara}`}>
      <div className="pendientes">
        <DatosPendientes
          titulo={`Votaciones, bloques y ${textos.legisladores}`}
          queMuestra={`Cada votación nominal ${textos.deLaCamara} con cómo votó cada bloque y cada ${textos.legislador}, la cohesión de los bloques y la ficha de cada ${textos.legislador}.`}
          fuenteEsperada={
            camara === "senado"
              ? "Senado de la Nación, detalle de cada acta de votación (senado.gob.ar/votaciones), con el bloque al momento de votar."
              : "Cámara de Diputados, Consulta de Votaciones (votaciones.hcdn.gob.ar)."
          }
        />
      </div>
    </Seccion>
  );
}

// Qué secciones del tablero muestra la página de cada tema. Sin tema, todas.
type SeccionDelTablero = "portada" | "gasto" | "leyes" | "votaciones" | "detalleLeyes";
const SECCIONES_DE_TEMA: Record<Tema, SeccionDelTablero[]> = {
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
  const muestra = (seccion: SeccionDelTablero) => tema === null || SECCIONES_DE_TEMA[tema].includes(seccion);
  const resumen = usePedido<ResumenVotaciones>(`/api/votaciones/resumen?camara=${camara}`);
  const datos = resumen.estado === "listo" ? resumen.datos : null;
  const pedidoGasto = usePedido<ResumenGasto>("/api/gasto/resumen");
  const gasto = pedidoGasto.estado === "listo" ? pedidoGasto.datos : null;
  const gastoSeleccionado = gasto?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
  const primerAnioGasto = gasto?.anios[0]?.anio ?? null;
  const pedidoLeyes = usePedido<ResumenLeyes>("/api/leyes/resumen");
  const leyes = pedidoLeyes.estado === "listo" ? pedidoLeyes.datos : null;
  const elegirAnio = (anio: number) => cambiarAniosDelLink([anio]);

  const filas = datos?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? [];
  // Una cámara sin ninguna votación cargada se muestra como pendiente, nunca como ceros.
  const camaraConDatos = datos !== null && datos.anios.length > 0;
  const avisos = datos
    ? [avisoAniosSinVotaciones(camara, datos.anios, seleccionados), avisoCoberturaVotaciones(camara, datos.anios, seleccionados)].filter(
        (aviso): aviso is string => aviso !== null,
      )
    : [];

  return (
    <>
      {tema ? <IntroTema tema={tema} camara={camara} /> : <Presentacion />}
      <div className="filtro-anios">
        <SelectorCamara camara={camara} onCambio={cambiarCamaraDelLink} />
        <SelectorAnios disponibles={aniosDisponibles(seleccionados, datos, gasto, leyes)} seleccionados={seleccionados} anioActual={ANIO_ACTUAL} onCambio={cambiarAniosDelLink} />
        <OpcionesMontos />
      </div>
      {[resumen, pedidoGasto, pedidoLeyes].some((pedido) => pedido.estado === "error") && (
        <p className="aviso aviso--error">No pudimos traer los datos. Probá de nuevo en un rato.</p>
      )}
      {muestra("portada") && (
        <Portada
          anios={seleccionados}
          camara={camara}
          filas={datos && !camaraConDatos ? null : filas}
          gasto={gastoSeleccionado}
          primerAnioGasto={primerAnioGasto}
          leyes={leyes?.anios.filter((fila) => seleccionados.includes(fila.anio)) ?? []}
          fuentesLeyes={leyes?.fuentes ?? []}
          fuentesGasto={gasto?.fuentes ?? []}
          fuentesIpc={gasto?.fuentesIndicadores.ipc ?? []}
          pesosConstantesDe={gasto?.pesosConstantesDe ?? null}
        />
      )}
      {camaraConDatos && muestra("votaciones") && <UltimasVotaciones camara={camara} />}
      {gasto && muestra("gasto") && <Gasto resumen={gasto} anios={seleccionados} onElegirAnio={elegirAnio} />}
      {leyes && muestra("leyes") && (
        <Leyes
          leyes={leyes}
          gasto={gastoSeleccionado}
          primerAnioGasto={primerAnioGasto}
          votaciones={filas}
          camara={camara}
          pesosConstantesDe={gasto?.pesosConstantesDe ?? null}
          anios={seleccionados}
          onElegirAnio={elegirAnio}
        />
      )}
      {datos && !camaraConDatos && muestra("votaciones") && <VotacionesPendientes camara={camara} />}
      {camaraConDatos && muestra("votaciones") && (
        <>
          <Votaciones
            filas={filas}
            camara={camara}
            avisos={avisos}
            aclaracion={datos.aclaracion}
            variosAnios={seleccionados.length > 1}
            onElegirAnio={elegirAnio}
          />
          <Bloques camara={camara} anios={seleccionados} />
          <Legisladores camara={camara} anios={seleccionados} />
          <Actividad camara={camara} anios={seleccionados} />
          <Presentismo camara={camara} anios={seleccionados} />
          <Presidencias camara={camara} />
        </>
      )}
      {muestra("detalleLeyes") && <DetalleLeyes anios={seleccionados} />}
      {camaraConDatos && muestra("votaciones") && <DetalleVotaciones camara={camara} anios={seleccionados} />}
      {actaElegida !== null && <Votacion key={`${camara}-${actaElegida}`} camara={camara} actaId={actaElegida} />}
      {leyElegida !== null && <Ley key={leyElegida} numero={leyElegida} />}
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
        <Buscador />
        <nav className="menu" aria-label="Secciones del sitio">
          {MENU.map((item) => (
            <a key={item.pantalla} href={rutaDe(item.pantalla)} aria-current={item.pantalla === pantalla ? "page" : undefined}>
              {item.nombre}
            </a>
          ))}
          <SelectorTema />
        </nav>
      </header>

      <main>
        {pantalla === "tablero" && <Tablero />}
        {pantalla === "comisiones" && <Comisiones />}
        {pantalla === "poroteo" && <Poroteo />}
        {pantalla === "datos" && <Datos />}
        {pantalla === "acerca" && <Acerca />}
        {pantalla === "proximamente" && <Proximamente />}
        {pantalla === "contacto" && <Contacto />}
        {pantalla === "aviso-legal" && <AvisoLegal />}
        {pantalla === "no-encontrada" && (
          <section className="pagina pagina--texto">
            <h1>No encontramos esta página</h1>
            <p>
              Puede que el link esté mal copiado. <a href={rutaDe("tablero")}>Volver al tablero</a>.
            </p>
          </section>
        )}
      </main>

      <footer className="pie">
        <nav className="pie__temas" aria-label="Temas">
          {PAGINAS_DE_TEMA.map((pagina) => (
            <a key={pagina.ruta} href={pagina.ruta}>
              {pagina.nombre}
            </a>
          ))}
        </nav>
        CULE.AR es un proyecto independiente, sin vínculo con ningún partido político, que solo muestra información
        pública. Cada dato tiene el link a su fuente original, que es la que vale. <a href={rutaDe("aviso-legal")}>Aviso legal</a>.
      </footer>
    </>
  );
}
