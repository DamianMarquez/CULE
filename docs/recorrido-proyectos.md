# Recorrido de los proyectos y agenda de comisiones

Tres cargas que llenan el esquema `tramite` del Postgres local con el camino de cada proyecto (presentación, giros a
comisión, dictamen, recinto, sanción, Poder Ejecutivo) y con lo que se trata en comisión cada semana. Por ahora todo
queda en el Postgres local: qué se sube a Supabase se decide después.

| Script | Qué carga | Fuente | Tarda |
| --- | --- | --- | --- |
| `cargar_tramite_diputados.py` | Proyectos desde 2008, giros, dictámenes, movimientos, resultados y períodos | Datos abiertos HCDN (CSV) | Un par de minutos |
| `cargar_tramite_senado.py` | Expedientes del Senado y la ficha de cada proyecto de ley (giros con fechas, Órdenes del Día, sanción, ley, promulgación) | Sitio del Senado (páginas) | Minutos por año la primera vez (una página por proyecto, con pausa) |
| `cargar_agenda_comisiones.py` | Reuniones de comisión anunciadas y sesiones citadas, con temario | Agendas de Diputados y del Senado | Segundos |

Las tablas están en [`supabase/migrations/0011_tramite.sql`](../supabase/migrations/0011_tramite.sql), con un
comentario por columna. Cada carga anota en `tramite.carga` de dónde bajó los datos y cuándo.

## Antes de empezar

1. El Postgres local andando ([copia-local.md](copia-local.md)): `docker compose up -d` desde la raíz del repo.
2. Si la base local ya existía antes de esta migración, sumale el esquema `tramite` (no borra nada):

   ```bash
   docker compose exec postgres psql -d cule -f /migraciones/0011_tramite.sql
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
python apps/ingesta/cargar_tramite_senado.py --desde 2024      # listado y fichas de 2024 a hoy
python apps/ingesta/cargar_tramite_senado.py --max-fichas 300  # para ir de a partes
```

Dos pasos:

1. **Listado** por fecha de Mesa de Entradas, mes por mes, de a 100 por página. Trae todos los tipos de expediente.
   Los meses cerrados quedan en `apps/ingesta/.cache/senado_tramite/` y no se vuelven a pedir.
2. **Ficha** de cada expediente, por defecto solo los proyectos de ley (`--tipos PL`; se pueden sumar `PD`, `PC`,
   `PR`...). Se guardan de a una.

**El corte del Senado:** el sitio bloquea un rato a quien le hace muchos pedidos seguidos. El script pide de a uno con
2 segundos de pausa; si igual lo cortan, espera 15 minutos y reintenta, hasta 4 veces. Si sigue cortado, se detiene
sin perder nada: volvé a correr el mismo comando más tarde y sigue con las fichas que faltan. Para la carga
histórica conviene ir por tandas (`--anios 2020`, `--max-fichas 300`).

**Para tenerlo al día** alcanza con correrlo seguido con `--desde` dos o tres años atrás: los listados viejos salen de
la caché y solo se vuelven a pedir las fichas de proyectos vivos (sin ley ni archivo, de los últimos 3 años) que no se
miraron en los últimos 7 días (`--dias-refresco`).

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

## Caducidad

La [Ley 13.640](https://www.argentina.gob.ar/normativa/nacional/ley-13640-231988/actualizacion) da por caducado un
proyecto de ley que no obtiene sanción en ninguna cámara en el año parlamentario en que entró o en el siguiente; con
media sanción tiene un año más. El año parlamentario arranca el 1 de marzo: sus fechas están en
`tramite.periodo_parlamentario`. Ninguna fuente marca "caducado": se calcula, y al mostrarlo hay que decir que es un
cálculo de Cule.ar según esa ley.
