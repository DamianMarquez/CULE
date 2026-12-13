import type { CSSProperties } from "react";
import { usePedido, type BloquesPorProvincia as PorProvincia } from "../api";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { CAMARAS, type Camara } from "../camaras";
import { describirAnios, formatearNumero } from "../formato";

interface Props {
  camara: Camara;
  anios: number[];
}

// Columnas para los bloques con más legisladores; el resto se suma en "Otros" (en la descarga van todos).
const MAXIMO_COLUMNAS = 8;

// Cuántos legisladores de cada provincia votaron con cada bloque: una tabla de provincias por bloques.
export function BloquesPorProvincia({ camara, anios }: Props) {
  const textos = CAMARAS[camara];
  const pedido = usePedido<PorProvincia>(`/api/votaciones/bloques/provincias?camara=${camara}&anios=${anios.join(",")}`);
  if (pedido.estado === "cargando") return <p className="aviso">Cargando bloques por provincia…</p>;
  if (pedido.estado === "error") return <p className="aviso aviso--error">No pudimos traer los bloques por provincia. Probá de nuevo en un rato.</p>;

  const { provincias, fuentes } = pedido.datos;
  const totales = new Map<string, number>();
  for (const { bloques } of provincias) {
    for (const { nombre, legisladores } of bloques) totales.set(nombre, (totales.get(nombre) ?? 0) + legisladores);
  }
  const todos = [...totales].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es")).map(([nombre]) => nombre);
  const columnas = todos.slice(0, MAXIMO_COLUMNAS);
  const hayOtros = todos.length > columnas.length;
  const filas = provincias.map(({ provincia, bloques }) => {
    const deBloque = new Map(bloques.map((bloque) => [bloque.nombre, bloque.legisladores]));
    const otros = bloques.filter((bloque) => !columnas.includes(bloque.nombre)).reduce((total, bloque) => total + bloque.legisladores, 0);
    return { provincia, valores: [...columnas.map((nombre) => deBloque.get(nombre) ?? 0), ...(hayOtros ? [otros] : [])], deBloque };
  });
  const maximo = Math.max(1, ...filas.flatMap((fila) => fila.valores));

  return (
    <>
      <p className="nota">
        Cuántos {textos.legisladores} de cada provincia votaron con cada bloque en {describirAnios(anios)}. Si alguien cambió de bloque en
        esos años, cuenta en los dos.
      </p>
      <DescargarDatos
        titulo={`Bloques por provincia ${textos.enLaCamara}`}
        detalle={describirAnios(anios)}
        datos={() => ({
          columnas: ["Provincia", ...todos],
          filas: filas.map((fila) => [fila.provincia, ...todos.map((nombre) => fila.deBloque.get(nombre) ?? 0)]),
        })}
        fuentes={fuentes}
      />
      <div className="tabla-contenedor">
        <table className="matriz matriz--provincias">
          <thead>
            <tr>
              <td />
              {columnas.map((nombre) => (
                <th key={nombre} scope="col"><span>{nombre}</span></th>
              ))}
              {hayOtros && <th scope="col"><span>Otros ({todos.length - columnas.length})</span></th>}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => (
              <tr key={fila.provincia}>
                <th scope="row">{fila.provincia}</th>
                {fila.valores.map((valor, i) => (
                  <td key={i}>
                    <span
                      className={`matriz__celda${valor === 0 ? " matriz__celda--cero" : ""}`}
                      style={{ "--intensidad": `${Math.round((valor / maximo) * 70)}%` } as CSSProperties}
                    >
                      {valor === 0 ? "·" : formatearNumero(valor)}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ComoLeer>
        <p>
          Cada fila es una provincia y cada columna un bloque, de los que tuvieron más {textos.legisladores} a los que tuvieron menos.
          El número es cuántas personas de esa provincia votaron con ese bloque; cuanto más intenso el color, más. Un punto quiere decir
          ninguna. Las provincias con más bancas tienen números más grandes: para comparar provincias, mirá cómo se reparte cada fila, no
          el número suelto.
        </p>
      </ComoLeer>
    </>
  );
}
