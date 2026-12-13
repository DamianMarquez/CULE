import { useState } from "react";
import { usePedido, type BloquesDeAnios, type IntegrantesBloque, type Voto, type VotacionesPartidas } from "../api";
import { BarraVotos, LeyendaVotos } from "../componentes/BarraVotos";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { describirAnios, fechaParaPlanilla, formatearFecha, formatearIndice, formatearNumero, formatearPorcentaje } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { cambiarLink, irASeccion, legisladorEnLink, useParametroDelLink } from "../navegacion";
import { BloquesPorProvincia } from "./BloquesPorProvincia";
import { CoincidenciaBloques } from "./CoincidenciaBloques";

interface Props {
  camara: Camara;
  anios: number[];
}

// Barra chica dentro de una celda, para comparar porcentajes de un vistazo sin perder el número. `texto` reemplaza al
// porcentaje cuando la medida se escribe de otra forma (un índice de 0 a 1).
function Medidor({ parte, total, texto }: { parte: number; total: number; texto?: string }) {
  if (total === 0) return <span className="nota">Sin dato</span>;
  return (
    <span className="medidor">
      <span className="medidor__barra"><span style={{ width: `${(parte / total) * 100}%` }} /></span>
      {texto ?? formatearPorcentaje(parte, total)}
    </span>
  );
}

const DE_A = 20;

