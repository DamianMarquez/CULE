// Lo que muestra el sitio cambia solo cuando se cargan datos, y cada carga marca la versión en version_datos (migración 0013).
// Cada respuesta (API, páginas, sitemap, descargas) se genera una vez por versión y queda en disco: sobrevive a los reinicios
// del proceso y no se le vuelve a pedir a Supabase hasta la próxima carga. Si la base no responde, se sigue sirviendo lo último
// generado.
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "./db.js";

const CARPETA = path.resolve(__dirname, "../pregenerado");
// Cada cuánto se pregunta si hubo una carga: una carga nueva tarda a lo sumo esto en verse.
const REVISAR_CADA_MS = 5 * 60 * 1000;

const VERSION = `select to_char(actualizado_en at time zone 'UTC', 'YYYYMMDD"T"HH24MISS') as version from version_datos`;

let conocida: { version: string; revisada: number } | null = null;
let revisando: Promise<string> | null = null;

export function versionDeDatos(): Promise<string> {
  if (conocida && Date.now() - conocida.revisada < REVISAR_CADA_MS) return Promise.resolve(conocida.version);
  revisando ??= leerVersion().finally(() => (revisando = null));
  return revisando;
}

async function leerVersion(): Promise<string> {
  let version: string;
  try {
    const { rows } = await pool.query<{ version: string }>(VERSION);
    version = rows[0].version;
  } catch (error) {
    // Sin base: la última versión conocida, o la más nueva que haya en disco. Se vuelve a probar en el próximo intervalo.
    const enDisco = (await readdir(CARPETA).catch(() => [])).sort().at(-1);
    const respaldo = conocida?.version ?? enDisco;
    if (!respaldo) throw error;
    console.error(error);
    version = respaldo;
  }
  if (conocida?.version !== version) await borrarOtrasVersiones(version);
  conocida = { version, revisada: Date.now() };
  return version;
}

async function borrarOtrasVersiones(version: string) {
  for (const carpeta of await readdir(CARPETA).catch(() => [])) {
    if (carpeta !== version) await rm(path.join(CARPETA, carpeta), { recursive: true, force: true });
  }
}

// Un nombre de archivo seguro y corto para una clave cualquiera (una URL con su consulta).
export const nombreDe = (clave: string) => createHash("sha1").update(clave).digest("hex");

export const rutaPregenerada = (version: string, nombre: string) => path.join(CARPETA, version, nombre);

export const leerPregenerado = (ruta: string) => readFile(ruta, "utf8").catch(() => null);

// Se escribe aparte y se renombra: nadie lee un archivo a medio escribir. Si falla (disco lleno, versión recién borrada),
// la respuesta igual sale; solo no queda guardada.
export async function guardarPregenerado(ruta: string, contenido: string): Promise<void> {
  try {
    await mkdir(path.dirname(ruta), { recursive: true });
    await writeFile(`${ruta}.tmp`, contenido, "utf8");
    await rename(`${ruta}.tmp`, ruta);
  } catch (error) {
    console.error(error);
  }
}

const enCurso = new Map<string, Promise<string>>();

// El contenido de `nombre` en la versión actual: del disco o, si falta, de `generar` (una sola vez aunque lleguen varios pedidos
// juntos).
export async function pregenerado(nombre: string, generar: () => Promise<string>): Promise<string> {
  const ruta = rutaPregenerada(await versionDeDatos(), nombre);
  const guardado = await leerPregenerado(ruta);
  if (guardado !== null) return guardado;
  const pendiente =
    enCurso.get(ruta) ??
    generar()
      .then(async (contenido) => {
        await guardarPregenerado(ruta, contenido);
        return contenido;
      })
      .finally(() => enCurso.delete(ruta));
  enCurso.set(ruta, pendiente);
  return pendiente;
}
