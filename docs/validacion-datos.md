# Validación de datos

Un Excel para ver qué información hay, qué no se relaciona y qué está incompleto. Sale de las consultas de
[`apps/ingesta/validacion`](../apps/ingesta/validacion), una hoja por consulta. Solo lee: no cambia nada en la base.

```bash
pip install -r apps/ingesta/requirements.txt
docker compose up -d
python apps/ingesta/validar_datos.py              # deja validacion-AAAA-MM-DD.xlsx en la carpeta actual
python apps/ingesta/validar_datos.py --hojas 03   # solo el listado de proyectos de Diputados
```

Va al Postgres local (`TRAMITE_DATABASE_URL`), no a Supabase: necesita la [copia local](copia-local.md) y las cargas del
[recorrido de los proyectos](recorrido-proyectos.md). Se puede correr mientras otra carga está en marcha.

| Hoja | Qué muestra |
| --- | --- |
| Guía | Cuántas filas tiene cada hoja y cuántas hay para revisar |
| 01_tablas | Qué hay cargado y de qué fechas |
| 02_proyectos_por_anio | Proyectos de ley de Diputados por año y cuántos tienen cada dato |
| 03_proyectos_diputados | Un proyecto por fila, con todo lo que se le pudo relacionar |
| 04_proyectos_senado | Lo mismo, para los proyectos de ley del Senado |
| 05_votaciones | Cada votación y los proyectos que se le encontraron, por la lista oficial del acta o por su título |
| 06_leyes | Cada ley y el proyecto del que salió |
| 07_sueltos | Expedientes, comisiones y autores que nombran algo que no está cargado |
| 08_formatos | Las distintas formas de escribir cada expediente |
| 09_repetidos | Lo que debería ser único y aparece más de una vez |

En las hojas 03 a 06, la columna `revisar` dice qué falta o qué no cierra: filtrala por "no vacías" para ver solo eso.

## Sumar un control

Agregá un archivo `.sql` a la carpeta, con una sola consulta. El comentario del principio aparece en la Guía y el nombre
del archivo es el de la hoja. Si tiene una columna `revisar`, la Guía cuenta cuántas filas la tienen con algo.

También podés correr cualquiera suelta en pgAdmin (<http://localhost:5050>) y bajar el resultado como CSV.
