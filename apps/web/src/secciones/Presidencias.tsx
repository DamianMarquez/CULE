import { useEffect, useRef, useState } from "react";
import { usePedido, type LineaDeTiempo } from "../api";
import { BarraVotos } from "../componentes/BarraVotos";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { anioActualArgentina, fechaDeDia, formatearFecha, formatearNumero } from "../formato";
import { cambiarAniosDelLink } from "../navegacion";

type Presidencia = LineaDeTiempo["presidencias"][number];

const DIA = 24 * 60 * 60 * 1000;
const UN_ANIO = 365.25;
const unDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const RESULTADO = { afirmativo: "Aprobada", negativo: "Rechazada" } as const;
const hoy = () => new Date().toISOString().slice(0, 10);
const dias = (desde: string, hasta: string) => Math.max(0, (Date.parse(hasta) - Date.parse(desde)) / DIA);
const apellido = (presidencia: Presidencia) => presidencia.nombre.replace(/ \(.*\)$/, "").split(" ").slice(-1)[0];

// Qué parte de la presidencia tiene datos cargados: desde la primera fecha con datos hasta hoy.
function cobertura(presidencia: Presidencia, datosDesde: string | null) {
  const fin = presidencia.hasta ?? hoy();
  if (datosDesde === null || fin <= datosDesde) return { estado: "sin_datos" as const, anios: 0 };
  const inicio = presidencia.desde < datosDesde ? datosDesde : presidencia.desde;
  return { estado: presidencia.desde < datosDesde ? ("parcial" as const) : ("completa" as const), desde: inicio, anios: dias(inicio, fin) / UN_ANIO };
}

function Cantidad({ valor, datos }: { valor: number; datos: ReturnType<typeof cobertura> }) {
  if (datos.estado === "sin_datos") return <span className="nota">Sin datos</span>;
  return (
    <>
      {formatearNumero(valor)}
      {datos.estado === "parcial" && <small className="tabla__extra">desde {formatearFecha(`${datos.desde}T12:00:00`)}</small>}
    </>
  );
}

// Por año de datos, para comparar presidencias de distinta duración. Menos de medio año de datos: no se calcula.
const porAnio = (valor: number, datos: ReturnType<typeof cobertura>) => (datos.anios >= 0.5 ? unDecimal.format(valor / datos.anios) : "—");

// Años del tablero que cubre la presidencia (los dos extremos, aunque empiece o termine a fin de año).
function aniosDe(presidencia: Presidencia, datosDesde: string | null) {
  const desde = Math.max(Number(presidencia.desde.slice(0, 4)), Number((datosDesde ?? presidencia.desde).slice(0, 4)));
  const hasta = presidencia.hasta ? Number(presidencia.hasta.slice(0, 4)) : anioActualArgentina();
  return Array.from({ length: Math.max(0, hasta - desde + 1) }, (_, i) => desde + i);
}

export function Presidencias({ camara }: { camara: Camara }) {
  const textos = CAMARAS[camara];
  const pedido = usePedido<LineaDeTiempo>(`/api/presidencias?camara=${camara}`);
  const [elegida, setElegida] = useState<number | null>(null);
  const datos = pedido.estado === "listo" ? pedido.datos : null;

  return (
    <Seccion
      id="presidencias"
      titulo={`Votaciones ${textos.deLaCamara} por presidencia`}
      bajada="Cada mandato presidencial según la nómina oficial, con lo que pasó en el Congreso en ese tiempo. Ubica las votaciones en el tiempo: no dice que las haya impulsado el Presidente."
      fuentes={datos?.fuentes ?? []}
    >
      {pedido.estado === "cargando" && <p className="aviso">Cargando la línea de tiempo…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer la línea de tiempo. Probá de nuevo en un rato.</p>}
      {datos && <Linea datos={datos} camara={camara} elegida={elegida ?? datos.presidencias.length - 1} onElegir={setElegida} />}
    </Seccion>
  );
}

