import {
  usePedido,
  type AgendaDeComisiones,
  type CoberturaDeFuente,
  type FichaDeComision,
  type ListaDeComisiones,
  type ReunionDeComision,
} from "../api";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { SelectorAnios } from "../componentes/SelectorAnios";
import { anioActualArgentina, describirAnios, fechaDeDia, formatearNumero } from "../formato";
import { cambiarAniosDeLaPagina, irASeccion, useAniosDelLink, useParametroDelLink, useUrlDeLaPagina } from "../navegacion";

const ANIO_ACTUAL = anioActualArgentina();
// Los partes de reunión de Diputados arrancan en 2006.
const PRIMER_ANIO = 2006;
const DISPONIBLES = Array.from({ length: ANIO_ACTUAL - PRIMER_ANIO + 1 }, (_, i) => PRIMER_ANIO + i);
const CAMARA = { diputados: "Diputados", senado: "Senado" };

// "Datos desde el 1 sep 2016 hasta el 21 dic 2016", con lo que haya de cada punta.
function textoCobertura(cobertura: CoberturaDeFuente[], fuente: string, que: string): string | null {
  const fila = cobertura.find((c) => c.fuente === fuente);
  if (!fila?.desde || !fila.hasta) return null;
  return `${que} desde el ${fechaDeDia(fila.desde)} hasta el ${fechaDeDia(fila.hasta)}.`;
}

function Reunion({ reunion, conFecha }: { reunion: ReunionDeComision; conFecha: boolean }) {
  return (
    <li className="tarjeta">
      <p className="tarjeta__encabezado">
        <span>
          {conFecha && `${fechaDeDia(reunion.fecha)} · `}
          {reunion.hora ?? "Sin hora"}
          {reunion.lugar && !reunion.suspendida && ` · ${reunion.lugar.split("\n")[0]}`}
        </span>
        <span>
          <span className="etiqueta">{CAMARA[reunion.camara]}</span>
          {reunion.suspendida && <span className="etiqueta etiqueta--aviso">Suspendida</span>}
        </span>
      </p>
      <strong>{reunion.titulo}</strong>
      {reunion.temario && (
        <details className="desplegable">
          <summary>Temario</summary>
          <p className="comisiones__temario">{reunion.temario}</p>
        </details>
      )}
      {reunion.citacionUrl && (
        <a className="nota" href={reunion.citacionUrl} target="_blank" rel="noreferrer">
          Citación oficial (PDF) ↗
        </a>
      )}
    </li>
  );
}

function ProximasReuniones() {
  const pedido = usePedido<AgendaDeComisiones>("/api/comisiones/agenda");
  const agenda = pedido.estado === "listo" ? pedido.datos : null;
  const dias = [...new Set(agenda?.reuniones.map((r) => r.fecha) ?? [])];
  const registro = agenda && textoCobertura(agenda.cobertura, "agenda_diputados", "Reuniones de Diputados registradas");
  return (
    <Seccion
      id="proximas-reuniones"
      titulo="Próximas reuniones"
      bajada="Reuniones de comisión y sesiones ya convocadas por cada cámara, con su temario. Las cámaras publican la agenda de los próximos días."
      fuentes={agenda?.fuentes}
    >
      {pedido.estado === "cargando" && <p className="nota">Cargando…</p>}
      {pedido.estado === "error" && <p className="nota">No pudimos traer la agenda.</p>}
      {agenda && dias.length === 0 && <p className="nota">No hay reuniones anunciadas por ahora.</p>}
      {dias.map((dia) => (
        <div key={dia} className="comisiones__dia">
          <h3>{fechaDeDia(dia)}</h3>
          <ul className="tarjetas">
            {agenda!.reuniones
              .filter((r) => r.fecha === dia)
              .map((r) => (
                <Reunion key={`${r.camara}-${r.id}`} reunion={r} conFecha={false} />
              ))}
          </ul>
        </div>
      ))}
      {registro && <p className="nota">{registro}</p>}
    </Seccion>
  );
}

function EnlaceComision({ slug, nombre }: { slug: string; nombre: string }) {
  const href = useUrlDeLaPagina({ comision: slug });
  return (
    <a href={href} onClick={() => irASeccion("ficha-comision")}>
      {nombre}
    </a>
  );
}

