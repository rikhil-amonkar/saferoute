# Setup guide

## Prerequisites

| Tool | Version | Notes |
|------|---------|--------|
| **Python** | 3.10+ | Used for FastAPI + SEPTA helpers (`zoneinfo` in stdlib). |
| **Node.js** | 20.x (see `.nvmrc`) | Crime API + frontend. Use [nvm](https://github.com/nvm-sh/nvm) or [Volta](https://volta.sh/). |
| **npm** | Comes with Node | |
| **PostgreSQL** | Server with PostGIS | Required for Crime API incident queries (e.g. Supabase). |

## Quick install (recommended)

From the **repository root**:

```bash
chmod +x scripts/setup.sh
./scripts/setup.sh
```

This will:

1. Create `.venv/` and `pip install -r requirements.txt` (root file is the single Python dependency list).
2. `npm install` in `backend/crime` and `frontend`.
3. Copy `.env.example` → `.env` and `frontend/.env.example` → `frontend/.env` if missing.

Then edit `.env` and `frontend/.env` with real keys (see [ENVIRONMENT.md](./ENVIRONMENT.md)).

## Manual install

### Python

```bash
cd /path/to/codefest-2026-april
python3 -m venv .venv
source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install --upgrade pip
pip install -r requirements.txt
```

Subfolders `backend/main/requirements.txt` and `backend/septa/requirements.txt` only include `-r ../../requirements.txt` so you never maintain duplicate pins.

### Node — Crime API

```bash
cd backend/crime
npm install
```

### Node — Frontend

```bash
cd frontend
npm install
```

## Run everything

```bash
./start.sh
```

- Crime API: `http://localhost:8000/status` (Express; `CRIME_PORT` must match `8000` for the combined backend).
- Combined API: `http://localhost:8080/api/health`
- UI: `http://localhost:5173`

Stop with `Ctrl+C` (script kills child processes).

## Run pieces individually (debugging)

**Crime API** (from `backend/crime`):

```bash
export CRIME_PORT=8000
# load .env from repo root via loadEnv.js
node server.js
```

**FastAPI** (activate venv first):

```bash
cd backend/main
uvicorn server:app --host 0.0.0.0 --port 8080 --reload
```

**Frontend**:

```bash
cd frontend
npm run dev
```

## CLI: combined JSON without servers

For batch or debugging, the Python CLI can write a full JSON file (still needs Google key + Crime API if you want safety):

```bash
source .venv/bin/activate
cd backend/main
python run.py --start "30th Street Station" --end "City Hall" -o saferoute_output.json
```

## Troubleshooting

| Issue | What to try |
|--------|-------------|
| `Crime API unreachable` from Python | Start Node crime service; set `CRIME_PORT=8000` in `.env` to match `run.py` default. |
| TLS / SSL errors calling Google | `pip install -r requirements.txt` includes `certifi`; on macOS also ensure system certs are current. |
| Maps blank in browser | Set `VITE_GOOGLE_MAPS_API_KEY` in `frontend/.env`; enable Maps JavaScript API + Places; allow `http://localhost:5173/*` as referrer. |
| Database errors | Set `DATABASE_URL` in `.env`; ensure PostGIS and incident tables match what `backend/crime` expects. |
