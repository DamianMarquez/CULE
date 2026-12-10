import { useEffect, useRef, useState } from "react";
import { usePedido, type Acta } from "../api";
import { BarraVotos, LeyendaVotos, NOMBRE_VOTO } from "../componentes/BarraVotos";
import { Fuentes } from "../componentes/Fuentes";
import { CAMARAS, type Camara } from "../camaras";
import { formatearFecha, formatearNumero, normalizar } from "../formato";
import { cambiarLink, irASeccion } from "../navegacion";

interface Props {
  camara: Camara;
  actaId: number;
}

const cerrar = () => cambiarLink({ acta: null });

// Vista por votación, en una ventana sobre el tablero: resultado, cómo votó cada bloque y cada legislador, y el acta oficial.
// El acta queda en el link (?acta=), así se puede compartir.
export function Votacion({ camara, actaId }: Props) {
  const ventana = useRef<HTMLDialogElement>(null);
  const [busqueda, setBusqueda] = useState("");
  const pedido = usePedido<Acta>(`/api/votaciones/acta/${actaId}?camara=${camara}`);
  const textos = CAMARAS[camara];

  useEffect(() => {
    ventana.current?.showModal();
  }, []);

  const elegirLegislador = (id: number) => {
    cambiarLink({ legislador: String(id), acta: null });
    irASeccion("legisladores");
  };

  const datos = pedido.estado === "listo" ? pedido.datos : null;
  const totalDe = (bloque: Acta["bloques"][number]) =>
    bloque.afirmativo + bloque.negativo + bloque.abstencion + bloque.ausente + bloque.presidente + bloque.sin_votar;
  const masGrande = Math.max(1, ...(datos?.bloques ?? []).map(totalDe));
  const filtro = normalizar(busqueda.trim());
  const votos = (datos?.votos ?? []).filter(
    (voto) => !filtro || normalizar(`${voto.nombre} ${voto.bloque} ${voto.distrito ?? ""}`).includes(filtro),
  );

  return (
    <dialog ref={ventana} className="ventana" aria-labelledby="votacion-titulo" onClose={cerrar}>
      <header className="ventana__encabezado">
        <h2 id="votacion-titulo">{datos ? datos.votacion.titulo : `Votación ${actaId}`}</h2>
        <button type="button" className="atajo" onClick={() => ventana.current?.close()} aria-label="Cerrar">
          ✕
        </button>
      </header>
      {pedido.estado === "cargando" && <p className="aviso">Cargando la votación…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No encontramos esa votación {textos.enLaCamara}.</p>}
      {datos && (
        <>
          <p className="nota">
            {formatearFecha(datos.votacion.fechaHora)} · Período {datos.votacion.periodo}, reunión {datos.votacion.reunion}
            {datos.votacion.tipoMayoria && ` · Mayoría: ${datos.votacion.tipoMayoria}`}
            {datos.votacion.presidente && ` · Presidió: ${datos.votacion.presidente}`} ·{" "}
            <a href={datos.votacion.urlActaOficial} target="_blank" rel="noreferrer">
              Acta oficial {datos.votacion.actaId} ↗
            </a>
          </p>
          <p className={`resultado resultado--${datos.votacion.resultado ?? "sin-dato"}`}>
            {datos.votacion.resultado === "afirmativo" && "✓ Aprobada (resultado afirmativo)"}
            {datos.votacion.resultado === "negativo" && "✗ Rechazada (resultado negativo)"}
            {datos.votacion.resultado === null && "Resultado sin dato en el acta"}
            <span>
              {formatearNumero(datos.votacion.afirmativos)} a favor · {formatearNumero(datos.votacion.negativos)} en contra ·{" "}
              {formatearNumero(datos.votacion.abstenciones)} abstenciones · {formatearNumero(datos.votacion.ausentes)} ausentes
            </span>
          </p>

          <h3 className="ventana__subtitulo">Cómo votó cada bloque</h3>
          <p className="nota">El bloque es el que figura en el acta al momento de votar. El largo de cada barra es el tamaño del bloque.</p>
          <LeyendaVotos />
          <ul className="bloques-votacion">
            {datos.bloques.map((bloque) => (
              <li key={bloque.nombre}>
                <span className="bloques-votacion__nombre">
                  {bloque.nombre}
                  <small>
                    {[
                      `${formatearNumero(bloque.afirmativo)} afirm.`,
                      `${formatearNumero(bloque.negativo)} neg.`,
                      bloque.abstencion > 0 && `${formatearNumero(bloque.abstencion)} abst.`,
                      bloque.ausente > 0 && `${formatearNumero(bloque.ausente)} aus.`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <BarraVotos conteo={bloque} proporcion={totalDe(bloque) / masGrande} />
              </li>
            ))}
          </ul>

          <details className="desplegable">
            <summary>Cómo votó cada {textos.legislador} ({formatearNumero(datos.votos.length)})</summary>
            <div className="filtros">
              <label className="filtros__busqueda">
                Buscar{" "}
                <input type="search" value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="nombre, bloque o provincia" />
              </label>
            </div>
            <div className="tabla-contenedor">
              <table className="tabla">
                <thead>
                  <tr>
                    <th>{textos.columna}</th>
                    <th>Bloque</th>
                    <th>Provincia</th>
                    <th>Voto</th>
                  </tr>
                </thead>
                <tbody>
                  {votos.map((voto) => (
                    <tr key={voto.id}>
                      <td>
                        <button type="button" className="enlace" onClick={() => elegirLegislador(voto.id)}>
                          {voto.nombre}
                        </button>
                      </td>
                      <td>{voto.bloque}</td>
                      <td>{voto.distrito ?? "—"}</td>
                      <td><span className={`leyenda__marca voto--${voto.voto}`} /> {NOMBRE_VOTO[voto.voto]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <Fuentes fuentes={[datos.votacion.fuente]} />
        </>
      )}
    </dialog>
  );
}
