import { useRef, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatearNumero } from "../formato";
import { AccionesGrafico } from "./AccionesGrafico";
import { ComoLeer } from "./ComoLeer";
import { DescargarDatos } from "./DescargarDatos";
import { EJE_X, EJE_Y, TOOLTIP } from "./estiloGraficos";

export interface Serie<T> {
  clave: keyof T & string;
  nombre: string;
  color: string;
}

interface Props<T extends { anio: number; enCurso: boolean }> {
  titulo: string;
  filas: T[];
  series: Serie<T>[];
  // Si está, tocar la barra de un año lo elige para ver su desglose.
  onElegirAnio?: (anio: number) => void;
  // Cómo se escriben los valores en tabla y tooltip, y en el eje. Por defecto, números enteros.
  formato?: (valor: number) => string;
  formatoEje?: (valor: number) => string;
  // Para la imagen descargable: lo que hace falta saber y el título no dice (ej. la unidad).
  detalle?: string;
  // Texto de "¿Cómo leer el gráfico?".
  comoLeer: ReactNode;
}

const marcarEnCurso = (fila: { anio: number; enCurso: boolean }) => `${fila.anio}${fila.enCurso ? "*" : ""}`;

// Evolución por año en barras (apiladas si hay más de una serie), con vista de tabla para quien quiera los números exactos.
export function GraficoPorAnio<T extends { anio: number; enCurso: boolean }>({
  titulo,
  filas,
  series,
  onElegirAnio,
  formato = formatearNumero,
  formatoEje = formato,
  detalle,
  comoLeer,
}: Props<T>) {
  const [verTabla, setVerTabla] = useState(false);
  const lienzo = useRef<HTMLDivElement>(null);
  const datos = filas.map((fila) => ({ ...fila, etiqueta: marcarEnCurso(fila) }));
  const hayEnCurso = filas.some((fila) => fila.enCurso);
  const planilla = () => ({
    columnas: ["Año", ...series.map((serie) => serie.nombre), "Año en curso"],
    filas: filas.map((fila) => [fila.anio, ...series.map((serie) => Number(fila[serie.clave])), fila.enCurso ? "Sí" : "No"]),
  });

  return (
    <figure className="grafico">
      <figcaption className="grafico__encabezado">
        <h3>{titulo}</h3>
        <span className="grafico__acciones">
          {!verTabla && (
            <AccionesGrafico
              lienzo={lienzo}
              titulo={titulo}
              detalle={[detalle, hayEnCurso && "* Año en curso: todavía no cerró"].filter(Boolean).join(" · ")}
              leyenda={series.length > 1 ? series.map(({ nombre, color }) => ({ nombre, color })) : []}
            />
          )}
          <DescargarDatos titulo={titulo} detalle={detalle} datos={planilla} />
          <button type="button" className="atajo" onClick={() => setVerTabla(!verTabla)}>
            {verTabla ? "Ver gráfico" : "Ver tabla"}
          </button>
        </span>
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
                    {formato(Number(fila[serie.clave]))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div ref={lienzo}>
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={datos} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grilla)" />
            <XAxis dataKey="etiqueta" {...EJE_X} />
            <YAxis {...EJE_Y} tickFormatter={formatoEje} width={formatoEje === formatearNumero ? 40 : 80} />
            <Tooltip {...TOOLTIP} formatter={(valor) => formato(Number(valor))} />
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
                cursor={onElegirAnio ? "pointer" : undefined}
                onClick={onElegirAnio ? (dato) => onElegirAnio((dato.payload as T).anio) : undefined}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
        </div>
      )}
      {onElegirAnio && !verTabla && <p className="nota">Tocá una barra para ver el desglose de ese año.</p>}
      {hayEnCurso && <p className="nota">* Año en curso: todavía no cerró, los números van a crecer.</p>}
      <ComoLeer>{comoLeer}</ComoLeer>
    </figure>
  );
}
