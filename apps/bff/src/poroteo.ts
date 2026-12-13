// Poroteo: la composición actual de cada cámara para que cada usuario marque cómo cree que votaría cada legislador.
// CULE solo da la lista de bancas y las reglas de mayoría; las posturas las pone el usuario y no se guardan acá.
import { Router } from "express";
import { FUENTE_JSON, type Fuente } from "./comun.js";
import { pool } from "./db.js";
import { leerCamara, type Camara } from "./votaciones.js";

// Bancas de cada cámara (Constitución Nacional y ley 22.847: 257 diputados; 3 senadores por provincia y CABA: 72).
const BANCAS: Record<Camara, number> = { diputados: 257, senado: 72 };

const HOY_ARGENTINA = `(now() at time zone 'America/Argentina/Buenos_Aires')::date`;

// Mandatos vigentes hoy según la nómina oficial. Bloque: en Diputados, el último de la nómina; en el Senado (la nómina
// trae el partido por el que fue elegido), el del acta más reciente en que votó y, si no votó nunca, el partido.
const VIGENTES = `
  select m.id_oficial as id,
         coalesce(l.nombre, m.nombre) as nombre,
         m.distrito,
         coalesce(
           case when m.camara = 'diputados'
                then (select b->>'nombre' from jsonb_array_elements(m.bloques) b order by b->>'desde' desc limit 1)
                else (select vo.bloque from voto vo join votacion v on v.id = vo.votacion_id
                       where vo.legislador_id = m.legislador_id order by v.fecha_hora desc limit 1)
           end,
           m.partido,
           'Sin bloque informado') as bloque,
         m.legislador_id::int as "legisladorId",
         ${FUENTE_JSON} as fuente
    from mandato m
    left join legislador l on l.id = m.legislador_id
    join fuente f on f.id = m.fuente_id
   where m.camara = $1
     and coalesce(m.asumio, m.inicio) <= ${HOY_ARGENTINA}
     and coalesce(m.cese, m.fin) >= ${HOY_ARGENTINA}
   order by bloque, nombre`;

// Sin nómina cargada: quienes figuran en la última votación de la cámara, con el bloque de esa acta.
const ULTIMA_VOTACION = `
  with ultima as (select id, fecha_hora, fuente_id from votacion where camara = $1 order by fecha_hora desc, numero desc limit 1)
  select 'L' || vo.legislador_id as id,
         l.nombre,
         vo.distrito,
         coalesce(vo.bloque, 'Sin bloque informado') as bloque,
         vo.legislador_id::int as "legisladorId",
         ${FUENTE_JSON} as fuente,
         u.fecha_hora::text as "fechaUltima"
    from ultima u
    join voto vo on vo.votacion_id = u.id
    join legislador l on l.id = vo.legislador_id
    join fuente f on f.id = u.fuente_id
   order by bloque, l.nombre`;

interface Miembro {
  id: string;
  nombre: string;
  distrito: string | null;
  bloque: string;
  legisladorId: number | null;
  fuente: Fuente;
}

export async function composicion(camara: Camara) {
  const { rows: vigentes } = await pool.query<Miembro>(VIGENTES, [camara]);
  const deLaNomina = vigentes.length > 0;
  const filas = deLaNomina ? vigentes : (await pool.query<Miembro & { fechaUltima: string }>(ULTIMA_VOTACION, [camara])).rows;
  return {
    camara,
    bancas: BANCAS[camara],
    origen: deLaNomina ? ("nomina" as const) : ("ultima_votacion" as const),
    miembros: filas.map(({ fuente: _fuente, ...miembro }) => miembro),
    fuentes: [...new Map(filas.map(({ fuente }) => [fuente.url, fuente])).values()],
  };
}

export const poroteoRouter = Router();

poroteoRouter.get("/", async (req, res) => {
  const camara = leerCamara(req.query.camara);
  if (!camara) {
    res.status(400).json({ error: "Parámetros inválidos. Uso: ?camara=diputados|senado" });
    return;
  }
  res.json(await composicion(camara));
});
