# Environment variables

Configuration is split between **repo root `.env`** (backend/crime load order) and **`frontend/.env`** (Vite public vars).

## Loading order (Node Crime API)

`backend/crime/loadEnv.js` loads:

1. **Parent** of the repo: `../../.env` (e.g. a shared Hackathons folder).
2. **Repo root**: `.env` (local overrides; dotenv does not override existing keys).

So shared secrets can live one level above the repo; repo-local `.env` fills gaps.

## Root `.env` (backend + crime)

| Variable | Required | Description |
|----------|----------|-------------|
| `GOOGLE_MAPS_API_KEY` | Yes | Server-side Google APIs (Directions, Geocoding, etc.) for Crime API and Python orchestration. |
| `DATABASE_URL` | Yes* | Postgres connection string for incident data. *Required for live scoring. |
| `CRIME_PORT` | Optional | Port for Express crime API. **Should be `8000`** to match FastAPI’s `call_crime_api` default. |

Optional tuning:

| Variable | Default | Description |
|----------|---------|-------------|
| `CRIME_MAX_WALKING_ROUTES` | (internal) | Cap walking alternatives. |
| `CRIME_DIRECTIONS_ALTERNATIVES` | `true` | Set to `false` to disable alternative routes. |
| `CRIME_INCIDENT_DETAIL_LIMIT` | `100` | Max incident rows returned for UI clustering. |

Copy from `.env.example` at repo root.

## Frontend `frontend/.env`

Vite exposes only variables prefixed with `VITE_`.

| Variable | Description |
|----------|-------------|
| `VITE_API_URL` | Base URL for FastAPI (default `http://localhost:8080`). |
| `VITE_GOOGLE_MAPS_API_KEY` | **Browser** key: Maps JavaScript API + Places for autocomplete and map. Restrict by HTTP referrer to your dev/prod origins. |

Copy from `frontend/.env.example`.

## Python (FastAPI / `run.py`)

The combined backend reads `GOOGLE_MAPS_API_KEY` and `CRIME_PORT` from the environment (typically the same shell env after sourcing `.env` or exporting in your process manager). When using `uvicorn` from `backend/main`, ensure the working directory and env load match your deployment.

## Production notes

- Rotate keys if exposed; use separate keys for browser vs server.
- Prefer HTTPS in production; update CORS and Maps referrer restrictions accordingly.
- Do not commit `.env` — it is gitignored.
