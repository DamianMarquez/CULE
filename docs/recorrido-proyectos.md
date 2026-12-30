# Recorrido de los proyectos y agenda de comisiones

Cuatro cargas que llenan el esquema `tramite` del Postgres local con el camino de cada proyecto (presentación, giros a
comisión, dictamen, recinto, sanción, Poder Ejecutivo), con lo que se trata en comisión cada semana y con lo que
vio cada comisión de Diputados en cada reunión desde 2006. Por ahora todo
queda en el Postgres local: qué se sube a Supabase se decide después.

| Script | Qué carga | Fuente | Tarda |
| --- | --- | --- | --- |
| `cargar_tramite_diputados.py` | Proyectos desde 2008, giros, dictámenes, movimientos, resultados y períodos | Datos abiertos HCDN (CSV) | Un par de minutos |
| `cargar_tramite_senado.py` | Expedientes del Senado y la ficha de cada proyecto de ley (giros con fechas, Órdenes del Día, sanción, ley, promulgación) | Sitio del Senado (páginas) | Minutos por año la primera vez (una página por proyecto, con pausa) |
| `cargar_tramite_senado_prosecretaria.py` | Expedientes del Senado desde 2025, con giros, Órdenes del Día y número de ley | GitHub de la Prosecretaría Parlamentaria del Senado (JSON) | Segundos |
| `cargar_ordenes_senado.py` | Qué proyectos trató cada Orden del Día votada en el Senado | Sitio del Senado (páginas) | Unas 3 horas la primera vez (una página por Orden del Día, con pausa) |
| `cargar_leyes_biblioteca.py` | De qué proyecto salió cada ley, de marzo de 2015 a febrero de 2025 | Dossiers de la Biblioteca del Congreso (PDF) | Un par de minutos |
| `cargar_leyes_buscador.py` | De qué proyecto salió cada ley, de 2010 a comienzos de 2015 | Buscador de Diputados (páginas guardadas a mano) | Segundos |
| `cargar_actas_pdf_diputados.py` | Qué proyectos se votaron juntos en cada acta de Diputados que no los nombra en el título | PDF de las actas (guardados a mano) | Segundos |
| `deducir_votaciones_diputados.py` | Qué proyecto se votó cuando el acta de Diputados solo dice el tema. Es una deducción nuestra, no un dato oficial | No baja nada: cruza la fecha de la sesión y el tema | Segundos |
| `cargar_agenda_comisiones.py` | Reuniones de comisión anunciadas y sesiones citadas, con temario | Agendas de Diputados y del Senado | Segundos |
| `cargar_comisiones_diputados.py` | Partes de reunión de cada comisión de Diputados desde 2006 (qué proyectos vio y dictaminó, invitados, Órdenes del Día) y sus citaciones | Páginas de cada comisión en hcdn.gob.ar | Horas la primera vez (decenas de miles de páginas, retomable); después, minutos |

Las tablas están en [`supabase/migrations/0011_tramite.sql`](../supabase/migrations/0011_tramite.sql),
[`0012_partes_comision.sql`](../supabase/migrations/0012_partes_comision.sql) y
[`0014_leyes_biblioteca.sql`](../supabase/migrations/0014_leyes_biblioteca.sql), con un comentario por columna. Cada carga anota en `tramite.carga` de dónde bajó los datos y cuándo.

## Antes de empezar

