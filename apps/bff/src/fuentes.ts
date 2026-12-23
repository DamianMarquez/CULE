// Las fuentes son pocas (una por archivo o API de origen). Se leen una vez por versión de datos y las consultas de listados
// traen solo el id de la fuente de cada fila, en vez de repetir nombre, organismo y URL en cada una.
import { FUENTE_JSON, type Fuente } from "./comun.js";
import { pool } from "./db.js";
import { versionDeDatos } from "./pregenerado.js";

const FUENTES = `select f.id::int as id, ${FUENTE_JSON} as fuente from fuente f`;

let leidas: { version: string; porId: Promise<Map<number, Fuente>> } | null = null;

async function fuentesPorId(): Promise<Map<number, Fuente>> {
  const version = await versionDeDatos();
  if (leidas?.version !== version) {
    leidas = {
      version,
      porId: pool
        .query<{ id: number; fuente: Fuente }>(FUENTES)
        .then(({ rows }) => new Map(rows.map(({ id, fuente }) => [id, fuente])))
        .catch((error: unknown) => {
          leidas = null;
          throw error;
        }),
    };
  }
  return leidas.porId;
}

// Cambia el fuenteId de cada fila por su fuente.
export async function conFuentes<T extends { fuenteId: number }>(filas: T[]): Promise<(Omit<T, "fuenteId"> & { fuente: Fuente })[]> {
  const porId = await fuentesPorId();
  return filas.map(({ fuenteId, ...fila }) => ({ ...fila, fuente: porId.get(fuenteId)! }));
}

// Las fuentes de un listado, sin repetir, para mostrarlas una vez debajo.
export async function fuentesDe(filas: { fuenteId: number }[]): Promise<Fuente[]> {
  const porId = await fuentesPorId();
  return [...new Set(filas.map(({ fuenteId }) => fuenteId))].map((id) => porId.get(id)!);
}
