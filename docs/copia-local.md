# Postgres local y copia de la base

Un Postgres en tu máquina con la misma estructura que Supabase, y un script para llenarlo con los datos de
Supabase. Sirve para trabajar sin gastar consultas de Supabase; por ejemplo, el proceso de marca para armar
publicaciones de Instagram, TikTok y X.

La copia sale de la base ya cargada, así que no hace falta volver a bajar nada de las fuentes. Es de solo
consulta: las cargas (`apps/ingesta`) siguen yendo a Supabase y la copia se refresca después.

## 1. Levantar el Postgres local (Docker)

Requiere [Docker Desktop](https://www.docker.com/products/docker-desktop/). Desde la raíz del repo:

```bash
docker compose up -d
```

La primera vez crea la base `cule` y le aplica todas las migraciones de `supabase/migrations`
(con `supabase/local/init.sh`): quedan las tablas y las vistas, vacías.

Conexión desde tu Mac:

| Dato | Valor |
| --- | --- |
| Host | `localhost` |
| Puerto | `5432` |
| Base | `cule` |
| Usuario / contraseña | `cule` / `cule` |
| URL | `postgresql://cule:cule@localhost:5432/cule` |

También levanta **pgAdmin** en <http://localhost:5050>, sin usuario propio, con el servidor
"Cule.ar local" ya cargado. La primera vez que lo abrís te pide la contraseña de la base: `cule`
(tildá "Guardar contraseña" para no tener que ponerla de nuevo).

Los datos quedan en un volumen de Docker y sobreviven a `docker compose down` y a reiniciar la Mac.

Las migraciones se aplican **solo cuando el volumen está vacío**. Si después se suma una migración nueva,
o querés arrancar de cero:

```bash
docker compose down -v   # borra el volumen con los datos
docker compose up -d     # vuelve a crear la base con todas las migraciones
```

Ojo: `down -v` también borra lo cargado en el esquema `tramite`, que no sale de Supabase (hay que volver a correr
sus cargas). Para sumar una migración sin borrar nada, aplicala sola:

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

Si el puerto 5432 está ocupado (por ejemplo, un Postgres de Homebrew andando), frenalo con
`brew services stop postgresql@17` o cambiá el puerto de la izquierda en `docker-compose.yml` (`"5433:5432"`).

## 2. Copiar los datos de Supabase

Con el contenedor andando:

```bash
docker compose exec -e DATABASE_URL="postgresql://..." postgres /scripts/actualizar_copia_local.sh
```

`DATABASE_URL` es la de Supabase (Session pooler), la misma que usan los scripts de carga. El script corre
dentro del contenedor, así que usa su `pg_dump` y no hace falta instalar nada de Postgres en la Mac.

El script:

1. Revisa que estén las herramientas de Postgres y que `pg_dump` sea de la misma versión mayor que
   Supabase, o más nueva (si no, avisa qué versión hace falta; se cambia en `image:` de `docker-compose.yml`).
2. Baja el esquema `public` con `pg_dump` a un archivo temporal. Si falla acá, la copia anterior queda como estaba.
3. Borra el esquema `public` de la base local `cule` (la crea si no existe) y restaura el archivo. Los demás
   esquemas de la base, como `tramite` (el recorrido de los proyectos, ver [recorrido-proyectos.md](recorrido-proyectos.md)),
   quedan como estaban.
4. Muestra cuántas filas quedaron en cada tabla, para compararlo con Supabase de un vistazo.

Cada corrida reemplaza la copia de `public` entera: no hay que borrar nada a mano. Conviene correrlo antes de armar
publicaciones, o después de una carga nueva.

### Qué copia

- Todo el esquema `public`: tablas, vistas materializadas de resúmenes, funciones y datos.
- La tabla `contacto` va **vacía**: los mensajes del formulario tienen datos personales y no salen de Supabase.
- No copia lo propio de Supabase (`auth`, `storage`, roles, permisos), que acá no hace falta.

### Sin Docker

El script también anda contra cualquier Postgres local, con las herramientas de Postgres instaladas en la Mac
(`brew install postgresql@17`) y `pg_dump` de una versión que alcance:

```bash
DATABASE_URL="postgresql://..." scripts/actualizar_copia_local.sh
```

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `COPIA_LOCAL_DB` | Nombre de la base local | `cule` |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` | Cómo llegar al Postgres local | El local, con tu usuario |

## Problemas comunes

- **Aviso de versión de `pg_dump`**: subí la versión de `image:` en `docker-compose.yml` a la de Supabase
  (Settings > Infrastructure en el panel), y `docker compose down -v && docker compose up -d`.
- **El script se queda esperando al borrar `public`**: hay algo conectado a la copia con una consulta abierta
  (un `psql`, un cliente gráfico, el generador de placas). Cerralo y volvé a correrlo.
- **`port is already allocated`** al levantar el compose: el puerto 5432 (o el 5050 de pgAdmin) está ocupado (ver arriba).
