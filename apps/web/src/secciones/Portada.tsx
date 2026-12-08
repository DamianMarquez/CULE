import type { Fuente, GastoAnio, ResumenAnio } from "../api";
import { Fuentes } from "../componentes/Fuentes";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { describirAnios, formatearPesos } from "../formato";
import { rutaDe } from "../navegacion";

interface Props {
  anios: number[];
  filas: ResumenAnio[];
  gasto: GastoAnio[];
  fuentesGasto: Fuente[];
  fuentesIpc: Fuente[];
  pesosConstantesDe: { anio: number } | null;
}

const sumar = (filas: ResumenAnio[], clave: "votaciones" | "sesiones") => filas.reduce((total, fila) => total + fila[clave], 0);

// Lo primero que ve el ciudadano: pocos números grandes para los años elegidos.
export function Portada({ anios, filas, gasto, fuentesGasto, fuentesIpc, pesosConstantesDe }: Props) {
  // Pesos de años distintos solo se suman ajustados por inflación. Sin IPC para algún año, se muestra el último elegido.
  const ultimoGasto = gasto[gasto.length - 1];
  const sumable = gasto.length > 1 && pesosConstantesDe !== null && gasto.every((fila) => fila.factorPesosConstantes !== null);
  const totalAjustado = gasto.reduce((total, fila) => total + fila.congreso.devengado * (fila.factorPesosConstantes ?? 0), 0);
  const enCurso = filas.some((fila) => fila.enCurso);
  const periodo = `${describirAnios(anios)}${enCurso ? " (año en curso)" : ""}`;

  return (
    <section className="portada" aria-labelledby="portada-titulo">
      <h1 id="portada-titulo">¿Cuánto cuesta el Congreso y qué produce?</h1>
      <p className="portada__bajada">
        {periodo}. Datos públicos, cada uno con su fuente a la vista.
      </p>
      <div className="numeros">
        {sumable && (
          <NumeroGrande
            etiqueta={`Gasto del Congreso ${describirAnios(gasto.map((fila) => fila.anio))}`}
            valor={totalAjustado}
            formato={formatearPesos}
            detalle={`Suma de los años ajustada por inflación, en pesos de ${pesosConstantesDe.anio}. M = millones de pesos`}
          />
        )}
        {ultimoGasto && !sumable && (
          <NumeroGrande
            etiqueta={`Gasto del Congreso en ${ultimoGasto.anio}`}
            valor={ultimoGasto.congreso.devengado}
            formato={formatearPesos}
            detalle={`${ultimoGasto.enCurso ? "Año en curso: lo gastado hasta hoy" : "Senado, Diputados y servicios comunes"}. M = millones de pesos`}
          />
        )}
        <NumeroGrande etiqueta="Votaciones nominales" valor={sumar(filas, "votaciones")} detalle="En Diputados, con registro de cómo votó cada uno" />
        <NumeroGrande etiqueta="Sesiones con votación" valor={sumar(filas, "sesiones")} detalle="Reuniones de Diputados en las que se votó" />
      </div>
      <Fuentes fuentes={[...fuentesGasto, ...(sumable ? fuentesIpc : []), ...filas.flatMap((fila) => fila.fuentes)]} />
      <p className="nota">
        Leyes sancionadas y costo por ley todavía no tienen datos cargados:{" "}
        <a href={rutaDe("proximamente")}>ver lo que viene</a>.
      </p>
      <p className="aclaracion">
        El Congreso no solo hace leyes: también controla al Poder Ejecutivo, debate, trabaja en comisiones y aprueba
        declaraciones y resoluciones. Estos números miden solo una parte de su trabajo.
      </p>
    </section>
  );
}
