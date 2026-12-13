import { useRef, useState, type ReactNode } from "react";
import type { Acta, Fuente } from "../api";
import { AccionesGrafico } from "./AccionesGrafico";
import { NOMBRE_VOTO, ORDEN_VOTOS } from "./BarraVotos";
import { ComoLeer } from "./ComoLeer";

interface Props {
  titulo: string;
  // Del más grande al más chico: define el orden de las bancas, de izquierda a derecha.
  bloques: Acta["bloques"];
  votos: Acta["votos"];
  fuentes: Fuente[];
  columna: string;
  // Explicación propia (el poroteo): por defecto, la de una votación real.
  comoLeer?: ReactNode;
}

type VotoDelActa = Acta["votos"][number];

const RADIO_INTERNO = 0.4;

// Posiciones de N bancas en filas de semicírculo (radio 1 afuera), con la misma separación en todas las filas.
// Se elige la menor cantidad de filas (2 o más) en que entran y se reparten según el largo de cada arco.
function bancas(cantidad: number) {
  let filas = 2;
  const separacion = () => (1 - RADIO_INTERNO) / (filas - 1);
  const radios = () => Array.from({ length: filas }, (_, fila) => RADIO_INTERNO + fila * separacion());
  while (radios().reduce((total, radio) => total + Math.floor((Math.PI * radio) / separacion()) + 1, 0) < cantidad) filas += 1;

  const sumaRadios = radios().reduce((total, radio) => total + radio, 0);
  const porFila = radios().map((radio) => Math.round((cantidad * radio) / sumaRadios));
  porFila[filas - 1] += cantidad - porFila.reduce((total, n) => total + n, 0);

  const posiciones = radios().flatMap((radio, fila) =>
    Array.from({ length: porFila[fila] }, (_, i) => {
      const angulo = porFila[fila] === 1 ? Math.PI / 2 : Math.PI * (1 - i / (porFila[fila] - 1));
      return { x: radio * Math.cos(angulo), y: radio * Math.sin(angulo), angulo };
    }),
  );
  // De izquierda a derecha, y de adentro hacia afuera en el mismo ángulo: cada grupo queda como una porción.
  posiciones.sort((a, b) => b.angulo - a.angulo || a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y));
  return { posiciones, radioBanca: separacion() * 0.42 };
}

// Hemiciclo: una banca por cada legislador del acta, pintada según su voto. Los bloques van de izquierda a derecha del más grande
// al más chico (no es su ubicación en el recinto) y, dentro de cada bloque, por voto.
export function Hemiciclo({ titulo, bloques, votos, fuentes, columna, comoLeer }: Props) {
  const lienzo = useRef<HTMLDivElement>(null);
  const [enfocado, setEnfocado] = useState<VotoDelActa | null>(null);
  const ordenBloque = new Map(bloques.map((bloque, i) => [bloque.nombre, i]));
  const ordenados = [...votos].sort(
    (a, b) =>
      ordenBloque.get(a.bloque)! - ordenBloque.get(b.bloque)! ||
      ORDEN_VOTOS.indexOf(a.voto) - ORDEN_VOTOS.indexOf(b.voto) ||
      a.nombre.localeCompare(b.nombre, "es"),
  );
  const { posiciones, radioBanca } = bancas(ordenados.length);
  const margen = radioBanca * 1.5;

  return (
    <figure className="grafico hemiciclo">
      <figcaption className="grafico__encabezado">
        <span className="nota" aria-live="polite">
          {enfocado
            ? `${enfocado.nombre} · ${enfocado.bloque}${enfocado.distrito ? ` · ${enfocado.distrito}` : ""}: ${NOMBRE_VOTO[enfocado.voto]}`
            : "Pasá el mouse o tocá una banca para ver quién es."}
        </span>
        <AccionesGrafico
          lienzo={lienzo}
          titulo={titulo}
          detalle="Una banca por legislador. Bloques del más grande al más chico, de izquierda a derecha"
          leyenda={ORDEN_VOTOS.slice(0, 4).map((voto) => ({ nombre: NOMBRE_VOTO[voto], clase: `voto--${voto}` }))}
          datos={() => ({
            columnas: [columna, "Bloque", "Provincia", "Voto"],
            filas: ordenados.map((voto) => [voto.nombre, voto.bloque, voto.distrito, NOMBRE_VOTO[voto.voto]]),
          })}
          fuentes={fuentes}
        />
      </figcaption>
      <div ref={lienzo} className="hemiciclo__lienzo">
        <svg
          viewBox={`${-1 - margen} ${-1 - margen} ${2 + 2 * margen} ${1 + 2 * margen}`}
          role="img"
          aria-label={ORDEN_VOTOS.map((voto) => `${NOMBRE_VOTO[voto]}: ${votos.filter((v) => v.voto === voto).length}`).join(", ")}
          onMouseLeave={() => setEnfocado(null)}
        >
          {ordenados.map((voto, i) => (
            <circle
              key={voto.id}
              cx={posiciones[i].x}
              cy={-posiciones[i].y}
              r={radioBanca}
              className={`voto--${voto.voto}${enfocado?.id === voto.id ? " hemiciclo__banca--enfocada" : ""}`}
              onMouseEnter={() => setEnfocado(voto)}
              onClick={() => setEnfocado(voto)}
            >
              <title>{`${voto.nombre} (${voto.bloque}): ${NOMBRE_VOTO[voto.voto]}`}</title>
            </circle>
          ))}
        </svg>
      </div>
      <ComoLeer>
        {comoLeer ?? (
          <p>
            Cada punto es una banca y su color, el voto de quien la ocupaba. Las bancas se agrupan por bloque, del más grande (a la
            izquierda) al más chico (a la derecha), y dentro de cada bloque por voto: así se ve de un vistazo si un bloque votó todo junto o
            se partió. El orden no es el lugar donde se sientan en el recinto ni dice nada de su ideología. Los ausentes también ocupan su
            banca: cuentan para saber cuántos faltaron.
          </p>
        )}
      </ComoLeer>
    </figure>
  );
}
