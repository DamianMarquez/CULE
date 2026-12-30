-- Un proyecto puede pasar dos veces por la misma comisión del Senado con el mismo orden de giro (por ejemplo, si vuelve a
-- estudio): son dos giros con fechas distintas. La clave pasa a ser la posición en la ficha, para guardar los dos.

alter table tramite.giro_senado add column posicion int;
update tramite.giro_senado g set posicion = n.posicion
  from (select ctid, row_number() over (partition by origen, numero, anio, tipo order by orden, comision) as posicion
          from tramite.giro_senado) n
 where g.ctid = n.ctid;
alter table tramite.giro_senado
  alter column posicion set not null,
  drop constraint giro_senado_pkey,
  add primary key (origen, numero, anio, tipo, posicion);
