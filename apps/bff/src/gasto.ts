import { Router } from "express";
import { anioActualArgentina, FUENTE_JSON, leerAnios, type Fuente } from "./comun.js";
import { pool } from "./db.js";

type Grupo = "camara" | "servicio_comun" | "organismo_externo";

interface FilaGasto {
  anio: number;
  servicioId: number;
  servicio: string;
  grupo: Grupo;
  camara: "diputados" | "senado" | null;
  incisoId: number;
  inciso: string;
  vigente: number;
  devengado: number;
}

interface Importe {
  nombre: string;
  devengado: number;
}

interface GastoAnio {
  anio: number;
  enCurso: boolean;
  // Congreso = las dos cámaras más los servicios comunes. Los organismos externos van aparte.
  congreso: { vigente: number; devengado: number };
  porCamara: { diputados: number; senado: number; serviciosComunes: number };
  organismosExternos: number;
  porInciso: Importe[];
  porServicio: (Importe & { grupo: Grupo })[];
  // Multiplicar por este factor pasa los pesos del año a pesos del año base del IPC. null si no hay IPC para el año.
  factorPesosConstantes: number | null;
  // Para leer el gasto de otras formas. null si no hay dato para el año.
  referencias: {
    dolar: number | null; // $ por USD, promedio del año (A 3500)
    pbi: number | null; // PBI a precios corrientes, en pesos
    gastoEstado: number | null; // gasto devengado de toda la Administración Nacional, en pesos
  };
}

type Indicador = "ipc" | "dolar_oficial" | "pbi_nominal" | "gasto_administracion_nacional";

// Nombre de cada indicador en la respuesta.
const CLAVES = { ipc: "ipc", dolar_oficial: "dolar", pbi_nominal: "pbi", gasto_administracion_nacional: "gastoEstado" } as const;

const GASTO_DE_ANIOS = `
  select g.anio::int,
         s.id::int as "servicioId",
         s.nombre as servicio,
         s.grupo,
         s.camara,
         g.inciso_id::int as "incisoId",
         g.inciso,
         g.credito_vigente::float8 as vigente,
         g.credito_devengado::float8 as devengado
    from gasto g
    join servicio_presupuestario s on s.id = g.servicio_id
   where $1::int[] is null or g.anio = any($1)
   order by g.anio, g.inciso_id`;

const INDICADORES = `
  select anio::int, indicador::text, valor::float8, periodos::int
    from indicador_anual
   order by anio`;

const FUENTES_GASTO = `
  select distinct ${FUENTE_JSON} as fuente
    from fuente f
   where f.id in (select fuente_id from gasto where $1::int[] is null or anio = any($1))`;

const FUENTES_INDICADORES = `
  select distinct i.indicador::text, ${FUENTE_JSON} as fuente
    from indicador_anual i
    join fuente f on f.id = i.fuente_id`;

const ACLARACION =
  "Gasto devengado: lo que el Congreso efectivamente gastó (obligaciones reconocidas), según la ejecución del presupuesto nacional. " +
  "Incluye Senado, Diputados y los organismos que trabajan para las dos cámaras (Biblioteca, Imprenta, Ayuda Social, Oficina de Presupuesto). " +
  "Los organismos de control y defensorías que dependen del Congreso se muestran aparte.";

const sumar = (filas: FilaGasto[], clave: "vigente" | "devengado") => filas.reduce((total, fila) => total + fila[clave], 0);

function agruparPor(filas: FilaGasto[], nombreDe: (fila: FilaGasto) => string): Importe[] {
  const totales = new Map<string, number>();
  for (const fila of filas) totales.set(nombreDe(fila), (totales.get(nombreDe(fila)) ?? 0) + fila.devengado);
  return [...totales].map(([nombre, devengado]) => ({ nombre, devengado })).sort((a, b) => b.devengado - a.devengado);
}

