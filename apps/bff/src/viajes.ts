// Viajes de un diputado pagados por la cámara (tablas mision_oficial y viaje_nacional, cargar_viajes.py). Solo
// Diputados los publica. Lugares, viáticos y nombres van como los publica cada archivo de la fuente.
import { pool } from "./db.js";
import { fuentesDe } from "./fuentes.js";
import type { Camara } from "./votaciones.js";

const MISIONES = `
  select m.inicio::text,
         m.fin::text,
         m.lugar,
         m.motivo,
         m.invita,
         m.bloque,
         m.viaticos_otorgados as "viaticosOtorgados",
         m.viaticos_consumidos as "viaticosConsumidos",
         m.archivo,
         m.fuente_id as "fuenteId"
    from mision_oficial m
   where m.legislador_id = $1
   order by m.inicio desc, m.fin desc`;

const NACIONALES = `
  select n.desde::text,
         n.hasta::text,
         n.tipo,
         n.origen,
         n.destino,
         n.tramos,
         n.archivo,
         n.fuente_id as "fuenteId"
    from viaje_nacional n
   where n.legislador_id = $1
   order by n.desde desc, n.tramos desc, n.origen, n.destino`;

const sinFuente = <T extends { fuenteId: number }>({ fuenteId: _fuenteId, ...fila }: T) => fila;

// La usan /api y el MCP.
export async function viajesDe(camara: Camara, id: number) {
  if (camara !== "diputados") return { misiones: [], viajesNacionales: [], fuentesViajes: [] };
  const [{ rows: misiones }, { rows: nacionales }] = await Promise.all([
    pool.query<{ fuenteId: number }>(MISIONES, [id]),
    pool.query<{ fuenteId: number }>(NACIONALES, [id]),
  ]);
  return { misiones: misiones.map(sinFuente), viajesNacionales: nacionales.map(sinFuente), fuentesViajes: await fuentesDe([...misiones, ...nacionales]) };
}
