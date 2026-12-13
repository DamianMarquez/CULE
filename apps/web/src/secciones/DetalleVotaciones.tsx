import { useState } from "react";
import { usePedido, type Votacion } from "../api";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { Seccion } from "../componentes/Seccion";
import { useDemorado } from "../componentes/useDemorado";
import { CAMARAS, type Camara } from "../camaras";
import { fechaParaPlanilla, formatearFecha, formatearNumero, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";

interface Props {
  camara: Camara;
  anios: number[];
}

const RESULTADOS: Record<NonNullable<Votacion["resultado"]>, string> = {
  afirmativo: "✓ Afirmativo",
  negativo: "✗ Negativo",
};

// "Todos los años" busca en el servidor (en toda la historia de la cámara); un año, en las votaciones de ese año ya traídas.
const TODOS = "todos";
const MINIMO_LETRAS = 2;

// Capa para periodistas: cada votación del año, con su fuente y búsqueda por título.
export function DetalleVotaciones({ camara, anios }: Props) {
  const [anioElegido, setAnioElegido] = useState<number | typeof TODOS | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [resultado, setResultado] = useState<keyof typeof RESULTADOS | "todos">("todos");
  const enTodos = anioElegido === TODOS;
  const anio = typeof anioElegido === "number" && anios.includes(anioElegido) ? anioElegido : anios[anios.length - 1];
  const buscado = useDemorado(busqueda.trim(), 300);
  const consulta = new URLSearchParams({ camara, texto: buscado, ...(resultado !== "todos" && { resultado }) });
  const pedido = usePedido<{ votaciones: Votacion[]; total?: number }>(
    enTodos ? (buscado.length >= MINIMO_LETRAS ? `/api/votaciones/buscar?${consulta}` : null) : `/api/votaciones?camara=${camara}&anio=${anio}`,
  );

  const votaciones = pedido.estado === "listo" ? pedido.datos.votaciones : [];
  const filtro = normalizar(busqueda.trim());
  // En "Todos los años" el servidor ya filtró por título y resultado.
  const visibles = enTodos
    ? votaciones
    : votaciones.filter(
        (votacion) => (resultado === "todos" || votacion.resultado === resultado) && (!filtro || normalizar(votacion.titulo).includes(filtro)),
      );
  const deQue = enTodos ? "todos los años" : String(anio);
  const total = pedido.estado === "listo" ? (pedido.datos.total ?? votaciones.length) : 0;

  return (
    <Seccion
      id="detalle"
      titulo="Detalle de votaciones"
      bajada={`Para periodistas y curiosos: cada votación nominal ${CAMARAS[camara].deLaCamara}. "Por bloque" muestra cómo votó cada bloque y cada ${CAMARAS[camara].legislador}; el acta oficial es el original en el sitio de la Cámara.`}
      fuentes={votaciones.map((votacion) => votacion.fuente)}
    >
      <div className="filtros">
        <label>
          Año{" "}
          <select
            value={enTodos ? TODOS : anio}
            onChange={(evento) => setAnioElegido(evento.target.value === TODOS ? TODOS : Number(evento.target.value))}
          >
            {anios.map((opcion) => (
              <option key={opcion} value={opcion}>{opcion}</option>
            ))}
            <option value={TODOS}>Todos los años (buscar por título)</option>
          </select>
        </label>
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

      {pedido.estado === "inactivo" && <p className="nota">Escribí al menos {MINIMO_LETRAS} letras del título para buscar en todos los años.</p>}
      {pedido.estado === "cargando" && <p className="aviso">Cargando votaciones de {deQue}…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer las votaciones de {deQue}. Probá de nuevo en un rato.</p>}
      {pedido.estado === "listo" && (
        <>
          <p className="nota">
            {enTodos
              ? `${formatearNumero(total)} votaciones de todos los años coinciden${total > visibles.length ? `: mostramos las ${formatearNumero(visibles.length)} más nuevas` : ""}`
              : `${formatearNumero(visibles.length)} de ${formatearNumero(votaciones.length)} votaciones de ${anio}`}
          </p>
          <DescargarDatos
            titulo={`Votaciones ${CAMARAS[camara].deLaCamara}`}
            detalle={[deQue, resultado !== "todos" && `resultado ${resultado}`, filtro && `"${busqueda.trim()}"`].filter(Boolean).join(" · ")}
            datos={() => ({
              columnas: ["Acta", "Fecha y hora", "Título", "Resultado", "Mayoría", "Afirmativos", "Negativos", "Abstenciones", "Ausentes", "Período", "Reunión", "Acta oficial"],
              filas: visibles.map((votacion) => [
                votacion.actaId,
                fechaParaPlanilla(votacion.fechaHora),
                votacion.titulo,
                votacion.resultado,
                votacion.tipoMayoria,
                votacion.afirmativos,
                votacion.negativos,
                votacion.abstenciones,
                votacion.ausentes,
                votacion.periodo,
                votacion.reunion,
                votacion.urlActaOficial,
              ]),
            })}
          />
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
                      <EnlaceTablero cambios={{ acta: String(votacion.actaId) }}>Por bloque</EnlaceTablero>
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
