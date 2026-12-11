import { useEffect, useState } from "react";
import { usePedido, type FichaLegislador, type ListaLegisladores } from "../api";
import { NOMBRE_VOTO } from "../componentes/BarraVotos";
import { Fuentes } from "../componentes/Fuentes";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { describirAnios, formatearFecha, formatearNumero, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { cambiarAniosDelLink, cambiarLink, idDelLegislador, irASeccion, legisladorEnLink, useParametroDelLink } from "../navegacion";

interface Props {
  camara: Camara;
  anios: number[];
}

// El historial puede tener miles de votos: se muestran de a tramos para no trabar la página.
const DE_A = 100;
const MAXIMO_SUGERENCIAS = 8;

// Años en que votó, según los tramos de su trayectoria (del primero al último, sin huecos).
function aniosDeTrayectoria(tramos: FichaLegislador["bloques"]): number[] {
  const desde = Math.min(...tramos.map((tramo) => new Date(tramo.desde).getFullYear()));
  const hasta = Math.max(...tramos.map((tramo) => new Date(tramo.hasta).getFullYear()));
  return Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
}

const CON_SU_BLOQUE = (valor: boolean | null) => (valor === null ? "—" : valor ? "Sí" : "No");

function Ficha({ camara, anios, id }: Props & { id: number }) {
  const textos = CAMARAS[camara];
  const [mostrados, setMostrados] = useState(DE_A);
  const pedido = usePedido<FichaLegislador>(`/api/votaciones/legisladores/${id}?camara=${camara}&anios=${anios.join(",")}`);

  // Se abre desde otras secciones o entrando directo a /legislador/...: la ficha queda a la vista.
  useEffect(() => irASeccion("legisladores"), []);

  if (pedido.estado === "cargando") return <p className="aviso">Cargando la ficha…</p>;
  if (pedido.estado === "error") return <p className="aviso aviso--error">No encontramos a ese {textos.legislador}.</p>;

  const { legislador, bloques, historial, fuentes } = pedido.datos;
  const ausencias = historial.filter((voto) => voto.voto === "ausente").length;
  const comparables = historial.filter((voto) => voto.conSuBloque !== null);
  const conSuBloque = comparables.filter((voto) => voto.conSuBloque).length;

  return (
    <div className="panel">
      <header className="panel__encabezado">
        <h3>{legislador.nombre}</h3>
        <button type="button" className="atajo" onClick={() => cambiarLink({ legislador: null })}>Cerrar ✕</button>
      </header>

      <h4 className="panel__subtitulo">Bloques por los que pasó</h4>
      <p className="nota">Toda su trayectoria {textos.enLaCamara} según las actas, no solo los años elegidos.</p>
      <ol className="trayectoria">
        {bloques.map((tramo) => (
          <li key={`${tramo.nombre}-${tramo.desde}`}>
            <strong>{tramo.nombre}</strong>
            <span className="nota">
              {formatearFecha(tramo.desde)} – {formatearFecha(tramo.hasta)} · {formatearNumero(tramo.votaciones)} votaciones
              {tramo.distrito && ` · ${tramo.distrito}`}
            </span>
          </li>
        ))}
      </ol>

      {historial.length === 0 ? (
        <p className="aviso">
          No figura en votaciones nominales de {describirAnios(anios)}.{" "}
          {bloques.length > 0 ? (
            <button type="button" className="enlace" onClick={() => cambiarAniosDelLink(aniosDeTrayectoria(bloques))}>
              Ver sus años en la cámara
            </button>
          ) : (
            "Elegí otros años arriba para ver su historial."
          )}
        </p>
      ) : (
        <>
          <div className="numeros">
            <NumeroGrande etiqueta="Votaciones" valor={historial.length} detalle={`Nominales, en ${describirAnios(anios)}`} />
            <NumeroGrande
              etiqueta="Ausente"
              valor={Math.round((ausencias / historial.length) * 100)}
              sufijo="%"
              detalle={`${formatearNumero(ausencias)} de ${formatearNumero(historial.length)} votaciones`}
            />
            {comparables.length > 0 && (
              <NumeroGrande
                etiqueta="Votó con su bloque"
                valor={Math.round((conSuBloque / comparables.length) * 100)}
                sufijo="%"
                detalle="De sus votos emitidos, cuántos coincidieron con la mayoría de su bloque"
              />
            )}
          </div>

          <h4 className="panel__subtitulo">Historial de votos</h4>
          <p className="nota">
            {formatearNumero(Math.min(mostrados, historial.length))} de {formatearNumero(historial.length)} votaciones, de la más nueva a la más
            vieja. "—" en "con su bloque": no votó, o su bloque estaba partido o era de una persona.
          </p>
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Título</th>
                  <th>Su voto</th>
                  <th>Bloque</th>
                  <th>Con su bloque</th>
                  <th>Votación</th>
                </tr>
              </thead>
              <tbody>
                {historial.slice(0, mostrados).map((voto) => (
                  <tr key={voto.actaId}>
                    <td className="tabla__fecha">{formatearFecha(voto.fechaHora)}</td>
                    <td>{voto.titulo}</td>
                    <td><span className={`leyenda__marca voto--${voto.voto}`} /> {NOMBRE_VOTO[voto.voto]}</td>
                    <td>{voto.bloque}</td>
                    <td>{CON_SU_BLOQUE(voto.conSuBloque)}</td>
                    <td className="tabla__acta">
                      <EnlaceTablero cambios={{ acta: String(voto.actaId) }}>Por bloque</EnlaceTablero>
                      {" · "}
                      <a href={voto.urlActaOficial} target="_blank" rel="noreferrer">Acta ↗</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {mostrados < historial.length && (
            <button type="button" className="atajo" onClick={() => setMostrados(mostrados + DE_A)}>Mostrar {DE_A} más</button>
          )}
        </>
      )}
      <Fuentes fuentes={fuentes} />
    </div>
  );
}

// Vista por legislador: buscador sobre quienes votaron en los años elegidos y su ficha (queda en el link, /legislador/...).
export function Legisladores({ camara, anios }: Props) {
  const textos = CAMARAS[camara];
  const [busqueda, setBusqueda] = useState("");
  const elegido = idDelLegislador(useParametroDelLink("legislador"));
  const pedido = usePedido<ListaLegisladores>(`/api/votaciones/legisladores?camara=${camara}&anios=${anios.join(",")}`);
  const legisladores = pedido.estado === "listo" ? pedido.datos.legisladores : [];

  const filtro = normalizar(busqueda.trim());
  const coincidencias = filtro
    ? legisladores.filter((legislador) => normalizar(`${legislador.nombre} ${legislador.distrito ?? ""}`).includes(filtro))
    : [];

  return (
    <Seccion
      id="legisladores"
      titulo={`Buscá un ${textos.legislador}`}
      bajada="Su recorrido por los bloques y cómo votó en cada votación nominal de los años elegidos, con el link al acta oficial de cada una."
    >
      <div className="filtros">
        <label className="filtros__busqueda">
          Nombre o provincia{" "}
          <input
            type="search"
            value={busqueda}
            onChange={(evento) => setBusqueda(evento.target.value)}
            placeholder="ej. apellido"
            aria-describedby="legisladores-cuantos"
          />
        </label>
      </div>
      {pedido.estado === "cargando" && <p className="aviso">Cargando {textos.legisladores}…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer la lista. Probá de nuevo en un rato.</p>}
      {pedido.estado === "listo" && (
        <p className="nota" id="legisladores-cuantos">
          {formatearNumero(legisladores.length)} {textos.legisladores} votaron en {describirAnios(anios)}.
          {filtro && ` ${formatearNumero(coincidencias.length)} coinciden con la búsqueda.`}
        </p>
      )}
      {coincidencias.length > 0 && (
        <ul className="sugerencias">
          {coincidencias.slice(0, MAXIMO_SUGERENCIAS).map((legislador) => (
            <li key={legislador.id}>
              <EnlaceTablero cambios={{ legislador: legisladorEnLink(legislador.id, legislador.nombre) }} alElegir={() => setBusqueda("")}>
                {legislador.nombre}
              </EnlaceTablero>
              <span className="nota">
                {legislador.ultimoBloque}
                {legislador.distrito && ` · ${legislador.distrito}`} · {formatearNumero(legislador.votaciones)} votaciones
              </span>
            </li>
          ))}
        </ul>
      )}
      {elegido !== null && <Ficha key={`${camara}-${elegido}`} camara={camara} anios={anios} id={elegido} />}
    </Seccion>
  );
}