1. El Postgres local andando ([copia-local.md](copia-local.md)): `docker compose up -d` desde la raíz del repo.
2. Si la base local ya existía antes de estas migraciones, sumale el esquema `tramite` (no borra nada; la 0012 y la
   0014 a la 0019 van después de la 0011):

   ```bash
   docker compose exec postgres psql -d cule -f /migraciones/0011_tramite.sql
   docker compose exec postgres psql -d cule -f /migraciones/0012_partes_comision.sql
   docker compose exec postgres psql -d cule -f /migraciones/0014_leyes_biblioteca.sql
   docker compose exec postgres psql -d cule -f /migraciones/0015_leyes_buscador_diputados.sql
   docker compose exec postgres psql -d cule -f /migraciones/0016_giros_senado_repetidos.sql
   docker compose exec postgres psql -d cule -f /migraciones/0017_ficha_senado_completa.sql
   docker compose exec postgres psql -d cule -f /migraciones/0018_votaciones_deducidas.sql
   docker compose exec postgres psql -d cule -f /migraciones/0019_actas_pdf_diputados.sql
   ```

3. Las dependencias de Python de siempre: `pip install -r apps/ingesta/requirements.txt`.

Los scripts van a `TRAMITE_DATABASE_URL`, que por defecto es el Postgres local
(`postgresql://cule:cule@localhost:5432/cule`). **No usan `DATABASE_URL`**, así que aunque la tengas apuntando a
Supabase no lo tocan. Los sitios `.gob.ar` bloquean pedidos desde la nube: corrélos desde tu Mac.

La copia de Supabase (`scripts/actualizar_copia_local.sh`) reemplaza solo el esquema `public`: lo de `tramite` queda.

## Diputados

```bash
python apps/ingesta/cargar_tramite_diputados.py
```

Baja los CSV de cada dataset (el nombre del archivo cambia con cada versión, así que lo toma del catálogo) y reemplaza
las tablas de Diputados en una sola transacción. Avisa cuántas filas descartó: vacías, repetidas exactas, o de
proyectos anteriores a 2008 (la fuente trae giros de proyectos viejos sin el proyecto).

Lo que hay que saber de la fuente:

- Los giros no tienen fecha: no se puede medir cuánto estuvo cada proyecto en cada comisión.
- El resultado parece incompleto desde 2023: cruzarlo con las votaciones y las leyes antes de mostrarlo.
- Un proyecto que nace en el Senado aparece solo si llegó a Diputados.

## Senado

```bash
python apps/ingesta/cargar_tramite_senado.py --anios 2024      # un año solo (para ir año por año)
python apps/ingesta/cargar_tramite_senado.py --desde 2024      # listado y fichas de 2024 a hoy
python apps/ingesta/cargar_tramite_senado.py --max-fichas 300  # para ir de a partes
python apps/ingesta/cargar_tramite_senado.py --votados --pausa 30 --reintentos 0   # solo lo que falta de las votaciones
python apps/ingesta/cargar_tramite_senado.py --estado          # qué hay y qué falta por año, sin bajar nada
```

Mientras corre muestra cada mes del listado (y cada página cuando un mes tiene más de 100 expedientes) y cada ficha
con su número, cuántas van, cuántas faltan y el tiempo estimado. Para guardarlo además en un archivo:
`python apps/ingesta/cargar_tramite_senado.py --anios 2024 | tee senado-2024.log`.

`--estado` muestra una tabla por año: meses del listado ya bajados, expedientes guardados, cuántos son proyectos de ley,
cuántas fichas hay y cuántas faltan.

Dos pasos:

1. **Listado** por fecha de Mesa de Entradas, mes por mes, de a 100 por página. Trae todos los tipos de expediente.
   Los meses cerrados quedan en `apps/ingesta/.cache/senado_tramite/` y no se vuelven a pedir.
2. **Ficha** de cada expediente, por defecto solo los proyectos de ley (`--tipos PL`; se pueden sumar `PD`, `PC`,
   `PR`...). Se guardan de a una.

