#!/bin/bash
# Lo corre la imagen de Postgres una sola vez, cuando el volumen está vacío (ver docker-compose.yml).
# Crea los roles de Supabase que nombran las migraciones y aplica supabase/migrations en orden.
set -euo pipefail
export PGUSER="$POSTGRES_USER"

psql -v ON_ERROR_STOP=1 -q -d "$POSTGRES_DB" -c "create role anon nologin; create role authenticated nologin;"

for migracion in /migraciones/*.sql; do
  echo "Aplicando $(basename "$migracion")"
  psql -v ON_ERROR_STOP=1 -q -d "$POSTGRES_DB" -f "$migracion"
done
