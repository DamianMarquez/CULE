-- Qué proyectos se votaron en cada acta de Diputados, según la lista "Expedientes" de la página del acta. Es el dato
-- oficial, también cuando el título no dice nada o se votaron varios juntos. La lista está en casi todas las actas hasta
-- 2020 y falta en las más nuevas, que suelen traer el número en el título.
-- Lo carga apps/ingesta/cargar_expedientes_de_actas.py. Vive en el Postgres local.

create table tramite.acta_diputados_expediente (
  acta_id int not null,             -- votacion.acta_id de Diputados
  orden int not null,
  expediente text not null,         -- ej. 705-D-2013: sin ceros adelante, con el año en 4 cifras
  titulo text,                      -- como lo resume la página
  primary key (acta_id, orden)
);
create index acta_diputados_expediente_numero on tramite.acta_diputados_expediente (expediente);
