const ZONA_ARGENTINA = "America/Argentina/Buenos_Aires";

const numero = new Intl.NumberFormat("es-AR");
const porcentaje = new Intl.NumberFormat("es-AR", { style: "percent", maximumFractionDigits: 0 });
const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: ZONA_ARGENTINA });

export const formatearNumero = (valor: number) => numero.format(valor);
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
