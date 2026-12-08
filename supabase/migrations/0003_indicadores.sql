-- Cule.ar · Indicadores anuales para leer el gasto de otras formas: pesos de hoy (IPC), dólares, % del gasto del Estado y % del PBI.
-- Reemplaza a ipc_anual (0002): el IPC pasa a ser un indicador más.

create type indicador_economico as enum (
  'ipc',                           -- IPC nivel general nacional, promedio del año (INDEC)
  'dolar_oficial',                 -- tipo de cambio mayorista Com. A 3500, promedio del año en $ por USD (BCRA)
  'pbi_nominal',                   -- PBI a precios corrientes, en pesos
  'gasto_administracion_nacional'  -- gasto devengado total de la Administración Nacional, en pesos (Presupuesto Abierto)
);

create table indicador_anual (
  anio smallint not null,
  indicador indicador_economico not null,
  valor numeric(24, 4) not null,
  periodos smallint,               -- meses o días que forman el promedio (IPC, dólar); null si es un total anual
  fuente_id smallint not null references fuente (id),
  primary key (anio, indicador)
);

insert into indicador_anual (anio, indicador, valor, periodos, fuente_id)
select anio, 'ipc', indice, meses, fuente_id from ipc_anual;

drop table ipc_anual;

alter table indicador_anual enable row level security;
create policy lectura_publica on indicador_anual for select using (true);
