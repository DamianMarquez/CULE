import { describirAnios } from "../formato";

// El gasto sale de Presupuesto Abierto: antes del primer año que trae no hay gasto, y hay que decirlo para que no parezca un cero.
export const explicarCoberturaGasto = (primerAnio: number) =>
  `El gasto se muestra desde ${primerAnio}: es desde cuando hay datos oficiales de ejecución del presupuesto en Presupuesto Abierto ` +
  "(Ministerio de Economía), la fuente que usamos. Para años anteriores no hay información de gasto.";

export const aniosAntesDelGasto = (anios: number[], primerAnio: number | null) =>
  primerAnio === null ? [] : anios.filter((anio) => anio < primerAnio);

// Aviso para los años elegidos que quedan antes del primer año con gasto; null si no hay ninguno.
export function avisoSinGasto(anios: number[], primerAnio: number | null): string | null {
  const anteriores = aniosAntesDelGasto(anios, primerAnio);
  if (primerAnio === null || anteriores.length === 0) return null;
  return `Sin gasto para ${describirAnios(anteriores)}. ${explicarCoberturaGasto(primerAnio)}`;
}
