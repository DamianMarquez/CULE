import { useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { GastoAnio, ResumenGasto } from "../api";
import { TOOLTIP } from "../componentes/estiloGraficos";
import { GraficoPorAnio } from "../componentes/GraficoPorAnio";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { formatearPesos, formatearPesosCorto, formatearPorcentaje } from "../formato";

interface Props {
  resumen: ResumenGasto;
  anios: number[];
  onElegirAnio: (anio: number) => void;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const COLORES = ["var(--serie-1)", "var(--serie-2)", "var(--serie-3)", "var(--serie-4)"];
// La torta muestra los tres incisos más grandes y junta el resto, para no pasar de cuatro colores.
const INCISOS_VISIBLES = 3;

const diasDelAnio = (anio: number) => (Date.UTC(anio + 1, 0, 1) - Date.UTC(anio, 0, 1)) / 86_400_000;

function DesgloseAnio({ fila, ajustar }: { fila: GastoAnio; ajustar: (valor: number) => number }) {
  const incisos = fila.porInciso.slice(0, INCISOS_VISIBLES).map((inciso) => ({ ...inciso }));
  const resto = fila.porInciso.slice(INCISOS_VISIBLES).reduce((total, inciso) => total + inciso.devengado, 0);
  if (resto > 0) incisos.push({ nombre: "Otros", devengado: resto });
  const torta = incisos.map((inciso) => ({ nombre: inciso.nombre, valor: ajustar(inciso.devengado) }));
  const externos = fila.porServicio.filter((servicio) => servicio.grupo === "organismo_externo");

  return (
    <>
      <div className="numeros">
        <NumeroGrande
          etiqueta="Gasto del Congreso"
          valor={ajustar(fila.congreso.devengado)}
          formato={formatearPesos}
          detalle={
            fila.enCurso
              ? `Año en curso: lleva gastado el ${formatearPorcentaje(fila.congreso.devengado, fila.congreso.vigente)} de lo autorizado`
              : "Devengado en el año"
          }
        />
        <NumeroGrande etiqueta="Diputados" valor={ajustar(fila.porCamara.diputados)} formato={formatearPesos} />
        <NumeroGrande etiqueta="Senado" valor={ajustar(fila.porCamara.senado)} formato={formatearPesos} />
        {!fila.enCurso && (
          <NumeroGrande
            etiqueta="Por día"
            valor={ajustar(fila.congreso.devengado) / diasDelAnio(fila.anio)}
            formato={formatearPesos}
            detalle={`Gasto del año dividido ${diasDelAnio(fila.anio)} días (cálculo propio)`}
          />
        )}
      </div>

      <div className="graficos">
        <figure className="grafico">
          <figcaption className="grafico__encabezado">
            <h3>En qué se va la plata</h3>
          </figcaption>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={torta} dataKey="valor" nameKey="nombre" innerRadius="55%" outerRadius="90%" stroke="var(--superficie)" strokeWidth={2}>
                {torta.map((porcion, i) => (
                  <Cell key={porcion.nombre} fill={COLORES[i]} />
                ))}
              </Pie>
              <Tooltip {...TOOLTIP} formatter={(valor) => formatearPesos(Number(valor))} />
            </PieChart>
          </ResponsiveContainer>
        </figure>
        <ul className="leyenda leyenda--columna">
          {torta.map((porcion, i) => (
            <li key={porcion.nombre}>
              <span className="leyenda__marca" style={{ background: COLORES[i] }} />
              <span>
                <strong>{porcion.nombre}</strong>: {formatearPesos(porcion.valor)} (
                {formatearPorcentaje(porcion.valor, ajustar(fila.congreso.devengado))})
              </span>
            </li>
          ))}
        </ul>
      </div>

      {externos.length > 0 && (
        <details className="desplegable">
          <summary>
            Aparte: organismos que dependen del Congreso pero no son el Congreso, {formatearPesos(ajustar(fila.organismosExternos))}
          </summary>
          <table className="tabla">
            <tbody>
              {externos.map((servicio) => (
                <tr key={servicio.nombre}>
                  <td>{servicio.nombre}</td>
                  <td className="tabla__numero">{formatearPesos(ajustar(servicio.devengado))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  );
}

// Gasto devengado del Congreso. Con un año, el desglose; con varios, la evolución por cámara.
export function Gasto({ resumen, anios, onElegirAnio }: Props) {
  const [constantes, setConstantes] = useState(true);
  const base = resumen.pesosConstantesDe;
  const usarConstantes = constantes && base !== null;
  const filas = resumen.anios.filter((fila) => anios.includes(fila.anio));
  const aniosSinDatos = anios.filter((anio) => !filas.some((fila) => fila.anio === anio));
  const sinIpc = usarConstantes ? filas.filter((fila) => fila.factorPesosConstantes === null).map((fila) => fila.anio) : [];

  const ajustarDe = (fila: GastoAnio) => (valor: number) =>
    usarConstantes && fila.factorPesosConstantes !== null ? valor * fila.factorPesosConstantes : valor;
  const unidad = usarConstantes
    ? `Pesos de ${base.anio}${base.meses < 12 ? ` (promedio enero a ${MESES[base.meses - 1]})` : ""}, ajustados por inflación con el IPC del INDEC.`
    : "Pesos de cada año, sin ajustar por inflación: no sirven para comparar años entre sí.";
  const nota = `${unidad} M = millones de pesos.`;

  return (
    <Seccion id="gasto" titulo={anios.length > 1 ? "Cuánto gastó el Congreso por año" : "Cuánto gastó el Congreso"} bajada={resumen.aclaracion} fuentes={usarConstantes ? [...resumen.fuentes, ...resumen.fuentesIpc] : resumen.fuentes}>
      <div className="filtros">
        <label>
          <input type="checkbox" checked={usarConstantes} disabled={base === null} onChange={(evento) => setConstantes(evento.target.checked)} />{" "}
          Ajustar por inflación
        </label>
        <span className="nota">{nota}</span>
      </div>
      {aniosSinDatos.length > 0 && <p className="aviso">Sin gasto cargado para {aniosSinDatos.join(", ")}.</p>}
      {sinIpc.length > 0 && <p className="aviso">Sin IPC para {sinIpc.join(", ")}: esos años quedan en pesos de su momento.</p>}

      {anios.length > 1 ? (
        <GraficoPorAnio
          titulo="Gasto devengado por año"
          filas={filas.map((fila) => {
            const ajustar = ajustarDe(fila);
            return {
              anio: fila.anio,
              enCurso: fila.enCurso,
              diputados: ajustar(fila.porCamara.diputados),
              senado: ajustar(fila.porCamara.senado),
              comunes: ajustar(fila.porCamara.serviciosComunes),
            };
          })}
          series={[
            { clave: "diputados", nombre: "Diputados", color: "var(--serie-1)" },
            { clave: "senado", nombre: "Senado", color: "var(--serie-2)" },
            { clave: "comunes", nombre: "Servicios comunes", color: "var(--serie-3)" },
          ]}
          formato={formatearPesos}
          formatoEje={formatearPesosCorto}
          onElegirAnio={onElegirAnio}
        />
      ) : (
        filas.map((fila) => <DesgloseAnio key={fila.anio} fila={fila} ajustar={ajustarDe(fila)} />)
      )}
    </Seccion>
  );
}
