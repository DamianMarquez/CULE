import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePedido, type PresentismoLegisladores } from "../api";
import { EJE_X, EJE_Y, TOOLTIP } from "../componentes/estiloGraficos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { formatearNumero, formatearPorcentaje, mediana, normalizar } from "../formato";
import { cambiarLink, irASeccion } from "../navegacion";

interface Props {
  camara: Camara;
  anios: number[];
}

type Legislador = PresentismoLegisladores["legisladores"][number];

// Dos formas de medir: faltar a una votación no es lo mismo que faltar a la sesión entera.
const MEDIDAS = {
  votaciones: {
    nombre: "Votaciones",
    proporcion: (legislador: Legislador) => legislador.ausencias / legislador.votaciones,
    base: (legislador: Legislador) => legislador.votaciones,
    // Con pocas votaciones o sesiones el porcentaje no dice mucho (alguien que asumió en diciembre): quedan fuera del gráfico.
    minimo: 20,
    unidad: "votaciones",
  },
  sesiones: {
    nombre: "Sesiones",
    proporcion: (legislador: Legislador) => legislador.sesionesAusente / legislador.sesiones,
    base: (legislador: Legislador) => legislador.sesiones,
    minimo: 5,
    unidad: "sesiones",
  },
};
type Medida = keyof typeof MEDIDAS;

const TRAMOS = Array.from({ length: 10 }, (_, i) => `${i * 10}–${i * 10 + 10}%`);

const verFicha = (id: number) => {
  cambiarLink({ legislador: String(id) });
  irASeccion("legisladores");
};

const sumar = (legisladores: Legislador[], clave: "sesiones" | "sesionesParcial") =>
  legisladores.reduce((total, legislador) => total + legislador[clave], 0);

export function Presentismo({ camara, anios }: Props) {
  const textos = CAMARAS[camara];
  const [busqueda, setBusqueda] = useState("");
  const [idMedida, setIdMedida] = useState<Medida>("votaciones");
  const medida = MEDIDAS[idMedida];
  const pedido = usePedido<PresentismoLegisladores>(`/api/votaciones/presentismo?camara=${camara}&anios=${anios.join(",")}`);
  const datos = pedido.estado === "listo" ? pedido.datos : null;

  const legisladores = (datos?.legisladores ?? [])
    .map((legislador) => ({ ...legislador, proporcion: medida.proporcion(legislador) }))
    .sort((a, b) => b.proporcion - a.proporcion);
  const comparables = legisladores.filter((legislador) => medida.base(legislador) >= medida.minimo);
  const distribucion = TRAMOS.map((tramo, i) => ({
    tramo,
    legisladores: comparables.filter((legislador) => Math.min(Math.floor(legislador.proporcion * 10), 9) === i).length,
  }));

  const filtro = normalizar(busqueda.trim());
  const visibles = filtro ? legisladores.filter((legislador) => normalizar(legislador.nombre).includes(filtro)) : legisladores;

  return (
    <Seccion
      id="presentismo"
      titulo="Ausencias en votaciones y sesiones"
      bajada={
        "Faltar a una votación no es lo mismo que faltar a la sesión. Ausente a la sesión: no votó en ninguna de sus votaciones. " +
        "A medias: votó en algunas y en otras no, por ejemplo porque llegó tarde o se fue antes. " +
        "Ausente es lo que registra el acta, que no siempre distingue licencias ni misiones oficiales: revisá el caso en la fuente antes de sacar conclusiones."
      }
      fuentes={datos?.fuentes}
    >
      {pedido.estado === "cargando" && <p className="aviso">Cargando ausencias…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer las ausencias. Probá de nuevo en un rato.</p>}
      {datos && (
        <div className="filtros">
          <label>
            Medir por{" "}
            <select value={idMedida} onChange={(evento) => setIdMedida(evento.target.value as Medida)}>
              {Object.entries(MEDIDAS).map(([id, opcion]) => (
                <option key={id} value={id}>{opcion.nombre}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {datos && comparables.length > 0 && (
        <>
          <div className="numeros">
            <NumeroGrande
              etiqueta={`Ausencia mediana a ${medida.unidad}`}
              valor={Math.round(mediana(comparables.map((legislador) => legislador.proporcion)) * 100)}
              sufijo="%"
              detalle={`La mitad de los ${textos.legisladores} está por debajo`}
            />
            <NumeroGrande
              etiqueta={`${textos.columnaPlural} con más del 30% de ausencias`}
              valor={comparables.filter((legislador) => legislador.proporcion > 0.3).length}
              detalle={`De ${formatearNumero(comparables.length)} con al menos ${medida.minimo} ${medida.unidad}`}
            />
            <NumeroGrande
              etiqueta="Sesiones a medias"
              valor={Math.round((sumar(comparables, "sesionesParcial") / sumar(comparables, "sesiones")) * 100)}
              sufijo="%"
              detalle={`De las veces que un ${textos.legislador} estuvo en una sesión, cuántas votó solo una parte`}
            />
          </div>

          <figure className="grafico">
            <figcaption className="grafico__encabezado">
              <h3>Cuántos {textos.legisladores} hay en cada tramo de ausencias a {medida.unidad}</h3>
            </figcaption>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={distribucion} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--grilla)" />
                <XAxis dataKey="tramo" {...EJE_X} interval={0} fontSize={11} />
                <YAxis {...EJE_Y} allowDecimals={false} />
                <Tooltip {...TOOLTIP} formatter={(valor) => [formatearNumero(Number(valor)), textos.columnaPlural]} />
                <Bar dataKey="legisladores" name={textos.columnaPlural} fill="var(--serie-1)" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </figure>
        </>
      )}

      {datos && (
        <>
          <div className="filtros">
            <label className="filtros__busqueda">
              Buscar {textos.legislador}{" "}
              <input type="search" value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="ej. apellido" />
            </label>
          </div>
          <p className="nota">
            Ordenado de más a menos ausencias a {medida.unidad}. Solo cuentan las sesiones con votación nominal: una sesión que se
            cae por falta de quórum no tiene acta y no aparece. Todos los años salen de la misma fuente oficial de la Cámara, con
            el nombre que publica.
          </p>
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>{textos.columna}</th>
                  <th className="tabla__numero">Votaciones</th>
                  <th className="tabla__numero">% ausente</th>
                  <th className="tabla__numero">Sesiones</th>
                  <th className="tabla__numero">Ausente a la sesión</th>
                  <th className="tabla__numero">A medias</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((legislador) => (
                  <tr key={legislador.id}>
                    <td>
                      <button type="button" className="enlace" onClick={() => verFicha(legislador.id)}>{legislador.nombre}</button>
                    </td>
                    <td className="tabla__numero">{formatearNumero(legislador.votaciones)}</td>
                    <td className="tabla__numero">{formatearPorcentaje(legislador.ausencias, legislador.votaciones)}</td>
                    <td className="tabla__numero">{formatearNumero(legislador.sesiones)}</td>
                    <td className="tabla__numero">
                      {formatearNumero(legislador.sesionesAusente)} ({formatearPorcentaje(legislador.sesionesAusente, legislador.sesiones)})
                    </td>
                    <td className="tabla__numero">{formatearNumero(legislador.sesionesParcial)}</td>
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
