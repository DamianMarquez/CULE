-- Cule.ar · Viajes de los diputados pagados por la cámara, según los datos abiertos de la HCDN (cargar_viajes.py).
--   mision_oficial: misiones oficiales al exterior (dataset "Misiones Oficiales", desde 2015). Una fila por diputado y
--     viaje: si viajaron tres, el viaje figura tres veces, como en la fuente. Los viajes de funcionarios no se cargan.
--   viaje_nacional: pasajes dentro del país (dataset "Viajes Nacionales", desde 2018), agrupados por persona, mes, tipo,
--     origen y destino. La mayoría son idas y vueltas entre la Ciudad de Buenos Aires y la provincia de cada diputado.
-- Lugares, viáticos y nombres se guardan como texto, tal como los publica cada archivo: el formato cambia de un año a otro.
-- legislador_id se une por nombre con quien figura en las actas; null si no se pudo unir sin dudas.

create table mision_oficial (
  id bigint generated always as identity primary key,
  legislador_id bigint references legislador (id) on delete set null,
  nombre text not null,
  bloque text,
  inicio date not null,
  fin date not null,
  motivo text not null,
  invita text,                              -- institución que invita (no figura en 2015-2017)
  lugar text,
  viaticos_otorgados text,                  -- ej. '3 DIAS - U$S 282'
  viaticos_consumidos text,
  archivo text not null,                    -- archivo de la fuente donde figura
  fuente_id smallint not null references fuente (id)
);

create index mision_oficial_legislador on mision_oficial (legislador_id, inicio);

create table viaje_nacional (
  id bigint generated always as identity primary key,
  legislador_id bigint references legislador (id) on delete set null,
  nombre text not null,
  desde date not null,                      -- el mes del pasaje; en 2018 y 2019, el semestre del archivo
  hasta date not null,
  tipo text,                                -- 'aereo' o 'terrestre' (no figura en 2018-2019)
  origen text,
  destino text,
  tramos integer not null,                  -- pasajes de ida o de vuelta con esos datos
  archivo text not null,
  fuente_id smallint not null references fuente (id)
);

create index viaje_nacional_legislador on viaje_nacional (legislador_id, desde);

alter table mision_oficial enable row level security;
create policy lectura_publica on mision_oficial for select using (true);
alter table viaje_nacional enable row level security;
create policy lectura_publica on viaje_nacional for select using (true);
