-- Cule.ar · Gasto del Poder Legislativo Nacional (Presupuesto Abierto) e IPC para pasar a pesos constantes.

-- Cómo se agrupa cada servicio de la jurisdicción "Poder Legislativo Nacional" en el tablero:
--   camara: Senado y Diputados.
--   servicio_comun: organismos que trabajan para las dos cámaras (Biblioteca, Imprenta, Ayuda Social, Oficina de Presupuesto).
--   organismo_externo: control y defensorías que dependen del Congreso pero no son el Congreso (AGN, Defensorías, etc.).
create type grupo_gasto as enum ('camara', 'servicio_comun', 'organismo_externo');

create table servicio_presupuestario (
  id smallint primary key,                 -- código de servicio en el presupuesto nacional (312 Senado, 313 Diputados...)
  nombre text not null,
  grupo grupo_gasto not null,
  camara camara                            -- solo para grupo 'camara'
);

-- Un año, un servicio, un inciso. Montos en pesos corrientes (Presupuesto Abierto los publica en millones).
create table gasto (
  anio smallint not null,
  servicio_id smallint not null references servicio_presupuestario (id),
  inciso_id smallint not null,             -- 1 Personal, 2 Bienes de consumo, 3 Servicios no personales, 4 Bienes de uso, 5 Transferencias...
  inciso text not null,
  credito_vigente numeric(18, 2) not null, -- lo autorizado a gastar, con modificaciones
  credito_devengado numeric(18, 2) not null, -- lo efectivamente gastado (obligación reconocida)
  credito_pagado numeric(18, 2) not null,
  fuente_id smallint not null references fuente (id),
  primary key (anio, servicio_id, inciso_id)
);

-- Promedio anual del IPC (INDEC). En el año en curso, promedio de los meses publicados.
create table ipc_anual (
  anio smallint primary key,
  indice numeric(12, 4) not null,
  meses smallint not null,                 -- cuántos meses entran en el promedio (12 = año cerrado)
  fuente_id smallint not null references fuente (id)
);

alter table servicio_presupuestario enable row level security;
alter table gasto enable row level security;
alter table ipc_anual enable row level security;

create policy lectura_publica on servicio_presupuestario for select using (true);
create policy lectura_publica on gasto for select using (true);
create policy lectura_publica on ipc_anual for select using (true);
