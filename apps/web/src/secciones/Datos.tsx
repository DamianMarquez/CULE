import { usePedido, type ArchivoDeDatos, type CatalogoDeDatos } from "../api";
import { CAMARAS } from "../camaras";

const Enlaces = ({ archivo, texto }: { archivo: ArchivoDeDatos; texto: string }) => (
  <>
    {texto} (<a href={`/datos/${archivo.nombre}.csv`} download>CSV</a> · <a href={`/datos/${archivo.nombre}.json`} download>JSON</a>)
  </>
);

// Datos abiertos: cada conjunto en CSV y JSON, agrupado por cámara, con sus columnas y la licencia.
export function Datos() {
  const pedido = usePedido<CatalogoDeDatos>("/api/datos");

  return (
    <section className="pagina pagina--texto" aria-labelledby="datos-titulo">
      <h1 id="datos-titulo">Datos abiertos</h1>
      {pedido.estado === "cargando" && <p className="aviso">Cargando el catálogo…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer el catálogo. Probá de nuevo en un rato.</p>}
      {pedido.estado === "listo" && (
        <>
          <p className="pagina__bajada">
            Todo lo que muestra CULE, para descargar en CSV (se abre en Excel) o JSON. Licencia{" "}
            <a href={pedido.datos.licencia.url} target="_blank" rel="noreferrer license">
              {pedido.datos.licencia.nombre}
            </a>
            : usalos libremente citando a CULE y a la fuente oficial.
          </p>
          <p>{pedido.datos.licencia.cita} Se actualizan una vez por día y cada fila trae la fuente original, que es la que vale.</p>
          {pedido.datos.conjuntos.map((conjunto) => {
            const camaras = [...new Set(conjunto.archivos.map((archivo) => archivo.camara))];
            return (
              <div key={conjunto.id}>
                <h2>{conjunto.titulo}</h2>
                <p>{conjunto.descripcion}</p>
                <ul>
                  {camaras.map((camara) => (
                    <li key={camara ?? "todo"}>
                      {camara && `${CAMARAS[camara].nombre}: `}
                      {conjunto.archivos
                        .filter((archivo) => archivo.camara === camara)
                        .map((archivo, i) => (
                          <span key={archivo.nombre}>
                            {i > 0 && ", "}
                            <Enlaces archivo={archivo} texto={archivo.anio ? String(archivo.anio) : "todo"} />
                          </span>
                        ))}
                    </li>
                  ))}
                </ul>
                <details className="desplegable">
                  <summary>Columnas</summary>
                  <div className="tabla-contenedor">
                    <table className="tabla">
                      <thead>
                        <tr>
                          <th>Columna</th>
                          <th>Qué es</th>
                        </tr>
                      </thead>
                      <tbody>
                        {conjunto.columnas.map((columna) => (
                          <tr key={columna.nombre}>
                            <td><code>{columna.nombre}</code></td>
                            <td>{columna.descripcion}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
