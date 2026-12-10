import { usePedido, type BloquesDeAnios, type IntegrantesBloque } from "../api";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { describirAnios, formatearNumero, formatearPorcentaje } from "../formato";
import { cambiarLink, irASeccion, useParametroDelLink } from "../navegacion";

interface Props {
  camara: Camara;
  anios: number[];
}

// Barra chica dentro de una celda, para comparar porcentajes de un vistazo sin perder el número.
function Medidor({ parte, total }: { parte: number; total: number }) {
  if (total === 0) return <span className="nota">Sin dato</span>;
  return (
    <span className="medidor">
      <span className="medidor__barra"><span style={{ width: `${(parte / total) * 100}%` }} /></span>
      {formatearPorcentaje(parte, total)}
    </span>
  );
}

const elegirLegislador = (id: number) => {
  cambiarLink({ legislador: String(id) });
  irASeccion("legisladores");
};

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
                      <button type="button" className="enlace" onClick={() => elegirLegislador(integrante.id)}>{integrante.nombre}</button>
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
    </div>
  );
}

// Vista por bloque: quiénes votaron juntos, cuánto se mantuvieron unidos y cuánto estuvieron presentes.
export function Bloques({ camara, anios }: Props) {
  const textos = CAMARAS[camara];
  const elegido = useParametroDelLink("bloque");
  const pedido = usePedido<BloquesDeAnios>(`/api/votaciones/bloques?camara=${camara}&anios=${anios.join(",")}`);
  const datos = pedido.estado === "listo" ? pedido.datos : null;
  const bloques = datos?.bloques ?? [];
  const emitidos = bloques.reduce((total, bloque) => total + bloque.emitidos, 0);
  const alineados = bloques.reduce((total, bloque) => total + bloque.alineados, 0);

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
        "muestran como los publica la Cámara. Cohesión: de los votos emitidos (afirmativo, negativo o abstención) por integrantes del " +
        "bloque, cuántos coincidieron con lo que votó la mayoría del bloque; los bloques de una sola persona no tienen cohesión."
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
              etiqueta="Cohesión de los bloques"
              valor={Math.round((alineados / Math.max(emitidos, 1)) * 100)}
              sufijo="%"
              detalle="De los votos emitidos, cuántos coincidieron con la mayoría de su bloque"
            />
          </div>
          <p className="nota">Tocá un bloque para ver sus integrantes.</p>
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Bloque</th>
                  <th className="tabla__numero" title="Bancas que tuvo en promedio en cada votación">Bancas</th>
                  <th className="tabla__numero" title={`${textos.legisladores} distintos que votaron con el bloque`}>Integrantes</th>
                  <th className="tabla__numero">Votaciones</th>
                  <th>Cohesión</th>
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
                    <td><Medidor parte={bloque.votos - bloque.ausencias} total={bloque.votos} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {elegido && <Integrantes key={elegido} camara={camara} anios={anios} nombre={elegido} />}
        </>
      )}
      {datos && bloques.length === 0 && <p className="aviso">Sin votaciones nominales {textos.enLaCamara} en {describirAnios(anios)}.</p>}
    </Seccion>
  );
}
