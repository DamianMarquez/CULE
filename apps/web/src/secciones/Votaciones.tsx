import type { ResumenAnio } from "../api";
import { GraficoPorAnio } from "../componentes/GraficoPorAnio";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { formatearNumero, formatearPorcentaje } from "../formato";

interface Props {
  filas: ResumenAnio[];
  aniosSinDatos: number[];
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

export function Votaciones({ filas, aniosSinDatos, aclaracion, variosAnios, onElegirAnio }: Props) {
  return (
    <Seccion
      id="votaciones"
      titulo={variosAnios ? "Votaciones a lo largo del tiempo" : "Cómo se votó en el año"}
      bajada={`${aclaracion} Por ahora solo Diputados; el Senado se suma cuando carguemos sus datos. En el detalle, cada votación tiene el link a su acta oficial.`}
      fuentes={filas.flatMap((fila) => fila.fuentes)}
    >
      {aniosSinDatos.length > 0 && (
        <p className="aviso">Sin votaciones cargadas para {aniosSinDatos.join(", ")}.</p>
      )}
      {variosAnios ? (
        <div className="graficos">
          <GraficoPorAnio
            titulo="Votaciones nominales por año"
            filas={filas}
            series={[{ clave: "votaciones", nombre: "Votaciones", color: "var(--serie-1)" }]}
            onElegirAnio={onElegirAnio}
          />
          <GraficoPorAnio
            titulo="Resultado de las votaciones por año"
            filas={filas}
            series={[
              { clave: "afirmativas", nombre: "Afirmativo", color: "var(--serie-1)" },
              { clave: "negativas", nombre: "Negativo", color: "var(--serie-2)" },
            ]}
            onElegirAnio={onElegirAnio}
          />
        </div>
      ) : (
        filas.map((fila) => <DesgloseAnio key={fila.anio} fila={fila} />)
      )}
    </Seccion>
  );
}