function ListaComisiones({ anios }: { anios: number[] }) {
  const pedido = usePedido<ListaDeComisiones>(`/api/comisiones?anios=${anios.join(",")}`);
  const lista = pedido.estado === "listo" ? pedido.datos : null;
  const partes = lista && textoCobertura(lista.cobertura, "diputados_partes_comision", "Partes de reunión cargados");
  return (
    <Seccion
      id="lista-comisiones"
      titulo={`Comisiones de Diputados en ${describirAnios(anios)}`}
      bajada="Cuántas veces se reunió cada comisión (según los partes que publica), cuántos proyectos estudió y cuántos dictaminó. Al lado, cuántos proyectos presentados esos años le giraron: una comisión con pocos proyectos girados se reúne menos."
      fuentes={lista?.fuentes}
    >
      {pedido.estado === "cargando" && <p className="nota">Cargando…</p>}
      {pedido.estado === "error" && <p className="nota">No pudimos traer las comisiones.</p>}
      {lista && (
        <div className="tabla-contenedor">
          <table className="tabla">
            <thead>
              <tr>
                <th>Comisión</th>
                <th>Preside</th>
                <th className="tabla__numero">Integrantes</th>
                <th className="tabla__numero">Proyectos girados</th>
                <th className="tabla__numero">Reuniones</th>
                <th className="tabla__numero">Proyectos estudiados</th>
                <th className="tabla__numero">Proyectos dictaminados</th>
              </tr>
            </thead>
            <tbody>
              {lista.comisiones.map((c) => (
                <tr key={c.slug}>
                  <td>
                    <EnlaceComision slug={c.slug} nombre={c.nombre} />
                    {c.tipo === "especial" && <span className="etiqueta">Especial</span>}
                  </td>
                  <td>{c.presidente ?? "Sin dato"}</td>
                  <td className="tabla__numero">{c.integrantes ? formatearNumero(c.integrantes) : "Sin dato"}</td>
                  <td className="tabla__numero">{formatearNumero(c.girados)}</td>
                  <td className="tabla__numero">{formatearNumero(c.reuniones)}</td>
                  <td className="tabla__numero">{formatearNumero(c.estudiados)}</td>
                  <td className="tabla__numero">{formatearNumero(c.dictaminados)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {partes && <p className="nota">{partes} Solo están las comisiones vigentes: las que ya no existen no tienen página.</p>}
    </Seccion>
  );
}

function FichaComision({ slug, anios }: { slug: string; anios: number[] }) {
  const pedido = usePedido<FichaDeComision>(`/api/comisiones/${slug}?anios=${anios.join(",")}`);
  const cerrar = useUrlDeLaPagina({ comision: null });
  if (pedido.estado !== "listo") {
    return (
      <Seccion id="ficha-comision" titulo="Comisión">
        <p className="nota">{pedido.estado === "cargando" ? "Cargando…" : "No encontramos esa comisión."}</p>
      </Seccion>
    );
  }
  const ficha = pedido.datos;
  const enAnios = ficha.actividad.filter((fila) => anios.includes(fila.anio));
  const total = (campo: "reuniones" | "estudiados" | "dictaminados" | "girados") => enAnios.reduce((suma, fila) => suma + fila[campo], 0);
  const bloques = Object.entries(
    ficha.integrantes.reduce<Record<string, string[]>>((grupos, i) => {
      (grupos[i.bloque ?? "Sin bloque informado"] ??= []).push(i.nombre);
      return grupos;
    }, {}),
  ).sort((a, b) => b[1].length - a[1].length);

  return (
    <Seccion
      id="ficha-comision"
      titulo={ficha.comision.nombre}
      bajada={
        <>
          Comisión {ficha.comision.tipo} de la Cámara de Diputados ·{" "}
          <a href={ficha.comision.url} target="_blank" rel="noreferrer">
            Su página oficial ↗
          </a>{" "}
          · <a href={cerrar}>Cerrar</a>
        </>
      }
      fuentes={ficha.fuentes}
    >
      <div className="numeros">
        <NumeroGrande etiqueta="Reuniones con parte" valor={total("reuniones")} detalle={describirAnios(anios)} />
        <NumeroGrande etiqueta="Proyectos estudiados" valor={total("estudiados")} />
        <NumeroGrande etiqueta="Proyectos dictaminados" valor={total("dictaminados")} />
        <NumeroGrande etiqueta="Proyectos girados" valor={total("girados")} detalle="presentados esos años" />
      </div>

      <h3>Integrantes ({ficha.integrantes.length})</h3>
      {ficha.integrantes.length === 0 ? (
        <p className="nota">Diputados no publica los integrantes de esta comisión en datos abiertos (solo los de las permanentes).</p>
      ) : (
        <>
          {ficha.autoridades.length > 0 && (
            <p>
              {ficha.autoridades.map((a) => `${a.cargo}: ${a.nombre}${a.bloque ? ` (${a.bloque})` : ""}`).join(" · ")}
            </p>
          )}
          <ul className="comisiones__bloques">
            {bloques.map(([bloque, nombres]) => (
              <li key={bloque}>
                <strong>
                  {bloque} ({nombres.length})
                </strong>
                : {nombres.join(" · ")}
              </li>
            ))}
          </ul>
          <p className="nota">Composición actual. La Cámara no publica quiénes la integraron en años anteriores.</p>
        </>
      )}

      <h3>Actividad por año</h3>
      <div className="tabla-contenedor">
        <table className="tabla">
          <thead>
            <tr>
              <th>Año</th>
              <th className="tabla__numero">Proyectos girados</th>
              <th className="tabla__numero">Reuniones</th>
              <th className="tabla__numero">Estudiados</th>
              <th className="tabla__numero">Dictaminados</th>
              <th>Última reunión</th>
            </tr>
          </thead>
          <tbody>
            {[...ficha.actividad].reverse().map((fila) => (
              <tr key={fila.anio}>
                <td>{fila.anio}</td>
                <td className="tabla__numero">{formatearNumero(fila.girados)}</td>
                <td className="tabla__numero">{formatearNumero(fila.reuniones)}</td>
                <td className="tabla__numero">{formatearNumero(fila.estudiados)}</td>
                <td className="tabla__numero">{formatearNumero(fila.dictaminados)}</td>
                <td className="tabla__fecha">{fila.ultima ? fechaDeDia(fila.ultima) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Reuniones en {describirAnios(anios)}</h3>
      {ficha.partes.length === 0 && <p className="nota">No hay partes de reunión cargados para esos años.</p>}
      <ul className="comisiones__partes">
        {ficha.partes.map((parte) => (
          <li key={parte.id}>
            <strong>{fechaDeDia(parte.fecha)}</strong>
            {parte.conjunta && <span className="etiqueta">Conjunta con {parte.comisiones.filter((c) => c !== ficha.comision.nombre).join(", ")}</span>}
            <p className="nota">
              Empezó a estudiar {parte.iniciados} proyectos, siguió con {parte.continuados}
              {parte.mixtos > 0 && `, analizó ${parte.mixtos} de competencia mixta`} y dictaminó {parte.dictamenes.length}.
            </p>
            {parte.dictamenes.length > 0 && (
              <ul>
                {parte.dictamenes.map((d) => (
                  <li key={d.expediente}>
                    <strong>{d.expediente}</strong> {d.titulo}
                    {d.resultado && <span className="nota"> · {d.resultado}</span>}
                  </li>
                ))}
              </ul>
            )}
            {parte.varios && (
              <details className="desplegable">
                <summary>Varios (invitados, quiénes hablaron)</summary>
                <p>{parte.varios}</p>
              </details>
            )}
          </li>
        ))}
      </ul>

      {ficha.citaciones.length > 0 && (
        <>
          <h3>Citaciones</h3>
          <ul className="tarjetas">
            {ficha.citaciones.map((r) => (
              <Reunion key={r.id} reunion={r} conFecha />
            ))}
          </ul>
          <p className="nota">{textoCobertura(ficha.cobertura, "agenda_diputados", "Citaciones registradas")}</p>
        </>
      )}
    </Seccion>
  );
}

// Pantalla /comisiones: la agenda de las dos cámaras, y por comisión de Diputados su actividad y sus integrantes.
export function Comisiones() {
  const delLink = useAniosDelLink().filter((anio) => anio >= PRIMER_ANIO && anio <= ANIO_ACTUAL);
  const anios = delLink.length > 0 ? delLink : [ANIO_ACTUAL];
  const comision = useParametroDelLink("comision");
  return (
    <section className="pagina" aria-labelledby="comisiones-titulo">
      <h1 id="comisiones-titulo">Comisiones</h1>
      <p className="pagina__bajada">
        Los proyectos pasan por comisiones antes de llegar al recinto: ahí se estudian y se dictaminan. Además de eso, las comisiones reciben
        invitados, piden informes y hacen seguimiento. El Senado todavía no publica la actividad de sus comisiones reunión por reunión.
      </p>
      <ProximasReuniones />
      <div className="filtro-anios">
        <SelectorAnios disponibles={DISPONIBLES} seleccionados={anios} anioActual={ANIO_ACTUAL} onCambio={cambiarAniosDeLaPagina} />
      </div>
      {comision && /^[a-z0-9]{1,40}$/.test(comision) && <FichaComision slug={comision} anios={anios} />}
      <ListaComisiones anios={anios} />
    </section>
  );
}
