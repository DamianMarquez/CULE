#!/bin/bash
# Copia local de la base de Cule.ar: baja el esquema public de Supabase con pg_dump y lo restaura
# en un Postgres local, reemplazando la copia anterior. Sirve para trabajar sin tocar Supabase
# (por ejemplo, armar publicaciones para redes). Detalle en docs/copia-local.md.
#
# Uso (desde la raíz del repo):
#   con el Postgres de docker-compose.yml:
#     docker compose exec -e DATABASE_URL="postgresql://..." postgres /scripts/actualizar_copia_local.sh
#   contra otro Postgres local:
#     DATABASE_URL="postgresql://..." scripts/actualizar_copia_local.sh
#
# Variables:
#   DATABASE_URL     origen: la misma URL de Supabase (Session pooler) que usan los scripts de carga.
#   COPIA_LOCAL_DB   nombre de la base local (por defecto: cule). Se reemplaza su esquema public.
#   PGHOST, PGPORT, PGUSER, PGPASSWORD   cómo llegar al Postgres local, si no es el de siempre.
set -euo pipefail

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "Error: falta la variable DATABASE_URL (la URL de Supabase, Session pooler)." >&2
  exit 1
fi
COPIA_LOCAL_DB="${COPIA_LOCAL_DB:-cule}"

for programa in pg_dump pg_restore psql createdb dropdb; do
  if ! command -v "$programa" > /dev/null; then
    echo "Error: no se encontró $programa. Instalá las herramientas de Postgres (ver docs/copia-local.md)." >&2
    exit 1
  fi
done

# pg_dump tiene que ser de la misma versión mayor que el servidor de Supabase, o más nueva.
version_servidor="$(psql "$DATABASE_URL" -tAc 'show server_version_num')"
mayor_servidor=$((version_servidor / 10000))
mayor_pg_dump="$(pg_dump --version | sed -E 's/[^0-9]*([0-9]+).*/\1/')"
if (( mayor_pg_dump < mayor_servidor )); then
  echo "Error: Supabase corre Postgres $mayor_servidor y tu pg_dump es $mayor_pg_dump." >&2
  echo "Instalá Postgres $mayor_servidor o más nuevo (ej.: brew install postgresql@$mayor_servidor)." >&2
  exit 1
fi

archivo="$(mktemp -t cule-dump.XXXXXX)"
trap 'rm -f "$archivo"' EXIT

# Los mensajes del formulario de contacto tienen datos personales: se copia la tabla vacía.
echo "Bajando la base de Supabase (Postgres $mayor_servidor)..."
pg_dump "$DATABASE_URL" --schema=public --no-owner --no-privileges \
  --exclude-table-data=public.contacto --format=custom --file="$archivo"

# Se reemplaza solo el esquema public: lo que viva en otros esquemas de la base local (como "tramite", el recorrido
# de los proyectos, que todavía no está en Supabase) queda como estaba.
echo "Reemplazando el esquema public de la base local \"$COPIA_LOCAL_DB\"..."
if [[ -z "$(psql -d postgres -tAc "select 1 from pg_database where datname = '$COPIA_LOCAL_DB'")" ]]; then
  createdb "$COPIA_LOCAL_DB"
fi
# El dump trae su propio "create schema public": se borra el que hay.
psql -q -d "$COPIA_LOCAL_DB" -c 'set client_min_messages = warning' -c 'drop schema if exists public cascade'
pg_restore --dbname="$COPIA_LOCAL_DB" --no-owner --no-privileges --exit-on-error "$archivo"

echo "Listo. Filas por tabla en la copia local:"
psql -d "$COPIA_LOCAL_DB" -c "
  select table_name as tabla,
    (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', table_name), false, true, '')))[1]::text::bigint as filas
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
  order by table_name"
