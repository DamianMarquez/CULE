-- Valores que nombran algo que no está en la tabla que corresponde: expedientes sin proyecto, comisiones que no figuran en
-- la lista, autores que no aparecen entre quienes votaron. "veces" = en cuántas filas aparece ese valor.
-- Una comisión puede faltar porque ya no existe o porque se escribe distinto. Un autor, porque es el Poder Ejecutivo, un
-- senador o un particular, o porque nunca votó en las actas cargadas. "se_parece_a" muestra diputados cuyo nombre es el mismo
-- con más o menos palabras: hay que confirmarlos a mano, porque puede haber homónimos.
with proyecto as (
  select ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as expediente
    from tramite.proyecto_diputados p
   cross join lateral regexp_match(upper(p.expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e
), en_partes as (
  select pr.expediente as original,
         ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as expediente
    from tramite.parte_comision_proyecto pr
   cross join lateral regexp_match(upper(pr.expediente), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e
), en_agenda as (
  select x.original,
         ltrim(e[1], '0') || '-' || e[2] || '-' || case when length(e[3]) = 4 then e[3] else '20' || e[3] end as expediente
    from tramite.reunion_comision r
   cross join lateral unnest(r.expedientes) as x(original)
   cross join lateral regexp_match(upper(x.original), '(\d+)\s*-\s*([A-Z]+)\s*-\s*(\d{4}|\d{2})\M') as e
   where r.camara = 'diputados'
), comision as (
  select trim(regexp_replace(translate(lower(nombre), 'áéíóúüñ', 'aeiouun'), '[^a-z]+', ' ', 'g')) as clave
    from tramite.comision_diputados
), comision_girada as (
  select comision, trim(regexp_replace(translate(lower(comision), 'áéíóúüñ', 'aeiouun'), '[^a-z]+', ' ', 'g')) as clave
    from tramite.giro_diputados
), autor as (
  select autor, trim(regexp_replace(translate(lower(autor), 'áéíóúüñ', 'aeiouun'), '[^a-z]+', ' ', 'g')) as clave
    from tramite.proyecto_diputados
   where tipo in ('LEY', 'MENSAJE Y PROYECTO DE LEY') and autor is not null
), autor_suelto as (
  select autor, clave, count(*) as veces
    from autor where not exists (select 1 from legislador l where l.camara = 'diputados' and l.nombre_clave = autor.clave)
   group by 1, 2
)
select 'Expediente de un parte de comisión, sin proyecto' as que_es, original as valor, count(*) as veces, null as se_parece_a
  from en_partes where not exists (select 1 from proyecto where proyecto.expediente = en_partes.expediente) group by 1, 2
union all
select 'Expediente de la agenda de comisiones, sin proyecto', original, count(*), null
  from en_agenda where not exists (select 1 from proyecto where proyecto.expediente = en_agenda.expediente) group by 1, 2
union all
select 'Comisión de un giro que no está en la lista', comision, count(*), null
  from comision_girada where not exists (select 1 from comision where comision.clave = comision_girada.clave) group by 1, 2
union all
select 'Autor que no figura entre los diputados que votaron', autor, veces,
       (select string_agg(l.nombre, ' | ' order by l.nombre) from legislador l
         where l.camara = 'diputados'
           and l.nombre_clave like '% %' and a.clave like '% %'
           and (string_to_array(a.clave, ' ') @> string_to_array(l.nombre_clave, ' ')
                or string_to_array(a.clave, ' ') <@ string_to_array(l.nombre_clave, ' ')))
  from autor_suelto a
order by 1, 3 desc, 2;
