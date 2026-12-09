-- Cule.ar · Leyes sancionadas por el Congreso y cantidad de artículos de cada una (InfoLEG, Ministerio de Justicia).
-- Solo leyes publicadas en el Boletín Oficial: una ley vetada por completo recibe número pero no se publica.

create table ley (
  numero integer primary key,               -- número de ley (27.702)
  infoleg_id integer not null unique,       -- id de la norma en InfoLEG / argentina.gob.ar/normativa
  fecha_sancion date not null,
  fecha_boletin date,                       -- publicación en el Boletín Oficial
  titulo text not null,
  resumen text,
  -- Artículos del texto original sancionado, sin el último de forma ("Comuníquese al Poder Ejecutivo") ni anexos.
  -- null si el texto no se pudo leer.
  articulos smallint,
  termina_en_comuniquese boolean,           -- se encontró el artículo de forma (si no, se contó la numeración 1, 2, 3...)
  url_texto text not null,                  -- texto original en el sitio oficial, para revisar el conteo
  fuente_id smallint not null references fuente (id)
);

create index ley_fecha_sancion on ley (fecha_sancion);

alter table ley enable row level security;
create policy lectura_publica on ley for select using (true);
