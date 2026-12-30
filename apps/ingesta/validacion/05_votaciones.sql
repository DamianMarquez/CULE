-- Cada votación nominal y el proyecto que se le encontró leyendo el título del acta. Es un primer intento, sin guardar nada.
-- Diputados: se busca el expediente, o el último dictamen con ese número de Orden del Día en los 2 años anteriores (la
-- numeración vuelve a empezar). Senado: el expediente, o la Orden del Día con su año
-- (en las leyes de 2015 a 2025, según la Biblioteca del Congreso). Las mociones no llevan proyecto.
-- Si el título de Diputados no trae número, se miran los que nombra el PDF del acta (cargar_actas_pdf_diputados.py) y, si
-- tampoco, se usa el proyecto deducido por fecha y tema (deducir_votaciones_diputados.py):
-- NO es un dato oficial, y deducido_coincidencia dice qué parte del título (de 0 a 100) aparece en el proyecto.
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
         ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as exp_diputados
    from tramite.proyecto_diputados p
   cross join lateral regexp_match(upper(p.expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e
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
  select id, expediente, 'Orden del Día y fecha', null
    from (select a.id, o.expediente, o.fecha, max(o.fecha) over (partition by a.id) as ultima
            from acta a
            join orden_diputados o on o.numero = a.od_numero and o.fecha between a.fecha - 730 and a.fecha
           where a.camara = 'diputados') x
   where fecha = ultima
  union
  -- Votaciones de varios proyectos juntos en Diputados: el PDF del acta los nombra al pie.
  select a.id, p.expediente, 'PDF del acta', n.expediente
    from acta a
    join tramite.acta_pdf_diputados f using (acta_id)
   cross join lateral unnest(f.expedientes) as n (expediente)
    join proyecto p on p.exp_diputados = n.expediente
   where a.camara = 'diputados'
  union
  -- Si el PDF solo da números de Orden del Día, el último dictamen con ese número, como con los títulos.
  select id, expediente, 'Orden del Día del PDF', nombre
    from (select a.id, o.expediente, o.fecha, 'O.D. ' || n.numero as nombre,
                 max(o.fecha) over (partition by a.id, n.numero) as ultima
            from acta a
            join tramite.acta_pdf_diputados f on f.acta_id = a.acta_id and f.expedientes = '{}'
           cross join lateral unnest(f.ordenes_del_dia) as n (numero)
            join orden_diputados o on o.numero = n.numero and o.fecha between a.fecha - 730 and a.fecha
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
                  union select a.id, 'PDF', n.nombre, ''
                    from acta a
                    join tramite.acta_pdf_diputados f using (acta_id)
                   cross join lateral unnest(case when f.expedientes = '{}' then array(select 'O.D. ' || unnest(f.ordenes_del_dia))
                                                  else f.expedientes end) as n (nombre)
                   where a.camara = 'diputados') n
            left join (select distinct id, nombre from candidato) c on c.id = n.id and c.nombre = n.nombre
           group by 1, 2) x
   order by id, cantidad desc, sin_proyecto
), encontrado as (
  select id, count(distinct expediente) as cantidad, string_agg(distinct expediente, ', ') as expedientes,
         string_agg(distinct como, ' + ') as como
    from candidato group by 1
), deducido as (
  select a.id, count(*) as cantidad, string_agg(p.expediente, ', ' order by p.expediente) as expedientes,
         round(100 * min(d.coincidencia))::int as coincidencia
    from tramite.votacion_deducida d
    join acta a on a.camara = 'diputados' and a.acta_id = d.acta_id and not a.es_mocion
    join tramite.proyecto_diputados p using (proyecto_id)
   where not exists (select from encontrado e where e.id = a.id)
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
       coalesce(e.cantidad, d.cantidad, 0) as proyectos_encontrados,
       coalesce(e.expedientes, d.expedientes) as expedientes,
       case when d.id is not null then 'deducido por fecha y tema' else e.como end as como_se_unio,
       d.coincidencia as deducido_coincidencia,
       case when a.es_mocion then null
            when e.como = 'Orden del Día y fecha' and a.expediente_diputados is not null
              then 'el título nombra el expediente ' || a.expediente_diputados || ' y la Orden del Día lleva a otro'
            when e.id is not null and f.faltan is not null then 'votación en bloque: falta encontrar ' || f.faltan
            when e.id is not null or d.id is not null then null
            when a.expediente_diputados is not null or a.es is not null or a.od_numero is not null
              then 'trae un número y no se encontró el proyecto'
            else 'el título no trae número: hay que buscarlo en el acta oficial' end as revisar,
       case a.camara when 'diputados' then 'https://votaciones.hcdn.gob.ar/votacion/' || a.acta_id
                     else 'https://www.senado.gob.ar/votaciones/detalleActa/' || a.acta_id end as acta_oficial
  from acta a
  left join encontrado e using (id)
  left join deducido d using (id)
  left join sin_encontrar f using (id)
 order by a.fecha desc, a.camara, a.acta_id desc;
