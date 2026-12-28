-- Proyectos de ley de Diputados por año de presentación: cuántos tienen cada dato.
-- Un número bajo en giros, autor o expediente es un hueco de los datos. En dictamen o resultado puede ser normal: la mayoría
-- de los proyectos nunca avanza. Un año muy distinto a sus vecinos es el que conviene mirar.
select extract(year from p.publicacion_fecha)::int as anio,
       count(*) as proyectos,
       count(*) filter (where p.expediente is null) as sin_expediente,
       count(*) filter (where p.autor is null) as sin_autor,
       count(*) filter (where g.proyecto_id is null) as sin_giro_a_comision,
       count(*) filter (where d.proyecto_id is not null) as con_dictamen,
       count(*) filter (where m.proyecto_id is not null) as con_movimientos,
       count(*) filter (where r.proyecto_id is not null) as con_resultado,
       count(*) filter (where p.expediente_senado is not null) as con_expediente_del_senado
  from tramite.proyecto_diputados p
  left join (select distinct proyecto_id from tramite.giro_diputados) g using (proyecto_id)
  left join (select distinct proyecto_id from tramite.dictamen_diputados) d using (proyecto_id)
  left join (select distinct proyecto_id from tramite.movimiento_diputados) m using (proyecto_id)
  left join (select distinct proyecto_id from tramite.resultado_diputados where resultado is not null) r using (proyecto_id)
 where p.tipo in ('LEY', 'MENSAJE Y PROYECTO DE LEY')
 group by 1
 order by 1;
