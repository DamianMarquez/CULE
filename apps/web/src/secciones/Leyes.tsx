import type { GastoAnio, ResumenAnio, ResumenLeyes, ResumenLeyesAnio } from "../api";
import { GraficoPorAnio } from "../componentes/GraficoPorAnio";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { formatearMontoCorto, formatearNumero, formatearPesos } from "../formato";

interface Props {
  leyes: ResumenLeyes;
  gasto: GastoAnio[];
  votaciones: ResumenAnio[];
  pesosConstantesDe: { anio: number } | null;
  anios: number[];
  onElegirAnio: (anio: number) => void;
}

// Un año con lo necesario para dividir: leyes y artículos (InfoLEG), gasto en pesos de hoy y sesiones de Diputados.
interface FilaCosto extends ResumenLeyesAnio {
  gastoCongreso: number | null;
  gastoDiputados: number | null;
  sesionesDiputados: number;
}

type ClaveCosto = "porLey" | "porArticulo" | "porSesion";

// Se muestran siempre los tres juntos: cada división sola cuenta una historia parcial.
const COSTOS: { clave: ClaveCosto; nombre: string; detalle: string; calcular: (fila: FilaCosto) => number | null }[] = [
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

const dividir = (monto: number | null, divisor: number) => (monto === null || divisor === 0 ? null : monto / divisor);

function armarFilas({ leyes, gasto, votaciones, anios }: Props): FilaCosto[] {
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

function DesgloseAnio({ fila }: { fila: FilaCosto }) {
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
        {COSTOS.map((costo) => {
          const valor = costo.calcular(fila);
          return valor === null ? null : (
            <NumeroGrande key={costo.clave} etiqueta={costo.nombre} valor={valor} formato={formatearPesos} detalle={costo.detalle} />
          );
        })}
      </div>
      {fila.gastoCongreso === null && <p className="aviso">Sin gasto ajustado por inflación para {fila.anio}: no calculamos el costo.</p>}
    </>
  );
}

// Leyes del año, sus artículos y lo que cuesta cada una: el cruce de plata contra resultados.
export function Leyes(props: Props) {
  const { leyes, anios, pesosConstantesDe, onElegirAnio } = props;
  const filas = armarFilas(props);
  const aniosSinLeyes = anios.filter((anio) => !filas.some((fila) => fila.anio === anio));
  const sinPublicar = filas.flatMap((fila) => fila.sinPublicar);
  const sinConteo = filas.reduce((total, fila) => total + fila.sinConteo, 0);
  const conCosto = filas.filter((fila) => fila.gastoCongreso !== null);
  const filasCosto = conCosto.map((fila) => ({
    anio: fila.anio,
    enCurso: fila.enCurso,
    ...Object.fromEntries(COSTOS.map((costo) => [costo.clave, costo.calcular(fila) ?? 0])),
  })) as ({ anio: number; enCurso: boolean } & Record<ClaveCosto, number>)[];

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
      {aniosSinLeyes.length > 0 && <p className="aviso">Sin leyes cargadas para {aniosSinLeyes.join(", ")}.</p>}
      {anios.length > 1 ? (
        <div className="graficos">
          <GraficoPorAnio
            titulo="Leyes sancionadas por año"
            filas={filas}
            series={[{ clave: "leyes", nombre: "Leyes", color: "var(--serie-1)" }]}
            onElegirAnio={onElegirAnio}
          />
          <GraficoPorAnio
            titulo="Artículos sancionados por año"
            filas={filas}
            series={[{ clave: "articulos", nombre: "Artículos", color: "var(--serie-3)" }]}
            onElegirAnio={onElegirAnio}
          />
          {COSTOS.map((costo) => (
            <GraficoPorAnio
              key={costo.clave}
              titulo={`${costo.nombre} (pesos de ${pesosConstantesDe?.anio ?? "hoy"})`}
              filas={filasCosto}
              series={[{ clave: costo.clave, nombre: costo.nombre, color: "var(--serie-2)" }]}
              formato={formatearPesos}
              formatoEje={formatearMontoCorto}
              onElegirAnio={onElegirAnio}
            />
          ))}
        </div>
      ) : (
        filas.map((fila) => <DesgloseAnio key={fila.anio} fila={fila} />)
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
