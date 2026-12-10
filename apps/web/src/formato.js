const ZONA_ARGENTINA = "America/Argentina/Buenos_Aires";
const numero = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const porcentaje = new Intl.NumberFormat("es-AR", { style: "percent", maximumFractionDigits: 0 });
const fecha = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: ZONA_ARGENTINA });
export const formatearNumero = (valor) => numero.format(valor);
const unDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const millones = (monto) => (monto < 1e8 ? unDecimal : numero).format(monto / 1e6);
export const formatearMonto = (monto, moneda, completo) => completo ? `${moneda} ${numero.format(monto)}` : `${moneda} ${millones(monto)} M`;
// Versión corta para ejes de gráficos, sin moneda: "837 mil M", "1,2 bill.".
export function formatearMontoCorto(monto) {
    if (monto >= 1e12)
        return `${unDecimal.format(monto / 1e12)} bill.`;
    if (monto >= 1e9)
        return `${numero.format(monto / 1e9)} mil M`;
    return `${numero.format(monto / 1e6)} M`;
}
// Proporciones chicas (0,00045 -> "0,045 %"): dos cifras significativas para que no queden en cero.
const proporcion = new Intl.NumberFormat("es-AR", { style: "percent", maximumSignificantDigits: 2 });
export const formatearProporcion = (valor) => proporcion.format(valor);
export const formatearPorcentaje = (parte, total) => porcentaje.format(total === 0 ? 0 : parte / total);
export const formatearFecha = (iso) => fecha.format(new Date(iso));
// Para buscar sin importar tildes ni mayúsculas.
export const normalizar = (texto) => texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
export function anioActualArgentina() {
    return Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: ZONA_ARGENTINA }).format(new Date()));
}
// "2024" o "2011–2026" si son consecutivos; si no, "2019, 2023 y 2026".
export function describirAnios(anios) {
    if (anios.length === 1)
        return String(anios[0]);
    const consecutivos = anios.every((anio, i) => i === 0 || anio === anios[i - 1] + 1);
    if (consecutivos)
        return `${anios[0]}–${anios[anios.length - 1]}`;
    return `${anios.slice(0, -1).join(", ")} y ${anios[anios.length - 1]}`;
}
