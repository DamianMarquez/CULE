-- Listado de los proyectos de ley de Diputados, uno por fila, con lo que se pudo relacionar de cada uno.
-- La columna "revisar" dice qué falta o qué no cierra; vacía = nada raro. No tener dictamen ni resultado no se marca, porque
-- la mayoría de los proyectos nunca avanza. "ley" sale del buscador de Diputados, de
-- la Biblioteca del Congreso (los vetos totales no se cuentan) o del Senado.
with proyecto as (
  select p.*,
         ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as exp_diputados,
         ltrim(s[1], '0') || '-' || s[2] || '-' || case when length(s[3]) = 4 then s[3] else '20' || s[3] end as exp_senado,
         trim(regexp_replace(translate(lower(p.autor), 'áéíóúüñ', 'aeiouun'), '[^a-z]+', ' ', 'g')) as autor_clave
    from tramite.proyecto_diputados p
   cross join lateral (
      select regexp_match(upper(p.expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e,
             regexp_match(upper(p.expediente_senado), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as s
   ) x
   where p.tipo in ('LEY', 'MENSAJE Y PROYECTO DE LEY')
), senado as (
  select origen, numero, anio, tipo, ley_numero,
         numero || '-' || origen || '-' || anio as exp_senado,
         ltrim(h[1], '0') || '-' || h[2] || '-' || case when length(h[3]) = 4 then h[3] else '20' || h[3] end as exp_diputados
    from tramite.expediente_senado
   cross join lateral regexp_match(upper(expediente_hcd), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as h
   where tipo = 'PL'
), par as (  -- cada cámara anota el expediente de la otra: alcanza con que lo diga una
  select p.proyecto_id, s.origen, s.numero, s.anio, s.ley_numero
    from proyecto p join senado s on s.exp_senado = p.exp_senado
  union
  select p.proyecto_id, s.origen, s.numero, s.anio, s.ley_numero
    from proyecto p join senado s on s.exp_diputados = p.exp_diputados
), pares as (
  select proyecto_id,
         string_agg(origen || '-' || numero || '/' || anio, ', ' order by anio, numero) as expedientes
    from par group by 1
), con_ley as (
  select ltrim(e[1], '0') || '-' || e[2] || '-' || e[3] as exp_diputados, null as exp_senado, ley_numero
    from tramite.ley_buscador_diputados
   cross join lateral regexp_match(upper(expediente), '(\d+)-([A-Z]+)-(\d{4})') as e
   -- El buscador también da número a los vetos totales: desde 2010 vale solo si la ley existe.
   where ley_numero in (select numero from ley) or ley_numero < (select min(numero) from ley)
  union all
  select case camara when 'diputados' then numero || '-' || origen || '-' || anio else expediente_otra_camara end,
         case camara when 'senado' then numero || '-' || origen || '-' || anio end, ley_numero
    from tramite.ley_biblioteca
   where coalesce(promulgacion, '') not in ('VETO TOTAL', 'OBSERVACION TOTAL')
), leyes as (
  select proyecto_id, string_agg(distinct ley, ', ') as ley
    from (select p.proyecto_id, c.ley_numero::text as ley from proyecto p join con_ley c on c.exp_diputados = p.exp_diputados
          union select p.proyecto_id, c.ley_numero::text from proyecto p join con_ley c on c.exp_senado = p.exp_senado
          union select proyecto_id, ley_numero::text from par where ley_numero is not null) x
   group by 1
), giros as (
  select proyecto_id, count(*) as cantidad, string_agg(comision, ' | ' order by orden) as comisiones
    from tramite.giro_diputados group by 1
), dictamenes as (
  select proyecto_id, count(*) as cantidad, max(fecha) as ultimo, bool_or(fecha is null) as sin_fecha,
         string_agg(distinct numero::text, ', ') filter (where tipo ilike 'orden del d%') as ordenes_del_dia
    from tramite.dictamen_diputados group by 1
), resultados as (
  select proyecto_id, string_agg(distinct resultado, ' | ') as resultado, max(fecha) as ultimo, bool_or(fecha is null) as sin_fecha
    from tramite.resultado_diputados
   where resultado is not null  -- la fuente trae filas con el dictamen y el resultado vacío
   group by 1
), movimientos as (
  select proyecto_id, count(*) as cantidad from tramite.movimiento_diputados group by 1
), comisiones as (
  select expediente, count(*) as veces from (
    select ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as expediente
      from tramite.parte_comision_proyecto
     cross join lateral regexp_match(upper(expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e
  ) x group by 1
)
select extract(year from p.publicacion_fecha)::int as anio,
       p.proyecto_id,
       p.expediente,
       p.publicacion_fecha as presentado,
       p.titulo,
       p.camara_origen,
       p.autor,
       case when p.autor is null then null when l.nombre_clave is not null then 'sí' else 'no' end as autor_es_diputado_que_voto,
       coalesce(g.cantidad, 0) as giros,
       g.comisiones,
       coalesce(c.veces, 0) as veces_en_partes_de_comision,
       coalesce(d.cantidad, 0) as dictamenes,
       d.ordenes_del_dia,
       d.ultimo as ultimo_dictamen,
       coalesce(m.cantidad, 0) as movimientos,
       r.resultado,
       r.ultimo as fecha_resultado,
       p.expediente_senado as expediente_senado_segun_diputados,
       s.expedientes as expediente_encontrado_en_senado,
       y.ley,
       concat_ws('; ',
         case when p.expediente is null then 'sin expediente'
              when p.exp_diputados is null then 'expediente con formato distinto' end,
         case when p.autor is null then 'sin autor' end,
         case when p.publicacion_fecha is null then 'sin fecha' end,
         case when g.proyecto_id is null then 'sin giro a comisión' end,
         case when d.ultimo < p.publicacion_fecha then 'dictamen anterior a la presentación' end,
         case when d.sin_fecha then 'dictamen sin fecha' end,
         case when r.ultimo < p.publicacion_fecha then 'resultado anterior a la presentación' end,
         case when r.sin_fecha then 'resultado sin fecha' end,
         case when r.resultado is not null and d.proyecto_id is null then 'tiene resultado y no tiene dictamen' end,
         case when p.expediente_senado is not null and s.proyecto_id is null then 'su expediente del Senado no está cargado' end,
         case when r.resultado ilike '%sancionado%' and y.ley is null then 'sancionado, sin ley' end
       ) as revisar
  from proyecto p
  left join pares s using (proyecto_id)
  left join leyes y using (proyecto_id)
  left join giros g using (proyecto_id)
  left join dictamenes d using (proyecto_id)
  left join resultados r using (proyecto_id)
  left join movimientos m using (proyecto_id)
  left join comisiones c on c.expediente = p.exp_diputados
  left join legislador l on l.camara = 'diputados' and l.nombre_clave = p.autor_clave
 order by p.publicacion_fecha desc nulls last, p.proyecto_id;
