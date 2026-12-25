-- De qué proyecto salió cada ley, según los dossiers "Trámite Parlamentario de Leyes sancionadas" de la Biblioteca del
-- Congreso (períodos 133 a 142: marzo de 2015 a febrero de 2025). Es lo que une la ley con su expediente y con las
-- Órdenes del Día que se votaron. Lo carga apps/ingesta/cargar_leyes_biblioteca.py.
-- Va en el esquema tramite: por ahora vive en el Postgres local.

create table tramite.ley_biblioteca (
  ley_numero int primary key,
  periodo int not null,             -- período legislativo del dossier
  camara text not null check (camara in ('diputados', 'senado')),  -- cámara por la que entró el proyecto
  origen text not null,             -- D, S, PE, JGM
  numero int not null,
  anio int not null,
  expediente_otra_camara text,      -- 'Expediente secundario' (ej. 73-S-2020); los dossiers de 2015 a 2017 no lo traen
  fecha_entrada date,
  promulgacion text,                -- como figura: PROMULGACIÓN, PROMULGACIÓN PARCIAL, PROMULGACION POR CONSTITUCION, ...
  decreto text,
  url text not null                 -- PDF del dossier
);

create table tramite.ley_biblioteca_orden_del_dia (
  ley_numero int not null references tramite.ley_biblioteca on delete cascade,
  camara text not null check (camara in ('diputados', 'senado')),
  od_numero int not null,
  od_anio int not null,
  primary key (ley_numero, camara, od_numero, od_anio)
);
create index ley_biblioteca_orden_del_dia_numero on tramite.ley_biblioteca_orden_del_dia (camara, od_numero, od_anio);
