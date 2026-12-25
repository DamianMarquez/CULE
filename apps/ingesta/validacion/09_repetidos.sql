-- Lo que aparece más de una vez y debería ser único: puede ser un error de la fuente o dos registros del mismo proyecto.
select 'Mismo expediente en dos proyectos de Diputados' as que_es, expediente as valor, count(*) as veces,
       string_agg(proyecto_id, ', ' order by proyecto_id) as donde
  from tramite.proyecto_diputados where expediente is not null group by 1, 2 having count(*) > 1
union all
select 'Misma ley en varios expedientes del Senado', ley_numero::text, count(*),
       string_agg(origen || '-' || numero || '/' || anio, ', ' order by anio, numero)
  from tramite.expediente_senado where ley_numero is not null group by 1, 2 having count(*) > 1
order by 1, 3 desc, 2;
