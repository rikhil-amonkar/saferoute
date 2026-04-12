# SafeRoute

**SafeRoute** helps people choose safer paths for **walking** and **transit** in **Philadelphia** by combining real **crime incident** data with **SEPTA** context and optional **rideshare** time/cost estimates—presented as ranked routes, an interactive map, and a detailed safety breakdown.

It is built as a small **multi-service** app: a **React** frontend, a **Node** service that scores routes against a **PostGIS** database, and a **Python FastAPI** layer that geocodes trips, calls the crime service, assembles SEPTA and fare sections, and returns one JSON payload the UI can cache locally.

---

## Features

- **Trip search** with Google Places–style autocomplete (browser key) and analysis with one click.
- **Safety index (0–100)** per route option, with **badge** bands (green / yellow / red), **time-of-day** adjustments, and **incident mix** near the path.
- **Fastest vs safest** when Google returns multiple walking/transit options worth comparing.
- **SEPTA-aware** transit context (stops, modes: bus, subway, trolley, regional rail filters).
- **Rideshare-style fare tiers** from driving distance/time (illustrative, not vendor-affiliated).
- **Danger zones** and route polylines on the map, plus **fit view** after zooming.
- **Safety breakdown** tab explaining methodology for the **currently selected** route card.
- **Persistent session**: last search text and last analysis (including map) survive refresh; **logo** clears to the empty state.

---

## Repository layout

```
├── frontend/              # Vite + React UI (port 5173)
├── backend/
│   ├── main/              # FastAPI + run.py combined pipeline (port 8080)
│   ├── crime/             # Express API + incident scoring (port 8000)
│   ├── septa/             # Transit helpers imported by run.py
│   └── fares/             # Fare heuristics (Python)
├── requirements.txt       # Single Python dependency list (FastAPI, uvicorn, certifi, …)
├── scripts/setup.sh       # One-command install (venv + pip + npm)
├── start.sh               # Run crime + FastAPI + frontend together
├── docs/                  # Architecture, setup, API, environment
└── package.json           # npm shortcuts: install:all, start → ./start.sh
```

Legacy `backend/main/requirements.txt` and `backend/septa/requirements.txt` only **re-export** the root file (`-r ../../requirements.txt`) so pins stay in one place.

---

## Quick start

### 1. Prerequisites

- **Python 3.10+**
- **Node.js 20** (see `.nvmrc`)
- **PostgreSQL** with PostGIS and incident data reachable via `DATABASE_URL` (e.g. Supabase)
- **Google Maps** API keys (server: Directions/Geocoding; browser: Maps JS + Places)

### 2. Install everything

```bash
chmod +x scripts/setup.sh
./scripts/setup.sh
```

Or:

```bash
npm run setup
# or: make setup
```

This creates `.venv/`, runs `pip install -r requirements.txt`, installs Node deps in `backend/crime` and `frontend`, and copies root `.env.example` → `.env` if missing.

### 3. Configure environment

Copy **`.env.example`** → **`.env`** at the **repo root** (one file for everything). Edit (see `docs/ENVIRONMENT.md`):

- `GOOGLE_MAPS_API_KEY` — server key  
- `DATABASE_URL` — Postgres  
- `CRIME_PORT=8000` — must match the FastAPI client (default)  
- `VITE_GOOGLE_MAPS_API_KEY` — browser key with referrer restrictions  
- `VITE_API_URL=http://localhost:8080`

### 4. Run

```bash
./start.sh
```

Or `npm start` / `make start` from the repo root.

| URL | Service |
|-----|---------|
| http://localhost:5173 | Frontend |
| http://localhost:8080/api/health | Combined API |
| http://localhost:8000/status | Crime API |

Stop with **Ctrl+C**.

---

## Documentation

| Doc | Description |
|-----|-------------|
| [docs/SETUP.md](docs/SETUP.md) | Detailed install, manual steps, troubleshooting |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Diagrams, ports, request flow |
| [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) | All environment variables |
| [docs/API.md](docs/API.md) | HTTP endpoints |
| [docs/DATA_PIPELINE.md](docs/DATA_PIPELINE.md) | Optional Open Data Philly ingestion |

---

## Development commands

```bash
# Python deps only (after: python3 -m venv .venv && source .venv/bin/activate)
pip install -r requirements.txt

# Node deps only
npm run install:all

# Production frontend build
cd frontend && npm run build
```

CLI sample (writes JSON):

```bash
source .venv/bin/activate
cd backend/main
python run.py --start "30th Street Station" --end "City Hall"
```

---

## Data & privacy

- Crime data is sourced from **city open data** processed into your database; see `docs/DATA_PIPELINE.md`.
- Do **not** commit secrets. `.env` is gitignored; use `.env.example` as a template.
- See [SECURITY.md](SECURITY.md) for reporting issues.

---

## Repository hygiene

- **Line endings & binary files:** `.gitattributes`
- **Editor defaults:** `.editorconfig`
- **Node version:** `.nvmrc`
- **Dependency PRs:** `.github/dependabot.yml`

---

## License / hackathon

Built for **CodeFest** — refer to your event rules for licensing and attribution.

---

## Team

- **Rikhil Amonkar** — Bachelor of Science in Computer Science, Drexel University
- **Thathwik Podugu** — Bachelor of Science in Data Science, Temple University
- **Shaan Gohel** — Bachelor of Science in Data Science, Drexel University
- **Roshan Patel** — Bachelor of Science in Electrical and Computer Engineering, Drexel University
