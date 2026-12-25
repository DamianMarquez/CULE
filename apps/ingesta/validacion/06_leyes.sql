-- Cada ley y si se le encontró el proyecto. La unión segura es el número de ley: en el dossier de la
-- Biblioteca del Congreso (leyes de marzo de 2015 a febrero de 2025) o en la ficha del Senado. Si no está, se muestran pistas de la misma fecha (con un día de margen, porque hay sesiones que pasan la medianoche):
-- proyectos que Diputados da por sancionados y votaciones de ese día. Las pistas no prueban nada, sirven para buscar.
with ficha as (
  select ley_numero, string_agg(origen || '-' || numero || '/' || anio, ', ' order by anio, numero) as expedientes,
         count(*) as cantidad
    from tramite.expediente_senado where ley_numero is not null and tipo = 'PL' group by 1
), biblioteca as (
  select b.*, numero || '-' || origen || '-' || anio as expediente,
         case camara when 'diputados' then numero || '-' || origen || '-' || anio else expediente_otra_camara end as exp_diputados
    from tramite.ley_biblioteca b
), proyecto as (
  select distinct ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as exp_diputados
    from tramite.proyecto_diputados
   cross join lateral regexp_match(upper(expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e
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
       b.camara as entro_por,
       b.expediente as proyecto_segun_biblioteca,
       b.expediente_otra_camara,
       case when b.exp_diputados is null then null when p.exp_diputados is not null then 'sí' else 'no' end as esta_en_proyectos_de_diputados,
       b.promulgacion,
       b.decreto,
       f.expedientes as proyecto_segun_senado,
       (select string_agg(distinct s.expediente, ', ') from sancionado s
         where s.fecha between l.fecha_sancion - 1 and l.fecha_sancion + 1) as pistas_en_diputados,
       (select count(*) from acta a where a.fecha between l.fecha_sancion and l.fecha_sancion + 1) as votaciones_de_ese_dia,
       concat_ws('; ',
         case when f.ley_numero is null and b.ley_numero is null then 'sin proyecto' end,
         case when f.cantidad > 1 then 'el Senado le pone más de un proyecto' end,
         case when b.exp_diputados is not null and p.exp_diputados is null then 'su expediente de Diputados no está cargado' end,
         case when l.articulos is null then 'sin cantidad de artículos' end,
         case when l.fecha_boletin is null then 'sin fecha de Boletín Oficial' end,
         case when l.fecha_boletin < l.fecha_sancion then 'publicada antes de sancionarse' end) as revisar
  from ley l
  left join ficha f on f.ley_numero = l.numero
  left join biblioteca b on b.ley_numero = l.numero
  left join proyecto p on p.exp_diputados = b.exp_diputados
 order by l.numero desc;