function resumirAnio(
  anio: number,
  filas: FilaGasto[],
  factor: number | null,
  referencias: GastoAnio["referencias"],
  anioActual: number,
): GastoAnio {
  const congreso = filas.filter((fila) => fila.grupo !== "organismo_externo");
  const deCamara = (camara: "diputados" | "senado") => sumar(congreso.filter((fila) => fila.camara === camara), "devengado");
  return {
    anio,
    enCurso: anio === anioActual,
    congreso: { vigente: sumar(congreso, "vigente"), devengado: sumar(congreso, "devengado") },
    porCamara: {
      diputados: deCamara("diputados"),
      senado: deCamara("senado"),
      serviciosComunes: sumar(congreso.filter((fila) => fila.grupo === "servicio_comun"), "devengado"),
    },
    organismosExternos: sumar(filas.filter((fila) => fila.grupo === "organismo_externo"), "devengado"),
    porInciso: agruparPor(congreso, (fila) => fila.inciso),
    porServicio: filas
      .filter((fila, i) => filas.findIndex((otra) => otra.servicioId === fila.servicioId) === i)
      .map((fila) => ({
        nombre: fila.servicio,
        grupo: fila.grupo,
        devengado: sumar(filas.filter((otra) => otra.servicioId === fila.servicioId), "devengado"),
      }))
      .sort((a, b) => b.devengado - a.devengado),
    factorPesosConstantes: factor,
    referencias,
  };
}

export const gastoRouter = Router();

gastoRouter.get("/resumen", async (req, res) => {
  const anios = leerAnios(req.query.anios);
  if (anios === undefined) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?anios=2024,2025" });
    return;
  }

  res.json(await resumenGasto(anios));
});

// Gasto por año con desglose, factor a pesos constantes y referencias (dólar, PBI, gasto del Estado). anios null = todos.
// La usan /api y el MCP.
export async function resumenGasto(anios: number[] | null) {
  const [{ rows: filas }, { rows: indicadores }, { rows: fuentesGasto }, { rows: fuentesIndicadores }] = await Promise.all([
    pool.query<FilaGasto>(GASTO_DE_ANIOS, [anios]),
    pool.query<{ anio: number; indicador: Indicador; valor: number; periodos: number | null }>(INDICADORES),
    pool.query<{ fuente: Fuente }>(FUENTES_GASTO, [anios]),
    pool.query<{ indicador: Indicador; fuente: Fuente }>(FUENTES_INDICADORES),
  ]);

  const valor = (anio: number, indicador: Indicador) =>
    indicadores.find((fila) => fila.anio === anio && fila.indicador === indicador)?.valor ?? null;
  // Base de los pesos constantes: el último año con IPC (si está en curso, el promedio de los meses publicados).
  const ipc = indicadores.filter((fila) => fila.indicador === "ipc");
  const base = ipc[ipc.length - 1] ?? null;
  const anioActual = anioActualArgentina();
  const aniosConDatos = [...new Set(filas.map((fila) => fila.anio))];

  return {
    aclaracion: ACLARACION,
    pesosConstantesDe: base && { anio: base.anio, meses: base.periodos },
    anios: aniosConDatos.map((anio) => {
      const indice = valor(anio, "ipc");
      return resumirAnio(
        anio,
        filas.filter((fila) => fila.anio === anio),
        base && indice ? base.valor / indice : null,
        { dolar: valor(anio, "dolar_oficial"), pbi: valor(anio, "pbi_nominal"), gastoEstado: valor(anio, "gasto_administracion_nacional") },
        anioActual,
      );
    }),
    // Separadas: los montos en pesos de cada año dependen solo del presupuesto; cada indicador suma su fuente al usarlo.
    fuentes: fuentesGasto.map((fila) => fila.fuente),
    fuentesIndicadores: Object.fromEntries(
      Object.entries(CLAVES).map(([indicador, clave]) => [
        clave,
        fuentesIndicadores.filter((fila) => fila.indicador === indicador).map((fila) => fila.fuente),
      ]),
    ),
  };
}
