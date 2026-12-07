import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatearNumero } from "../formato";

export interface Serie<T> {
  clave: keyof T & string;
  nombre: string;
  color: string;
}

interface Props<T extends { anio: number; enCurso: boolean }> {
  titulo: string;
  filas: T[];
  series: Serie<T>[];
}

const marcarEnCurso = (fila: { anio: number; enCurso: boolean }) => `${fila.anio}${fila.enCurso ? "*" : ""}`;

// Evolución por año en barras (apiladas si hay más de una serie), con vista de tabla para quien quiera los números exactos.
export function GraficoPorAnio<T extends { anio: number; enCurso: boolean }>({ titulo, filas, series }: Props<T>) {
  const [verTabla, setVerTabla] = useState(false);
  const datos = filas.map((fila) => ({ ...fila, etiqueta: marcarEnCurso(fila) }));
  const hayEnCurso = filas.some((fila) => fila.enCurso);

  return (
    <figure className="grafico">
      <figcaption className="grafico__encabezado">
        <h3>{titulo}</h3>
        <button type="button" className="atajo" onClick={() => setVerTabla(!verTabla)}>
          {verTabla ? "Ver gráfico" : "Ver tabla"}
        </button>
      </figcaption>

      {verTabla ? (
        <table className="tabla">
          <thead>
            <tr>
              <th>Año</th>
              {series.map((serie) => (
                <th key={serie.clave}>{serie.nombre}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {datos.map((fila) => (
              <tr key={fila.anio}>
                <td>{fila.etiqueta}</td>
                {series.map((serie) => (
                  <td key={serie.clave} className="tabla__numero">
                    {formatearNumero(Number(fila[serie.clave]))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={datos} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grilla)" />
            <XAxis dataKey="etiqueta" tickLine={false} axisLine={{ stroke: "var(--grilla)" }} tick={{ fill: "var(--texto-secundario)", fontSize: 12 }} />
            <YAxis tickLine={false} axisLine={false} width={40} tick={{ fill: "var(--texto-secundario)", fontSize: 12 }} tickFormatter={formatearNumero} />
            <Tooltip
              cursor={{ fill: "var(--hover)" }}
              formatter={(valor) => formatearNumero(Number(valor))}
              contentStyle={{ background: "var(--superficie)", border: "1px solid var(--grilla)", borderRadius: 8, color: "var(--texto)" }}
              labelStyle={{ color: "var(--texto)", fontWeight: 600 }}
            />
            {series.length > 1 && <Legend iconType="square" wrapperStyle={{ fontSize: 13 }} formatter={(nombre) => <span className="leyenda-grafico">{nombre}</span>} />}
            {series.map((serie, i) => (
              <Bar
                key={serie.clave}
                dataKey={String(serie.clave)}
                name={serie.nombre}
                stackId="anio"
                fill={serie.color}
                stroke="var(--superficie)"
                strokeWidth={1}
                radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                maxBarSize={48}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      )}
      {hayEnCurso && <p className="nota">* Año en curso: todavía no cerró, los números van a crecer.</p>}
    </figure>
  );
}
