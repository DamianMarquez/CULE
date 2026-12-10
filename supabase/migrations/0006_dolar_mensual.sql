-- Cule.ar · Cotización del dólar, promedio de cada mes. Base para el indicador anual 'dolar_oficial' (0003)
-- y para mostrar el blue como dato aparte.

create type tipo_dolar as enum (
  'oficial_a3500', -- tipo de cambio mayorista de referencia, Comunicación A 3500 (BCRA). Oficial.
  'blue'           -- mercado paralelo, precio de venta (ArgentinaDatos, no oficial). Solo como referencia.
);

create table dolar_mensual (
  mes date not null check (extract(day from mes) = 1), -- primer día del mes
  tipo tipo_dolar not null,
  promedio numeric(14, 4) not null,  -- $ por USD, promedio de los días hábiles con dato
  dias smallint not null,            -- días hábiles que forman el promedio (el mes en curso queda incompleto)
  fuente_id smallint not null references fuente (id),
  primary key (mes, tipo)
);

alter table dolar_mensual enable row level security;
create policy lectura_publica on dolar_mensual for select using (true);
