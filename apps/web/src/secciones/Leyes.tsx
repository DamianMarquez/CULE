import type { GastoAnio, ResumenAnio, ResumenLeyes, ResumenLeyesAnio } from "../api";
import { avisoSinGasto } from "../componentes/coberturaGasto";
import { GraficoPorAnio } from "../componentes/GraficoPorAnio";
import { useMontos } from "../componentes/montos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { formatearMontoCorto, formatearNumero } from "../formato";

interface Props {
  leyes: ResumenLeyes;
  gasto: GastoAnio[];
  primerAnioGasto: number | null;
  // Resumen de votaciones de la cámara elegida: de ahí salen sus sesiones.
  votaciones: ResumenAnio[];
  camara: Camara;
  pesosConstantesDe: { anio: number } | null;
  anios: number[];
  onElegirAnio: (anio: number) => void;
}

// Un año con lo necesario para dividir: leyes y artículos (InfoLEG), gasto en pesos de hoy y sesiones de la cámara elegida.
interface FilaCosto extends ResumenLeyesAnio {
  gastoCongreso: number | null;
  gastoCamara: number | null;
  sesionesCamara: number;
}

// Se muestran siempre los tres juntos: cada división sola cuenta una historia parcial.
interface Costo {
  clave: string;
  nombre: string;
  detalle: string;
  calcular: (fila: FilaCosto) => number | null;
}

const costosDe = (camara: Camara): Costo[] => [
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
    nombre: `Costo por sesión ${CAMARAS[camara].deLaCamara}`,
    detalle: `Gasto ${CAMARAS[camara].deLaCamara} dividido sus sesiones con votación nominal`,
    calcular: (fila) => dividir(fila.gastoCamara, fila.sesionesCamara),
  },
];

const dividir = (monto: number | null, divisor: number) => (monto === null || divisor === 0 ? null : monto / divisor);

function armarFilas({ leyes, gasto, votaciones, anios, camara }: Props): FilaCosto[] {
  return leyes.anios
    .filter((fila) => anios.includes(fila.anio))
    .map((fila) => {
      const delAnio = gasto.find((otra) => otra.anio === fila.anio);
      const factor = delAnio?.factorPesosConstantes ?? null;
      return {
        ...fila,
        gastoCongreso: delAnio && factor !== null ? delAnio.congreso.devengado * factor : null,
        gastoCamara: delAnio && factor !== null ? delAnio.porCamara[camara] * factor : null,
        sesionesCamara: votaciones.find((otra) => otra.anio === fila.anio)?.sesiones ?? 0,
      };
    });
}

function DesgloseAnio({ fila, conGasto, costos }: { fila: FilaCosto; conGasto: boolean; costos: Costo[] }) {
  const { formatoDe } = useMontos();
  const promedio = fila.leyes - fila.sinConteo === 0 ? 0 : fila.articulos / (fila.leyes - fila.sinConteo);
  return (
    <>
      <div className="numeros">
        <NumeroGrande
          etiqueta="Leyes sancionadas"
          valor={fila.leyes}
          detalle={fila.enCurso ? "Año en curso: las publicadas hasta hoy" : "Publicadas en el Boletín Oficial"}
        />
        <NumeroGrande etiqueta="Artículos" valor={fila.articulos} detalle={`${formatearNumero(promedio)} por ley en promedio`} />
      </div>
      <div className="numeros">
        {costos.map((costo) => {
          const valor = costo.calcular(fila);
          return valor === null ? null : (
            <NumeroGrande key={costo.clave} etiqueta={costo.nombre} valor={valor} formato={formatoDe("$")} moneda="$" detalle={costo.detalle} />
          );
        })}
      </div>
      {conGasto && fila.gastoCongreso === null && <p className="aviso">Sin gasto ajustado por inflación para {fila.anio}: no calculamos el costo.</p>}
    </>
  );
}

