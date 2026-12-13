// Viajes de un diputado pagados por la cámara (tablas mision_oficial y viaje_nacional, cargar_viajes.py). Solo
// Diputados los publica. Lugares, viáticos y nombres van como los publica cada archivo de la fuente.
import { FUENTE_JSON, type Fuente } from "./comun.js";
import { pool } from "./db.js";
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
         ${FUENTE_JSON} as fuente
    from mision_oficial m
    join fuente f on f.id = m.fuente_id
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
         ${FUENTE_JSON} as fuente
    from viaje_nacional n
    join fuente f on f.id = n.fuente_id
   where n.legislador_id = $1
   order by n.desde desc, n.tramos desc, n.origen, n.destino`;

const sinFuente = <T extends { fuente: Fuente }>({ fuente: _fuente, ...fila }: T) => fila;

// La usan /api y el MCP.
export async function viajesDe(camara: Camara, id: number) {
  if (camara !== "diputados") return { misiones: [], viajesNacionales: [], fuentesViajes: [] };
  const [{ rows: misiones }, { rows: nacionales }] = await Promise.all([
    pool.query<{ fuente: Fuente }>(MISIONES, [id]),
    pool.query<{ fuente: Fuente }>(NACIONALES, [id]),
  ]);
  const fuentesViajes = [...new Map([...misiones, ...nacionales].map(({ fuente }) => [fuente.url, fuente])).values()];
  return { misiones: misiones.map(sinFuente), viajesNacionales: nacionales.map(sinFuente), fuentesViajes };
}
