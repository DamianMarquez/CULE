const ZONA_ARGENTINA = "America/Argentina/Buenos_Aires";

const numero = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const porcentaje = new Intl.NumberFormat("es-AR", { style: "percent", maximumFractionDigits: 0 });
const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: ZONA_ARGENTINA });

export const formatearNumero = (valor: number) => numero.format(valor);

// Plata. Resumida, en millones (M), que es como la publica el presupuesto: "$ 836.800 M", "US$ 1,8 M" (un decimal si es
// chico). Completa, con todos sus dígitos: "$ 836.800.000.000".
export type Moneda = "$" | "US$";
const unDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const millones = (monto: number) => (monto < 1e8 ? unDecimal : numero).format(monto / 1e6);
export const formatearMonto = (monto: number, moneda: Moneda, completo: boolean) =>
  completo ? `${moneda} ${numero.format(monto)}` : `${moneda} ${millones(monto)} M`;

// Versión corta para ejes de gráficos, sin moneda: "837 mil M", "1,2 bill.".
export function formatearMontoCorto(monto: number): string {
  if (monto >= 1e12) return `${unDecimal.format(monto / 1e12)} bill.`;
  if (monto >= 1e9) return `${numero.format(monto / 1e9)} mil M`;
  return `${numero.format(monto / 1e6)} M`;
}

// Proporciones chicas (0,00045 -> "0,045 %"): dos cifras significativas para que no queden en cero.
const proporcion = new Intl.NumberFormat("es-AR", { style: "percent", maximumSignificantDigits: 2 });
export const formatearProporcion = (valor: number) => proporcion.format(valor);
export const formatearPorcentaje = (parte: number, total: number) => porcentaje.format(total === 0 ? 0 : parte / total);
// Índices de 0 a 1 (ej. el de Rice): siempre con dos decimales, "0,73".
const indice = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatearIndice = (valor: number) => indice.format(valor);
export const formatearFecha = (iso: string) => fecha.format(new Date(iso));

// Para planillas: "2025-10-21 14:03" en hora argentina, que Excel y Sheets reconocen como fecha.
const fechaPlanilla = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: ZONA_ARGENTINA });
export const fechaParaPlanilla = (iso: string) => fechaPlanilla.format(new Date(iso));

// Las fechas de la base que son días sin hora se leen al mediodía, para que la zona horaria no las corra.
export const fechaDeDia = (dia: string) => formatearFecha(`${dia}T12:00:00`);

// Para buscar sin importar tildes ni mayúsculas.
export const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function anioActualArgentina(): number {
  return Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: ZONA_ARGENTINA }).format(new Date()));
}

// "2024" o "2011–2026" si son consecutivos; si no, "2019, 2023 y 2026".
export function describirAnios(anios: number[]): string {
  if (anios.length === 1) return String(anios[0]);
  const consecutivos = anios.every((anio, i) => i === 0 || anio === anios[i - 1] + 1);
  if (consecutivos) return `${anios[0]}–${anios[anios.length - 1]}`;
  return `${anios.slice(0, -1).join(", ")} y ${anios[anios.length - 1]}`;
}

// Valor del medio: no se mueve por unos pocos casos extremos, como un promedio.
export const mediana = (valores: number[]) => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};
