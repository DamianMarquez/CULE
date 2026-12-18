-- Cule.ar · Resúmenes precalculados para el tablero.
-- Cada visita al tablero pedía sumas sobre la tabla voto (millones de filas) para cada año elegido. Estas vistas guardan esas
-- sumas ya hechas por año; la tabla voto queda para el detalle (una votación, la ficha de un legislador, un bloque).
-- Se recalculan con select refrescar_resumenes(), que corren los scripts de carga al terminar (apps/ingesta/resumenes.py).

-- El año es el calendario en hora argentina, igual que en el BFF: una votación del 31/12 a las 23 h no se corre al año siguiente.

-- Votaciones nominales por cámara y año, con las fuentes de ese año.
create materialized view resumen_votaciones_anio as
select v.camara,
       extract(year from v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::int as anio,
       count(*)::int as votaciones,
       count(distinct v.sesion_id)::int as sesiones,
       count(*) filter (where v.resultado = 'afirmativo')::int as afirmativas,
       count(*) filter (where v.resultado = 'negativo')::int as negativas,
       max(v.fecha_hora) as ultima,
       array_agg(distinct v.fuente_id) as fuente_ids
  from votacion v
 group by 1, 2;

create unique index resumen_votaciones_anio_clave on resumen_votaciones_anio (camara, anio);

-- Cada legislador en cada año: votaciones, ausencias y sesiones a las que faltó entero o en parte, con el último bloque y la
-- provincia por la que figuró. "Ausente" es lo que registra el acta: no votó en esa votación nominal.
create materialized view presentismo_anio as
with por_sesion as (
  select v.camara,
         extract(year from v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::int as anio,
         vo.legislador_id,
         count(*) as votaciones,
         count(*) filter (where vo.voto = 'ausente') as ausencias,
         min(v.fecha_hora) as primera,
         max(v.fecha_hora) as ultima,
         (array_agg(coalesce(vo.bloque, 'Sin bloque informado') order by v.fecha_hora desc))[1] as bloque,
         mode() within group (order by vo.distrito) as distrito
    from voto vo
    join votacion v on v.id = vo.votacion_id
   group by 1, 2, 3, v.sesion_id
)
select camara,
       anio,
       legislador_id,
       sum(votaciones)::int as votaciones,
       sum(ausencias)::int as ausencias,
       count(*)::int as sesiones,
       count(*) filter (where ausencias = votaciones)::int as sesiones_ausente,
       count(*) filter (where ausencias > 0 and ausencias < votaciones)::int as sesiones_parcial,
       (array_agg(bloque order by ultima desc))[1] as ultimo_bloque,
       min(primera) as primera,
       max(ultima) as ultima,
       mode() within group (order by distrito) as distrito
  from por_sesion
 group by 1, 2, 3;

create unique index presentismo_anio_clave on presentismo_anio (camara, anio, legislador_id);
create index presentismo_anio_legislador on presentismo_anio (legislador_id);

-- Cuántos votos de cada opción emitió cada bloque en cada votación (bloque al votar). Base de la cohesión, la coincidencia
-- entre bloques y la postura de cada bloque.
create materialized view conteo_bloque as
select vo.votacion_id,
       v.camara,
       extract(year from v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::int as anio,
       coalesce(vo.bloque, 'Sin bloque informado') as bloque,
       count(*)::int as votos,
       count(*) filter (where vo.voto = 'ausente')::int as ausencias,
       count(*) filter (where vo.voto = 'afirmativo')::int as afirmativos,
       count(*) filter (where vo.voto = 'negativo')::int as negativos,
       count(*) filter (where vo.voto = 'abstencion')::int as abstenciones
  from voto vo
  join votacion v on v.id = vo.votacion_id
 group by 1, 2, 3, 4;

create unique index conteo_bloque_clave on conteo_bloque (votacion_id, bloque);
create index conteo_bloque_anio on conteo_bloque (camara, anio, bloque);

-- Quiénes votaron con cada bloque en cada año y por qué provincia (alguien que cambió de bloque figura en los dos).
create materialized view integrante_bloque_anio as
select v.camara,
       extract(year from v.fecha_hora at time zone 'America/Argentina/Buenos_Aires')::int as anio,
       coalesce(vo.bloque, 'Sin bloque informado') as bloque,
       coalesce(vo.distrito, 'Sin provincia informada') as provincia,
       vo.legislador_id,
       count(*)::int as votos
  from voto vo
  join votacion v on v.id = vo.votacion_id
 group by 1, 2, 3, 4, 5;

create unique index integrante_bloque_anio_clave on integrante_bloque_anio (camara, anio, bloque, provincia, legislador_id);

-- Leyes por año de sanción: cantidad, artículos, leyes sin conteo y números sancionados que no aparecen publicados (huecos en la
-- numeración; el año sale de las leyes vecinas, solo si las dos son del mismo año).
create materialized view resumen_leyes_anio as
with faltantes as (
  select n as numero,
         (select extract(year from l.fecha_sancion)::int from ley l where l.numero < n order by l.numero desc limit 1) as antes,
         (select extract(year from l.fecha_sancion)::int from ley l where l.numero > n order by l.numero limit 1) as despues
    from generate_series((select min(numero) from ley), (select max(numero) from ley)) n
   where not exists (select 1 from ley where numero = n)
),
por_anio as (
  select extract(year from fecha_sancion)::int as anio,
         count(*)::int as leyes,
         coalesce(sum(articulos), 0)::int as articulos,
         count(*) filter (where articulos is null)::int as sin_conteo
    from ley
   group by 1
)
select a.*,
       coalesce((select array_agg(f.numero order by f.numero) from faltantes f where f.antes = f.despues and f.antes = a.anio), '{}') as sin_publicar
  from por_anio a;

create unique index resumen_leyes_anio_clave on resumen_leyes_anio (anio);

-- Las vistas no tienen RLS: solo las lee el BFF (con la conexión de la base), no la API pública de Supabase.
revoke all on resumen_votaciones_anio, presentismo_anio, conteo_bloque, integrante_bloque_anio, resumen_leyes_anio from anon, authenticated;

create function refrescar_resumenes() returns void
language plpgsql as $$
begin
  refresh materialized view resumen_votaciones_anio;
  refresh materialized view presentismo_anio;
  refresh materialized view conteo_bloque;
  refresh materialized view integrante_bloque_anio;
  refresh materialized view resumen_leyes_anio;
  -- Estadísticas al día: sin ellas Postgres puede elegir un mal plan para las consultas que cruzan estas vistas.
  analyze resumen_votaciones_anio, presentismo_anio, conteo_bloque, integrante_bloque_anio, resumen_leyes_anio;
end;
$$;

revoke execute on function refrescar_resumenes() from public, anon, authenticated;
