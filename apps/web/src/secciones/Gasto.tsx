import { useRef, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import type { GastoAnio, ResumenGasto } from "../api";
import { AccionesGrafico } from "../componentes/AccionesGrafico";
import { ComoLeer } from "../componentes/ComoLeer";
import { TOOLTIP } from "../componentes/estiloGraficos";
import { GraficoPorAnio } from "../componentes/GraficoPorAnio";
import { useMontos } from "../componentes/montos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { aniosAntesDelGasto, explicarCoberturaGasto } from "../componentes/coberturaGasto";
import { armarVistas, type IdVista, type Vista } from "../componentes/vistasGasto";
import { describirAnios, formatearPorcentaje } from "../formato";

interface Props {
  resumen: ResumenGasto;
  anios: number[];
  onElegirAnio: (anio: number) => void;
}

const COLORES = ["var(--serie-1)", "var(--serie-2)", "var(--serie-3)", "var(--serie-4)"];
// La torta muestra los tres incisos más grandes y junta el resto, para no pasar de cuatro colores.
const INCISOS_VISIBLES = 3;
const unDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

const diasDelAnio = (anio: number) => (Date.UTC(anio + 1, 0, 1) - Date.UTC(anio, 0, 1)) / 86_400_000;

function detalleTotal(fila: GastoAnio, vista: Vista, valor: number): string {
  if (fila.enCurso) return `Año en curso: lleva gastado el ${formatearPorcentaje(fila.congreso.devengado, fila.congreso.vigente)} de lo autorizado`;
  if (vista.id === "estado") return `De cada $1.000 que gasta el Estado nacional, $${unDecimal.format(valor * 1000)} van al Congreso`;
  return "Devengado en el año";
}

function DesgloseAnio({ fila, vista }: { fila: GastoAnio; vista: Vista }) {
  const ver = (pesos: number) => vista.convertir(pesos, fila) ?? 0;
  const incisos = fila.porInciso.slice(0, INCISOS_VISIBLES).map((inciso) => ({ ...inciso }));
  const resto = fila.porInciso.slice(INCISOS_VISIBLES).reduce((total, inciso) => total + inciso.devengado, 0);
  if (resto > 0) incisos.push({ nombre: "Otros", devengado: resto });
  const externos = fila.porServicio.filter((servicio) => servicio.grupo === "organismo_externo");
  const total = ver(fila.congreso.devengado);
  const moneda = vista.moneda ?? undefined;
  const lienzo = useRef<HTMLDivElement>(null);

  return (
    <>
      <div className="numeros">
        <NumeroGrande etiqueta="Gasto del Congreso" valor={total} formato={vista.formato} moneda={moneda} detalle={detalleTotal(fila, vista, total)} />
        <NumeroGrande etiqueta="Diputados" valor={ver(fila.porCamara.diputados)} formato={vista.formato} moneda={moneda} />
        <NumeroGrande etiqueta="Senado" valor={ver(fila.porCamara.senado)} formato={vista.formato} moneda={moneda} />
        {vista.moneda && !fila.enCurso && (
          <NumeroGrande
            etiqueta="Por día"
            valor={total / diasDelAnio(fila.anio)}
            formato={vista.formato}
            moneda={moneda}
            detalle={`Gasto del año dividido ${diasDelAnio(fila.anio)} días (cálculo propio)`}
          />
        )}
      </div>

      <div className="graficos">
        <figure className="grafico">
          <figcaption className="grafico__encabezado">
            <h3>En qué se va la plata</h3>
            <AccionesGrafico
              lienzo={lienzo}
              titulo={`En qué se va la plata del Congreso (${fila.anio})`}
              detalle={fila.enCurso ? "Año en curso: lo gastado hasta hoy" : "Gasto devengado en el año, por inciso"}
              leyenda={incisos.map((inciso, i) => ({ nombre: `${inciso.nombre}: ${formatearPorcentaje(inciso.devengado, fila.congreso.devengado)}`, color: COLORES[i] }))}
              datos={() => ({
                columnas: ["Inciso", `Devengado (${vista.nombre.toLowerCase()})`, "Parte del gasto del Congreso"],
                filas: fila.porInciso.map((inciso) => [inciso.nombre, ver(inciso.devengado), inciso.devengado / fila.congreso.devengado]),
              })}
            />
          </figcaption>
          <div ref={lienzo}>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={incisos} dataKey="devengado" nameKey="nombre" innerRadius="55%" outerRadius="90%" stroke="var(--superficie)" strokeWidth={2}>
                {incisos.map((inciso, i) => (
                  <Cell key={inciso.nombre} fill={COLORES[i]} />
                ))}
              </Pie>
              <Tooltip {...TOOLTIP} formatter={(valor) => vista.formato(ver(Number(valor)))} />
            </PieChart>
          </ResponsiveContainer>
          </div>
          <ComoLeer>
            <p>
              El anillo completo es todo lo que gastó el Congreso en {fila.anio} y cada porción es un inciso, la forma en que el presupuesto
              agrupa el gasto: personal (sueldos y dietas), bienes de consumo, servicios, obras y equipos, transferencias. Muestra en qué se
              gasta, no si se gasta bien o mal.
            </p>
          </ComoLeer>
        </figure>
        <ul className="leyenda leyenda--columna">
          {incisos.map((inciso, i) => (
            <li key={inciso.nombre}>
              <span className="leyenda__marca" style={{ background: COLORES[i] }} />
              <span>
                <strong>{inciso.nombre}</strong>: {formatearPorcentaje(inciso.devengado, fila.congreso.devengado)}
                {vista.moneda && ` (${vista.formato(ver(inciso.devengado))})`}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {externos.length > 0 && (
        <details className="desplegable">
          <summary>
            Aparte: organismos que dependen del Congreso pero no son el Congreso, {vista.formato(ver(fila.organismosExternos))}
          </summary>
          <table className="tabla">
            <tbody>
              {externos.map((servicio) => (
                <tr key={servicio.nombre}>
                  <td>{servicio.nombre}</td>
                  <td className="tabla__numero">{vista.formato(ver(servicio.devengado))}</td>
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
  const { completos } = useMontos();
  const vistas = armarVistas(resumen, completos);
  const [idVista, setIdVista] = useState<IdVista>(resumen.pesosConstantesDe ? "pesos-hoy" : "pesos-corrientes");
  const vista = vistas.find((opcion) => opcion.id === idVista)!;

  const filas = resumen.anios.filter((fila) => anios.includes(fila.anio));
  const primerAnio = resumen.anios[0]?.anio ?? null;
  const anteriores = aniosAntesDelGasto(anios, primerAnio);
  // Huecos después del primer año (no deberían pasar): se avisan aparte.
  const aniosSinGasto = anios.filter((anio) => (primerAnio === null || anio >= primerAnio) && !filas.some((fila) => fila.anio === anio));
  // Un año sin el dato que pide la vista (ej. PBI del año en curso) queda afuera y avisado, en vez de mostrarse en otra unidad.
  const conDato = filas.filter((fila) => vista.convertir(fila.congreso.devengado, fila) !== null);
  const sinDato = filas.filter((fila) => !conDato.includes(fila)).map((fila) => fila.anio);
  const fuentes = vista.indicador ? [...resumen.fuentes, ...resumen.fuentesIndicadores[vista.indicador]] : resumen.fuentes;

  return (
    <Seccion
      id="gasto"
      titulo={anios.length > 1 ? "Cuánto gastó el Congreso por año" : "Cuánto gastó el Congreso"}
      bajada={primerAnio === null ? resumen.aclaracion : `${resumen.aclaracion} ${explicarCoberturaGasto(primerAnio)}`}
      fuentes={fuentes}
    >
      <div className="filtros">
        <label>
          Ver en{" "}
          <select value={idVista} onChange={(evento) => setIdVista(evento.target.value as IdVista)}>
            {vistas.map((opcion) => (
              <option key={opcion.id} value={opcion.id}>{opcion.nombre}</option>
            ))}
          </select>
        </label>
        <span className="nota">{vista.nota}</span>
      </div>
      {anteriores.length > 0 && <p className="aviso">Sin gasto para {describirAnios(anteriores)}: no hay datos anteriores a {primerAnio}.</p>}
      {aniosSinGasto.length > 0 && <p className="aviso">Sin gasto cargado para {aniosSinGasto.join(", ")}.</p>}
      {sinDato.length > 0 && (
        <p className="aviso">
          Sin {vista.faltante} para {sinDato.join(", ")}: {sinDato.length > 1 ? "esos años no se muestran" : "ese año no se muestra"} en
          esta vista.
        </p>
      )}

      {anios.length > 1 ? (
        <GraficoPorAnio
          titulo="Gasto devengado por año"
          filas={conDato.map((fila) => ({
            anio: fila.anio,
            enCurso: fila.enCurso,
            diputados: vista.convertir(fila.porCamara.diputados, fila)!,
            senado: vista.convertir(fila.porCamara.senado, fila)!,
            comunes: vista.convertir(fila.porCamara.serviciosComunes, fila)!,
          }))}
          series={[
            { clave: "diputados", nombre: "Diputados", color: "var(--serie-1)" },
            { clave: "senado", nombre: "Senado", color: "var(--serie-2)" },
            { clave: "comunes", nombre: "Servicios comunes", color: "var(--serie-3)" },
          ]}
          formato={vista.formato}
          formatoEje={vista.formatoEje}
          detalle={`En ${vista.nombre.toLowerCase()}`}
          onElegirAnio={onElegirAnio}
          comoLeer={
            <p>
              Cada barra es un año, apilada en lo que se gastó (devengado) en Diputados, en el Senado y en los servicios que comparten las
              dos cámaras, como la Biblioteca y la Imprenta del Congreso. "Ver en" cambia la unidad: en pesos de hoy o en dólares los años
              se pueden comparar; en pesos de cada año, no, porque la inflación los agranda.
            </p>
          }
        />
      ) : (
        conDato.map((fila) => <DesgloseAnio key={fila.anio} fila={fila} vista={vista} />)
      )}
    </Seccion>
  );
}
