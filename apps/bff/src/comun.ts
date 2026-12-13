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

// "Pérez, Ana" -> ["%perez%", "%ana%"]: mismo criterio que nombre_clave (minúsculas, sin tildes ni comas). Para `like all`.
export const palabrasParaBuscar = (valor: string | undefined) =>
  valor
    ? valor
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean)
        .map((palabra) => `%${palabra}%`)
    : null;

// Una columna de texto en minúsculas y sin tildes, para compararla con palabrasParaBuscar.
export const SIN_TILDES = (columna: string) => `translate(lower(${columna}), 'áéíóúüñ', 'aeiouun')`;

// Número entero positivo de un parámetro de la URL (id, acta, número de ley); null si no es válido.
export const leerId = (valor: unknown) => (typeof valor === "string" && /^\d{1,9}$/.test(valor) ? Number(valor) : null);

// Límite de uso en memoria (se reinicia con el proceso): pocos pedidos por IP en una ventana y un tope total.
// Devuelve una función que registra el pedido y dice si se pasó del límite.
export function crearLimite({ ventanaIpMs, maximoPorIp, ventanaTotalMs, maximoTotal }: { ventanaIpMs: number; maximoPorIp: number; ventanaTotalMs: number; maximoTotal: number }) {
  const porIp = new Map<string, number[]>();
  let totales: number[] = [];
  return function superaElLimite(ip: string): boolean {
    const ahora = Date.now();
    // Que el mapa no crezca sin fin: se limpian las IP sin pedidos recientes.
    if (porIp.size > 10_000) for (const [clave, momentos] of porIp) if (momentos.every((momento) => ahora - momento >= ventanaIpMs)) porIp.delete(clave);
    const recientes = (porIp.get(ip) ?? []).filter((momento) => ahora - momento < ventanaIpMs);
    totales = totales.filter((momento) => ahora - momento < ventanaTotalMs);
    if (recientes.length >= maximoPorIp || totales.length >= maximoTotal) return true;
    porIp.set(ip, [...recientes, ahora]);
    totales.push(ahora);
    return false;
  };
}
