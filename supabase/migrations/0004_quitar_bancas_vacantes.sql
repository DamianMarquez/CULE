-- Cule.ar · Quita las bancas vacantes que entraron como si fueran diputados desde ArgentinaDatos
-- (',' y 'Dip, Pendiente de Incorporacion'). La carga ya las filtra (es_banca_vacante en cargar_votaciones_diputados.py).
-- Misma regla sobre nombre_clave: vacío, 'no incorporado' o 'pendiente de incorporacion'.

delete from voto
 where legislador_id in (
   select id from legislador
    where nombre_clave = ''
       or nombre_clave like '%no incorporado%'
       or nombre_clave like '%pendiente de incorporacion%'
 );

delete from legislador
 where nombre_clave = ''
    or nombre_clave like '%no incorporado%'
    or nombre_clave like '%pendiente de incorporacion%';
