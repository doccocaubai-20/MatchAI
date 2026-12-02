#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)'; then
  echo "Cần cài Node.js 24 hoặc mới hơn."
  exit 1
fi
npm ci
npm run build
exec npm start
