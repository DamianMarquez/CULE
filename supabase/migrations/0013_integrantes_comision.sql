-- Cule.ar · Integrantes y autoridades de las comisiones permanentes de Diputados, y cobertura de las cargas del esquema
-- tramite (desde y hasta cuándo hay datos de cada fuente, para mostrarlo en pantalla).
-- Por ahora solo en el Postgres local, como 0011 y 0012. Lo llena apps/ingesta/cargar_integrantes_comisiones.py.
-- Diputados publica solo la composición actual: no hay historial de quién integró cada comisión.

alter table tramite.comision_diputados add column hcdn_id text unique;  -- ej. HCDN00045, el id de datos abiertos

create table tramite.comision_autoridad (
  comision text not null references tramite.comision_diputados on delete cascade,
  cargo text not null,              -- Presidente, Vicepresidente 1, Vicepresidente 2, Secretario
  nombre text not null,             -- como lo publica la fuente
  bloque text,
  distrito text,
  primary key (comision, cargo, nombre)
);

create table tramite.comision_integrante (
  comision text not null references tramite.comision_diputados on delete cascade,
  nombre text not null,
  bloque text,
  distrito text,
  primary key (comision, nombre)
);

-- Cobertura por fuente: la fecha más vieja y la más nueva que hay, y cuándo se cargó por última vez.
create view tramite.cobertura as
select c.fuente, c.nombre, c.url, c.filas, c.actualizado_en, d.desde, d.hasta
  from tramite.carga c
  left join (
    select 'agenda_diputados' as fuente, min(fecha) as desde, max(fecha) as hasta
      from tramite.reunion_comision where camara = 'diputados'
    union all
    select 'agenda_senado', min(fecha), max(fecha) from tramite.reunion_comision where camara = 'senado'
    union all
    select 'diputados_partes_comision', min(fecha), max(fecha) from tramite.parte_comision
    union all
    select 'diputados_proyecto_diputados', min(publicacion_fecha), max(publicacion_fecha)
      from tramite.proyecto_diputados
    union all
    select 'senado_expedientes', min(fecha_mesa_entradas), max(fecha_mesa_entradas) from tramite.expediente_senado
  ) d using (fuente);
