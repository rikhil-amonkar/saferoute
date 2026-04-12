# SafeRoute architecture

This document describes how the major pieces fit together. For install steps, see [SETUP.md](./SETUP.md).

## High-level diagram

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Browser (React + Vite + Google Maps JS)                                 │
│  • Address autocomplete (Places) • Route cards • Map • Safety breakdown  │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTP POST /api/route
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Combined API — FastAPI (`backend/main/server.py`, port 8080)           │
│  • Geocodes start/end • Calls Crime API • SEPTA helpers • Fare module    │
│  • Returns one JSON: locations, safety, transit, fares                   │
└───────┬─────────────────────────────┬──────────────────────────────────┘
        │                             │
        │ POST /calculate-score        │ In-process Python (septa/, fares/)
        ▼                             ▼
┌───────────────────┐       ┌────────────────────────────────────────────┐
│ Crime API (Node)  │       │ SEPTA + Google Directions (Python, same proc.)│
│ Express :8000     │       │ Transit stops, mode filters, ride estimates   │
│ PostGIS incidents │       │                                               │
└───────────────────┘       └───────────────────────────────────────────────┘
        │
        ▼
   PostgreSQL (incidents geometry, weighted scores, recency decay)
```

## Services and ports

| Service | Port | Technology | Role |
|--------|------|------------|------|
| Crime / safety API | 8000 (`CRIME_PORT`) | Node (Express) | Walking + transit routes via Google; scores paths vs DB incidents |
| Combined API | 8080 | Python (FastAPI + `uvicorn`) | Orchestrates geocoding, parallel fetches, JSON assembly |
| Frontend dev | 5173 | Vite + React | UI |

`./start.sh` launches all three. The FastAPI layer expects the Crime API on the same host at `CRIME_PORT` (default **8000**). Ensure the Node server uses the same port (set `CRIME_PORT=8000` in `.env`).

## Data flow (one trip analysis)

1. **Frontend** sends `{ start, end }` to `POST /api/route`.
2. **FastAPI** geocodes both points and reverse-geocodes addresses.
3. In parallel threads:
   - **Crime API**: Google Directions (walking alternatives + optional transit), corridor scoring vs incidents, fastest vs safest route metadata.
   - **Transit section**: Nearest SEPTA context and mode-filtered options (`backend/septa`).
   - **Fares**: Driving distance/time and synthetic rideshare tiers (`backend/fares`).
4. Response is merged into a single JSON consumed by the UI (and optionally persisted in `localStorage` for refresh).

## Key frontend modules

- `frontend/src/App.jsx` — Search state, persisted route blob, tabs, TopBar home reset.
- `frontend/src/pages/RoutesPage.jsx` — Builds ranked route list from API payload.
- `frontend/src/pages/SafetyBreakdownPage.jsx` — Explains scores for the selected route card.
- `frontend/src/components/RouteMap.jsx` — Google Map, polylines, danger circles, fit-bounds control.

## Security notes

- Never commit `.env` files. Use `.env.example` as a template.
- Google Maps keys: restrict by HTTP referrer for the browser key; restrict by IP or usage for server keys as appropriate.

See also [API.md](./API.md) and [ENVIRONMENT.md](./ENVIRONMENT.md).
