-- Qué proyecto se votó en las actas de Diputados cuyo título no trae número (sobre todo de 2010 a 2015), deducido por la
-- fecha de la sesión y el tema. NO es un dato oficial: es una deducción nuestra y así hay que mostrarla siempre.
-- Lo calcula apps/ingesta/deducir_votaciones_diputados.py, que la reemplaza entera. Vive en el Postgres local.
-- Una votación lleva varios proyectos si se trataron juntos, en la misma Orden del Día.

create table tramite.votacion_deducida (
  acta_id int not null,             -- votacion.acta_id de Diputados
  proyecto_id text not null references tramite.proyecto_diputados on delete cascade,
  coincidencia real not null,       -- parte del título que cubre el proyecto, de 0 a 1 (las palabras raras pesan más)
  ventaja real not null,            -- cuánto le saca al siguiente proyecto de ese día, de 0 a 1
  primary key (acta_id, proyecto_id)
);
