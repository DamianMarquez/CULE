-- Qué hay cargado: filas de cada tabla y desde y hasta qué fecha hay datos.
-- Una tabla con 0 filas todavía no se cargó: lo que dependa de ella va a figurar sin relación en las otras hojas.
select 'Votaciones Diputados' as datos, 'votacion' as tabla, count(*) as filas,
       min(fecha_hora)::date as desde, max(fecha_hora)::date as hasta
  from votacion where camara = 'diputados'
union all
select 'Votaciones Senado', 'votacion', count(*), min(fecha_hora)::date, max(fecha_hora)::date
  from votacion where camara = 'senado'
union all
select 'Legisladores que votaron', 'legislador', count(*), null, null from legislador
union all
select 'Mandatos', 'mandato', count(*), min(inicio), max(fin) from mandato
union all
select 'Leyes', 'ley', count(*), min(fecha_sancion), max(fecha_sancion) from ley
union all
select 'Leyes con su proyecto (Biblioteca del Congreso)', 'tramite.ley_biblioteca', count(*), min(fecha_entrada), max(fecha_entrada)
  from tramite.ley_biblioteca
union all
select 'Leyes con su proyecto (buscador de Diputados)', 'tramite.ley_buscador_diputados', count(distinct ley_numero), null, null
  from tramite.ley_buscador_diputados
union all
select 'Proyectos de ley en Diputados', 'tramite.proyecto_diputados', count(*), min(publicacion_fecha), max(publicacion_fecha)
  from tramite.proyecto_diputados where tipo in ('LEY', 'MENSAJE Y PROYECTO DE LEY')
union all
select 'Otros proyectos en Diputados', 'tramite.proyecto_diputados', count(*), min(publicacion_fecha), max(publicacion_fecha)
  from tramite.proyecto_diputados where tipo not in ('LEY', 'MENSAJE Y PROYECTO DE LEY')
union all
select 'Giros en Diputados (la fuente no trae fecha)', 'tramite.giro_diputados', count(*), null, null from tramite.giro_diputados
union all
select 'Dictámenes de Diputados', 'tramite.dictamen_diputados', count(*), min(fecha), max(fecha) from tramite.dictamen_diputados
union all
select 'Movimientos en Diputados', 'tramite.movimiento_diputados', count(*), min(fecha), max(fecha) from tramite.movimiento_diputados
union all
select 'Resultados en Diputados', 'tramite.resultado_diputados', count(*), min(fecha), max(fecha) from tramite.resultado_diputados
union all
select 'Proyectos de ley en el Senado (listado)', 'tramite.expediente_senado', count(*), min(fecha_mesa_entradas), max(fecha_mesa_entradas)
  from tramite.expediente_senado where tipo = 'PL'
union all
select 'Proyectos de ley en el Senado (ficha bajada)', 'tramite.expediente_senado', count(*), min(fecha_mesa_entradas), max(fecha_mesa_entradas)
  from tramite.expediente_senado where tipo = 'PL' and ficha_bajada_en is not null
union all
select 'Órdenes del Día del Senado', 'tramite.orden_del_dia_senado', count(*), min(fecha), max(fecha) from tramite.orden_del_dia_senado
union all
select 'Partes de reunión de comisión (Diputados)', 'tramite.parte_comision', count(*), min(fecha), max(fecha) from tramite.parte_comision
union all
select 'Reuniones de comisión anunciadas', 'tramite.reunion_comision', count(*), min(fecha), max(fecha) from tramite.reunion_comision;
