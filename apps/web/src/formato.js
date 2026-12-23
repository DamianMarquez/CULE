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
// Índices de 0 a 1 (ej. el de Rice): siempre con dos decimales, "0,73".
const indice = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatearIndice = (valor) => indice.format(valor);
export const formatearFecha = (iso) => fecha.format(new Date(iso));
// Para planillas: "2025-10-21 14:03" en hora argentina, que Excel y Sheets reconocen como fecha.
const fechaPlanilla = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: ZONA_ARGENTINA });
export const fechaParaPlanilla = (iso) => fechaPlanilla.format(new Date(iso));
// Las fechas de la base que son días sin hora se leen al mediodía, para que la zona horaria no las corra.
export const fechaDeDia = (dia) => formatearFecha(`${dia}T12:00:00`);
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
// Valor del medio: no se mueve por unos pocos casos extremos, como un promedio.
export const mediana = (valores) => {
    const orden = [...valores].sort((a, b) => a - b);
    const medio = Math.floor(orden.length / 2);
    return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};
