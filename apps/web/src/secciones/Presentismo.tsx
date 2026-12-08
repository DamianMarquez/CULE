import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePedido, type PresentismoLegisladores } from "../api";
import { EJE_X, EJE_Y, TOOLTIP } from "../componentes/estiloGraficos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { formatearNumero, formatearPorcentaje, normalizar } from "../formato";

interface Props {
  anios: number[];
}

// Con pocas votaciones el porcentaje no dice mucho (alguien que asumió en diciembre): quedan fuera del gráfico.
const MINIMO_VOTACIONES = 20;
const TRAMOS = Array.from({ length: 10 }, (_, i) => ({ desde: i * 10, nombre: `${i * 10}–${i * 10 + 10}%` }));

const mediana = (valores: number[]) => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};

export function Presentismo({ anios }: Props) {
  const [busqueda, setBusqueda] = useState("");
  const pedido = usePedido<PresentismoLegisladores>(`/api/votaciones/presentismo?anios=${anios.join(",")}`);
  const datos = pedido.estado === "listo" ? pedido.datos : null;

  const legisladores = (datos?.legisladores ?? [])
    .map((legislador) => ({ ...legislador, proporcion: legislador.ausencias / legislador.votaciones }))
    .sort((a, b) => b.proporcion - a.proporcion);
  const comparables = legisladores.filter((legislador) => legislador.votaciones >= MINIMO_VOTACIONES);
  const distribucion = TRAMOS.map((tramo, i) => ({
    tramo: tramo.nombre,
    legisladores: comparables.filter((legislador) => Math.min(Math.floor(legislador.proporcion * 10), 9) === i).length,
  }));

  const filtro = normalizar(busqueda.trim());
  const visibles = filtro ? legisladores.filter((legislador) => normalizar(legislador.nombre).includes(filtro)) : legisladores;

  return (
    <Seccion
      id="presentismo"
      titulo="Ausencias en las votaciones"
      bajada="Qué parte de las votaciones nominales no votó cada diputado. Ausente es lo que registra el acta: no votó en ese momento. El acta no siempre distingue licencias ni misiones oficiales, así que revisá el caso en la fuente antes de sacar conclusiones."
      fuentes={datos?.fuentes}
    >
      {pedido.estado === "cargando" && <p className="aviso">Cargando ausencias…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer las ausencias. Probá de nuevo en un rato.</p>}
      {datos && comparables.length > 0 && (
        <>
          <div className="numeros">
            <NumeroGrande
              etiqueta="Ausencia mediana"
              valor={Math.round(mediana(comparables.map((legislador) => legislador.proporcion)) * 100)}
              sufijo="%"
              detalle="De las votaciones sin votar: la mitad de los diputados está por debajo"
            />
            <NumeroGrande
              etiqueta="Diputados con más del 30% de ausencias"
              valor={comparables.filter((legislador) => legislador.proporcion > 0.3).length}
              detalle={`De ${formatearNumero(comparables.length)} con al menos ${MINIMO_VOTACIONES} votaciones`}
            />
          </div>

          <figure className="grafico">
            <figcaption className="grafico__encabezado">
              <h3>Cuántos diputados hay en cada tramo de ausencias</h3>
            </figcaption>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={distribucion} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--grilla)" />
                <XAxis dataKey="tramo" {...EJE_X} interval={0} fontSize={11} />
                <YAxis {...EJE_Y} allowDecimals={false} />
                <Tooltip {...TOOLTIP} formatter={(valor) => [formatearNumero(Number(valor)), "Diputados"]} />
                <Bar dataKey="legisladores" name="Diputados" fill="var(--serie-1)" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </figure>
        </>
      )}

      {datos && (
        <>
          <div className="filtros">
            <label className="filtros__busqueda">
              Buscar diputado{" "}
              <input type="search" value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="ej. apellido" />
            </label>
          </div>
          <p className="nota">
            Ordenado de más a menos ausencias. Los nombres todavía no están unificados entre fuentes (hasta 2019 los publica
            Diputados y desde 2020 ArgentinaDatos), así que alguien puede aparecer dos veces con distinta forma de escribirse.
          </p>
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Diputado</th>
                  <th className="tabla__numero">Votaciones</th>
                  <th className="tabla__numero">Ausencias</th>
                  <th className="tabla__numero">% ausente</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((legislador) => (
                  <tr key={legislador.nombre}>
                    <td>{legislador.nombre}</td>
                    <td className="tabla__numero">{formatearNumero(legislador.votaciones)}</td>
                    <td className="tabla__numero">{formatearNumero(legislador.ausencias)}</td>
                    <td className="tabla__numero">{formatearPorcentaje(legislador.ausencias, legislador.votaciones)}</td>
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
