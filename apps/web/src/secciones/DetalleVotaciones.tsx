import { useState } from "react";
import { usePedido, type Votacion, type VotacionesDelAnio } from "../api";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { formatearFecha, formatearNumero, normalizar } from "../formato";
import { cambiarLink } from "../navegacion";

interface Props {
  camara: Camara;
  anios: number[];
}

const RESULTADOS: Record<NonNullable<Votacion["resultado"]>, string> = {
  afirmativo: "✓ Afirmativo",
  negativo: "✗ Negativo",
};

// Capa para periodistas: cada votación del año, con su fuente y búsqueda por título.
export function DetalleVotaciones({ camara, anios }: Props) {
  const [anioElegido, setAnioElegido] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [resultado, setResultado] = useState<keyof typeof RESULTADOS | "todos">("todos");
  const anio = anioElegido !== null && anios.includes(anioElegido) ? anioElegido : anios[anios.length - 1];
  const pedido = usePedido<VotacionesDelAnio>(`/api/votaciones?camara=${camara}&anio=${anio}`);

  const votaciones = pedido.estado === "listo" ? pedido.datos.votaciones : [];
  const filtro = normalizar(busqueda.trim());
  const visibles = votaciones.filter(
    (votacion) =>
      (resultado === "todos" || votacion.resultado === resultado) && (!filtro || normalizar(votacion.titulo).includes(filtro)),
  );

  return (
    <Seccion
      id="detalle"
      titulo="Detalle de votaciones"
      bajada={`Para periodistas y curiosos: cada votación nominal ${CAMARAS[camara].deLaCamara}. "Por bloque" muestra cómo votó cada bloque y cada ${CAMARAS[camara].legislador}; el acta oficial es el original en el sitio de la Cámara.`}
      fuentes={votaciones.map((votacion) => votacion.fuente)}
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
        <label>
          Resultado{" "}
          <select value={resultado} onChange={(evento) => setResultado(evento.target.value as typeof resultado)}>
            <option value="todos">Todos</option>
            {Object.entries(RESULTADOS).map(([valor, nombre]) => (
              <option key={valor} value={valor}>{nombre}</option>
            ))}
          </select>
        </label>
        <label className="filtros__busqueda">
          Buscar en el título{" "}
          <input type="search" value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="ej. presupuesto" />
        </label>
      </div>

      {pedido.estado === "cargando" && <p className="aviso">Cargando votaciones de {anio}…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer las votaciones de {anio}. Probá de nuevo en un rato.</p>}
      {pedido.estado === "listo" && (
        <>
          <p className="nota">
            {formatearNumero(visibles.length)} de {formatearNumero(votaciones.length)} votaciones de {anio}
          </p>
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Título</th>
                  <th>Resultado</th>
                  <th className="tabla__numero">Afirm.</th>
                  <th className="tabla__numero">Neg.</th>
                  <th className="tabla__numero">Abst.</th>
                  <th className="tabla__numero">Aus.</th>
                  <th>Votación</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((votacion) => (
                  <tr key={votacion.actaId}>
                    <td className="tabla__fecha">{formatearFecha(votacion.fechaHora)}</td>
                    <td>
                      {votacion.titulo}
                      {votacion.tipoMayoria && <small className="tabla__extra">Mayoría: {votacion.tipoMayoria}</small>}
                    </td>
                    <td>{votacion.resultado ? RESULTADOS[votacion.resultado] : "Sin dato"}</td>
                    <td className="tabla__numero">{formatearNumero(votacion.afirmativos)}</td>
                    <td className="tabla__numero">{formatearNumero(votacion.negativos)}</td>
                    <td className="tabla__numero">{formatearNumero(votacion.abstenciones)}</td>
                    <td className="tabla__numero">{formatearNumero(votacion.ausentes)}</td>
                    <td className="tabla__acta" title={`Período ${votacion.periodo}, reunión ${votacion.reunion}`}>
                      <button type="button" className="enlace" onClick={() => cambiarLink({ acta: String(votacion.actaId) })}>
                        Por bloque
                      </button>
                      {" · "}
                      <a href={votacion.urlActaOficial} target="_blank" rel="noreferrer">
                        Acta {votacion.actaId} ↗
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Seccion>
  );
}
