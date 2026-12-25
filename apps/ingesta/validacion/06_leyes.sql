-- Cada ley y si se le encontró el proyecto. La unión segura es el número de ley en la ficha del Senado.
-- Si no está, se muestran pistas de la misma fecha (con un día de margen, porque hay sesiones que pasan la medianoche):
-- proyectos que Diputados da por sancionados y votaciones de ese día. Las pistas no prueban nada, sirven para buscar.
with ficha as (
  select ley_numero, string_agg(origen || '-' || numero || '/' || anio, ', ' order by anio, numero) as expedientes
    from tramite.expediente_senado where ley_numero is not null group by 1
), sancionado as (
  select distinct r.fecha, p.expediente
    from tramite.resultado_diputados r join tramite.proyecto_diputados p using (proyecto_id)
   where r.resultado ilike '%sancionado%' and r.fecha is not null and p.tipo = 'LEY'
), acta as (
  select (fecha_hora at time zone 'America/Argentina/Buenos_Aires')::date as fecha from votacion
)
select extract(year from l.fecha_sancion)::int as anio,
       l.numero as ley,
       l.fecha_sancion as sancion,
       l.titulo,
       l.resumen,
       l.articulos,
       f.expedientes as proyecto_segun_ficha_del_senado,
       (select string_agg(distinct s.expediente, ', ') from sancionado s
         where s.fecha between l.fecha_sancion - 1 and l.fecha_sancion + 1) as pistas_en_diputados,
       (select count(*) from acta a where a.fecha between l.fecha_sancion and l.fecha_sancion + 1) as votaciones_de_ese_dia,
       concat_ws('; ',
         case when f.ley_numero is null then 'sin proyecto' end,
         case when l.articulos is null then 'sin cantidad de artículos' end,
         case when l.fecha_boletin is null then 'sin fecha de Boletín Oficial' end,
         case when l.fecha_boletin < l.fecha_sancion then 'publicada antes de sancionarse' end) as revisar
  from ley l
  left join ficha f on f.ley_numero = l.numero
 order by l.numero desc;
