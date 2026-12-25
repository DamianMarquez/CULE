-- Cule.ar · Historial de las comisiones de Diputados: qué vio y qué dictaminó cada una en cada reunión, desde 2006.
-- Igual que 0011_tramite.sql, vive por ahora solo en el Postgres local, en el esquema tramite.
-- Lo llena apps/ingesta/cargar_comisiones_diputados.py (detalle en docs/recorrido-proyectos.md). Las citaciones del
-- historial de cada comisión van a tramite.reunion_comision, la misma tabla que la agenda.

-- Comisiones vigentes de la Cámara (las que publica el sitio hoy). Las que ya no existen no tienen página.
create table tramite.comision_diputados (
  slug text primary key,            -- el de la dirección: www.hcdn.gob.ar/comisiones/permanentes/cpyhacienda
  nombre text not null,
  tipo text not null check (tipo in ('permanente', 'especial'))
);

-- Parte de una reunión: lo que publica la comisión después de reunirse. En una reunión conjunta cada comisión publica
-- el suyo, así que el mismo encuentro puede aparecer una vez por comisión.
create table tramite.parte_comision (
  comision text not null references tramite.comision_diputados on delete cascade,
  id_fuente text not null,          -- el nombre de la página del parte en el sitio (www.hcdn.gob.ar/_q/{id}.html)
  fecha date not null,
  conjunta boolean not null,
  comisiones text[] not null,       -- las comisiones de la reunión, como las nombra el parte
  varios text,                      -- sección "V - Varios": invitados, quiénes hablaron, otras novedades
  primary key (comision, id_fuente)
);
create index parte_comision_fecha on tramite.parte_comision (fecha);

-- Cada proyecto nombrado en el parte, por sección: iniciación de estudio, continuación de estudio, análisis de
-- competencia mixta o dictamen.
create table tramite.parte_comision_proyecto (
  comision text not null,
  id_fuente text not null,
  seccion text not null check (seccion in ('iniciacion', 'continuacion', 'competencia_mixta', 'dictamen')),
  posicion int not null,
  expediente text not null,         -- ej. 2676-D-2014 (se une con tramite.proyecto_diputados.expediente)
  tramite_parlamentario text,       -- ej. 'TP N° 30'
  titulo text,
  giros text[] not null default '{}',
  firmantes text[] not null default '{}',
  resultado text,                   -- en los dictámenes: 'Aprobado por unanimidad con modificaciones', ...
  primary key (comision, id_fuente, seccion, posicion),
  foreign key (comision, id_fuente) references tramite.parte_comision on delete cascade
);
create index parte_comision_proyecto_expediente on tramite.parte_comision_proyecto (expediente);

-- Tabla "DICTAMEN" del parte: las Órdenes del Día que salieron de esos dictámenes (pueden ser de años después).
create table tramite.parte_comision_dictamen (
  comision text not null,
  id_fuente text not null,
  posicion int not null,
  expediente text not null,
  movimiento text,                  -- ej. 'Orden del Dia 1686/2014'
  movimiento_url text,              -- PDF de la Orden del Día
  texto text,
  fecha date,
  primary key (comision, id_fuente, posicion),
  foreign key (comision, id_fuente) references tramite.parte_comision on delete cascade
);
