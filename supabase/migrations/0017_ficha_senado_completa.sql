-- Datos de la ficha del Senado que faltaban guardar: cuándo caducó, cuándo se sancionó la ley y lo que aclara el Poder
-- Ejecutivo (ahí figura la promulgación tácita: "PROMULGADA DE HECHO").

alter table tramite.expediente_senado
  add column fecha_caducidad date,
  add column ley_fecha_sancion date,
  add column pen_observaciones text;
