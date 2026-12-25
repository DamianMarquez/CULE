-- Cada votación nominal y el proyecto que se le encontró leyendo el título del acta. Es un primer intento, sin guardar nada.
-- Diputados: se busca el expediente, o el último dictamen con ese número de Orden del Día en los 2 años anteriores (la
-- numeración vuelve a empezar). Senado: el expediente, o la Orden del Día con su año
-- (en las leyes de 2015 a 2025, según la Biblioteca del Congreso). Las mociones no llevan proyecto.
with acta as (
  select v.id, v.camara, v.acta_id, (v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::date as fecha, v.titulo, v.resultado,
         ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as expediente_diputados,
         es, od[1]::int as od_numero, od[2]::int as od_anio, ley[1] as nombra_ley,
         v.titulo ~* '^\s*(moci[oó]n|apartamiento|cuesti[oó]n de privilegio|habilitaci[oó]n|pedido de|preferencia|reconsideraci[oó]n|tratamiento sobre tablas|plan de labor)' as es_mocion
    from votacion v
   cross join lateral (
      select regexp_match(upper(v.titulo), '\m(\d{1,5})\s*-\s*([A-Z]{1,4})\s*-\s*(\d{4}|\d{2})\M') as e,
             regexp_match(upper(v.titulo), '\m([A-Z]{1,3})\s*-\s*(\d{1,5})\s*/\s*(\d{4}|\d{2})\M') as es,
             regexp_match(v.titulo, '(?:\mO\.?\s?D\.?|\mOrden(?:es)? del D[ií]a)\s*(?:N[°º.]*\s*)?(\d{1,5})(?:\s*/\s*(\d{4}))?', 'i') as od,
             regexp_match(v.titulo, '\mley(?:\s+nacional)?\s*(?:N[°º.]*\s*)?(\d{1,2}\.?\d{3})\M', 'i') as ley
   ) x
), proyecto as (
  select proyecto_id, p.expediente,
         ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as exp_diputados
    from tramite.proyecto_diputados p
   cross join lateral regexp_match(upper(p.expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e
), orden_diputados as (
  select distinct d.numero, d.fecha, p.expediente
    from tramite.dictamen_diputados d join tramite.proyecto_diputados p using (proyecto_id)
   where d.tipo ilike 'orden del d%' and d.numero is not null and d.fecha is not null
), candidato as (
  select a.id, p.expediente, 'expediente en el título' as como
    from acta a join proyecto p on p.exp_diputados = a.expediente_diputados
   where a.camara = 'diputados'
  union
  select id, expediente, 'Orden del Día y fecha'
    from (select a.id, o.expediente, o.fecha, max(o.fecha) over (partition by a.id) as ultima
            from acta a
            join orden_diputados o on o.numero = a.od_numero and o.fecha between a.fecha - 730 and a.fecha
           where a.camara = 'diputados') x
   where fecha = ultima
  union
  select a.id, s.origen || '-' || s.numero || '/' || s.anio, 'expediente en el título'
    from acta a
    join tramite.expediente_senado s
      on s.origen = a.es[1] and s.numero = a.es[2]::int
     and s.anio = case when length(a.es[3]) = 4 then a.es[3]::int when a.es[3]::int >= 80 then 1900 + a.es[3]::int else 2000 + a.es[3]::int end
   where a.camara = 'senado'
  union
  select a.id, o.origen || '-' || o.numero || '/' || o.anio, 'Orden del Día y año'
    from acta a join tramite.orden_del_dia_senado o on o.od_numero = a.od_numero and o.od_anio = a.od_anio
   where a.camara = 'senado'
  union
  -- Leyes de 2015 a 2025: la Biblioteca del Congreso dice qué Órdenes del Día del Senado tuvo cada una.
  select a.id, case b.camara when 'senado' then b.origen || '-' || b.numero || '/' || b.anio
                             else b.numero || '-' || b.origen || '-' || b.anio end, 'Orden del Día de la ley'
    from acta a
    join tramite.ley_biblioteca_orden_del_dia o on o.camara = 'senado' and o.od_numero = a.od_numero and o.od_anio = a.od_anio
    join tramite.ley_biblioteca b using (ley_numero)
   where a.camara = 'senado'
  union
  select a.id, b.origen || '-' || b.numero || '/' || b.anio, 'expediente de la ley'
    from acta a
    join tramite.ley_biblioteca b
      on b.camara = 'senado' and b.origen = a.es[1] and b.numero = a.es[2]::int
     and b.anio = case when length(a.es[3]) = 4 then a.es[3]::int else 2000 + a.es[3]::int end
   where a.camara = 'senado'
), encontrado as (
  select id, count(distinct expediente) as cantidad, string_agg(distinct expediente, ', ') as expedientes,
         string_agg(distinct como, ' + ') as como
    from candidato group by 1
)
select extract(year from a.fecha)::int as anio,
       a.camara,
       a.acta_id,
       a.fecha,
       a.titulo,
       a.resultado,
       case when a.es_mocion then 'moción'
            when a.expediente_diputados is not null or a.es is not null then 'trae expediente'
            when a.od_numero is not null then 'trae Orden del Día'
            when a.nombra_ley is not null then 'nombra una ley'
            else 'solo título' end as que_trae_el_titulo,
       a.od_numero as orden_del_dia,
       coalesce(e.cantidad, 0) as proyectos_encontrados,
       e.expedientes,
       e.como as como_se_unio,
       case when a.es_mocion then null
            when e.como = 'Orden del Día y fecha' and a.expediente_diputados is not null
              then 'el título nombra el expediente ' || a.expediente_diputados || ' y la Orden del Día lleva a otro'
            when e.id is not null then null
            when a.expediente_diputados is not null or a.es is not null or a.od_numero is not null
              then 'trae un número y no se encontró el proyecto'
            else 'el título no trae número: hay que buscarlo en el acta oficial' end as revisar,
       case a.camara when 'diputados' then 'https://votaciones.hcdn.gob.ar/votacion/' || a.acta_id
                     else 'https://www.senado.gob.ar/votaciones/detalleActa/' || a.acta_id end as acta_oficial
  from acta a
  left join encontrado e using (id)
 order by a.fecha desc, a.camara, a.acta_id desc;
