import type { ResumenAnio } from "../api";
import { GraficoPorAnio } from "../componentes/GraficoPorAnio";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { formatearNumero, formatearPorcentaje } from "../formato";

interface Props {
  filas: ResumenAnio[];
  camara: Camara;
  // Avisos de cobertura: años sin actas o con muy pocas.
  avisos: string[];
  aclaracion: string;
  variosAnios: boolean;
  onElegirAnio: (anio: number) => void;
}

function DesgloseAnio({ fila }: { fila: ResumenAnio }) {
  const conResultado = fila.afirmativas + fila.negativas;
  return (
    <>
      <div className="numeros">
        <NumeroGrande etiqueta="Resultado afirmativo" valor={fila.afirmativas} detalle={`${formatearPorcentaje(fila.afirmativas, conResultado)} de las votaciones`} />
        <NumeroGrande etiqueta="Resultado negativo" valor={fila.negativas} detalle={`${formatearPorcentaje(fila.negativas, conResultado)} de las votaciones`} />
        <NumeroGrande
          etiqueta="Votaciones por sesión"
          valor={fila.sesiones === 0 ? 0 : Math.round(fila.votaciones / fila.sesiones)}
          detalle="Promedio redondeado"
        />
      </div>
      <div className="division" role="img" aria-label={`${fila.afirmativas} votaciones con resultado afirmativo y ${fila.negativas} con resultado negativo`}>
        <span className="division__parte division__parte--afirmativa" style={{ flexGrow: fila.afirmativas }} />
        <span className="division__parte division__parte--negativa" style={{ flexGrow: fila.negativas }} />
      </div>
      <ul className="leyenda">
        <li><span className="leyenda__marca division__parte--afirmativa" />Afirmativo: {formatearNumero(fila.afirmativas)}</li>
        <li><span className="leyenda__marca division__parte--negativa" />Negativo: {formatearNumero(fila.negativas)}</li>
      </ul>
    </>
  );
}

export function Votaciones({ filas, camara, avisos, aclaracion, variosAnios, onElegirAnio }: Props) {
  return (
    <Seccion
      id="votaciones"
      titulo={`${variosAnios ? "Votaciones a lo largo del tiempo" : "Cómo se votó en el año"} ${CAMARAS[camara].enLaCamara}`}
      bajada={`${aclaracion} Más abajo, cada votación con cómo votó cada bloque y el link a su acta oficial.`}
      fuentes={filas.flatMap((fila) => fila.fuentes)}
    >
      {avisos.map((aviso) => (
        <p key={aviso} className="aviso">{aviso}</p>
      ))}
      {variosAnios ? (
        <div className="graficos">
          <GraficoPorAnio
            titulo="Votaciones nominales por año"
            filas={filas}
            series={[{ clave: "votaciones", nombre: "Votaciones", color: "var(--serie-1)" }]}
            onElegirAnio={onElegirAnio}
            comoLeer={
              <p>
                Cada barra es un año y su altura es la cantidad de votaciones nominales {CAMARAS[camara].enLaCamara}: las que registran cómo
                votó cada {CAMARAS[camara].legislador}. No cuenta las votaciones a mano alzada ni dice cuántas leyes salieron. Pocas
                votaciones puede querer decir pocas sesiones o pocas actas publicadas por la Cámara: mirá los avisos de arriba.
              </p>
            }
          />
          <GraficoPorAnio
            titulo="Resultado de las votaciones por año"
            filas={filas}
            series={[
              { clave: "afirmativas", nombre: "Afirmativo", color: "var(--serie-1)" },
              { clave: "negativas", nombre: "Negativo", color: "var(--serie-2)" },
            ]}
            onElegirAnio={onElegirAnio}
            comoLeer={
              <p>
                Cada barra es un año, partida en votaciones que salieron afirmativas (se aprobó lo que se votaba) y negativas (se rechazó).
                Un mismo proyecto se vota varias veces (en general y por artículo), así que esto no es la cantidad de leyes aprobadas.
              </p>
            }
          />
        </div>
      ) : (
        filas.map((fila) => <DesgloseAnio key={fila.anio} fila={fila} />)
      )}
    </Seccion>
  );
}
