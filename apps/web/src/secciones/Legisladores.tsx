import { useEffect, useState } from "react";
import { usePedido, type FichaLegislador, type ListaLegisladores, type PosturaDeBloque, type Voto } from "../api";
import { NOMBRE_VOTO } from "../componentes/BarraVotos";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { Fuentes } from "../componentes/Fuentes";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { describirAnios, fechaDeDia, fechaParaPlanilla, formatearFecha, formatearNumero, formatearPorcentaje, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { Misiones, ViajesNacionales } from "./ViajesDiputado";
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

const NOMBRE_POSTURA: Record<PosturaDeBloque, string> = {
  afirmativo: "Afirmativo",
  negativo: "Negativo",
  abstencion: "Abstención",
  partido: "Partido",
  ausente: "Ausente",
};

// Filtros del historial. "Distinto a su bloque": votos emitidos que no coincidieron con la mayoría de su bloque.
const FILTROS_VOTO = {
  todos: { nombre: "Todos", cumple: () => true },
  afirmativo: { nombre: "Afirmativo", cumple: (voto: Voto) => voto === "afirmativo" },
  negativo: { nombre: "Negativo", cumple: (voto: Voto) => voto === "negativo" },
  abstencion: { nombre: "Abstención", cumple: (voto: Voto) => voto === "abstencion" },
  ausente: { nombre: "Ausente", cumple: (voto: Voto) => voto === "ausente" },
  distinto: { nombre: "Distinto a su bloque", cumple: (_voto: Voto, conSuBloque: boolean | null) => conSuBloque === false },
};
type FiltroVoto = keyof typeof FILTROS_VOTO;

// Mandatos según la nómina oficial de la cámara: período legal, cuándo asumió o dejó la banca si fue distinto, con qué
// partido o bloques, y su presentismo en las votaciones de ese período.
function Mandatos({ camara, nombre, mandatos, fuentes }: { camara: Camara; nombre: string } & Pick<FichaLegislador, "mandatos" | "fuentes">) {
  const textos = CAMARAS[camara];
  const desde = camara === "diputados" ? " Diputados publica los mandatos desde 2007." : "";
  if (mandatos.length === 0) {
    return <p className="nota">La nómina oficial no tiene mandatos que podamos unir con este nombre.{desde}</p>;
  }
  const paginaOficial = mandatos[mandatos.length - 1].urlOficial;
  const detalle = (mandato: FichaLegislador["mandatos"][number]) =>
    [mandato.asumio && `Asumió el ${fechaDeDia(mandato.asumio)}`, mandato.cese && `Dejó la banca el ${fechaDeDia(mandato.cese)}`]
      .filter(Boolean)
      .join(" · ");
  const conQue = (mandato: FichaLegislador["mandatos"][number]) =>
    mandato.partido ?? (mandato.bloques.map((bloque) => bloque.nombre).join(" → ") || "—");

  return (
    <>
      <p className="nota">
        Según la nómina oficial {textos.deLaCamara}.{desde} Votaciones y ausencias de cada mandato cuentan desde que asumió hasta que dejó
        la banca.
        {paginaOficial && (
          <>
            {" "}
            <a href={paginaOficial} target="_blank" rel="noreferrer">Su página en el sitio del Senado ↗</a>
          </>
        )}
      </p>
      <DescargarDatos
        titulo={`Mandatos de ${nombre}`}
        detalle={textos.nombre}
        datos={() => ({
          columnas: ["Inicio legal", "Fin legal", "Asumió", "Dejó la banca", "Provincia", camara === "senado" ? "Partido o alianza" : "Bloques", "Votaciones", "Ausencias", "Observaciones"],
          filas: mandatos.map((mandato) => [
            mandato.inicio,
            mandato.fin,
            mandato.asumio,
            mandato.cese,
            mandato.distrito,
            conQue(mandato),
            mandato.votaciones,
            mandato.ausencias,
            mandato.observaciones,
          ]),
        })}
        fuentes={fuentes}
      />
      <div className="tabla-contenedor">
        <table className="tabla">
          <thead>
            <tr>
              <th>Período</th>
              <th>Provincia</th>
              <th>{camara === "senado" ? "Partido o alianza" : "Bloques"}</th>
              <th className="tabla__numero">Votaciones</th>
              <th className="tabla__numero">Ausente</th>
            </tr>
          </thead>
          <tbody>
            {mandatos.map((mandato) => (
              <tr key={`${mandato.idOficial}-${mandato.inicio}-${mandato.asumio}`}>
                <td>
                  {fechaDeDia(mandato.inicio)} – {fechaDeDia(mandato.fin)}
                  {detalle(mandato) && <small className="tabla__extra">{detalle(mandato)}</small>}
                  {mandato.observaciones && <small className="tabla__extra">{mandato.observaciones}</small>}
                </td>
                <td>{mandato.distrito ?? "—"}</td>
                <td>{conQue(mandato)}</td>
                <td className="tabla__numero">{formatearNumero(mandato.votaciones)}</td>
                <td className="tabla__numero">
                  {mandato.votaciones === 0 ? "—" : formatearPorcentaje(mandato.ausencias, mandato.votaciones)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Ficha({ camara, anios, id }: Props & { id: number }) {
  const textos = CAMARAS[camara];
  const [mostrados, setMostrados] = useState(DE_A);
  const [filtroVoto, setFiltroVoto] = useState<FiltroVoto>("todos");
  const [busqueda, setBusqueda] = useState("");
  const pedido = usePedido<FichaLegislador>(`/api/votaciones/legisladores/${id}?camara=${camara}&anios=${anios.join(",")}`);

  // Se abre desde otras secciones o entrando directo a /legislador/...: la ficha queda a la vista.
  useEffect(() => irASeccion("legisladores"), []);

  if (pedido.estado === "cargando") return <p className="aviso">Cargando la ficha…</p>;
  if (pedido.estado === "error") return <p className="aviso aviso--error">No encontramos a ese {textos.legislador}.</p>;

  const { legislador, bloques, bloquesGrandes, mandatos, misiones, viajesNacionales, historial, fuentes } = pedido.datos;
  const ausencias = historial.filter((voto) => voto.voto === "ausente").length;
  const comparables = historial.filter((voto) => voto.conSuBloque !== null);
  const conSuBloque = comparables.filter((voto) => voto.conSuBloque).length;
  const filtro = normalizar(busqueda.trim());
  const filtrados = historial.filter(
    (voto) => FILTROS_VOTO[filtroVoto].cumple(voto.voto, voto.conSuBloque) && (!filtro || normalizar(voto.titulo).includes(filtro)),
  );
  // Al cambiar un filtro se vuelve a mostrar desde el principio.
  const filtrar = (cambiar: () => void) => {
    cambiar();
    setMostrados(DE_A);
  };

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

      <h4 className="panel__subtitulo">Mandatos</h4>
      <Mandatos camara={camara} nombre={legislador.nombre} mandatos={mandatos} fuentes={fuentes} />

      {camara === "diputados" && (
        <>
          <h4 className="panel__subtitulo">Misiones oficiales al exterior</h4>
          <Misiones nombre={legislador.nombre} misiones={misiones} fuentes={fuentes} />
          <h4 className="panel__subtitulo">Viajes dentro del país</h4>
          <ViajesNacionales nombre={legislador.nombre} viajesNacionales={viajesNacionales} fuentes={fuentes} />
        </>
      )}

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
          <div className="filtros">
            <label>
              Su voto{" "}
              <select value={filtroVoto} onChange={(evento) => filtrar(() => setFiltroVoto(evento.target.value as FiltroVoto))}>
                {Object.entries(FILTROS_VOTO).map(([id, opcion]) => (
                  <option key={id} value={id}>{opcion.nombre}</option>
                ))}
              </select>
            </label>
            <label className="filtros__busqueda">
              Buscar en el título{" "}
              <input type="search" value={busqueda} onChange={(evento) => filtrar(() => setBusqueda(evento.target.value))} placeholder="ej. presupuesto" />
            </label>
          </div>
          <p className="nota">
            {formatearNumero(Math.min(mostrados, filtrados.length))} de {formatearNumero(filtrados.length)} votaciones
            {filtrados.length < historial.length && ` (de ${formatearNumero(historial.length)} en total)`}, de la más nueva a la más vieja.
            "—" en "con su bloque": no votó, o su bloque estaba partido o era de una persona.
            {bloquesGrandes.length > 0 &&
              ` A la derecha, qué votó la mayoría de los ${bloquesGrandes.length} bloques con más votos en estas votaciones: "Partido" si empató, vacío si ese bloque no existía.`}
          </p>
          <DescargarDatos
            titulo={`Votos de ${legislador.nombre}`}
            detalle={[describirAnios(anios), filtroVoto !== "todos" && FILTROS_VOTO[filtroVoto].nombre, filtro && `"${busqueda.trim()}"`]
              .filter(Boolean)
              .join(" · ")}
            datos={() => ({
              columnas: ["Acta", "Fecha y hora", "Título", "Resultado", "Su voto", "Bloque", "Con su bloque", ...bloquesGrandes, "Acta oficial"],
              filas: filtrados.map((voto) => [
                voto.actaId,
                fechaParaPlanilla(voto.fechaHora),
                voto.titulo,
                voto.resultado,
                NOMBRE_VOTO[voto.voto],
                voto.bloque,
                CON_SU_BLOQUE(voto.conSuBloque),
                ...bloquesGrandes.map((bloque) => {
                  const postura = voto.posturas[bloque];
                  return postura ? NOMBRE_POSTURA[postura] : null;
                }),
                voto.urlActaOficial,
              ]),
            })}
            fuentes={fuentes}
          />
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Título</th>
                  <th>Su voto</th>
                  <th>Bloque</th>
                  <th>Con su bloque</th>
                  {bloquesGrandes.map((bloque) => (
                    <th key={bloque} className="tabla__postura">{bloque}</th>
                  ))}
                  <th>Votación</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.slice(0, mostrados).map((voto) => (
                  <tr key={voto.actaId}>
                    <td className="tabla__fecha">{formatearFecha(voto.fechaHora)}</td>
                    <td>{voto.titulo}</td>
                    <td className="tabla__postura"><span className={`leyenda__marca voto--${voto.voto}`} /> {NOMBRE_VOTO[voto.voto]}</td>
                    <td>{voto.bloque}</td>
                    <td>{CON_SU_BLOQUE(voto.conSuBloque)}</td>
                    {bloquesGrandes.map((bloque) => {
                      const postura = voto.posturas[bloque];
                      return (
                        <td key={bloque} className="tabla__postura">
                          {postura && (
                            <>
                              <span className={`leyenda__marca voto--${postura === "partido" ? "sin_votar" : postura}`} /> {NOMBRE_POSTURA[postura]}
                            </>
                          )}
                        </td>
                      );
                    })}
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
          {mostrados < filtrados.length && (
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
