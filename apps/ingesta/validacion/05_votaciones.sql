-- Cada votación nominal y los proyectos que se le encontraron. Diputados: los que lista la página oficial del acta. Si no trae
-- lista (casi todas las de 2021 en adelante), se busca en el título el expediente, o el último dictamen con ese número de Orden del Día en los 2 años anteriores (la
-- numeración vuelve a empezar). Senado: el expediente, o la Orden del Día con su año
-- (en las leyes de 2015 a 2025, según la Biblioteca del Congreso). Las mociones no llevan proyecto.
-- Si el expediente del Senado no es un proyecto de ley, lleva su tipo al final (AC acuerdo, PD declaración, PR resolución...).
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
), nombrado as (
  -- Todo lo que nombra el título de una votación del Senado: una votación en bloque nombra varios.
  select a.id, e[1] as origen, e[2]::int as numero,
         case when length(e[3]) = 4 then e[3]::int when e[3]::int >= 80 then 1900 + e[3]::int else 2000 + e[3]::int end as anio,
         e[4] as tipo
    from acta a
   cross join lateral regexp_matches(
      upper(a.titulo), '\m([A-Z]{1,3})\s*-\s*(\d{1,5})\s*/\s*(\d{4}|\d{2})\M(?:\s*-\s*([A-Z]{2})\M)?', 'g') as e
   where a.camara = 'senado'
), orden_nombrada as (
  select a.id, o[1]::int as numero, o[2]::int as anio
    from acta a
   cross join lateral regexp_matches(a.titulo, '\mO\.?\s?D\.?\s*(?:N[°º.]*\s*)?(\d{1,5})\s*/\s*(\d{4})', 'gi') as o
   where a.camara = 'senado'
), proyecto as (
  select proyecto_id, p.expediente,
         ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as exp_diputados,
         ltrim(s[1], '0') || '-' || s[2] || '-' || case when length(s[3]) = 4 then s[3] else '20' || s[3] end as exp_senado,
         titulo, publicacion_fecha
    from tramite.proyecto_diputados p
   cross join lateral regexp_match(upper(p.expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e
   cross join lateral regexp_match(upper(p.expediente_senado), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as s
), renglon as (
  -- La lista oficial de cada acta con sus proyectos. Si ninguno tiene ese número y es del Poder Ejecutivo, puede ser el que
  -- tuvo en el Senado. Con otros orígenes no: el mismo número suele ser de otro expediente en cada cámara.
  select a.id, a.fecha, l.orden, l.expediente as de_la_lista, l.titulo as titulo_lista, p.proyecto_id, p.expediente, p.titulo,
         upper(a.titulo) ~ ('\m0*' || split_part(l.expediente, '-', 1) || '\s*-\s*' || split_part(l.expediente, '-', 2)
                            || '\s*-\s*(20)?' || right(l.expediente, 2) || '\M') as esta_en_el_titulo
    from acta a
    join tramite.acta_diputados_expediente l using (acta_id)
    join proyecto p on p.exp_diputados = l.expediente
   where a.camara = 'diputados'
  union all
  select a.id, a.fecha, l.orden, l.expediente, l.titulo, p.proyecto_id, p.expediente, p.titulo, false
    from acta a
    join tramite.acta_diputados_expediente l using (acta_id)
    join proyecto p on p.exp_senado = l.expediente and p.publicacion_fecha <= a.fecha
   where a.camara = 'diputados' and l.expediente like '%-PE-%' and l.expediente not in (select exp_diputados from proyecto where exp_diputados is not null)
), proyecto_con_senado as (
  -- Los proyectos de ley que pasaron por las dos cámaras: Diputados guarda el expediente que tuvieron en el Senado.
  select distinct s[2] as origen, s[1]::int as numero, case when length(s[3]) = 4 then s[3]::int else 2000 + s[3]::int end as anio
    from tramite.proyecto_diputados p
   cross join lateral regexp_match(upper(p.expediente_senado), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as s
   where p.tipo in ('LEY', 'MENSAJE Y PROYECTO DE LEY')
), orden_diputados as (
  select distinct d.numero, d.fecha, p.expediente
    from tramite.dictamen_diputados d join tramite.proyecto_diputados p using (proyecto_id)
   where d.tipo ilike 'orden del d%' and d.numero is not null and d.fecha is not null
), candidato as (
  select a.id, p.expediente, 'expediente en el título' as como, null as nombre
    from acta a join proyecto p on p.exp_diputados = a.expediente_diputados
   where a.camara = 'diputados'
  union
  select id, expediente, 'lista oficial del acta', de_la_lista from renglon
  union
  select id, expediente, 'Orden del Día y fecha', null
    from (select a.id, o.expediente, o.fecha, max(o.fecha) over (partition by a.id) as ultima
            from acta a
            join orden_diputados o on o.numero = a.od_numero and o.fecha between a.fecha - 730 and a.fecha
           where a.camara = 'diputados') x
   where fecha = ultima
  union
  select n.id, s.origen || '-' || s.numero || '/' || s.anio || case when s.tipo <> 'PL' then '-' || s.tipo else '' end, 'expediente en el título',
         n.origen || '-' || n.numero || '/' || n.anio
    from nombrado n
    join tramite.expediente_senado s
      on s.origen = n.origen and s.numero = n.numero and s.anio = n.anio and s.tipo = coalesce(n.tipo, s.tipo)
  union
  select n.id, o.origen || '-' || o.numero || '/' || o.anio || case when o.tipo <> 'PL' then '-' || o.tipo else '' end, 'Orden del Día y año',
         'O.D. ' || n.numero || '/' || n.anio
    from orden_nombrada n join tramite.orden_del_dia_senado o on o.od_numero = n.numero and o.od_anio = n.anio
  union
  -- Leyes de 2015 a 2025: la Biblioteca del Congreso dice qué Órdenes del Día del Senado tuvo cada una.
  select n.id, case b.camara when 'senado' then b.origen || '-' || b.numero || '/' || b.anio
                             else b.numero || '-' || b.origen || '-' || b.anio end, 'Orden del Día de la ley',
         'O.D. ' || n.numero || '/' || n.anio
    from orden_nombrada n
    join tramite.ley_biblioteca_orden_del_dia o on o.camara = 'senado' and o.od_numero = n.numero and o.od_anio = n.anio
    join tramite.ley_biblioteca b using (ley_numero)
  union
  select n.id, b.origen || '-' || b.numero || '/' || b.anio, 'expediente de la ley', n.origen || '-' || n.numero || '/' || n.anio
    from nombrado n
    join tramite.ley_biblioteca b
      on b.camara = 'senado' and b.origen = n.origen and b.numero = n.numero and b.anio = n.anio
   where coalesce(n.tipo, 'PL') = 'PL'
  union
  select n.id, n.origen || '-' || n.numero || '/' || n.anio, 'expediente del Senado, según Diputados', n.origen || '-' || n.numero || '/' || n.anio
    from nombrado n
    join proyecto_con_senado p on p.origen = n.origen and p.numero = n.numero and p.anio = n.anio
   where coalesce(n.tipo, 'PL') = 'PL'
), sin_encontrar as (
  -- Lo que nombra el título y no llevó a ningún proyecto. El expediente y la Orden del Día suelen ser del mismo proyecto,
  -- así que se mira la lista más larga de las dos y, si son iguales, la que menos deja sin encontrar.
  select distinct on (id) id, cantidad, faltan
    from (select n.id, que, count(*) as cantidad, count(*) filter (where c.id is null) as sin_proyecto,
                 string_agg(n.nombre || n.tipo, ', ' order by n.nombre) filter (where c.id is null) as faltan
            from (select id, 'expediente' as que, origen || '-' || numero || '/' || anio as nombre,
                         coalesce('-' || min(nullif(tipo, 'PL')), '') as tipo
                    from nombrado group by id, origen, numero, anio
                  union select id, 'orden', 'O.D. ' || numero || '/' || anio, '' from orden_nombrada
                  union select a.id, 'lista', l.expediente, ''
                    from acta a join tramite.acta_diputados_expediente l using (acta_id)
                   where a.camara = 'diputados') n
            left join (select distinct id, nombre from candidato) c on c.id = n.id and c.nombre = n.nombre
           group by 1, 2) x
   order by id, cantidad desc, sin_proyecto
), con_lista as (
  -- Las actas con lista oficial, y si el título lleva a algún proyecto pero a ninguno de los de la lista.
  select id, bool_or(en_titulo) and not bool_or(en_lista and en_titulo) as otro_en_el_titulo
    from (select id, bool_or(como = 'lista oficial del acta') as en_lista, bool_or(como <> 'lista oficial del acta') as en_titulo
            from candidato group by id, expediente) x
   group by 1
  having bool_or(en_lista)
), otro_tema as (
  -- Algunas listas oficiales traen mal el número: su título casi no comparte palabras (se comparan las primeras 6 letras)
  -- con el del proyecto que tiene ese número, que además no tuvo movimiento en Diputados ese día ni lo nombra el título.
  -- Si solo difiere el título, lo que suele estar mal en la lista es el título.
  select id, string_agg(de_la_lista || ' es "' || left(titulo, 120) || '" y el acta dice "' || left(titulo_lista, 120) || '"',
                        '; ' order by orden) as cuales
    from renglon r
   cross join lateral (
      select count(*) as total, count(*) filter (where translate(lower(r.titulo), 'áéíóúü', 'aeiouu') ~ ('\m' || palabra)) as en_comun
        from (select distinct left(w, 6) as palabra
                from regexp_split_to_table(translate(lower(r.titulo_lista), 'áéíóúü', 'aeiouu'), '[^a-zñ]+') as w
               where length(w) > 3 and w !~ '^(expediente|proyecto|regimen|nacional|nacion|argentin|modific|sobre|para|declar|articul|incorpor)') x
   ) y
   where total >= 2 and en_comun < 0.2 * total and not esta_en_el_titulo
     and not exists (select from tramite.movimiento_diputados m
                      where m.proyecto_id = r.proyecto_id and m.fecha between r.fecha - 1 and r.fecha + 1)
   group by id
), encontrado as (
  select id, count(distinct expediente) as cantidad, string_agg(distinct expediente, ', ') as expedientes,
         string_agg(distinct como, ' + ') as como
    from candidato
   where como = 'lista oficial del acta' or id not in (select id from con_lista)
   group by 1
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
       f.cantidad as proyectos_que_nombra,
       coalesce(e.cantidad, 0) as proyectos_encontrados,
       e.expedientes,
       e.como as como_se_unio,
       case when a.es_mocion then null
            when o.cuales is not null then 'el número de la lista oficial lleva a un proyecto de otro tema: ' || o.cuales
            when t.otro_en_el_titulo then 'el título lleva a otro proyecto que la lista oficial del acta'
            when e.como = 'Orden del Día y fecha' and a.expediente_diputados is not null
              then 'el título nombra el expediente ' || a.expediente_diputados || ' y la Orden del Día lleva a otro'
            when e.id is not null and f.faltan is not null then 'votación en bloque: falta encontrar ' || f.faltan
            when e.id is not null then null
            when a.camara = 'diputados' and f.faltan is not null then 'el acta nombra proyectos que no están cargados: ' || f.faltan
            when a.expediente_diputados is not null or a.es is not null or a.od_numero is not null
              then 'trae un número y no se encontró el proyecto'
            else 'el título no trae número: hay que buscarlo en el acta oficial' end as revisar,
       case a.camara when 'diputados' then 'https://votaciones.hcdn.gob.ar/votacion/' || a.acta_id
                     else 'https://www.senado.gob.ar/votaciones/detalleActa/' || a.acta_id end as acta_oficial
  from acta a
  left join encontrado e using (id)
  left join sin_encontrar f using (id)
  left join con_lista t using (id)
  left join otro_tema o using (id)
 order by a.fecha desc, a.camara, a.acta_id desc;
