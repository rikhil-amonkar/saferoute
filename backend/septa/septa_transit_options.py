#!/usr/bin/env python3
"""
Nearest SEPTA stops from a lat/lon: walking + driving access (Routes ``computeRouteMatrix``),
estimated trip time from each stop to your destination (Routes ``computeRoutes`` with TRANSIT),
and SEPTA live/schedule lines (NextToArrive / Arrivals / TransitView). Covers Regional Rail,
subway (MFL/BSL/NHSL station POIs), bus, and trolley.

Needs ``GOOGLE_MAPS_API_KEY`` in ``.env`` (repo root). Enable Routes API (including Transit).
SEPTA JSON is HTTP; Google uses HTTPS.
Optional: ``pip3 install -r backend/septa/requirements.txt`` (certifi) if TLS fails on macOS.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
import json
import math
import os
import pathlib
import re
import ssl
import sys
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import urllib.error
import urllib.parse
import urllib.request

_septa_dir = pathlib.Path(__file__).resolve().parent
_repo_root = _septa_dir.parent.parent
if str(_septa_dir) not in sys.path:
    sys.path.insert(0, str(_septa_dir))

from get_train_timings import fetch_json  # noqa: E402

GOOGLE_GEOCODE = "https://maps.googleapis.com/maps/api/geocode/json"
GOOGLE_ROUTES_COMPUTE_ROUTE_MATRIX = (
    "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix"
)
GOOGLE_ROUTES_COMPUTE_ROUTES = "https://routes.googleapis.com/directions/v2:computeRoutes"

# computeRoutes field mask: duration/distance plus per-leg transit stop times (first board / last alight).
_GOOGLE_ROUTES_TRANSIT_FIELD_MASK = (
    "routes.duration,routes.distanceMeters,routes.legs.steps.transitDetails"
)

# MFL/BSL/NHSL stations appear under ``sales_locations`` as names like
# ``15th Street (MFL) Station``; we normalize those to ``subway_stations``.
SEPTA_TRANSIT_TYPES = frozenset({"rail_stations", "bus_stops", "trolley_stops"})
TYPE_LABEL = {
    "rail_stations": "Regional Rail",
    "subway_stations": "Subway",
    "bus_stops": "Bus",
    "trolley_stops": "Trolley",
}

# ``--transport`` / ``--mode`` filter (default: all types from the merged feed).
TRANSPORT_CHOICES = ("all", "bus", "trolley", "subway", "train")


def filter_rows_by_transport(rows: list[dict], transport: str) -> list[dict]:
    """Keep only rows whose ``location_type`` matches the CLI transport filter."""
    t = (transport or "all").strip().lower()
    if t == "all":
        return rows
    allowed = {
        "bus": frozenset({"bus_stops"}),
        "trolley": frozenset({"trolley_stops"}),
        "subway": frozenset({"subway_stations"}),
        "train": frozenset({"rail_stations"}),
    }.get(t)
    if allowed is None:
        return rows
    return [r for r in rows if r.get("location_type") in allowed]


def transport_filter_label(transport: str) -> str:
    t = (transport or "all").strip().lower()
    return {
        "all": "all modes",
        "bus": "bus only",
        "trolley": "trolley only",
        "subway": "subway only",
        "train": "Regional Rail only",
    }.get(t, t)


_GRID = (-0.008, -0.004, 0.0, 0.004, 0.008)
_EARTH_MI = 3958.8
MAX_MATRIX_DESTS = 25
# Pre-filter to this many nearest (haversine) before one Distance Matrix batch (≤25 dests).
MAX_CANDIDATES = 25


def _ssl_context() -> ssl.SSLContext:
    """If Google redirects HTTP→HTTPS, this context is used for the TLS hop."""
    env_pem = os.environ.get("SSL_CERT_FILE", "").strip()
    if env_pem and pathlib.Path(env_pem).is_file():
        return ssl.create_default_context(cafile=env_pem)
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def _normalize_google_maps_key(key: str) -> str:
    """Fix common typo: keys must start with AIza (missing leading A)."""
    key = key.strip()
    if key.startswith("IzaSy") and len(key) >= 35:
        return "A" + key
    return key


def _load_google_maps_key() -> str:
    raw = os.environ.get("GOOGLE_MAPS_API_KEY", "").strip()
    if raw:
        return _normalize_google_maps_key(raw)
    env_path = _repo_root / ".env"
    if not env_path.is_file():
        print(f"Missing .env at {env_path}", file=sys.stderr)
        sys.exit(2)
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("GOOGLE_MAPS_API_KEY="):
            val = line.split("=", 1)[1].strip().strip('"').strip("'")
            if val:
                return _normalize_google_maps_key(val)
    print("GOOGLE_MAPS_API_KEY not set in .env or environment", file=sys.stderr)
    sys.exit(2)


_google_opener: urllib.request.OpenerDirector | None = None


def _get_google_opener() -> urllib.request.OpenerDirector:
    global _google_opener
    if _google_opener is None:
        _google_opener = urllib.request.build_opener(
            urllib.request.HTTPSHandler(context=_ssl_context()),
        )
    return _google_opener


def _http_get_json(url: str, timeout: float = 45.0) -> dict:
    """GET JSON (HTTPS for Google; opener uses certifi-backed TLS context)."""
    req = urllib.request.Request(url, headers={"User-Agent": "septa_transit_options/1.0"})
    with _get_google_opener().open(req, timeout=timeout) as resp:
        raw = resp.read().decode()
    return json.loads(raw)


def _http_post_routes_matrix(body: dict, api_key: str, timeout: float = 90.0) -> list[dict]:
    """POST to Routes API computeRouteMatrix; response is newline-delimited JSON objects."""
    payload = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        GOOGLE_ROUTES_COMPUTE_ROUTE_MATRIX,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": (
                "originIndex,destinationIndex,status,condition,distanceMeters,duration"
            ),
            "User-Agent": "septa_transit_options/1.0",
        },
    )
    try:
        with _get_google_opener().open(req, timeout=timeout) as resp:
            raw = resp.read().decode()
    except urllib.error.HTTPError as e:
        try:
            err_body = e.read().decode(errors="replace")
        except Exception:
            err_body = str(e)
        raise RuntimeError(f"Routes API HTTP {e.code}: {err_body}") from e
    raw_stripped = raw.strip()
    if raw_stripped.startswith("["):
        parsed = json.loads(raw_stripped)
        if isinstance(parsed, list):
            return [x for x in parsed if isinstance(x, dict)]
    rows: list[dict] = []
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        rows.append(json.loads(line))
    return rows


def _http_post_compute_routes(
    body: dict,
    api_key: str,
    timeout: float = 60.0,
    *,
    field_mask: str = _GOOGLE_ROUTES_TRANSIT_FIELD_MASK,
) -> dict:
    """POST to Routes API ``computeRoutes`` (single origin → destination, e.g. TRANSIT)."""
    payload = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        GOOGLE_ROUTES_COMPUTE_ROUTES,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": field_mask,
            "User-Agent": "septa_transit_options/1.0",
        },
    )
    try:
        with _get_google_opener().open(req, timeout=timeout) as resp:
            raw = resp.read().decode()
    except urllib.error.HTTPError as e:
        try:
            err_body = e.read().decode(errors="replace")
        except Exception:
            err_body = str(e)
        raise RuntimeError(f"Routes computeRoutes HTTP {e.code}: {err_body}") from e
    return json.loads(raw)


def _lat_lng_location(lat: float, lng: float) -> dict:
    return {"location": {"latLng": {"latitude": lat, "longitude": lng}}}


def _parse_routes_api_duration_seconds(route: dict) -> int | None:
    dur = route.get("duration")
    if isinstance(dur, str) and dur.endswith("s"):
        try:
            return int(float(dur[:-1].strip()))
        except ValueError:
            return None
    return None


def _parse_schedule_time_to_minutes(s: str) -> int | None:
    """Parse SEPTA schedule strings like '2:34 PM' or '14:34' to minutes since midnight."""
    s = (s or "").strip()
    if not s or s == "?":
        return None
    for fmt in ("%I:%M%p", "%I:%M %p", "%I:%M:%S %p", "%I:%M:%S%p", "%H:%M", "%H:%M:%S"):
        try:
            t = datetime.strptime(s, fmt).time()
            return t.hour * 60 + t.minute
        except ValueError:
            continue
    return None


def _trip_minutes_from_dep_arr(dep: str, arr: str) -> int | None:
    a = _parse_schedule_time_to_minutes(dep)
    b = _parse_schedule_time_to_minutes(arr)
    if a is None or b is None:
        return None
    d = b - a
    if d < 0:
        d += 24 * 60
    if d > 12 * 60:
        return None
    return d


def _route_matrix_waypoint(lat: float, lng: float) -> dict:
    return {
        "waypoint": {
            "location": {
                "latLng": {"latitude": lat, "longitude": lng},
            },
        },
    }


def _routes_matrix_element_to_legacy(el: dict) -> dict | None:
    """Map Routes API matrix element to legacy Distance Matrix element shape."""
    if el.get("condition") == "ROUTE_NOT_FOUND":
        return None
    st = el.get("status") or {}
    code = st.get("code")
    if code is not None and int(code) != 0:
        return None
    dm = el.get("distanceMeters")
    if dm is None:
        return None
    dur = el.get("duration", "0s")
    if isinstance(dur, str):
        sec = float(dur.rstrip("s").strip() or 0)
    else:
        sec = 0.0
    return {
        "status": "OK",
        "distance": {"value": float(dm)},
        "duration": {"value": int(sec)},
    }


def _haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    c = 2 * math.asin(min(1.0, math.sqrt(a)))
    return _EARTH_MI * c


def _normalize_lat_lon_order(lat: float, lon: float) -> tuple[float, float]:
    """If args look like longitude/latitude were passed as --lat/--lon (GeoJSON order), swap."""
    in_philly_order = 39.2 <= lat <= 40.7 and -76.2 <= lon <= -74.3
    looks_swapped = 39.2 <= lon <= 40.7 and -76.2 <= lat <= -74.3
    if not in_philly_order and looks_swapped:
        return lon, lat
    return lat, lon


def _normalize_septa_list(data: object) -> list[dict]:
    if isinstance(data, list):
        if data and isinstance(data[0], dict) and data[0].get("error"):
            return []
        return [x for x in data if isinstance(x, dict)]
    return []


def _is_subway_station_sales_row(row: dict) -> bool:
    """True for MFL/BSL/NHSL station POIs in ``sales_locations`` (not token booths or offices)."""
    if row.get("location_type") != "sales_locations":
        return False
    n = (row.get("location_name") or "").strip()
    if not n:
        return False
    nl = n.lower()
    if "token" in nl or "sales office" in nl or "newsstand" in nl:
        return False
    if not any(tag in n for tag in ("(MFL)", "(BSL)", "(NHSL)")):
        return False
    return "station" in nl


def _as_subway_station_row(row: dict) -> dict:
    out = dict(row)
    out["location_type"] = "subway_stations"
    return out


def merge_septa_transit_locations(lat: float, lon: float) -> list[dict]:
    """Merge rail, subway, bus, and trolley POIs from a lat/lon grid (HTTP SEPTA API)."""
    seen: dict[str, dict] = {}
    for dlat in _GRID:
        for dlon in _GRID:
            try:
                raw = fetch_json(
                    "locations/get_locations.php",
                    {"lat": lat + dlat, "lon": lon + dlon},
                )
            except (urllib.error.HTTPError, urllib.error.URLError, json.JSONDecodeError):
                continue
            for row in _normalize_septa_list(raw):
                lt = row.get("location_type")
                if lt in SEPTA_TRANSIT_TYPES:
                    to_store = row
                elif _is_subway_station_sales_row(row):
                    to_store = _as_subway_station_row(row)
                else:
                    continue
                lid = str(to_store.get("location_id") or "")
                key = lid if lid else (
                    f"{to_store.get('location_name')}|{to_store.get('location_lat')}|{to_store.get('location_lon')}"
                )
                seen[key] = to_store
    return list(seen.values())


def _parse_lat_lon(row: dict) -> tuple[float, float] | None:
    try:
        return float(row["location_lat"]), float(row["location_lon"])
    except (KeyError, TypeError, ValueError):
        return None


def geocode_destination(
    address: str,
    api_key: str,
    *,
    origin_lat: float | None = None,
    origin_lng: float | None = None,
) -> tuple[float, float]:
    """Forward-geocode a destination; bias toward SEPTA/Philly when the query is ambiguous."""
    address = (address or "").strip()
    if not address:
        raise RuntimeError("Geocoding failed: empty address")

    def _forward(addr: str, extra: dict[str, str]) -> dict:
        params: dict[str, str] = {"address": addr, "key": api_key, "region": "us"}
        params.update(extra)
        q = urllib.parse.urlencode(params)
        return _http_get_json(f"{GOOGLE_GEOCODE}?{q}")

    def _coords(data: dict) -> tuple[float, float] | None:
        if data.get("status") == "OK" and data.get("results"):
            loc = data["results"][0]["geometry"]["location"]
            return float(loc["lat"]), float(loc["lng"])
        return None

    # SEPTA-centric order: lock to Philadelphia first (avoids e.g. Camden City Hall for
    # ambiguous names), then viewport bias, then global / explicit locality suffix.
    philly = {"components": "country:US|administrative_area:PA|locality:Philadelphia"}
    attempts: list[tuple[str, dict[str, str]]] = []
    attempts.append((address, philly))
    if origin_lat is not None and origin_lng is not None:
        d = 0.22  # ~15–20 km
        sw_lat, sw_lng = origin_lat - d, origin_lng - d
        ne_lat, ne_lng = origin_lat + d, origin_lng + d
        attempts.append((address, {"bounds": f"{sw_lat},{sw_lng}|{ne_lat},{ne_lng}"}))
    attempts.append((address, {}))
    attempts.append((f"{address}, Philadelphia, PA, USA", {}))

    last: dict | None = None
    for addr, extra in attempts:
        last = _forward(addr, extra)
        got = _coords(last)
        if got is not None:
            return got

    st = (last or {}).get("status", "?")
    msg = (last or {}).get("error_message", "").strip()
    extra_err = ""
    if st == "REQUEST_DENIED":
        extra_err = (
            " Enable Geocoding API (and billing if required) for this key in Google Cloud Console, "
            "or set GOOGLE_MAPS_API_KEY to a valid key."
        )
    raise RuntimeError(f"Geocoding failed: {st} {msg}{extra_err}")


_REVERSE_GEOCODE_PREFERRED_TYPES = frozenset(
    {
        "street_address",
        "premise",
        "subpremise",
        "route",
        "intersection",
        "neighborhood",
        "point_of_interest",
        "establishment",
    }
)


def _reverse_geocode_result_sort_key(
    lat: float,
    lng: float,
    r: dict,
) -> tuple[int, float]:
    """Prefer street-level results; then minimize squared distance from pin to returned location."""
    types = r.get("types")
    tset = set(types) if isinstance(types, list) else set()
    fa = (r.get("formatted_address") or "").strip()
    plus_only = "plus_code" in tset and not (tset & _REVERSE_GEOCODE_PREFERRED_TYPES)
    looks_like_plus = bool(re.match(r"^[A-Z0-9]{4}\+[A-Z0-9]{2,3}\b", fa))
    bad = 1 if (plus_only or looks_like_plus) else 0
    loc = r.get("geometry", {}).get("location") if isinstance(r.get("geometry"), dict) else None
    sq = 1e9
    if isinstance(loc, dict):
        try:
            rlat = float(loc["lat"])
            rlng = float(loc["lng"])
            sq = (rlat - lat) ** 2 + (rlng - lng) ** 2
        except (KeyError, TypeError, ValueError):
            pass
    return (bad, sq)


def reverse_geocode(lat: float, lng: float, api_key: str) -> str:
    """Resolve lat/lng to a formatted address (Geocoding API reverse lookup)."""
    q = urllib.parse.urlencode(
        {"latlng": f"{lat},{lng}", "key": api_key}
    )
    url = f"{GOOGLE_GEOCODE}?{q}"
    data = _http_get_json(url)
    st = data.get("status")
    results = data.get("results") if isinstance(data.get("results"), list) else []
    if st != "OK" or not results:
        return f"{lat:.6f}, {lng:.6f}"
    # Prefer street-level hits; among those, pick the geometry closest to the input pin (not just [0]).
    ranked = [r for r in results if isinstance(r, dict)]
    ranked.sort(key=lambda r: _reverse_geocode_result_sort_key(lat, lng, r))
    for r in ranked:
        fa = r.get("formatted_address")
        if isinstance(fa, str) and fa.strip():
            return fa.strip()
    return f"{lat:.6f}, {lng:.6f}"


EnrichedStop = tuple[
    float | None,
    dict,
    tuple[float, float],
    dict | None,
    dict | None,
]


def _enriched_item_key(item: EnrichedStop) -> str:
    _w, row, pt, _ew, _ed = item
    lid = str(row.get("location_id") or "").strip()
    if lid:
        return f"id:{lid}"
    return f"ll:{pt[0]:.6f},{pt[1]:.6f}"


def pick_top_diverse_stops(enriched: list[EnrichedStop], n: int) -> list[EnrichedStop]:
    """Include the nearest walk to each mode (rail, subway, bus, trolley) when possible, then fill."""
    if not enriched or n <= 0:
        return []
    by_type: dict[str, EnrichedStop | None] = {
        "rail_stations": None,
        "subway_stations": None,
        "bus_stops": None,
        "trolley_stops": None,
    }
    for item in enriched:
        lt = item[1].get("location_type")
        if lt in by_type and by_type[lt] is None:
            by_type[lt] = item

    mandatory = [
        by_type[k]
        for k in ("rail_stations", "subway_stations", "bus_stops", "trolley_stops")
        if by_type[k] is not None
    ]
    seen: set[str] = set()
    out: list[EnrichedStop] = []
    for item in mandatory:
        k = _enriched_item_key(item)
        if k not in seen:
            seen.add(k)
            out.append(item)
    for item in enriched:
        if len(out) >= n:
            break
        k = _enriched_item_key(item)
        if k in seen:
            continue
        seen.add(k)
        out.append(item)
    out.sort(key=lambda t: (t[0] is None, t[0] if t[0] is not None else 1e18))
    return out[:n]


def _flatten_transit_view_all(data: object) -> list[dict]:
    """Flatten TransitViewAll ``routes`` into a list of vehicle dicts."""
    out: list[dict] = []
    if not isinstance(data, dict):
        return out
    routes = data.get("routes")
    chunks: list[dict] = []
    if isinstance(routes, list):
        for item in routes:
            if isinstance(item, dict):
                chunks.append(item)
    elif isinstance(routes, dict):
        chunks.append(routes)
    for route_map in chunks:
        for _route_key, vehicles in route_map.items():
            if isinstance(vehicles, list):
                for v in vehicles:
                    if isinstance(v, dict):
                        out.append(v)
    return out


def _vehicle_serves_stop(stop_name: str, stop_id: str, v: dict) -> bool:
    """Match TransitView vehicle to a SEPTA locations stop (IDs often differ; names help)."""
    sid = str(stop_id or "").strip()
    nsid = str(v.get("next_stop_id") or "").strip()
    if sid and nsid and sid == nsid:
        return True
    nsn = (v.get("next_stop_name") or "").strip()
    sn = (stop_name or "").strip()
    if not nsn or not sn:
        return False
    a, b = sn.lower(), nsn.lower()
    if a == b or a in b or b in a:
        return True

    def tok(s: str) -> set[str]:
        return set(re.findall(r"[a-z0-9]+", s))

    ta, tb = tok(sn), tok(nsn)
    return len(ta & tb) >= 2


def septa_next_to_arrive_blurb(origin_station: str, dest_station: str, n: int = 4) -> str | None:
    """Next Regional Rail trips between two station names (NextToArrive API)."""
    origin_station = origin_station.strip()
    dest_station = dest_station.strip()
    if not origin_station or not dest_station:
        return None
    try:
        data = fetch_json(
            "NextToArrive/index.php",
            {"req1": origin_station, "req2": dest_station, "req3": n},
        )
    except (urllib.error.HTTPError, urllib.error.URLError, json.JSONDecodeError):
        return None
    if not isinstance(data, list) or not data:
        return None
    lines: list[str] = []
    idx = 0
    for row in data:
        if not isinstance(row, dict):
            continue
        idx += 1
        tr = row.get("orig_train", "?")
        line = row.get("orig_line", "?")
        dep = row.get("orig_departure_time", "?")
        arr = row.get("orig_arrival_time", "?")
        delay = row.get("orig_delay", "?")
        trip_m = _trip_minutes_from_dep_arr(str(dep), str(arr))
        dur_s = f" · ~{trip_m} min on this train" if trip_m is not None else ""
        lines.append(
            f"Train {idx}: {line} train {tr} · dep {dep} arr {arr} · schedule variance {delay}{dur_s}"
        )
        if idx >= n:
            break
    return "\n".join(lines) if lines else None


def septa_arrivals_blurb(station: str, results: int = 4) -> str | None:
    """Next departures at a Regional Rail station (Arrivals API)."""
    station = station.strip()
    if not station:
        return None
    try:
        data = fetch_json(
            "Arrivals/index.php",
            {"station": station, "results": results},
        )
    except (urllib.error.HTTPError, urllib.error.URLError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict) or not data:
        return None
    lines: list[str] = []
    n = 0
    for _header, blocks in data.items():
        if not isinstance(blocks, list):
            continue
        for block in blocks:
            if not isinstance(block, dict):
                continue
            for _direction, trains in block.items():
                if not isinstance(trains, list):
                    continue
                for t in trains:
                    if not isinstance(t, dict):
                        continue
                    n += 1
                    line = t.get("line", "?")
                    dest = t.get("destination", "?")
                    status = t.get("status", "?")
                    lines.append(f"Train {n}: {line} → {dest} · status {status}")
                    if n >= results:
                        break
                if n >= results:
                    break
            if n >= results:
                break
        if n >= results:
            break
    return "\n".join(lines[:results]) if lines else None


def septa_transit_view_blurb(
    stop_name: str,
    stop_id: str,
    vehicles: list[dict],
    limit: int = 4,
    vehicle_kind: str = "Bus",
) -> str | None:
    """Live buses/trolleys whose next stop matches this stop (TransitViewAll)."""
    matches: list[dict] = []
    for v in vehicles:
        if _vehicle_serves_stop(stop_name, stop_id, v):
            matches.append(v)
    if not matches:
        return None

    def sort_key(v: dict) -> float:
        raw = v.get("Offset_sec", "0")
        try:
            return abs(float(raw))
        except (TypeError, ValueError):
            return 0.0

    matches.sort(key=sort_key)
    lines: list[str] = []
    for i, v in enumerate(matches[:limit], start=1):
        rid = v.get("route_id", "?")
        dest = v.get("destination", "?")
        late = v.get("late", "?")
        lines.append(
            f"{vehicle_kind} {i}: Route {rid} → {dest} · timetable offset {late} min "
            f"(negative = early, SEPTA)"
        )
    return "\n".join(lines)


def septa_trip_info_for_stop(
    row: dict,
    destination_query: str,
    transit_view_all: object,
) -> str:
    """Short SEPTA schedule / live info toward the destination."""
    lt = row.get("location_type") or ""
    name = (row.get("location_name") or "").strip()
    lid = str(row.get("location_id") or "").strip()

    if lt == "rail_stations":
        nta = septa_next_to_arrive_blurb(name, destination_query, n=4)
        if nta:
            return nta
        arr = septa_arrivals_blurb(name, results=4)
        if arr:
            return f"Other departures at this station:\n{arr}"
        return "No Regional Rail schedule for this station name (check spelling)."

    if lt == "subway_stations":
        veh = _flatten_transit_view_all(transit_view_all)
        tv = septa_transit_view_blurb(name, lid, veh, limit=4, vehicle_kind="Bus")
        if tv:
            return "Live vehicles (may include bus routes near the station):\n" + tv
        line = "MFL/BSL/NHSL"
        if "(MFL)" in name:
            line = "MFL"
        elif "(BSL)" in name:
            line = "BSL"
        elif "(NHSL)" in name:
            line = "NHSL"
        return (
            f"Subway ({line}): use the Google Transit time above; platform displays / SEPTA app "
            f"for next trains."
        )

    if lt == "bus_stops":
        veh = _flatten_transit_view_all(transit_view_all)
        tv = septa_transit_view_blurb(name, lid, veh, limit=4, vehicle_kind="Bus")
        if tv:
            return tv
        return f"No live buses matched this stop ({name}, id {lid})."

    if lt == "trolley_stops":
        veh = _flatten_transit_view_all(transit_view_all)
        tv = septa_transit_view_blurb(name, lid, veh, limit=4, vehicle_kind="Trolley")
        if tv:
            return tv
        return f"No live trolleys matched this stop ({name}, id {lid})."

    return "—"


def route_matrix(
    origin_lat: float,
    origin_lng: float,
    dest_points: list[tuple[float, float]],
    api_key: str,
    travel_mode: str,
) -> list[dict | None]:
    """Road-network distance & duration via Routes API ``computeRouteMatrix`` (walk or drive)."""
    if not dest_points:
        return []
    out: list[dict | None] = []
    origin = _route_matrix_waypoint(origin_lat, origin_lng)
    for i in range(0, len(dest_points), MAX_MATRIX_DESTS):
        chunk = dest_points[i : i + MAX_MATRIX_DESTS]
        body: dict[str, object] = {
            "origins": [origin],
            "destinations": [_route_matrix_waypoint(la, lo) for la, lo in chunk],
            "travelMode": travel_mode,
        }
        try:
            rows = _http_post_routes_matrix(body, api_key)
        except (urllib.error.URLError, json.JSONDecodeError) as e:
            raise RuntimeError(f"Routes computeRouteMatrix failed: {e}") from e
        by_dest: dict[int, dict] = {}
        for r in rows:
            di = r.get("destinationIndex")
            if isinstance(di, int):
                by_dest[di] = r
        for j in range(len(chunk)):
            el = by_dest.get(j)
            if el is None:
                out.append(None)
                continue
            legacy = _routes_matrix_element_to_legacy(el)
            out.append(legacy)
    return out


def _format_duration_seconds(sec: int | float) -> str:
    sec = int(sec)
    if sec < 60:
        return "< 1 min"
    if sec < 3600:
        return f"{sec // 60} min"
    h, m = sec // 3600, (sec % 3600) // 60
    return f"{h} hr {m} min"


def _format_distance_meters(m: int | float) -> str:
    m = float(m)
    if m < 1609:
        return f"{m * 3.28084:.0f} ft ({m:.0f} m)"
    return f"{m / 1609.344:.2f} mi"


_PHILADELPHIA_TZ = ZoneInfo("America/New_York")


def _format_clock_et(dt: datetime) -> str:
    s = dt.strftime("%I:%M %p %Z")
    if len(s) > 1 and s[0] == "0" and s[1] != ":":
        s = s[1:]
    return s


def _parse_rfc3339_utc(s: str | None) -> datetime | None:
    if not s or not isinstance(s, str):
        return None
    t = s.strip()
    if t.endswith("Z"):
        t = t[:-1] + "+00:00"
    try:
        return datetime.fromisoformat(t)
    except ValueError:
        return None


def _clock_et_from_rfc3339(s: str | None) -> str | None:
    dt = _parse_rfc3339_utc(s)
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return _format_clock_et(dt.astimezone(_PHILADELPHIA_TZ))


@dataclass(frozen=True)
class TransitRideInfo:
    """Google Transit route from stop → destination: duration and per-vehicle depart/arrive times."""

    duration_sec: int | None
    distance_m: float | None
    first_departure_clock_et: str | None
    last_arrival_clock_et: str | None
    segment_labels: tuple[str, ...]


def _transit_segment_labels_from_route(route: dict) -> tuple[str, ...]:
    """One label per transit step: line name and leave → arrive in Philadelphia time."""
    labels: list[str] = []
    for leg in route.get("legs") or []:
        if not isinstance(leg, dict):
            continue
        for step in leg.get("steps") or []:
            if not isinstance(step, dict):
                continue
            td = step.get("transitDetails")
            if not isinstance(td, dict):
                continue
            sd = td.get("stopDetails")
            if not isinstance(sd, dict):
                continue
            dep = sd.get("departureTime")
            arr = sd.get("arrivalTime")
            dep_c = _clock_et_from_rfc3339(dep) if isinstance(dep, str) else None
            arr_c = _clock_et_from_rfc3339(arr) if isinstance(arr, str) else None
            tl = td.get("transitLine")
            line_name = "Transit"
            if isinstance(tl, dict):
                ns = tl.get("nameShort")
                nm = tl.get("name")
                if isinstance(ns, str) and ns.strip():
                    line_name = ns.strip()
                elif isinstance(nm, str) and nm.strip():
                    line_name = nm.strip()
            if dep_c and arr_c:
                labels.append(f"{line_name}: {dep_c} → {arr_c}")
            elif dep_c:
                labels.append(f"{line_name}: leaves {dep_c}")
            elif arr_c:
                labels.append(f"{line_name}: arrives {arr_c}")
    return tuple(labels)


def transit_trip_to_destination_info(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    api_key: str,
) -> TransitRideInfo | None:
    """Parse Google Transit ``computeRoutes`` result: duration, distance, and segment times."""
    body = {
        "origin": _lat_lng_location(origin_lat, origin_lng),
        "destination": _lat_lng_location(dest_lat, dest_lng),
        "travelMode": "TRANSIT",
        "departureTime": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    data = _http_post_compute_routes(body, api_key)
    routes = data.get("routes")
    if not isinstance(routes, list) or not routes:
        return None
    r0 = routes[0]
    if not isinstance(r0, dict):
        return None
    sec = _parse_routes_api_duration_seconds(r0)
    dist_m = r0.get("distanceMeters")
    dm: float | None = float(dist_m) if isinstance(dist_m, (int, float)) else None
    segs = _transit_segment_labels_from_route(r0)
    first_dep: str | None = None
    last_arr: str | None = None
    for leg in r0.get("legs") or []:
        if not isinstance(leg, dict):
            continue
        for step in leg.get("steps") or []:
            if not isinstance(step, dict):
                continue
            td = step.get("transitDetails")
            if not isinstance(td, dict):
                continue
            sd = td.get("stopDetails")
            if not isinstance(sd, dict):
                continue
            dep = sd.get("departureTime")
            arr = sd.get("arrivalTime")
            if isinstance(dep, str) and first_dep is None:
                first_dep = _clock_et_from_rfc3339(dep)
            if isinstance(arr, str):
                last_arr = _clock_et_from_rfc3339(arr)
    return TransitRideInfo(
        duration_sec=sec,
        distance_m=dm,
        first_departure_clock_et=first_dep,
        last_arrival_clock_et=last_arr,
        segment_labels=segs,
    )


def _next_vehicle_eta_line(stop_name: str, stop_id: str, vehicles: list[dict]) -> str | None:
    matches = [v for v in vehicles if _vehicle_serves_stop(stop_name, stop_id, v)]
    if not matches:
        return None

    def sk(v: dict) -> float:
        try:
            return abs(float(v.get("Offset_sec", 0)))
        except (TypeError, ValueError):
            return 0.0

    matches.sort(key=sk)
    v = matches[0]
    try:
        sec = float(v.get("Offset_sec", 0))
    except (TypeError, ValueError):
        return None
    late = v.get("late", "?")
    rid = v.get("route_id", "?")
    dest = v.get("destination", "?")
    t = datetime.now(_PHILADELPHIA_TZ) + timedelta(seconds=sec)
    clock = _format_clock_et(t)
    return (
        f"Next vehicle here in ~{_format_duration_seconds(sec)} (~{clock}) · "
        f"Route {rid} → {dest} · delay {late} min vs timetable"
    )


def transit_trip_to_destination_seconds(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    api_key: str,
) -> int | None:
    """Return Google Transit duration (seconds) from stop → destination, or ``None`` if unavailable."""
    try:
        info = transit_trip_to_destination_info(
            origin_lat, origin_lng, dest_lat, dest_lng, api_key
        )
    except RuntimeError:
        return None
    return info.duration_sec if info else None


def transit_trip_to_destination_line(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    api_key: str,
) -> str:
    """
    Estimated time from stop → destination using Google Transit (bus / rail / subway as routed),
    including scheduled leave/arrive times per vehicle when the API returns them.
    """
    try:
        info = transit_trip_to_destination_info(
            origin_lat, origin_lng, dest_lat, dest_lng, api_key
        )
    except RuntimeError as e:
        return f"Unavailable ({e})"
    if info is None:
        return (
            "No transit route returned (try another stop or time; enable Routes API Transit "
            "for your key)."
        )
    sec = info.duration_sec
    if sec is None:
        return "Transit route returned without duration."
    dist_s = ""
    if info.distance_m is not None:
        dist_s = f" · {_format_distance_meters(info.distance_m)}"
    time_bits: list[str] = []
    if info.segment_labels:
        time_bits.append(" · ".join(info.segment_labels))
    elif info.first_departure_clock_et and info.last_arrival_clock_et:
        time_bits.append(
            f"Board first vehicle ~{info.first_departure_clock_et} · "
            f"exit at destination ~{info.last_arrival_clock_et}"
        )
    elif info.first_departure_clock_et:
        time_bits.append(f"Board first vehicle ~{info.first_departure_clock_et}")
    elif info.last_arrival_clock_et:
        time_bits.append(f"Arrive at destination ~{info.last_arrival_clock_et}")
    times_s = f" · {' · '.join(time_bits)}" if time_bits else ""
    return (
        f"About {_format_duration_seconds(sec)} total{dist_s}{times_s} "
        f"(Google Transit: this stop → destination)"
    )


def _format_google_route_leg(
    el: dict | None,
    approx_m: float | None,
    user_lat: float,
    user_lng: float,
    sla: float,
    slo: float,
    *,
    straight_label: str,
) -> str:
    """Format one access leg (walk or drive) from Google matrix element or fallbacks."""
    if el and el.get("status") == "OK" and "distance" in el and "duration" in el:
        wd = el["distance"]["value"]
        wt = el["duration"]["value"]
        return f"{_format_distance_meters(wd)} · {_format_duration_seconds(wt)}"
    if approx_m is not None:
        return f"~{_format_distance_meters(approx_m)}"
    return f"~{_haversine_miles(user_lat, user_lng, sla, slo):.2f} mi ({straight_label})"


def run(
    user_lat: float,
    user_lng: float,
    destination: str,
    n: int,
    api_key: str,
    transport: str = "all",
) -> int:
    start_place = reverse_geocode(user_lat, user_lng, api_key)
    dest_lat, dest_lng = geocode_destination(
        destination, api_key, origin_lat=user_lat, origin_lng=user_lng
    )

    rows = merge_septa_transit_locations(user_lat, user_lng)
    rows = filter_rows_by_transport(rows, transport)
    if not rows:
        print(
            f"No SEPTA stops ({transport_filter_label(transport)}) near that location.",
            file=sys.stderr,
        )
        return 1

    scored: list[tuple[float, dict, tuple[float, float]]] = []
    for row in rows:
        coords = _parse_lat_lon(row)
        if coords is None:
            continue
        la, lo = coords
        scored.append((_haversine_miles(user_lat, user_lng, la, lo), row, (la, lo)))
    scored.sort(key=lambda t: t[0])

    nearest_subway: tuple[float, dict, tuple[float, float]] | None = None
    if transport in ("all", "subway"):
        for t in scored:
            if t[1].get("location_type") == "subway_stations":
                nearest_subway = t
                break

    def _scored_identity(
        item: tuple[float, dict, tuple[float, float]],
    ) -> tuple[str, float, float]:
        _d, row, pt = item
        return (str(row.get("location_id") or ""), round(pt[0], 6), round(pt[1], 6))

    scored = scored[:MAX_CANDIDATES]
    if nearest_subway is not None:
        top_ids = {_scored_identity(t) for t in scored}
        if _scored_identity(nearest_subway) not in top_ids:
            scored = list(scored[:-1]) + [nearest_subway]

    points = [c[2] for c in scored]
    try:
        matrix_walk = route_matrix(user_lat, user_lng, points, api_key, "WALK")
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 1

    if len(matrix_walk) != len(scored):
        print("Internal error: walking matrix size mismatch.", file=sys.stderr)
        return 1

    try:
        matrix_drive = route_matrix(user_lat, user_lng, points, api_key, "DRIVE")
    except RuntimeError as e:
        print(f"Warning: driving distances unavailable ({e}).", file=sys.stderr)
        matrix_drive = [None] * len(scored)

    if len(matrix_drive) != len(scored):
        print("Internal error: driving matrix size mismatch.", file=sys.stderr)
        return 1

    enriched: list[EnrichedStop] = []
    for (h_mi, row, pt), el_w, el_d in zip(scored, matrix_walk, matrix_drive):
        walk_m = None
        if el_w and el_w.get("status") == "OK" and "distance" in el_w:
            walk_m = float(el_w["distance"]["value"])
        enriched.append((walk_m, row, pt, el_w, el_d))

    enriched.sort(key=lambda t: (t[0] is None, t[0] if t[0] is not None else 0.0))
    top = pick_top_diverse_stops(enriched, n)

    try:
        transit_view_all = fetch_json("TransitViewAll/index.php")
    except (urllib.error.HTTPError, urllib.error.URLError, json.JSONDecodeError):
        transit_view_all = {}

    dest_display = destination.strip()
    rev = reverse_geocode(dest_lat, dest_lng, api_key)
    if rev and rev != f"{dest_lat:.6f}, {dest_lng:.6f}":
        dest_display = rev

    now_et = _format_clock_et(datetime.now(_PHILADELPHIA_TZ))
    veh_flat = _flatten_transit_view_all(transit_view_all)

    print()
    print("FROM (your current location)")
    print(f"  {start_place}")
    print(f"  {user_lat:.6f}, {user_lng:.6f}")
    print()
    print("TO (your destination)")
    print(f"  {dest_display}")
    print(f"  {dest_lat:.6f}, {dest_lng:.6f}")
    print()
    print(f"Now (Philadelphia time): {now_et}")
    print(f"Transport filter: {transport_filter_label(transport)}")
    print(f"Nearest SEPTA stops · showing {len(top)}")
    print("—" * 52)
    for i, (walk_m, row, (sla, slo), el_w, el_d) in enumerate(top, 1):
        name = row.get("location_name") or "(unnamed)"
        lt = row.get("location_type") or "?"
        lt_human = TYPE_LABEL.get(lt, lt)
        lid = str(row.get("location_id") or "").strip()

        walk_s = _format_google_route_leg(
            el_w,
            walk_m,
            user_lat,
            user_lng,
            sla,
            slo,
            straight_label="approx. straight-line; walking route unavailable",
        )
        drive_m = None
        if el_d and el_d.get("status") == "OK" and "distance" in el_d:
            drive_m = float(el_d["distance"]["value"])
        drive_s = _format_google_route_leg(
            el_d,
            drive_m,
            user_lat,
            user_lng,
            sla,
            slo,
            straight_label="approx. straight-line; driving route unavailable",
        )

        trip_s = septa_trip_info_for_stop(row, destination, transit_view_all)
        dest_query = destination.strip()
        transit_line = transit_trip_to_destination_line(sla, slo, dest_lat, dest_lng, api_key)
        eta_line = _next_vehicle_eta_line(name, lid, veh_flat)

        print(f"{i}. {name} · {lt_human}")
        print(f"   Walk to stop: {walk_s}")
        print(f"   Drive to stop: {drive_s}")
        if lt in ("bus_stops", "trolley_stops") and eta_line:
            print(f"   {eta_line}")
        elif lt == "rail_stations":
            print("   Next train: see SEPTA lines below (scheduled departures).")
        elif lt == "subway_stations":
            print("   Next train: use platform signs; trip time below is Google Transit.")
        else:
            print("   Next vehicle: see SEPTA lines below.")
        print(f"   Ride from this stop to destination ({dest_query}): {transit_line}")
        print("   More detail (routes, delays, schedules):")
        for part in trip_s.splitlines():
            print(f"     {part}")
        if i < len(top):
            print()

    print()
    return 0


def main() -> int:
    p = argparse.ArgumentParser(
        description="From your lat/lon, find nearest SEPTA stops and trip info toward a destination.",
        epilog=(
            "Example:  %(prog)s --lat 39.9545 --lon -75.1932 -d \"City Hall\" -n 5\n"
            "          %(prog)s ... --transport bus\n"
            "Omit --lat/--lon/-d to enter values interactively."
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument(
        "--lat",
        type=float,
        default=None,
        metavar="LAT",
        help="your latitude (device / current location)",
    )
    p.add_argument(
        "--lon",
        type=float,
        default=None,
        metavar="LON",
        help="your longitude",
    )
    p.add_argument(
        "-d",
        "--destination",
        default=None,
        metavar="DEST",
        help="where you want to go (place name or address for Google Maps)",
    )
    p.add_argument(
        "-n",
        type=int,
        default=5,
        metavar="N",
        help="how many stops to list (default 5)",
    )
    p.add_argument(
        "--transport",
        "--mode",
        choices=TRANSPORT_CHOICES,
        default="all",
        metavar="MODE",
        help=(
            "which modes to include: all (default), bus, trolley, subway, or train (Regional Rail)"
        ),
    )
    args = p.parse_args()

    lat, lon, dest = args.lat, args.lon, args.destination
    if lat is None or lon is None or dest is None:
        print("Current location (latitude, longitude), then destination.\n")
        if lat is None:
            lat = float(input("Latitude:  ").strip())
        if lon is None:
            lon = float(input("Longitude: ").strip())
        if dest is None:
            dest = input("Destination (name or address): ").strip()

    dest = (dest or "").strip()
    if not dest:
        print("Destination is required.", file=sys.stderr)
        return 2
    before = (lat, lon)
    lat, lon = _normalize_lat_lon_order(lat, lon)
    if (lat, lon) != before:
        print(
            "Note: treated input as longitude, latitude and swapped to latitude, longitude "
            f"(now {lat:.6f}, {lon:.6f}).",
            file=sys.stderr,
        )
    if not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
        print("Latitude must be [-90, 90] and longitude [-180, 180].", file=sys.stderr)
        return 2
    if args.n <= 0:
        print("-n must be positive.", file=sys.stderr)
        return 2

    key = _load_google_maps_key()
    try:
        return run(lat, lon, dest, args.n, key, transport=args.transport)
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 1
    except urllib.error.HTTPError as e:
        print(f"HTTP error: {e}", file=sys.stderr)
        return 1
    except urllib.error.URLError as e:
        print(f"Network error: {e}", file=sys.stderr)
        err = str(e.reason) if getattr(e, "reason", None) else str(e)
        if "CERTIFICATE_VERIFY_FAILED" in err or "SSL" in err:
            print(
                "Hint: install CA certs, e.g. `pip3 install --user certifi`, "
                "or set SSL_CERT_FILE to a PEM bundle.",
                file=sys.stderr,
            )
        return 1
    except json.JSONDecodeError as e:
        print(f"JSON error: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
