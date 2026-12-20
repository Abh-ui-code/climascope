#!/usr/bin/env bash
# One-time setup for a new machine: checks tools, creates the venv, installs dependencies, writes env files.
set -euo pipefail
cd "$(dirname "$0")/.."

need() { command -v "$1" >/dev/null 2>&1 || { echo "x  $1 is required but not installed. $2"; exit 1; }; }
need python3 "Install Python 3.11 or newer."
need node    "Install Node.js 20 or newer."
need npm     "It ships with Node.js."

python3 - <<'PY'
import sys
assert sys.version_info >= (3, 11), f"Python 3.11+ needed, found {sys.version.split()[0]}"
PY
node -e 'if (parseInt(process.versions.node) < 20) { console.error("x  Node 20+ needed, found " + process.versions.node); process.exit(1) }'
echo "ok Python $(python3 -V | cut -d' ' -f2), Node $(node -v)"

echo "==> Backend: virtualenv and packages"
[ -d backend/.venv ] || python3 -m venv backend/.venv
backend/.venv/bin/pip install -q -U pip
backend/.venv/bin/pip install -q -r backend/requirements/development.txt

echo "==> Website: npm packages"
npm install --no-audit --no-fund

echo "==> Environment files"
API_PORT="${API_PORT:-8100}"
if [ ! -f backend/.env ]; then
  SECRET="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')"
  sed "s|^# CLIMASCOPE_SECRET_KEY=.*|CLIMASCOPE_SECRET_KEY=${SECRET}|" backend/.env.example > backend/.env
  echo "   wrote backend/.env (with a fresh secret key)"
fi
[ -f web/apps/app/.env.local ] || { echo "NEXT_PUBLIC_API_URL=http://localhost:${API_PORT}/api" > web/apps/app/.env.local; echo "   wrote web/apps/app/.env.local"; }

echo "==> Database"
mkdir -p data
(cd backend && .venv/bin/python -m app.cli list >/dev/null) && echo "   database ready"

cat <<MSG

Setup complete. Next:
  make data       download the open datasets (about 10 GB, resumable)
  make pipeline   build the hazard layers from them
  make seed       create a demo login (demo@climascope.test / demo-password-1)
  make dev        start API and website together
MSG
