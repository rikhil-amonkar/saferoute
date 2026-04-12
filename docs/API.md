# API overview

## Combined backend (FastAPI) — `http://localhost:8080`

### `GET /api/health`

Returns `{ "status": "ok", "service": "SafeRoute Combined API" }`.

### `POST /api/route`

**Body (JSON):**

```json
{
  "start": "string — address or place name",
  "end": "string — address or place name",
  "transport": "all",
  "n_stops": 4
}
```

`transport` can filter SEPTA modes (`all`, `bus`, `trolley`, `subway`, `train`) depending on server support. `n_stops` caps transit stop suggestions.

**Response:** Single JSON document including:

- `meta` — timestamps, version
- `query` / `locations` — resolved coordinates and addresses
- `safety` — scores, badges, routes, incidents summary, danger zones (when Crime API succeeds)
- `transit` — SEPTA-oriented section
- `fares` — driving + rideshare-style estimates

Errors: `400` for empty start/end; `502` / `500` with `detail` message on failure.

---

## Crime API (Express) — `http://localhost:8000` (default)

### `GET /status`

Health check.

### `POST /calculate-score`

**Body:** `{ "start": "...", "end": "...", "start_coords": { "lat", "lng" }, "end_coords": { ... } }`

Coordinates are optional; when provided, the combined backend passes them to skip redundant geocoding.

**Response:** JSON with `success`, route scores, `safest_route` when it differs from fastest, incident lists, etc. Used internally by FastAPI; shape is mirrored under `safety` in the combined response.

---

For internal field-level documentation, see source files:

- `backend/main/server.py`
- `backend/crime/src/routes/safety.js`
