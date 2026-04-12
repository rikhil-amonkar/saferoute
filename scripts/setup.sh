#!/usr/bin/env bash
# One-shot install: Python deps (repo root requirements.txt) + Node apps (crime API + frontend).
# Run from repository root:  chmod +x scripts/setup.sh && ./scripts/setup.sh

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> SafeRoute setup (from $ROOT)"
echo ""

if ! command -v python3 >/dev/null 2>&1; then
  echo "ERROR: python3 not found. Install Python 3.10+ and retry."
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: node not found. Install Node.js (see .nvmrc → use nvm or volta) and retry."
  exit 1
fi

echo "[1/4] Python virtual environment + pip dependencies..."
if [[ ! -d "$ROOT/.venv" ]]; then
  python3 -m venv "$ROOT/.venv"
fi
# shellcheck disable=SC1091
source "$ROOT/.venv/bin/activate"
python -m pip install --upgrade pip
pip install -r "$ROOT/requirements.txt"
deactivate
echo "      Done. Activate later with: source .venv/bin/activate"
echo ""

echo "[2/4] Crime API (backend/crime) — npm install..."
(cd "$ROOT/backend/crime" && npm install)
echo ""

echo "[3/4] Frontend — npm install..."
(cd "$ROOT/frontend" && npm install)
echo ""

echo "[4/4] Env files..."
if [[ ! -f "$ROOT/.env" ]]; then
  if [[ -f "$ROOT/.env.example" ]]; then
    cp "$ROOT/.env.example" "$ROOT/.env"
    echo "      Created .env from .env.example — edit with your API keys and DATABASE_URL."
  else
    echo "      No .env.example at root; see docs/ENVIRONMENT.md"
  fi
else
  echo "      .env already exists (left unchanged)."
fi
if [[ ! -f "$ROOT/frontend/.env" ]] && [[ -f "$ROOT/frontend/.env.example" ]]; then
  cp "$ROOT/frontend/.env.example" "$ROOT/frontend/.env"
  echo "      Created frontend/.env from frontend/.env.example"
fi

echo ""
echo "Setup complete."
echo "  • Run all services:  ./start.sh"
echo "  • Or manually: crime API :8000, FastAPI :8080, Vite :5173 (see README.md)"
echo ""
