import type { GastoAnio, ResumenGasto } from "../api";
import { formatearMonto, formatearMontoCorto, formatearProporcion, type Moneda } from "../formato";

// Formas de leer el gasto. Cada una convierte pesos de un año a su unidad, o da null si falta el dato de ese año.
export type IdVista = "pesos-hoy" | "pesos-corrientes" | "dolares" | "estado" | "pbi";

export interface Vista {
  id: IdVista;
  nombre: string;
  convertir: (pesos: number, fila: GastoAnio) => number | null;
  formato: (valor: number) => string;
  formatoEje: (valor: number) => string;
  // Las vistas en plata admiten sumas y "por día"; las proporciones no.
  moneda: Moneda | null;
  // Qué dato falta cuando convertir da null, y de qué indicador salen sus fuentes.
  indicador: keyof ResumenGasto["fuentesIndicadores"] | null;
  faltante: string;
  nota: string;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const dividir = (pesos: number, divisor: number | null) => (divisor ? pesos / divisor : null);

// Con montos completos se ven todos los dígitos y deja de hacer falta aclarar qué es "M".
export function armarVistas(resumen: ResumenGasto, completos: boolean): Vista[] {
  const base = resumen.pesosConstantesDe;
  const pesosDe = base
    ? `${base.anio}${base.meses !== null && base.meses < 12 ? ` (promedio enero a ${MESES[base.meses - 1]})` : ""}`
    : "hoy";
  const enMillones = completos ? "" : " M = millones.";

  return [
    {
      id: "pesos-hoy",
      nombre: "Pesos de hoy",
      convertir: (pesos, fila) => (fila.factorPesosConstantes === null ? null : pesos * fila.factorPesosConstantes),
      formato: (valor) => formatearMonto(valor, "$", completos),
      formatoEje: formatearMontoCorto,
      moneda: "$",
      indicador: "ipc",
      faltante: "IPC",
      nota: `Pesos de ${pesosDe}, ajustados por inflación con el IPC del INDEC.${enMillones}`,
    },
    {
      id: "pesos-corrientes",
      nombre: "Pesos de cada año",
      convertir: (pesos) => pesos,
      formato: (valor) => formatearMonto(valor, "$", completos),
      formatoEje: formatearMontoCorto,
      moneda: "$",
      indicador: null,
      faltante: "",
      nota: `Pesos de cada año, sin ajustar por inflación: no sirven para comparar años entre sí.${enMillones}`,
    },
    {
      id: "dolares",
      nombre: "Dólares",
      convertir: (pesos, fila) => dividir(pesos, fila.referencias.dolar),
      formato: (valor) => formatearMonto(valor, "US$", completos),
      formatoEje: formatearMontoCorto,
      moneda: "US$",
      indicador: "dolar",
      faltante: "dólar oficial",
      nota:
        "Dólares al tipo de cambio oficial del BCRA (Comunicación A 3500), promedio de cada año. " +
        `En los años con cepo el oficial estaba muy por debajo del paralelo, así que esos años se ven más caros en dólares.${enMillones}`,
    },
    {
      id: "estado",
      nombre: "% del gasto del Estado",
      convertir: (pesos, fila) => dividir(pesos, fila.referencias.gastoEstado),
      formato: formatearProporcion,
      formatoEje: formatearProporcion,
      moneda: null,
      indicador: "gastoEstado",
      faltante: "gasto total del Estado",
      nota: "Parte del gasto devengado total de la Administración Nacional (Presupuesto Abierto) que se lleva el Congreso.",
    },
    {
      id: "pbi",
      nombre: "% del PBI",
      convertir: (pesos, fila) => dividir(pesos, fila.referencias.pbi),
      formato: formatearProporcion,
      formatoEje: formatearProporcion,
      moneda: null,
      indicador: "pbi",
      faltante: "PBI",
      nota: "Parte del PBI a precios corrientes (Banco Mundial, con datos del INDEC). El PBI del año en curso se publica al año siguiente.",
    },
  ];
}
