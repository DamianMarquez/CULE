-- Cada ley y si se le encontró el proyecto. La unión segura es el número de ley: en el dossier de la Biblioteca del Congreso
-- (marzo de 2015 a febrero de 2025), en el buscador de Diputados (2010 a comienzos de 2015) o en la ficha del Senado. Si no
-- está, se muestran pistas de la misma fecha (con un día de margen, porque hay sesiones que pasan la medianoche): proyectos
-- que Diputados da por sancionados y votaciones de ese día. Las pistas no prueban nada, sirven para buscar.
with ficha as (
  select ley_numero, string_agg(origen || '-' || numero || '/' || anio, ', ' order by anio, numero) as expedientes,
         count(*) as cantidad
    from tramite.expediente_senado where ley_numero is not null and tipo = 'PL' group by 1
), proyecto as (
  select ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as exp_diputados,
         ltrim(s[1], '0') || '-' || s[2] || '-' || case when length(s[3]) = 4 then s[3] else '20' || s[3] end as exp_senado
    from tramite.proyecto_diputados
   cross join lateral (
      select regexp_match(upper(expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e,
             regexp_match(upper(expediente_senado), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as s
   ) x
), por_expediente_senado as (
  select exp_senado, min(exp_diputados) as exp_diputados from proyecto where exp_senado is not null group by 1
), biblioteca as (
  -- El expediente en Diputados: el propio si entró por ahí; si entró por el Senado, el que dice la Biblioteca o el
  -- proyecto de Diputados que nombra ese expediente del Senado.
  select b.*, x.expediente,
         case b.camara when 'diputados' then x.expediente
                       else coalesce(b.expediente_otra_camara, p.exp_diputados) end as exp_diputados
    from tramite.ley_biblioteca b
   cross join lateral (select b.numero || '-' || b.origen || '-' || b.anio as expediente) x
    left join por_expediente_senado p on p.exp_senado = x.expediente
), buscador as (
  select ley_numero, string_agg(expediente, ', ' order by id_buscador) as expedientes,
         array_agg(ltrim(e[1], '0') || '-' || e[2] || '-' || e[3] order by id_buscador) as exp_diputados
    from tramite.ley_buscador_diputados
   cross join lateral regexp_match(upper(expediente), '(\d+)-([A-Z]+)-(\d{4})') as e
   group by 1
), sancionado as (
  select distinct r.fecha, p.expediente
    from tramite.resultado_diputados r join tramite.proyecto_diputados p using (proyecto_id)
   where r.resultado ilike '%sancionado%' and r.fecha is not null and p.tipo in ('LEY', 'MENSAJE Y PROYECTO DE LEY')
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
       d.expedientes as proyecto_segun_buscador_de_diputados,
       p.exp_diputados as expediente_en_diputados,
       case when p.exp_diputados is null then null when p.esta then 'sí' else 'no' end as esta_en_proyectos_de_diputados,
       b.promulgacion,
       b.decreto,
       f.expedientes as proyecto_segun_senado,
       (select string_agg(distinct s.expediente, ', ') from sancionado s
         where s.fecha between l.fecha_sancion - 1 and l.fecha_sancion + 1) as pistas_en_diputados,
       (select count(*) from acta a where a.fecha between l.fecha_sancion and l.fecha_sancion + 1) as votaciones_de_ese_dia,
       concat_ws('; ',
         case when f.ley_numero is null and b.ley_numero is null and d.ley_numero is null then 'sin proyecto' end,
         case when f.cantidad > 1 then 'el Senado le pone más de un proyecto' end,
         case when b.exp_diputados <> all (d.exp_diputados) then 'la Biblioteca y Diputados dan proyectos distintos' end,
         case when not p.esta then 'su expediente de Diputados no está cargado' end,
         case when l.articulos is null then 'sin cantidad de artículos' end,
         case when l.fecha_boletin is null then 'sin fecha de Boletín Oficial' end,
         case when l.fecha_boletin < l.fecha_sancion then 'publicada antes de sancionarse' end) as revisar
  from ley l
  left join ficha f on f.ley_numero = l.numero
  left join biblioteca b on b.ley_numero = l.numero
  left join buscador d on d.ley_numero = l.numero
  left join lateral (select coalesce(b.exp_diputados, d.exp_diputados[1]) as exp_diputados) x on true
  left join lateral (select x.exp_diputados, x.exp_diputados in (select exp_diputados from proyecto) as esta) p on true
 order by l.numero desc;