**El corte del Senado:** el sitio bloquea un rato a quien le hace muchos pedidos seguidos (a veces con una página que
dice "No pudimos procesar su solicitud", a veces cortando la conexión). El script pide de a uno con pausa (`--pausa`,
2 segundos por defecto); si igual lo cortan, espera una hora (`--espera-corte`) y reintenta como un cliente nuevo
(sin las cookies que dejó el sitio ni las conexiones viejas), **sin límite**, así que
se puede dejar corriendo solo hasta que termine. Cada corte queda anotado con la hora y, cuando vuelve a responder,
cuántos minutos pasaron. Con `--reintentos 4` se detiene después de 4 cortes seguidos. Si lo frenás, sigue desde
donde quedó (en el listado, desde la página siguiente a la última que bajó; en las fichas, con las que faltan). Para la carga
histórica conviene ir por tandas (`--anios 2020`, `--max-fichas 300`).

**Para tenerlo al día** alcanza con correrlo seguido con `--desde` dos o tres años atrás: los listados viejos salen de
la caché y solo se vuelven a pedir las fichas de proyectos vivos (sin ley ni archivo, de los últimos 3 años) que no se
miraron en los últimos 7 días (`--dias-refresco`).

### Desde 2025, sin pedirle nada al sitio

```bash
python apps/ingesta/cargar_tramite_senado_prosecretaria.py
```

