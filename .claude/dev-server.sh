#!/bin/sh
# Dev-server launcher for environments without node on PATH.
# Uses webpack dev (this repo's prod build also uses --webpack; Turbopack dev hangs here).
NODE_DIR="/Users/yp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
export PATH="$NODE_DIR:$PATH"
export APP_URL="http://localhost:${PORT:-3000}"
export DATA_DIR="${DATA_DIR:-./data}"
"$NODE_DIR/node" --env-file-if-exists=.env.local scripts/migrate.mjs
exec "$NODE_DIR/node" node_modules/next/dist/bin/next dev --webpack -H 0.0.0.0 -p "${PORT:-3000}"
