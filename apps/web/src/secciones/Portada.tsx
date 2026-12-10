import type { Fuente, GastoAnio, ResumenAnio, ResumenLeyesAnio } from "../api";
import { avisoSinGasto } from "../componentes/coberturaGasto";
import { Fuentes } from "../componentes/Fuentes";
import { useMontos } from "../componentes/montos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { CAMARAS, type Camara } from "../camaras";
import { anioActualArgentina, describirAnios, formatearNumero } from "../formato";

interface Props {
  anios: number[];
  camara: Camara;
  // Votaciones de la cámara elegida en los años elegidos; null si esa cámara todavía no tiene datos cargados.
  filas: ResumenAnio[] | null;
  gasto: GastoAnio[];
  primerAnioGasto: number | null;
  leyes: ResumenLeyesAnio[];
  fuentesLeyes: Fuente[];
  fuentesGasto: Fuente[];
  fuentesIpc: Fuente[];
  pesosConstantesDe: { anio: number } | null;
}

const sumar = (filas: ResumenAnio[], clave: "votaciones" | "sesiones") => filas.reduce((total, fila) => total + fila[clave], 0);

// Lo primero que ve el ciudadano: pocos números grandes para los años elegidos.
export function Portada({ anios, camara, filas, gasto, primerAnioGasto, leyes, fuentesLeyes, fuentesGasto, fuentesIpc, pesosConstantesDe }: Props) {
  // Pesos de años distintos solo se suman ajustados por inflación. Sin IPC para algún año, se muestra el último elegido.
  const { completos, formatoDe } = useMontos();
  const enMillones = completos ? "" : ". M = millones de pesos";
  const ultimoGasto = gasto[gasto.length - 1];
  const sumable = gasto.length > 1 && pesosConstantesDe !== null && gasto.every((fila) => fila.factorPesosConstantes !== null);
  const totalAjustado = gasto.reduce((total, fila) => total + fila.congreso.devengado * (fila.factorPesosConstantes ?? 0), 0);
  const textos = CAMARAS[camara];
  const enCurso = anios.includes(anioActualArgentina());
  const sinGasto = avisoSinGasto(anios, primerAnioGasto);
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
            formato={formatoDe("$")}
            moneda="$"
            detalle={`Suma de los años ajustada por inflación, en pesos de ${pesosConstantesDe.anio}${enMillones}`}
          />
        )}
        {ultimoGasto && !sumable && (
          <NumeroGrande
            etiqueta={`Gasto del Congreso en ${ultimoGasto.anio}`}
            valor={ultimoGasto.congreso.devengado}
            formato={formatoDe("$")}
            moneda="$"
            detalle={`${ultimoGasto.enCurso ? "Año en curso: lo gastado hasta hoy" : "Senado, Diputados y servicios comunes"}${enMillones}`}
          />
        )}
        <NumeroGrande
          etiqueta="Leyes sancionadas"
          valor={leyes.reduce((total, fila) => total + fila.leyes, 0)}
          detalle={`Con ${formatearNumero(leyes.reduce((total, fila) => total + fila.articulos, 0))} artículos en total`}
        />
        {filas && (
          <>
            <NumeroGrande etiqueta="Votaciones nominales" valor={sumar(filas, "votaciones")} detalle={`${textos.nombre}, con registro de cómo votó cada ${textos.legislador}`} />
            <NumeroGrande etiqueta="Sesiones con votación" valor={sumar(filas, "sesiones")} detalle={`Reuniones ${textos.deLaCamara} en las que se votó`} />
          </>
        )}
      </div>
      {sinGasto && <p className="aviso">{sinGasto}</p>}
      {!filas && <p className="aviso">Las votaciones {textos.deLaCamara} todavía no están cargadas: por ahora no mostramos números de esa cámara.</p>}
      <Fuentes fuentes={[...fuentesGasto, ...(leyes.length > 0 ? fuentesLeyes : []), ...(sumable ? fuentesIpc : []), ...(filas ?? []).flatMap((fila) => fila.fuentes)]} />
      <p className="aclaracion">
        El Congreso no solo hace leyes: también controla al Poder Ejecutivo, debate, trabaja en comisiones y aprueba
        declaraciones y resoluciones. Estos números miden solo una parte de su trabajo.
      </p>
    </section>
  );
}
