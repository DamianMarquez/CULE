const ZONA_ARGENTINA = "America/Argentina/Buenos_Aires";

const numero = new Intl.NumberFormat("es-AR");
const porcentaje = new Intl.NumberFormat("es-AR", { style: "percent", maximumFractionDigits: 0 });
const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: ZONA_ARGENTINA });

export const formatearNumero = (valor: number) => numero.format(valor);

// Plata: en millones de pesos (M), que es como la publica el presupuesto. "$ 836.800 M".
export const formatearPesos = (pesos: number) => `$ ${numero.format(Math.round(pesos / 1e6))} M`;

// Versión corta para ejes de gráficos: "837 mil M", "1,2 bill.".
const unDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
export function formatearPesosCorto(pesos: number): string {
  if (pesos >= 1e12) return `${unDecimal.format(pesos / 1e12)} bill.`;
  if (pesos >= 1e9) return `${numero.format(Math.round(pesos / 1e9))} mil M`;
  return `${numero.format(Math.round(pesos / 1e6))} M`;
}
export const formatearPorcentaje = (parte: number, total: number) => porcentaje.format(total === 0 ? 0 : parte / total);
export const formatearFecha = (iso: string) => fecha.format(new Date(iso));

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
