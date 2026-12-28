-- De qué proyecto salió cada ley, según el buscador de proyectos de Diputados (filtro "Con Sanción definitiva"). Cubre las
-- leyes de 2010 a comienzos de 2015, que no están en los dossiers de la Biblioteca del Congreso (0014).
-- Lo carga apps/ingesta/cargar_leyes_buscador.py desde las páginas guardadas a mano. Vive en el Postgres local.
-- Una ley puede tener varios proyectos, si se trataron juntos.

create table tramite.ley_buscador_diputados (
  ley_numero int not null,
  id_buscador int not null,         -- el N de ?proyecto=pap-N
  expediente text not null,         -- expediente en Diputados, ej. 9695-D-2014 o 0023-S-2015
  camara_inicio text not null check (camara_inicio in ('diputados', 'senado')),
  primary key (ley_numero, id_buscador)
);
