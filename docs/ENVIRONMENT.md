# Environment variables

Use **one file**: **`.env` at the repository root** (copy from `.env.example`). Do not commit `.env`.

It is loaded by:

- **Node crime API** — `backend/crime/loadEnv.js` (repo root `.env`, then optional parent-folder `.env` for overrides)
- **Vite frontend** — `frontend/vite.config.js` sets `envDir` to the repo root so `VITE_*` variables are picked up from the same file
- **FastAPI** — `backend/main/server.py` loads the root `.env` via `python-dotenv` before handling requests
- **CLI `python run.py`** — `backend/main/run.py` loads the root `.env` the same way

## Root `.env` variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes* | Postgres connection for incident data. *Required for live crime scoring. |
| `GOOGLE_MAPS_API_KEY` | Yes | Server-side Google APIs (Directions, Geocoding, Routes/Transit) for crime + Python. |
| `CRIME_PORT` | Optional | Port for the Express crime API. Default `8000`; must match what FastAPI calls. |
| `CRIME_SERVICE_HOST` | Optional | Host for the crime API from Python (default `127.0.0.1`). |
| `VITE_API_URL` | Yes (frontend) | Base URL for FastAPI (e.g. `http://localhost:8080`). No trailing slash. |
| `VITE_GOOGLE_MAPS_API_KEY` | Yes (frontend) | **Browser** key: Maps JavaScript API + Places; restrict referrers to your origins. |

Optional tuning (see `.env.example` comments and `backend/crime` code):

| Variable | Default | Description |
|----------|---------|-------------|
| `CRIME_STATION_BUFFER_M` | `160` | Buffer (m) around transit stops for scoring. |
| `CRIME_RIDESHARE_BUFFER_M` | `30` | Pickup/drop-off radius (m) for Uber scoring. |
| `CRIME_RIDESHARE_MIN_FINAL_SCORE` | `45` | Floor for displayed rideshare safety score. |
| `CRIME_INCIDENT_DETAIL_LIMIT` | `100` | Max incident rows for UI. |
| `CRIME_MAX_WALKING_ROUTES` | (internal) | Cap walking alternatives. |
| `CRIME_DIRECTIONS_ALTERNATIVES` | `true` | Set `false` to disable alternative walking routes. |

Copy from **`.env.example`** at the repo root only — `frontend/.env` is no longer used.

## Production notes

- Rotate keys if exposed; use separate keys for browser vs server.
- Prefer HTTPS in production; update Maps referrer restrictions and set `VITE_API_URL` to your API URL.
- Do not commit `.env` — it is gitignored.