// Votaciones en que el bloque no votó todo junto, de la más partida a la menos.
function Partidas({ camara, anios, nombre }: Props & { nombre: string }) {
  const [mostradas, setMostradas] = useState(DE_A);
  const pedido = usePedido<VotacionesPartidas>(
    `/api/votaciones/bloques/partidas?camara=${camara}&anios=${anios.join(",")}&nombre=${encodeURIComponent(nombre)}`,
  );
  if (pedido.estado === "cargando") return <p className="aviso">Cargando votaciones…</p>;
  if (pedido.estado === "error") return <p className="aviso aviso--error">No pudimos traer las votaciones. Probá de nuevo en un rato.</p>;
  const { votaciones } = pedido.datos;
  if (votaciones.length === 0) return <p className="nota">En {describirAnios(anios)} votó todo junto cada vez que tuvo 2 o más presentes.</p>;

  return (
    <>
      <p className="nota">
        {formatearNumero(votaciones.length)}
        {votaciones.length === 200 && " o más"} votaciones en que sus integrantes presentes no votaron todos igual, de la más partida a la
        menos. La barra muestra cómo se repartieron sus votos.
      </p>
      <LeyendaVotos />
      <DescargarDatos
        titulo={`Votaciones en que se partió ${nombre}`}
        detalle={`${CAMARAS[camara].nombre} · ${describirAnios(anios)}`}
        datos={() => ({
          columnas: ["Acta", "Fecha y hora", "Título", "Resultado", "Afirmativos del bloque", "Negativos del bloque", "Abstenciones del bloque", "Ausentes del bloque"],
          filas: votaciones.map((votacion) => [
            votacion.actaId,
            fechaParaPlanilla(votacion.fechaHora),
            votacion.titulo,
            votacion.resultado,
            votacion.afirmativos,
            votacion.negativos,
            votacion.abstenciones,
            votacion.ausencias,
          ]),
        })}
      />
      <div className="tabla-contenedor">
        <table className="tabla">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Título</th>
              <th>Votos del bloque</th>
              <th>Votación</th>
            </tr>
          </thead>
          <tbody>
            {votaciones.slice(0, mostradas).map((votacion) => {
              const conteo: Record<Voto, number> = {
                afirmativo: votacion.afirmativos,
                negativo: votacion.negativos,
                abstencion: votacion.abstenciones,
                ausente: votacion.ausencias,
                presidente: 0,
                sin_votar: 0,
              };
              return (
                <tr key={votacion.actaId}>
                  <td className="tabla__fecha">{formatearFecha(votacion.fechaHora)}</td>
                  <td>{votacion.titulo}</td>
                  <td className="tabla__barra">
                    <BarraVotos conteo={conteo} />
                    <small className="tabla__extra">
                      {votacion.afirmativos} afirm. · {votacion.negativos} neg.
                      {votacion.abstenciones > 0 && ` · ${votacion.abstenciones} abst.`}
                    </small>
                  </td>
                  <td className="tabla__acta"><EnlaceTablero cambios={{ acta: String(votacion.actaId) }}>Ver</EnlaceTablero></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {mostradas < votaciones.length && (
        <button type="button" className="atajo" onClick={() => setMostradas(mostradas + DE_A)}>Mostrar {DE_A} más</button>
      )}
    </>
  );
}

function Integrantes({ camara, anios, nombre }: Props & { nombre: string }) {
  const textos = CAMARAS[camara];
  const pedido = usePedido<IntegrantesBloque>(
    `/api/votaciones/bloques/integrantes?camara=${camara}&anios=${anios.join(",")}&nombre=${encodeURIComponent(nombre)}`,
  );
  return (
    <div className="panel" id="bloque-elegido">
      <header className="panel__encabezado">
        <h3>{nombre} en {describirAnios(anios)}</h3>
        <button type="button" className="atajo" onClick={() => cambiarLink({ bloque: null })}>Cerrar ✕</button>
      </header>
      {pedido.estado === "cargando" && <p className="aviso">Cargando integrantes…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer los integrantes. Probá de nuevo en un rato.</p>}
      {pedido.estado === "listo" && (
        <>
          <p className="nota">
            {formatearNumero(pedido.datos.integrantes.length)} {textos.legisladores} votaron con este bloque. Tocá un nombre para ver su
            historial completo. "Con su bloque": de sus votos emitidos, cuántos coincidieron con la mayoría del bloque.
          </p>
          <DescargarDatos
            titulo={`Integrantes de ${nombre}`}
            detalle={`${textos.nombre} · ${describirAnios(anios)}`}
            datos={() => ({
              columnas: [textos.columna, "Provincia", "Votaciones", "Ausencias", "Votos emitidos comparables", "Con su bloque"],
              filas: pedido.datos.integrantes.map((integrante) => [
                integrante.nombre,
                integrante.distrito,
                integrante.votaciones,
                integrante.ausencias,
                integrante.comparables,
                integrante.conSuBloque,
              ]),
            })}
            fuentes={pedido.datos.fuentes}
          />
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>{textos.columna}</th>
                  <th>Provincia</th>
                  <th className="tabla__numero">Votaciones</th>
                  <th>Presente</th>
                  <th>Con su bloque</th>
                </tr>
              </thead>
              <tbody>
                {pedido.datos.integrantes.map((integrante) => (
                  <tr key={integrante.id}>
                    <td>
                      <EnlaceTablero cambios={{ legislador: legisladorEnLink(integrante.id, integrante.nombre) }}>{integrante.nombre}</EnlaceTablero>
                    </td>
                    <td>{integrante.distrito ?? "—"}</td>
                    <td className="tabla__numero">{formatearNumero(integrante.votaciones)}</td>
                    <td><Medidor parte={integrante.votaciones - integrante.ausencias} total={integrante.votaciones} /></td>
                    <td><Medidor parte={integrante.conSuBloque} total={integrante.comparables} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <h4 className="panel__subtitulo">En qué votaciones se partió</h4>
      <Partidas camara={camara} anios={anios} nombre={nombre} />
    </div>
  );
}

const VISTAS = {
  lista: "Lista de bloques",
  coincidencia: "Coincidencia entre bloques",
  provincias: "Por provincia",
};
type Vista = keyof typeof VISTAS;

// Vista por bloque: quiénes votaron juntos, cuánto se mantuvieron unidos y cuánto estuvieron presentes.
export function Bloques({ camara, anios }: Props) {
  const textos = CAMARAS[camara];
  const elegido = useParametroDelLink("bloque");
  const [vista, setVista] = useState<Vista>("lista");
  const pedido = usePedido<BloquesDeAnios>(`/api/votaciones/bloques?camara=${camara}&anios=${anios.join(",")}`);
  const datos = pedido.estado === "listo" ? pedido.datos : null;
  const bloques = datos?.bloques ?? [];
  const emitidos = bloques.reduce((total, bloque) => total + bloque.emitidos, 0);
  const alineados = bloques.reduce((total, bloque) => total + bloque.alineados, 0);
  const comparables = bloques.reduce((total, bloque) => total + bloque.votacionesComparables, 0);
  const unanimes = bloques.reduce((total, bloque) => total + bloque.unanimes, 0);

  const elegir = (nombre: string) => {
    cambiarLink({ bloque: nombre === elegido ? null : nombre });
    if (nombre !== elegido) irASeccion("bloque-elegido");
  };

  return (
    <Seccion
      id="bloques"
      titulo={`Bloques ${textos.deLaCamara}`}
      bajada={
        `El bloque es el que figura en el acta al momento de votar, no el partido por el que fue electo cada ${textos.legislador}: ` +
        "si alguien se cambió de bloque, sus votos cuentan para el bloque de cada momento. Los nombres cambian con los años y se " +
        "muestran como los publica la Cámara."
      }
      fuentes={datos?.fuentes}
    >
      {pedido.estado === "cargando" && <p className="aviso">Cargando bloques…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer los bloques. Probá de nuevo en un rato.</p>}
      {datos && bloques.length > 0 && (
        <>
          <div className="numeros">
            <NumeroGrande etiqueta="Bloques que votaron" valor={bloques.length} detalle={`En ${describirAnios(anios)}`} />
            <NumeroGrande
              etiqueta="Bloques de una sola persona"
              valor={bloques.filter((bloque) => bloque.integrantes === 1).length}
              detalle="Unipersonales"
            />
            <NumeroGrande
              etiqueta="Votos con la mayoría de su bloque"
              valor={Math.round((alineados / Math.max(emitidos, 1)) * 100)}
              sufijo="%"
              detalle="De los votos emitidos, cuántos coincidieron con lo que votó la mayoría de su bloque"
            />
            <NumeroGrande
              etiqueta="Votaciones en que un bloque votó todo junto"
              valor={Math.round((unanimes / Math.max(comparables, 1)) * 100)}
              sufijo="%"
              detalle="Contando cada bloque con 2 o más presentes en cada votación"
            />
          </div>
          <div className="opciones" role="group" aria-label="Qué ver de los bloques">
            {(Object.keys(VISTAS) as Vista[]).map((opcion) => (
              <button key={opcion} type="button" className="chip" aria-pressed={vista === opcion} onClick={() => setVista(opcion)}>
                {VISTAS[opcion]}
              </button>
            ))}
          </div>
          {vista === "coincidencia" && <CoincidenciaBloques camara={camara} anios={anios} bloques={bloques} />}
          {vista === "provincias" && <BloquesPorProvincia camara={camara} anios={anios} />}
          {vista === "lista" && (
          <>
          <p className="nota">Tocá un bloque para ver sus integrantes y en qué votaciones se partió.</p>
          <DescargarDatos
            titulo={`Bloques ${textos.deLaCamara}`}
            detalle={describirAnios(anios)}
            datos={() => ({
              columnas: [
                "Bloque",
                "Bancas promedio",
                "Integrantes",
                "Votaciones",
                "Votos emitidos",
                "Votos con la mayoría del bloque",
                "Votaciones con 2 o más presentes",
                "Votaciones en que votó todo junto",
                "Índice de Rice",
                "Votos",
                "Ausencias",
              ],
              filas: bloques.map((bloque) => [
                bloque.nombre,
                Math.round(bloque.bancasPromedio * 10) / 10,
                bloque.integrantes,
                bloque.votaciones,
                bloque.emitidos,
                bloque.alineados,
                bloque.votacionesComparables,
                bloque.unanimes,
                bloque.rice,
                bloque.votos,
                bloque.ausencias,
              ]),
            })}
          />
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Bloque</th>
                  <th className="tabla__numero" title="Bancas que tuvo en promedio en cada votación">Bancas</th>
                  <th className="tabla__numero" title={`${textos.legisladores} distintos que votaron con el bloque`}>Integrantes</th>
                  <th className="tabla__numero">Votaciones</th>
                  <th title="De los votos emitidos por sus integrantes, cuántos coincidieron con la mayoría del bloque">Votos con la mayoría</th>
                  <th title="De las votaciones con 2 o más presentes, en cuántas todos votaron igual">Votó todo junto</th>
                  <th title="Promedio de |afirmativos − negativos| / (afirmativos + negativos): 1 = todos igual, 0 = mitad y mitad">Índice de Rice</th>
                  <th>Presente</th>
                </tr>
              </thead>
              <tbody>
                {bloques.map((bloque) => (
                  <tr key={bloque.nombre} className={bloque.nombre === elegido ? "tabla__fila--elegida" : undefined}>
                    <td>
                      <button type="button" className="enlace" aria-pressed={bloque.nombre === elegido} onClick={() => elegir(bloque.nombre)}>
                        {bloque.nombre}
                      </button>
                    </td>
                    <td className="tabla__numero">{formatearNumero(Math.round(bloque.bancasPromedio))}</td>
                    <td className="tabla__numero">{formatearNumero(bloque.integrantes)}</td>
                    <td className="tabla__numero">{formatearNumero(bloque.votaciones)}</td>
                    <td><Medidor parte={bloque.alineados} total={bloque.emitidos} /></td>
                    <td><Medidor parte={bloque.unanimes} total={bloque.votacionesComparables} /></td>
                    <td>{bloque.rice === null ? <span className="nota">Sin dato</span> : <Medidor parte={bloque.rice} total={1} texto={formatearIndice(bloque.rice)} />}</td>
                    <td><Medidor parte={bloque.votos - bloque.ausencias} total={bloque.votos} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ComoLeer titulo="¿Cómo leer la cohesión?">
            <p>
              Hay tres formas de medir cuán unido vota un bloque, y cada una cuenta algo distinto. Todas usan solo las votaciones en que el
              bloque tuvo 2 o más integrantes presentes: los bloques de una sola persona no tienen cohesión.
            </p>
            <ul>
              <li>
                <strong>Votos con la mayoría</strong>: de todos los votos emitidos (afirmativo, negativo o abstención) por sus integrantes,
                qué parte coincidió con lo que votó la mayoría del bloque. Un bloque grande con pocos disidentes queda alto.
              </li>
              <li>
                <strong>Votó todo junto</strong>: en qué parte de las votaciones todos sus presentes votaron igual. Es la más exigente: un
                solo voto distinto ya cuenta como partido.
              </li>
              <li>
                <strong>Índice de Rice</strong>: la medida que usa la ciencia política. En cada votación, la diferencia entre afirmativos y
                negativos dividida por su suma (1 = todos igual, 0 = mitad y mitad), promediada. No cuenta abstenciones.
              </li>
            </ul>
            <p>Que un bloque vote unido no es bueno ni malo: también depende de qué se votó y de cuántas votaciones salieron por unanimidad.</p>
          </ComoLeer>
          {elegido && <Integrantes key={elegido} camara={camara} anios={anios} nombre={elegido} />}
          </>
          )}
        </>
      )}
      {datos && bloques.length === 0 && <p className="aviso">Sin votaciones nominales {textos.enLaCamara} en {describirAnios(anios)}.</p>}
    </Seccion>
  );
}
