-- Lo que nombra el PDF oficial de cada acta de Diputados: cuando se votan varios proyectos juntos, el título no dice cuáles
-- y están en la nota al pie. Lo carga apps/ingesta/cargar_actas_pdf_diputados.py desde PDF guardados a mano.
-- Vive en el Postgres local.

create table tramite.acta_pdf_diputados (
  acta_id int primary key,          -- votacion.acta_id de Diputados
  expedientes text[] not null,      -- ej. {705-D-2013,722-D-2013}; vacío si no nombra ninguno
  ordenes_del_dia int[] not null,
  archivo text not null             -- nombre del PDF, ej. 132OT08_05_R13.pdf
);
