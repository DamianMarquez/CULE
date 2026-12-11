// Piezas compartidas por las rutas del BFF.

export interface Fuente {
  nombre: string;
  organismo: string;
  url: string;
  esOficial: boolean;
  descargadoEn: string;
}

// Fuente de cada dato, armada en SQL desde la tabla fuente (alias f).
export const FUENTE_JSON = `jsonb_build_object(
    'nombre', f.nombre,
    'organismo', f.organismo,
    'url', f.url,
    'esOficial', f.es_oficial,
    'descargadoEn', f.descargado_en
  )`;

// "2024,2025" -> [2024, 2025]; sin parámetro -> todos los años.
export function leerAnios(valor: unknown): number[] | null | undefined {
  if (valor === undefined) return null;
  if (typeof valor !== "string" || !/^\d{4}(,\d{4})*$/.test(valor)) return undefined;
  return valor.split(",").map(Number);
}

export function anioActualArgentina(): number {
  const anio = new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  return Number(anio);
}

// Número entero positivo de un parámetro de la URL (id, acta, número de ley); null si no es válido.
export const leerId = (valor: unknown) => (typeof valor === "string" && /^\d{1,9}$/.test(valor) ? Number(valor) : null);
