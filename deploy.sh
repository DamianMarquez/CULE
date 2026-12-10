#!/bin/bash
# Deploy de Cule.ar en Plesk. Corre en el servidor, dentro del repo clonado (Application Root de la app Node.js):
# compila el front (apps/web) y el BFF (apps/bff), que sirve el front y /api desde un solo proceso.
# Después hay que reiniciar la app desde el panel (Node.js > Restart App).
set -euo pipefail

# Cargar nodenv para que npm esté disponible
export PATH="$HOME/.nodenv/shims:$HOME/.nodenv/bin:$PATH"
eval "$(nodenv init - 2>/dev/null)" || true

# Forzar la versión 24 explícitamente
export NODENV_VERSION=24

# Cortar antes de instalar si Node no es el esperado
NODE_VERSION="$(node -v)"
echo "Node $NODE_VERSION / npm $(npm -v)"
if [[ "$NODE_VERSION" != v24.* ]]; then
  echo "Error: se esperaba Node 24. Revisá las versiones disponibles con: nodenv versions" >&2
  exit 1
fi

BASE_DIR="$(cd "$(dirname "$0")" && pwd)"
echo "Base dir: $BASE_DIR"

echo "Building web..."
cd "$BASE_DIR/apps/web"
npm ci --include=dev
npm run build

echo "Building BFF..."
cd "$BASE_DIR/apps/bff"
npm ci --include=dev
npm run build
npm prune --omit=dev

echo "Done! Restart Node.js from Plesk panel."