// Leyes del año, sus artículos y lo que cuesta cada una: el cruce de plata contra resultados.
export function Leyes(props: Props) {
  const { leyes, anios, primerAnioGasto, pesosConstantesDe, onElegirAnio, camara } = props;
  const costos = costosDe(camara);
  const sinGasto = avisoSinGasto(anios, primerAnioGasto);
  const { formatoDe } = useMontos();
  const filas = armarFilas(props);
  const aniosSinLeyes = anios.filter((anio) => !filas.some((fila) => fila.anio === anio));
  const sinPublicar = filas.flatMap((fila) => fila.sinPublicar);
  const sinConteo = filas.reduce((total, fila) => total + fila.sinConteo, 0);
  // Cada gráfico de costo muestra solo los años en los que se puede calcular (con gasto y con divisor).
  const filasDe = (costo: Costo) =>
    filas.flatMap((fila) => {
      const valor = costo.calcular(fila);
      return valor === null ? [] : [{ anio: fila.anio, enCurso: fila.enCurso, valor }];
    });

  return (
    <Seccion
      id="leyes"
      titulo={anios.length > 1 ? "Leyes y costo por ley a lo largo del tiempo" : "Leyes sancionadas y cuánto cuesta cada una"}
      bajada={
        <>
          {leyes.aclaracion} El costo es el gasto de todo el año dividido, en pesos de {pesosConstantesDe?.anio ?? "hoy"}: el Congreso
          también controla, debate y trabaja en comisiones, así que no todo ese gasto es para hacer leyes. En el detalle, cada ley
          tiene el link a su texto oficial.
        </>
      }
      fuentes={leyes.fuentes}
    >
      {sinGasto && <p className="aviso">{sinGasto} Por eso no calculamos el costo por ley de esos años.</p>}
      {aniosSinLeyes.length > 0 && <p className="aviso">Sin leyes cargadas para {aniosSinLeyes.join(", ")}.</p>}
      {anios.length > 1 ? (
        <div className="graficos">
          <GraficoPorAnio
            titulo="Leyes sancionadas por año"
            filas={filas}
            series={[{ clave: "leyes", nombre: "Leyes", color: "var(--serie-1)" }]}
            onElegirAnio={onElegirAnio}
            comoLeer={
              <p>
                Cada barra es un año y su altura es la cantidad de leyes que sancionó el Congreso (las aprobaron las dos cámaras). No mide
                la importancia de cada ley: una que cambia un nombre y una reforma grande cuentan igual.
              </p>
            }
          />
          <GraficoPorAnio
            titulo="Artículos sancionados por año"
            filas={filas}
            series={[{ clave: "articulos", nombre: "Artículos", color: "var(--serie-3)" }]}
            onElegirAnio={onElegirAnio}
            comoLeer={
              <p>
                Cada barra es un año: la suma de los artículos de las leyes sancionadas, sin el último artículo de forma ("Comuníquese al
                Poder Ejecutivo") ni los anexos. Sirve para ver el volumen de texto aprobado, no su importancia.
              </p>
            }
          />
          {costos.map((costo) => (
            <GraficoPorAnio
              key={costo.clave}
              titulo={`${costo.nombre} (pesos de ${pesosConstantesDe?.anio ?? "hoy"})`}
              filas={filasDe(costo)}
              series={[{ clave: "valor", nombre: costo.nombre, color: "var(--serie-2)" }]}
              formato={formatoDe("$")}
              formatoEje={formatearMontoCorto}
              onElegirAnio={onElegirAnio}
              comoLeer={
                <p>
                  Cada barra es un año: {costo.detalle.toLowerCase()}, en pesos ajustados por inflación para poder comparar años. El
                  Congreso también controla, debate y trabaja en comisiones, así que no es lo que "cuesta" una ley: es una forma de poner
                  gasto y resultados en la misma escala. Por eso se muestran los tres juntos.
                </p>
              }
            />
          ))}
        </div>
      ) : (
        filas.map((fila) => <DesgloseAnio key={fila.anio} fila={fila} costos={costos} conGasto={primerAnioGasto !== null && fila.anio >= primerAnioGasto} />)
      )}
      {sinPublicar.length > 0 && (
        <p className="nota">
          Números de ley sancionados que no figuran publicados: {sinPublicar.join(", ")}. Una ley recibe número al sancionarse; si el
          Poder Ejecutivo la veta por completo, no se publica y no se cuenta acá.
        </p>
      )}
      {sinConteo > 0 && (
        <p className="nota">
          {sinConteo === 1 ? "Una ley no tiene" : `${sinConteo} leyes no tienen`} su texto disponible en la fuente: cuentan como ley
          pero no suman artículos.
        </p>
      )}
    </Seccion>
  );
}
