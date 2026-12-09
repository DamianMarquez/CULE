import { useState } from "react";
import { usePedido, type LeyesDelAnio } from "../api";
import { Seccion } from "../componentes/Seccion";
import { formatearFecha, formatearNumero, normalizar } from "../formato";

interface Props {
  anios: number[];
}

// Las fechas de la base son días sin hora: se leen al mediodía para que la zona horaria no las corra.
const fechaDeDia = (dia: string) => formatearFecha(`${dia}T12:00:00`);

// Capa para periodistas: cada ley del año con su texto oficial, para revisar el conteo de artículos.
export function DetalleLeyes({ anios }: Props) {
  const [anioElegido, setAnioElegido] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const anio = anioElegido !== null && anios.includes(anioElegido) ? anioElegido : anios[anios.length - 1];
  const pedido = usePedido<LeyesDelAnio>(`/api/leyes?anio=${anio}`);

  const leyes = pedido.estado === "listo" ? pedido.datos.leyes : [];
  const filtro = normalizar(busqueda.trim());
  const visibles = leyes.filter(
    (ley) => !filtro || normalizar(`${ley.numero} ${ley.titulo} ${ley.resumen ?? ""}`).includes(filtro),
  );

  return (
    <Seccion
      id="detalle-leyes"
      titulo="Detalle de leyes"
      bajada="Cada ley sancionada en el año, con el link a su texto original en el sitio oficial, donde podés contar los artículos vos mismo."
      fuentes={leyes.map((ley) => ley.fuente)}
    >
      <div className="filtros">
        {anios.length > 1 && (
          <label>
            Año{" "}
            <select value={anio} onChange={(evento) => setAnioElegido(Number(evento.target.value))}>
              {anios.map((opcion) => (
                <option key={opcion} value={opcion}>{opcion}</option>
              ))}
            </select>
          </label>
        )}
        <label className="filtros__busqueda">
          Buscar{" "}
          <input type="search" value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="ej. presupuesto o 27742" />
        </label>
      </div>

      {pedido.estado === "cargando" && <p className="aviso">Cargando leyes de {anio}…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer las leyes de {anio}. Probá de nuevo en un rato.</p>}
      {pedido.estado === "listo" && (
        <>
          <p className="nota">
            {formatearNumero(visibles.length)} de {formatearNumero(leyes.length)} leyes sancionadas en {anio}
          </p>
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Ley</th>
                  <th>Sanción</th>
                  <th>Boletín Oficial</th>
                  <th>Título</th>
                  <th className="tabla__numero">Artículos</th>
                  <th>Texto oficial</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((ley) => (
                  <tr key={ley.numero}>
                    <td>{formatearNumero(ley.numero)}</td>
                    <td className="tabla__fecha">{fechaDeDia(ley.fechaSancion)}</td>
                    <td className="tabla__fecha">{ley.fechaBoletin ? fechaDeDia(ley.fechaBoletin) : "Sin dato"}</td>
                    <td>
                      {ley.titulo}
                      {ley.resumen && <small className="tabla__extra">{ley.resumen}</small>}
                    </td>
                    <td
                      className="tabla__numero"
                      title={ley.terminaEnComuniquese === false ? "Contado por la numeración de los artículos: revisalo en el texto oficial" : undefined}
                    >
                      {ley.articulos === null ? "Sin dato" : `${formatearNumero(ley.articulos)}${ley.terminaEnComuniquese === false ? "*" : ""}`}
                    </td>
                    <td className="tabla__acta">
                      <a href={ley.urlTexto} target="_blank" rel="noreferrer">
                        Ver texto ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {leyes.some((ley) => ley.terminaEnComuniquese === false) && (
            <p className="nota">* Sin el artículo final de forma en el texto: se contó por la numeración. Revisalo en el texto oficial.</p>
          )}
        </>
      )}
    </Seccion>
  );
}