function Linea({ datos, camara, elegida, onElegir }: { datos: LineaDeTiempo; camara: Camara; elegida: number; onElegir: (i: number) => void }) {
  const { presidencias } = datos;
  const total = dias(presidencias[0].desde, hoy());
  const presidencia = presidencias[elegida];
  const votaciones = cobertura(presidencia, datos.votacionesDesde);
  const leyes = cobertura(presidencia, datos.leyesDesde);
  const anios = aniosDe(presidencia, datos.votacionesDesde);
  const linea = useRef<HTMLDivElement>(null);

  // En el celular la línea se desliza: arranca mostrando la presidencia actual, que es la de la derecha.
  useEffect(() => {
    if (linea.current) linea.current.scrollLeft = linea.current.scrollWidth;
  }, []);

  return (
    <>
      <div ref={linea} className="linea-tiempo" role="group" aria-label="Presidencias, de la más vieja a la actual">
        {presidencias.map((p, i) => {
          const ancho = (dias(p.desde, p.hasta ?? hoy()) / total) * 100;
          const sinDatos = cobertura(p, datos.votacionesDesde).estado === "sin_datos";
          return (
            <button
              key={p.desde}
              type="button"
              className={`linea-tiempo__tramo${sinDatos ? " linea-tiempo__tramo--sin-datos" : ""}${p.interino ? " linea-tiempo__tramo--interino" : ""}`}
              style={{ flexGrow: ancho }}
              aria-pressed={i === elegida}
              title={`${p.nombre}: ${fechaDeDia(p.desde)} – ${p.hasta ? fechaDeDia(p.hasta) : "hoy"}`}
              onClick={() => onElegir(i)}
            >
              {ancho > 6 && <span>{apellido(p)}</span>}
              {ancho > 6 && <small>{p.desde.slice(0, 4)}</small>}
            </button>
          );
        })}
      </div>
      <p className="nota">
        Tocá una presidencia. Los tramos finos son los interinos de diciembre de 2001; en gris, los años sin votaciones cargadas de esta cámara.
      </p>

      <div className="panel">
        <header className="panel__encabezado">
          <h3>
            {presidencia.nombre}
            {presidencia.interino && <span className="etiqueta">Interino</span>}
          </h3>
          {anios.length > 0 && votaciones.estado !== "sin_datos" && (
            <button type="button" className="atajo" onClick={() => cambiarAniosDelLink(anios)}>
              Ver {anios.length === 1 ? anios[0] : `${anios[0]}–${anios[anios.length - 1]}`} en el tablero
            </button>
          )}
        </header>
        <p className="nota">
          Del {fechaDeDia(presidencia.desde)} {presidencia.hasta ? `al ${fechaDeDia(presidencia.hasta)}` : "a hoy (en curso)"}.
        </p>
        {votaciones.estado === "sin_datos" ? (
          <p className="aviso">No hay votaciones {CAMARAS[camara].deLaCamara} cargadas de esos años.</p>
        ) : (
          <>
            <p>
              <strong>{formatearNumero(presidencia.votaciones)}</strong> votaciones nominales ({formatearNumero(presidencia.afirmativas)} aprobadas,{" "}
              {formatearNumero(presidencia.negativas)} rechazadas)
              {leyes.estado !== "sin_datos" && (
                <>
                  {" "}
                  y <strong>{formatearNumero(presidencia.leyes)}</strong> leyes sancionadas por el Congreso
                </>
              )}
              {(votaciones.estado === "parcial" || leyes.estado === "parcial") && " (solo el tramo con datos cargados)"}.
            </p>
            <h4 className="panel__subtitulo">Las votaciones más ajustadas</h4>
            <p className="nota">{datos.criterio}</p>
            <ol className="lista-ajustadas">
              {presidencia.masAjustadas.map((votacion) => (
                <li key={votacion.actaId}>
                  <span className="nota">
                    {formatearFecha(votacion.fechaHora)}
                    {votacion.resultado && <span className={`etiqueta etiqueta--${votacion.resultado}`}>{RESULTADO[votacion.resultado]}</span>}
                  </span>
                  <EnlaceTablero cambios={{ acta: String(votacion.actaId) }}>{votacion.titulo}</EnlaceTablero>
                  <BarraVotos
                    conteo={{ afirmativo: votacion.afirmativos, negativo: votacion.negativos, abstencion: votacion.abstenciones, ausente: votacion.ausentes, presidente: 0, sin_votar: 0 }}
                  />
                  <span className="nota">
                    {formatearNumero(votacion.afirmativos)} a favor · {formatearNumero(votacion.negativos)} en contra · diferencia de{" "}
                    {formatearNumero(Math.abs(votacion.afirmativos - votacion.negativos))}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>

      <h3 className="panel__subtitulo">Todas las presidencias</h3>
      <DescargarDatos
        titulo="Votaciones y leyes por presidencia"
        detalle={CAMARAS[camara].nombre}
        datos={() => ({
          columnas: ["Presidencia", "Desde", "Hasta", "Interino", "Votaciones nominales", "Aprobadas", "Rechazadas", "Leyes sancionadas", "Datos de votaciones", "Datos de leyes"],
          filas: presidencias.map((p) => {
            const deVotaciones = cobertura(p, datos.votacionesDesde);
            const deLeyes = cobertura(p, datos.leyesDesde);
            const sinDatos = (estado: string) => estado === "sin_datos";
            return [
              p.nombre,
              p.desde,
              p.hasta,
              p.interino ? "Sí" : "No",
              sinDatos(deVotaciones.estado) ? null : p.votaciones,
              sinDatos(deVotaciones.estado) ? null : p.afirmativas,
              sinDatos(deVotaciones.estado) ? null : p.negativas,
              sinDatos(deLeyes.estado) ? null : p.leyes,
              deVotaciones.estado === "parcial" ? `desde ${deVotaciones.desde}` : deVotaciones.estado === "completa" ? "completa" : "sin datos",
              deLeyes.estado === "parcial" ? `desde ${deLeyes.desde}` : deLeyes.estado === "completa" ? "completa" : "sin datos",
            ];
          }),
        })}
      />
      <div className="tabla-contenedor">
        <table className="tabla">
          <thead>
            <tr>
              <th>Presidencia</th>
              <th className="tabla__numero">Votaciones</th>
              <th className="tabla__numero">Por año</th>
              <th className="tabla__numero">Aprobadas</th>
              <th className="tabla__numero">Leyes sancionadas</th>
              <th className="tabla__numero">Por año</th>
            </tr>
          </thead>
          <tbody>
            {presidencias.map((p, i) => {
              const deVotaciones = cobertura(p, datos.votacionesDesde);
              const deLeyes = cobertura(p, datos.leyesDesde);
              return (
                <tr key={p.desde} className={i === elegida ? "tabla__fila--elegida" : undefined}>
                  <td>
                    <button type="button" className="enlace" aria-pressed={i === elegida} onClick={() => onElegir(i)}>
                      {p.nombre}
                    </button>
                    <small className="tabla__extra">
                      {fechaDeDia(p.desde)} – {p.hasta ? fechaDeDia(p.hasta) : "hoy"}
                    </small>
                  </td>
                  <td className="tabla__numero"><Cantidad valor={p.votaciones} datos={deVotaciones} /></td>
                  <td className="tabla__numero">{deVotaciones.estado === "sin_datos" ? "—" : porAnio(p.votaciones, deVotaciones)}</td>
                  <td className="tabla__numero">
                    {deVotaciones.estado === "sin_datos" || p.votaciones === 0 ? "—" : `${Math.round((p.afirmativas / p.votaciones) * 100)} %`}
                  </td>
                  <td className="tabla__numero"><Cantidad valor={p.leyes} datos={deLeyes} /></td>
                  <td className="tabla__numero">{deLeyes.estado === "sin_datos" ? "—" : porAnio(p.leyes, deLeyes)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ComoLeer>
        <p>
          Cada tramo de la línea es un mandato presidencial, con su largo real. Las votaciones y leyes de cada uno son las que hubo entre
          el día que asumió y el día que asumió el siguiente. "Por año" divide por los años con datos cargados, para comparar mandatos de
          distinta duración. Las leyes las sanciona el Congreso (las dos cámaras), no el Presidente. En los primeros años de cada cámara
          hay pocas actas publicadas, así que las cantidades de esa época se quedan cortas.
        </p>
      </ComoLeer>
    </>
  );
}
