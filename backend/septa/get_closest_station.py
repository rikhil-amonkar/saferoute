#!/usr/bin/env python3
"""
Find the closest SEPTA Regional Rail station to a latitude/longitude.

Uses the same public API base as get_train_timings.py (www3.septa.org/api).
NextToArrive does not expose coordinates; station positions come from:

  GET locations/get_locations.php?lat=...&lon=...

Documentation hub: http://api.septa.org/

For Google Maps + walking/transit to a destination and ranked rail/bus/trolley stops,
see septa_transit_options.py in this folder.
"""

from __future__ import annotations

import json
import math
import pathlib
import sys
import urllib.error

# Allow `python path/to/get_closest_station.py` to import sibling get_train_timings
_septa_dir = pathlib.Path(__file__).resolve().parent
if str(_septa_dir) not in sys.path:
    sys.path.insert(0, str(_septa_dir))

from get_train_timings import fetch_json  # noqa: E402

RAIL_TYPE = "rail_stations"
# Degrees (~0.3 mi per 0.004° lat near Philly). Grid covers ±~1 mi so dense
# areas still surface Regional Rail when the nearest 50 POIs are all bus stops.
_GRID = (-0.008, -0.004, 0.0, 0.004, 0.008)
_EARTH_MI = 3958.8


def _haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    c = 2 * math.asin(min(1.0, math.sqrt(a)))
    return _EARTH_MI * c


def _parse_lat_lon(row: dict) -> tuple[float, float] | None:
    try:
        la = float(row["location_lat"])
        lo = float(row["location_lon"])
    except (KeyError, TypeError, ValueError):
        return None
    return la, lo


def _normalize_response(data: object) -> list[dict]:
    if isinstance(data, list):
        if data and isinstance(data[0], dict) and "error" in data[0]:
            return []
        return [x for x in data if isinstance(x, dict)]
    return []


def _merge_rail_stations(lat: float, lon: float) -> list[dict]:
    """Collect Regional Rail stops near (lat, lon).

    The API returns only the nearest ~50 POIs per query; in dense areas those can all be
    bus stops, so we query a small lat/lon grid and merge ``rail_stations`` entries.
    """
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
            for row in _normalize_response(raw):
                if row.get("location_type") != RAIL_TYPE:
                    continue
                lid = str(row.get("location_id") or "")
                key = lid if lid else f"{row.get('location_name')}|{row.get('location_lat')}"
                seen[key] = row
    return list(seen.values())


def closest_regional_rail_station(lat: float, lon: float) -> tuple[dict, float] | None:
    """Return (station_row, distance_miles) for the nearest Regional Rail station, or None."""
    candidates = _merge_rail_stations(lat, lon)
    best: dict | None = None
    best_mi = float("inf")
    for row in candidates:
        coords = _parse_lat_lon(row)
        if coords is None:
            continue
        sla, slo = coords
        d = _haversine_miles(lat, lon, sla, slo)
        if d < best_mi:
            best_mi = d
            best = row
    if best is None:
        return None
    return best, best_mi


def main() -> int:
    raw_lat = input("Latitude: ").strip()
    raw_lon = input("Longitude: ").strip()
    try:
        lat = float(raw_lat)
        lon = float(raw_lon)
    except ValueError:
        print("Latitude and longitude must be numbers (e.g. 39.9526, -75.1652).", file=sys.stderr)
        return 2

    if not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
        print("Latitude must be [-90, 90], longitude [-180, 180].", file=sys.stderr)
        return 2

    try:
        result = closest_regional_rail_station(lat, lon)
    except urllib.error.HTTPError as e:
        print(f"HTTP error: {e}", file=sys.stderr)
        return 1
    except urllib.error.URLError as e:
        print(f"Network error: {e}", file=sys.stderr)
        return 1
    except json.JSONDecodeError as e:
        print(f"Bad JSON from API: {e}", file=sys.stderr)
        return 1

    if result is None:
        print("No Regional Rail stations returned near that point.")
        return 1

    row, dist_mi = result
    name = row.get("location_name", "?")
    lid = row.get("location_id", "?")
    sla = row.get("location_lat", "?")
    slo = row.get("location_lon", "?")
    print()
    print(f"Closest Regional Rail station: {name}")
    print(f"  Distance (approx.): {dist_mi:.2f} miles from your point")
    print(f"  Station coordinates: {sla}, {slo}")
    print(f"  SEPTA location_id: {lid}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
