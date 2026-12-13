-- Cule.ar · Mandatos de cada legislador según las nóminas oficiales de cada cámara.
--   Diputados: datos abiertos HCDN, dataset "Diputados" (mandatos desde 2007, con los bloques de cada uno).
--   Senado: listado histórico de senadores de www.senado.gob.ar (período legal y real, partido o alianza).
-- Un mandato es un período legal (ej. 2019-2023). Quien asume como suplente a mitad del período tiene el mismo período
-- legal y otra fecha de asunción.

create table mandato (
  id bigint generated always as identity primary key,
  camara camara not null,
  id_oficial text not null,                 -- id en la fuente: 'HCDN1136' en Diputados, '597' en el Senado
  -- Se une por nombre con quien figura en las actas; null si no votó en las votaciones cargadas.
  -- cargar_mandatos.py vuelve a unirlos: correlo después de cargar votaciones nuevas.
  legislador_id bigint references legislador (id) on delete set null,
  nombre text not null,                     -- como lo publica la nómina
  distrito text,
  inicio date not null,                     -- inicio del período legal
  fin date not null,                        -- fin del período legal
  asumio date,                              -- jura o inicio real, si es distinto del legal
  cese date,                                -- dejó la banca antes del fin legal; null si no
  partido text,                             -- Senado: partido o alianza por el que fue elegido
  bloques jsonb not null default '[]',      -- Diputados: [{"nombre", "desde", "hasta"}] dentro del mandato
  observaciones text,
  fuente_id smallint not null references fuente (id),
  unique (camara, id_oficial, inicio)
);

create index mandato_legislador on mandato (legislador_id);

alter table mandato enable row level security;
create policy lectura_publica on mandato for select using (true);
