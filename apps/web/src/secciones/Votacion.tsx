import { useEffect, useRef, useState } from "react";
import { usePedido, type Acta, type Voto } from "../api";
import { BarraVotos, LeyendaVotos, NOMBRE_VOTO, ORDEN_VOTOS } from "../componentes/BarraVotos";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { Hemiciclo } from "../componentes/Hemiciclo";
import { Fuentes } from "../componentes/Fuentes";
import { CAMARAS, type Camara } from "../camaras";
import { formatearFecha, formatearNumero, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { FlujoVotacion } from "../componentes/FlujoVotacion";
import { cambiarLink, legisladorEnLink } from "../navegacion";

interface Props {
  camara: Camara;
  actaId: number;
}

const cerrar = () => cambiarLink({ acta: null });

type Grupo = { nombre: string } & Record<Voto, number>;
const SIN_VOTOS: Record<Voto, number> = { afirmativo: 0, negativo: 0, abstencion: 0, ausente: 0, presidente: 0, sin_votar: 0 };
const totalDe = (grupo: Record<Voto, number>) => Object.values(grupo).reduce((suma, valor) => suma + valor, 0);

// Mismo conteo que por bloque, pero por la provincia por la que figura cada uno, de la más grande a la más chica.
function porProvincia(votos: Acta["votos"]): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const { distrito, voto } of votos) {
    const nombre = distrito ?? "Sin provincia informada";
    const grupo = grupos.get(nombre) ?? { nombre, ...SIN_VOTOS };
    grupo[voto] += 1;
    grupos.set(nombre, grupo);
  }
  return [...grupos.values()].sort((a, b) => totalDe(b) - totalDe(a) || a.nombre.localeCompare(b.nombre));
}

const AGRUPAR = {
  bloque: { nombre: "Por bloque", nota: "El bloque es el que figura en el acta al momento de votar. El largo de cada barra es el tamaño del bloque." },
  provincia: { nombre: "Por provincia", nota: "La provincia por la que figura cada uno en el acta. El largo de cada barra es cuántas bancas tiene." },
};
type Agrupar = keyof typeof AGRUPAR;

// Vista por votación, en una ventana sobre el tablero: resultado, cómo votó cada bloque y cada legislador, y el acta oficial.
// El acta queda en el link (/votacion/diputados/4512), así se puede compartir.
export function Votacion({ camara, actaId }: Props) {
  const ventana = useRef<HTMLDialogElement>(null);
  const [busqueda, setBusqueda] = useState("");
  const [agrupar, setAgrupar] = useState<Agrupar>("bloque");
  const pedido = usePedido<Acta>(`/api/votaciones/acta/${actaId}?camara=${camara}`);
  const textos = CAMARAS[camara];

  useEffect(() => {
    ventana.current?.showModal();
  }, []);

  const datos = pedido.estado === "listo" ? pedido.datos : null;
  const grupos: Grupo[] = datos ? (agrupar === "bloque" ? datos.bloques : porProvincia(datos.votos)) : [];
  const masGrande = Math.max(1, ...grupos.map(totalDe));
  const enTotal = datos?.bloques.reduce((suma, bloque) => {
    for (const voto of Object.keys(SIN_VOTOS) as Voto[]) suma[voto] += bloque[voto];
    return suma;
  }, { ...SIN_VOTOS });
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
            {" · "}
            <a href={`/poroteo?camara=${camara}&acta=${actaId}`}>Usar como punto de partida del poroteo</a>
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

          {enTotal && (
            <>
              <h3 className="ventana__subtitulo">Quiénes estaban y cómo votaron</h3>
              <FlujoVotacion conteo={enTotal} />
              <h3 className="ventana__subtitulo">Banca por banca</h3>
              <Hemiciclo
                titulo={datos.votacion.titulo}
                bloques={datos.bloques}
                votos={datos.votos}
                fuentes={[datos.votacion.fuente]}
                columna={textos.columna}
              />
            </>
          )}

          <div className="ventana__titulo-con-opciones">
            <h3 className="ventana__subtitulo">Cómo votó cada {agrupar === "bloque" ? "bloque" : "provincia"}</h3>
            <div className="opciones" role="group" aria-label="Agrupar los votos">
              {(Object.keys(AGRUPAR) as Agrupar[]).map((opcion) => (
                <button key={opcion} type="button" className="chip" aria-pressed={agrupar === opcion} onClick={() => setAgrupar(opcion)}>
                  {AGRUPAR[opcion].nombre}
                </button>
              ))}
            </div>
          </div>
          <p className="nota">{AGRUPAR[agrupar].nota}</p>
          <DescargarDatos
            titulo={`${datos.votacion.titulo} ${AGRUPAR[agrupar].nombre.toLowerCase()}`}
            detalle={`Acta ${datos.votacion.actaId} ${textos.deLaCamara}`}
            datos={() => ({
              columnas: [agrupar === "bloque" ? "Bloque" : "Provincia", ...ORDEN_VOTOS.map((voto) => NOMBRE_VOTO[voto])],
              filas: grupos.map((grupo) => [grupo.nombre, ...ORDEN_VOTOS.map((voto) => grupo[voto])]),
            })}
            fuentes={[datos.votacion.fuente]}
          />
          <LeyendaVotos />
          <ul className="bloques-votacion">
            {grupos.map((bloque) => (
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
          <ComoLeer>
            <p>
              Cada fila es un {agrupar === "bloque" ? "bloque" : "provincia"} y su largo, cuántas bancas tiene: la más larga es la más grande.
              Los colores muestran cómo se repartieron sus votos. Una fila de un solo color votó toda igual; una con varios colores se partió.
            </p>
          </ComoLeer>

          <details className="desplegable">
            <summary>Cómo votó cada {textos.legislador} ({formatearNumero(datos.votos.length)})</summary>
            <div className="filtros">
              <label className="filtros__busqueda">
                Buscar{" "}
                <input type="search" value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="nombre, bloque o provincia" />
              </label>
              <DescargarDatos
                titulo={`${datos.votacion.titulo} voto por voto`}
                detalle={[`Acta ${datos.votacion.actaId} ${textos.deLaCamara}`, filtro && `"${busqueda.trim()}"`].filter(Boolean).join(" · ")}
                datos={() => ({
                  columnas: [textos.columna, "Bloque", "Provincia", "Voto"],
                  filas: votos.map((voto) => [voto.nombre, voto.bloque, voto.distrito, NOMBRE_VOTO[voto.voto]]),
                })}
                fuentes={[datos.votacion.fuente]}
              />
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
                        <EnlaceTablero cambios={{ legislador: legisladorEnLink(voto.id, voto.nombre), acta: null }}>{voto.nombre}</EnlaceTablero>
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