La Prosecretaría Parlamentaria del Senado publica en
[GitHub](https://github.com/Prosecretaria-Parlamentaria-HSN/hsn-sistema-legislativo) los expedientes desde 2025, con giros,
Órdenes del Día y número de ley, y los actualiza dos veces por día. Va a las mismas tablas y no pisa las fichas oficiales
ya bajadas. No declara licencia: antes de publicar esos datos en el sitio, confirmarlo con ellos.

## De qué proyecto salió cada ley (2015 a febrero de 2025)

```bash
python apps/ingesta/cargar_leyes_biblioteca.py
```

Lee los [dossiers de la Biblioteca del Congreso](https://bcn.gob.ar/la-biblioteca/publicaciones/dossiers), un PDF por
período legislativo (133 a 142), y guarda el expediente de cada ley en las dos cámaras, sus Órdenes del Día y cómo se
promulgó. Si una ficha no cierra (el número de ley del título no es el del final), no la carga y la muestra para revisar.

### Leyes de 2010 a comienzos de 2015

El sitio de Diputados no acepta programas, así que las páginas de su buscador se guardan a mano y el script solo las lee.
Con `--abrir` te abre en el navegador, de a una, las que faltan; vos las guardás con Cmd+S en `docs/sites/leyes`.

```bash
python apps/ingesta/cargar_leyes_buscador.py --abrir   # guardar las páginas
python apps/ingesta/cargar_leyes_buscador.py           # cargarlas
```

Es una carga de una sola vez: las leyes de 2015 a febrero de 2025 salen de la Biblioteca del Congreso, y las nuevas, de
la Prosecretaría Parlamentaria del Senado.

## Agenda de comisiones (pre sesiones)

```bash
python apps/ingesta/cargar_agenda_comisiones.py
```

Las páginas de agenda solo muestran lo que viene, así que hay que correrlo **todos los días** para armar el histórico.
Cada reunión queda una vez (por su id en el sitio de la cámara); si después la suspenden o cambian el temario, se
actualiza y `visto_ultimo` dice cuándo se vio por última vez. De cada temario se sacan los expedientes y las Órdenes
del Día que nombra (`expedientes`, `ordenes_del_dia`), para unirlos con los proyectos.

- **Diputados:** reuniones de comisión (sola o conjunta), Labor Parlamentaria y sesiones citadas con su temario y el
  PDF de la citación. Formato verificado el 22/12/2026.
- **Senado:** el formato se vio sin reuniones anunciadas. Si cuando haya reuniones no lo reconoce, el script lo dice
  (y guarda igual lo de Diputados): avisame y lo ajusto.

## Historial de las comisiones de Diputados

```bash
python apps/ingesta/cargar_comisiones_diputados.py
python apps/ingesta/cargar_comisiones_diputados.py --comisiones cpyhacienda --desde 2020   # para probar con una
```

Recorre las comisiones vigentes (permanentes y especiales; las que ya no existen no tienen página) y de cada una baja:

- **Partes de reunión, desde 2006** (`tramite.parte_comision`): fecha, si fue conjunta y con quiénes, y "Varios"
  (invitados, quiénes hablaron). Cada proyecto nombrado va a `parte_comision_proyecto` con su sección (iniciación de
  estudio, continuación, competencia mixta o dictamen), giros, firmantes y, en los dictámenes, el resultado
  ("Aprobado con modificaciones Dictamen de Mayoría..."). La tabla DICTAMEN del parte (Órdenes del Día que salieron,
  con el PDF) va a `parte_comision_dictamen`. En una reunión conjunta cada comisión publica su propio parte, así que
  el mismo encuentro aparece una vez por comisión.
- **Citaciones** (`tramite.reunion_comision`, la misma tabla que la agenda y con el mismo id, así que no se
  duplican): el sitio guarda las de los últimos años (Presupuesto llega a febrero de 2023).

La primera vez son muchas páginas (Presupuesto tiene unos 70 partes por año): va de a una con pausa y guarda en
`.cache/comisiones_diputados` las de años cerrados. Si se corta, volvé a correrlo y sigue desde donde quedó; cada año
de cada comisión queda guardado apenas termina. Las corridas siguientes solo bajan el año en curso (y el anterior
hasta marzo). Si una página no tiene el formato esperado, sigue con el resto y al final lista cuáles fallaron.

## Consultas útiles

Proyectos de ley de Diputados por año, cuántos tuvieron dictamen:

```sql
select extract(year from p.publicacion_fecha)::int as anio,
       count(*) as presentados,
       count(*) filter (where exists (select 1 from tramite.dictamen_diputados d
                                       where d.proyecto_id = p.proyecto_id and d.tipo = 'Orden del Día')) as con_dictamen
  from tramite.proyecto_diputados p
 where p.tipo = 'LEY' and p.camara_origen = 'Diputados'
 group by 1 order by 1;
```

Días que pasó cada proyecto de ley del Senado en cada comisión:

```sql
select origen, numero, anio, comision, fecha_ingreso, fecha_egreso,
       coalesce(fecha_egreso, current_date) - fecha_ingreso as dias
  from tramite.giro_senado
 where tipo = 'PL'
 order by dias desc;
```

Qué se trata esta semana:

```sql
select camara, fecha, hora, titulo, suspendida, expedientes, ordenes_del_dia, citacion_url
  from tramite.reunion_comision
 where fecha between current_date and current_date + 7
 order by fecha, hora;
```

Qué comisiones vieron un proyecto y qué pasó en cada reunión:

```sql
select p.fecha, p.comision, p.conjunta, pr.seccion, pr.resultado
  from tramite.parte_comision_proyecto pr
  join tramite.parte_comision p using (comision, id_fuente)
 where pr.expediente = '0036-PE-2016'
 order by p.fecha;
```

Reuniones con dictamen por comisión y año:

```sql
select c.nombre, extract(year from p.fecha)::int as anio, count(distinct p.id_fuente) as reuniones,
       count(distinct p.id_fuente) filter (where pr.seccion = 'dictamen') as con_dictamen
  from tramite.parte_comision p
  join tramite.comision_diputados c on c.slug = p.comision
  left join tramite.parte_comision_proyecto pr using (comision, id_fuente)
 group by 1, 2 order by 1, 2;
```

## Caducidad

La [Ley 13.640](https://www.argentina.gob.ar/normativa/nacional/ley-13640-231988/actualizacion) da por caducado un
proyecto de ley que no obtiene sanción en ninguna cámara en el año parlamentario en que entró o en el siguiente; con
media sanción tiene un año más. El año parlamentario arranca el 1 de marzo: sus fechas están en
`tramite.periodo_parlamentario`. Ninguna fuente marca "caducado": se calcula, y al mostrarlo hay que decir que es un
cálculo de Cule.ar según esa ley.
