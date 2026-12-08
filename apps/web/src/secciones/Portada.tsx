import type { ResumenAnio } from "../api";
import { Fuentes } from "../componentes/Fuentes";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { describirAnios } from "../formato";
import { rutaDe } from "../navegacion";

interface Props {
  anios: number[];
  filas: ResumenAnio[];
}

const sumar = (filas: ResumenAnio[], clave: "votaciones" | "sesiones") => filas.reduce((total, fila) => total + fila[clave], 0);

// Lo primero que ve el ciudadano: pocos números grandes para los años elegidos.
export function Portada({ anios, filas }: Props) {
  const enCurso = filas.some((fila) => fila.enCurso);
  const periodo = `${describirAnios(anios)}${enCurso ? " (año en curso)" : ""}`;

  return (
    <section className="portada" aria-labelledby="portada-titulo">
      <h1 id="portada-titulo">¿Cuánto cuesta el Congreso y qué produce?</h1>
      <p className="portada__bajada">
        Diputados · {periodo}. Datos públicos, cada uno con su fuente a la vista.
      </p>
      <div className="numeros">
        <NumeroGrande etiqueta="Votaciones nominales" valor={sumar(filas, "votaciones")} detalle="Votaciones con registro de cómo votó cada diputado" />
        <NumeroGrande etiqueta="Sesiones con votación" valor={sumar(filas, "sesiones")} detalle="Reuniones de la Cámara en las que se votó" />
      </div>
      <Fuentes fuentes={filas.flatMap((fila) => fila.fuentes)} />
      <p className="nota">
        Gasto total, leyes sancionadas y costo por ley todavía no tienen datos cargados:{" "}
        <a href={rutaDe("proximamente")}>ver lo que viene</a>.
      </p>
      <p className="aclaracion">
        El Congreso no solo hace leyes: también controla al Poder Ejecutivo, debate, trabaja en comisiones y aprueba
        declaraciones y resoluciones. Estos números miden solo una parte de su trabajo.
      </p>
    </section>
  );
}
