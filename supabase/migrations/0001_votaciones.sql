-- Cule.ar · Esquema inicial: fuentes y votaciones nominales.
-- Leyes y gasto van en migraciones aparte, cuando confirmemos el formato de esas fuentes.

create type camara as enum ('diputados', 'senado');
create type resultado_votacion as enum ('afirmativo', 'negativo');
create type tipo_voto as enum ('afirmativo', 'negativo', 'abstencion', 'ausente', 'presidente', 'sin_votar');

-- De dónde sale cada dato. Toda fila de datos apunta acá, para mostrar la fuente en pantalla.
create table fuente (
  id smallint generated always as identity primary key,
  codigo text not null unique,             -- ej. 'hcdn_votaciones_129_136'
  nombre text not null,                    -- texto que ve el usuario
  organismo text not null,                 -- 'HCDN', 'ArgentinaDatos', ...
  url text not null,
  es_oficial boolean not null,
  descargado_en timestamptz not null default now()
);

create table legislador (
  id bigint generated always as identity primary key,
  camara camara not null,
  nombre text not null,                    -- como lo publica la fuente: 'APELLIDO Nombre'
  nombre_clave text not null,              -- minúsculas, sin tildes ni comas: une fuentes distintas
  unique (camara, nombre_clave)
);

-- Una reunión de la cámara. Por ahora solo las que tienen votaciones nominales;
-- el total de sesiones (para costo por sesión) se completa con el dataset 'sesiones'.
create table sesion (
  id bigint generated always as identity primary key,
  camara camara not null,
  periodo smallint not null,               -- 129 = 2011, 141 = 2023-24, etc.
  reunion smallint not null,
  tipo_periodo text,                       -- Ordinario / Extraordinario / Prórroga
  tipo_sesion text,                        -- Especial / Tablas / Preparatoria
  fecha date not null,
  fuente_id smallint not null references fuente (id),
  unique (camara, periodo, reunion)
);

create table votacion (
  id bigint generated always as identity primary key,
  camara camara not null,
  acta_id integer not null,                -- id del acta en la cámara (misma numeración en HCDN y ArgentinaDatos)
  sesion_id bigint not null references sesion (id),
  numero smallint not null,                -- número de votación dentro de la reunión
  fecha_hora timestamptz not null,
  titulo text not null,
  resultado resultado_votacion,
  tipo_mayoria text,                       -- 'Más de la mitad', 'Dos tercios', ...
  base_mayoria text,                       -- 'Votos Emitidos', 'Miembros del Cuerpo', ...
  presidente text,
  afirmativos smallint not null,
  negativos smallint not null,
  abstenciones smallint not null,
  ausentes smallint not null,
  fuente_id smallint not null references fuente (id),
  unique (camara, acta_id)
);

create index votacion_fecha_idx on votacion (fecha_hora);

create table voto (
  votacion_id bigint not null references votacion (id) on delete cascade,
  legislador_id bigint not null references legislador (id),
  voto tipo_voto not null,
  bloque text,                             -- bloque al momento de votar (ArgentinaDatos no lo trae)
  distrito text,
  primary key (votacion_id, legislador_id)
);

create index voto_legislador_idx on voto (legislador_id);

-- Lectura pública (los datos son públicos); escritura solo con la service role key del script.
alter table fuente enable row level security;
alter table legislador enable row level security;
alter table sesion enable row level security;
alter table votacion enable row level security;
alter table voto enable row level security;

create policy lectura_publica on fuente for select using (true);
create policy lectura_publica on legislador for select using (true);
create policy lectura_publica on sesion for select using (true);
create policy lectura_publica on votacion for select using (true);
create policy lectura_publica on voto for select using (true);
