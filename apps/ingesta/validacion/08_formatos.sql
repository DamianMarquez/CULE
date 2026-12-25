-- Cómo está escrito cada identificador: los números figuran como 9 y las letras como A (ej. 5348-D-2026 es 9999-A-9999).
-- Si una columna tiene varias formas, para unirla hay que llevarlas a una sola. Las formas raras y de pocas filas suelen ser errores.
with valor as (
  select 'Proyecto de Diputados: expediente' as columna, expediente as texto from tramite.proyecto_diputados
  union all
  select 'Proyecto de Diputados: expediente del Senado', expediente_senado from tramite.proyecto_diputados
  union all
  select 'Expediente del Senado: expediente de Diputados', expediente_hcd from tramite.expediente_senado
  union all
  select 'Resultado de Diputados: cabecera', cabecera from tramite.resultado_diputados
  union all
  select 'Parte de comisión: expediente', expediente from tramite.parte_comision_proyecto
)
select columna,
       coalesce(regexp_replace(regexp_replace(texto, '[[:alpha:]]+', 'A', 'g'), '\d', '9', 'g'), '(vacío)') as forma,
       count(*) as filas,
       min(texto) as ejemplo
  from valor
 group by 1, 2
 order by 1, 3 desc;
