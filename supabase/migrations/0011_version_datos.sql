-- Cule.ar · Versión de los datos: cuándo fue la última carga.
-- El BFF genera cada respuesta (API, páginas, descargas) una sola vez por versión y la guarda en disco. Mientras la versión no
-- cambie, no le vuelve a pedir esos datos a Supabase: solo lee esta fila, a lo sumo cada pocos minutos.
-- Cada script de carga la marca al terminar: con marcar_datos_nuevos() o con refrescar_resumenes(), que también la marca.

create table version_datos (
  id boolean primary key default true check (id), -- una sola fila
  actualizado_en timestamptz not null default now()
);

insert into version_datos default values;

alter table version_datos enable row level security;
revoke all on version_datos from anon, authenticated;

create function marcar_datos_nuevos() returns void
language sql as $$
  update version_datos set actualizado_en = now();
$$;

create or replace function refrescar_resumenes() returns void
language plpgsql as $$
begin
  refresh materialized view resumen_votaciones_anio;
  refresh materialized view presentismo_anio;
  refresh materialized view conteo_bloque;
  refresh materialized view integrante_bloque_anio;
  refresh materialized view resumen_leyes_anio;
  -- Estadísticas al día: sin ellas Postgres puede elegir un mal plan para las consultas que cruzan estas vistas.
  analyze resumen_votaciones_anio, presentismo_anio, conteo_bloque, integrante_bloque_anio, resumen_leyes_anio;
  perform marcar_datos_nuevos();
end;
$$;

revoke execute on function marcar_datos_nuevos() from public, anon, authenticated;
