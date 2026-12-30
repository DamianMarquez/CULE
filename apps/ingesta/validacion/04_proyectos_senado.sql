-- Listado de los proyectos de ley del Senado (tipo PL), con lo que se pudo relacionar de cada uno.
-- "faltan los datos del trámite" no es un error de la fuente: es que todavía no se cargaron para ese expediente.
with diputados as (
  select proyecto_id, expediente,
         ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as exp_diputados,
         ltrim(s[1], '0') || '-' || s[2] || '-' || case when length(s[3]) = 4 then s[3] else '20' || s[3] end as exp_senado
    from tramite.proyecto_diputados
   cross join lateral (
      select regexp_match(upper(expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e,
             regexp_match(upper(expediente_senado), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as s
   ) x
), senado as (
  select e.*,
         numero || '-' || origen || '-' || anio as exp_senado,
         ltrim(h[1], '0') || '-' || h[2] || '-' || case when length(h[3]) = 4 then h[3] else '20' || h[3] end as exp_diputados
    from tramite.expediente_senado e
   cross join lateral regexp_match(upper(expediente_hcd), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as h
   where tipo = 'PL'
), par as (
  select s.origen, s.numero, s.anio, d.proyecto_id, d.expediente from senado s join diputados d on d.exp_senado = s.exp_senado
  union
  select s.origen, s.numero, s.anio, d.proyecto_id, d.expediente from senado s join diputados d on d.exp_diputados = s.exp_diputados
), pares as (
  select origen, numero, anio, string_agg(expediente, ', ' order by expediente) as expedientes from par group by 1, 2, 3
), giros as (
  select origen, numero, anio, count(*) as cantidad, string_agg(comision, ' | ' order by orden, posicion) as comisiones,
         bool_or(fecha_egreso < fecha_ingreso) as fechas_cruzadas
    from tramite.giro_senado where tipo = 'PL' group by 1, 2, 3
), ordenes as (
  select origen, numero, anio, string_agg(od_numero || '/' || od_anio, ', ' order by od_anio, od_numero) as ordenes_del_dia
    from tramite.orden_del_dia_senado where tipo = 'PL' group by 1, 2, 3
)
select s.anio,
       s.origen || '-' || s.numero || '/' || s.anio as expediente,
       s.fecha_mesa_entradas as ingreso,
       s.extracto as titulo,
       array_to_string(s.autores, ' | ') as autores,
       case when s.ficha_bajada_en is not null then 'sí' else 'no' end as ficha_bajada,
       coalesce(g.cantidad, 0) as giros,
       g.comisiones,
       o.ordenes_del_dia,
       s.expediente_hcd as expediente_diputados_segun_senado,
       p.expedientes as expediente_encontrado_en_diputados,
       s.ley_numero as ley,
       case when s.ley_numero is null then null when l.numero is not null then 'sí' else 'no' end as ley_esta_cargada,
       s.pen_resolucion as poder_ejecutivo,
       s.fecha_archivo as archivado,
       case when s.ficha_bajada_en is null and g.origen is null then 'faltan los datos del trámite'
            else concat_ws('; ',
              case when s.origen = 'S' and coalesce(s.autores, '{}') = '{}' then 'sin autores' end,
              case when g.origen is null then 'sin giro a comisión' end,
              case when g.fechas_cruzadas then 'salió de una comisión antes de entrar' end,
              case when s.expediente_hcd is not null and s.exp_diputados is null then 'expediente de Diputados con formato distinto' end,
              case when s.exp_diputados is not null and p.origen is null then 'su expediente de Diputados no está cargado' end,
              case when s.ley_numero is not null and l.numero is null then 'su ley no está cargada (anterior a 2010, vetada o muy nueva)' end)
       end as revisar
  from senado s
  left join pares p using (origen, numero, anio)
  left join giros g using (origen, numero, anio)
  left join ordenes o using (origen, numero, anio)
  left join ley l on l.numero = s.ley_numero
 order by s.anio desc, s.origen, s.numero desc;
