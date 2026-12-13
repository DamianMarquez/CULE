import { useState, type CSSProperties } from "react";
import { usePedido, type BloquesDeAnios, type CoincidenciaBloques as Coincidencia, type VotacionesDePar } from "../api";
import { NOMBRE_VOTO } from "../componentes/BarraVotos";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { CAMARAS, type Camara } from "../camaras";
import { describirAnios, fechaParaPlanilla, formatearFecha, formatearNumero, formatearPorcentaje } from "../formato";

interface Props {
  camara: Camara;
  anios: number[];
  bloques: BloquesDeAnios["bloques"];
}

// Más de una docena de bloques no entra en pantalla: se muestran los más grandes, sin los de una sola persona.
const MAXIMO_BLOQUES = 12;
// Con menos votaciones en común el porcentaje cambia mucho por una sola: se muestra atenuado.
const POCAS_VOTACIONES = 10;
const DE_A = 50;

type Par = { a: string; b: string };
const clave = (a: string, b: string) => `${a}\u0000${b}`;

function VotacionesDelPar({ camara, anios, a, b }: Omit<Props, "bloques"> & Par) {
  const [mostradas, setMostradas] = useState(DE_A);
  const pedido = usePedido<VotacionesDePar>(
    `/api/votaciones/bloques/coincidencia/votaciones?camara=${camara}&anios=${anios.join(",")}&a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`,
  );
  if (pedido.estado === "cargando") return <p className="aviso">Cargando las votaciones de {a} y {b}…</p>;
  if (pedido.estado === "error") return <p className="aviso aviso--error">No pudimos traer las votaciones. Probá de nuevo en un rato.</p>;

  const { votaciones } = pedido.datos;
  const distintas = votaciones.filter((votacion) => votacion.votoA !== votacion.votoB).length;
  return (
    <div className="panel" id="par-elegido">
      <h4 className="panel__subtitulo">
        {a} y {b}
      </h4>
      <p className="nota">
        Votaron distinto en {formatearNumero(distintas)} de {formatearNumero(votaciones.length)} votaciones en que los dos tuvieron
        postura. Primero las que no coincidieron, de la más nueva a la más vieja.
      </p>
      <DescargarDatos
        titulo={`Votaciones de ${a} y ${b}`}
        detalle={`${CAMARAS[camara].nombre} · ${describirAnios(anios)}`}
        datos={() => ({
          columnas: ["Acta", "Fecha y hora", "Título", "Resultado", a, b, "Coinciden"],
          filas: votaciones.map((votacion) => [
            votacion.actaId,
            fechaParaPlanilla(votacion.fechaHora),
            votacion.titulo,
            votacion.resultado,
            NOMBRE_VOTO[votacion.votoA],
            NOMBRE_VOTO[votacion.votoB],
            votacion.votoA === votacion.votoB ? "Sí" : "No",
          ]),
        })}
      />
      <div className="tabla-contenedor">
        <table className="tabla">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Título</th>
              <th>{a}</th>
              <th>{b}</th>
              <th>Votación</th>
            </tr>
          </thead>
          <tbody>
            {votaciones.slice(0, mostradas).map((votacion) => (
              <tr key={votacion.actaId} className={votacion.votoA !== votacion.votoB ? "tabla__fila--distinta" : undefined}>
                <td className="tabla__fecha">{formatearFecha(votacion.fechaHora)}</td>
                <td>{votacion.titulo}</td>
                <td className="tabla__postura"><span className={`leyenda__marca voto--${votacion.votoA}`} /> {NOMBRE_VOTO[votacion.votoA]}</td>
                <td className="tabla__postura"><span className={`leyenda__marca voto--${votacion.votoB}`} /> {NOMBRE_VOTO[votacion.votoB]}</td>
                <td className="tabla__acta"><EnlaceTablero cambios={{ acta: String(votacion.actaId) }}>Ver</EnlaceTablero></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {mostradas < votaciones.length && (
        <button type="button" className="atajo" onClick={() => setMostradas(mostradas + DE_A)}>Mostrar {DE_A} más</button>
      )}
    </div>
  );
}

// Matriz de coincidencia: para cada par de bloques, en qué parte de las votaciones su mayoría votó lo mismo. Tocar una celda
// muestra esas votaciones.
export function CoincidenciaBloques({ camara, anios, bloques }: Props) {
  const [elegido, setElegido] = useState<Par | null>(null);
  const pedido = usePedido<Coincidencia>(`/api/votaciones/bloques/coincidencia?camara=${camara}&anios=${anios.join(",")}`);
  const visibles = bloques
    .filter((bloque) => bloque.bancasPromedio >= 2)
    .sort((x, y) => y.bancasPromedio - x.bancasPromedio)
    .slice(0, MAXIMO_BLOQUES)
    .map((bloque) => bloque.nombre);

  if (pedido.estado === "cargando") return <p className="aviso">Cargando la coincidencia entre bloques…</p>;
  if (pedido.estado === "error") return <p className="aviso aviso--error">No pudimos traer la coincidencia. Probá de nuevo en un rato.</p>;
  if (visibles.length < 2) return <p className="aviso">Hace falta al menos dos bloques de más de una persona para comparar.</p>;

  // El orden alfabético de la base y el del navegador pueden no coincidir: cada par se guarda en los dos sentidos.
  const pares = new Map<string, { votaciones: number; coinciden: number }>();
  for (const { bloqueA, bloqueB, ...par } of pedido.datos.pares) {
    pares.set(clave(bloqueA, bloqueB), par);
    pares.set(clave(bloqueB, bloqueA), par);
  }
  const elegir = (a: string, b: string) => {
    const mismo = elegido && clave(elegido.a, elegido.b) === clave(a, b);
    setElegido(mismo ? null : { a, b });
  };

  return (
    <>
      <p className="nota">
        Los {visibles.length} bloques con más bancas en {describirAnios(anios)}, sin los de una sola persona. Tocá una celda para ver en qué
        votaciones coincidieron y en cuáles no.
      </p>
      <DescargarDatos
        titulo={`Coincidencia entre bloques ${CAMARAS[camara].deLaCamara}`}
        detalle={describirAnios(anios)}
        datos={() => ({
          columnas: ["Bloque A", "Bloque B", "Votaciones en común", "Votaron lo mismo", "Coincidencia"],
          filas: pedido.datos.pares.map((par) => [par.bloqueA, par.bloqueB, par.votaciones, par.coinciden, par.coinciden / par.votaciones]),
        })}
        fuentes={pedido.datos.fuentes}
      />
      <div className="tabla-contenedor">
        <table className="matriz">
          <thead>
            <tr>
              <td />
              {visibles.map((nombre) => (
                <th key={nombre} scope="col"><span>{nombre}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((fila) => (
              <tr key={fila}>
                <th scope="row">{fila}</th>
                {visibles.map((columna) => {
                  if (fila === columna) return <td key={columna} className="matriz__diagonal" aria-label="El mismo bloque" />;
                  const par = pares.get(clave(fila, columna));
                  if (!par || par.votaciones === 0) return <td key={columna} className="matriz__vacia" title="No votaron juntos">—</td>;
                  const proporcion = par.coinciden / par.votaciones;
                  const activa = elegido && clave(elegido.a, elegido.b) === clave(fila, columna);
                  return (
                    <td key={columna}>
                      <button
                        type="button"
                        className={`matriz__celda${par.votaciones < POCAS_VOTACIONES ? " matriz__celda--pocas" : ""}`}
                        style={{ "--intensidad": `${Math.round(proporcion * 70)}%` } as CSSProperties}
                        aria-pressed={Boolean(activa)}
                        title={`${fila} y ${columna}: votaron lo mismo en ${par.coinciden} de ${par.votaciones} votaciones`}
                        onClick={() => elegir(fila, columna)}
                      >
                        {formatearPorcentaje(par.coinciden, par.votaciones)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ComoLeer>
        <p>
          Cada celda cruza dos bloques. El porcentaje dice en qué parte de las votaciones la mayoría de los dos votó lo mismo (afirmativo,
          negativo o abstención); cuanto más intenso el color, más coincidieron. Solo cuentan las votaciones en que los dos bloques
          estuvieron y tuvieron una postura: si uno empató o no tenía a nadie presente, esa votación no compara. La matriz es simétrica:
          la fila y la columna dicen lo mismo. Las celdas atenuadas tienen menos de {POCAS_VOTACIONES} votaciones en común y el porcentaje
          puede cambiar mucho con una sola. Que dos bloques coincidan no quiere decir que sean aliados: muchas votaciones salen casi por
          unanimidad.
        </p>
      </ComoLeer>
      {elegido && <VotacionesDelPar key={clave(elegido.a, elegido.b)} camara={camara} anios={anios} {...elegido} />}
    </>
  );
}
