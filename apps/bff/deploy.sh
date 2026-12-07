#!/usr/bin/env bash
# Compila el BFF, lo sube al servidor Plesk por SSH y reinicia la app de Node (Passenger).
#
# Uso (desde cualquier carpeta):
#   DEPLOY_SSH=usuario@servidor DEPLOY_DIR=/var/www/vhosts/cule.ar/bff apps/bff/deploy.sh
#
# Opcional: DEPLOY_NODE_BIN, carpeta de node/npm en el servidor (por defecto la de Node 22 de Plesk).
set -euo pipefail

: "${DEPLOY_SSH:?Definí DEPLOY_SSH, por ejemplo usuario@servidor}"
: "${DEPLOY_DIR:?Definí DEPLOY_DIR, la Application Root de la app en Plesk}"
NODE_BIN="${DEPLOY_NODE_BIN:-/opt/plesk/node/22/bin}"

cd "$(dirname "$0")"

npm ci
npm run build

# dist se reemplaza entero; node_modules y tmp del servidor no se tocan.
rsync -az --delete dist/ "$DEPLOY_SSH:$DEPLOY_DIR/dist/"
rsync -az package.json package-lock.json "$DEPLOY_SSH:$DEPLOY_DIR/"

ssh "$DEPLOY_SSH" "cd '$DEPLOY_DIR' && PATH='$NODE_BIN':\$PATH npm ci --omit=dev && mkdir -p tmp && touch tmp/restart.txt"

echo "Listo. Probá: curl https://<tu-dominio>/api/salud"
