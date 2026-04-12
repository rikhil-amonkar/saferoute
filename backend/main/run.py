#!/usr/bin/env python3
"""
SafeRoute Combined Backend — unified JSON output from all backend components.

Collects crime safety scores, SEPTA transit options (rail, subway, bus, trolley),
and rideshare fare estimates for a trip between two named locations in Philadelphia.

Usage:
    python run.py --start "30th Street Station" --end "City Hall"
    python run.py                                    # interactive prompts
"""

from __future__ import annotations

import argparse
import concurrent.futures
import functools
import importlib.util
import json
import os
import pathlib
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

_MAIN_DIR = pathlib.Path(__file__).resolve().parent
_BACKEND_DIR = _MAIN_DIR.parent
_REPO_ROOT = _BACKEND_DIR.parent

try:
    from dotenv import load_dotenv

    load_dotenv(_REPO_ROOT / ".env")
except ImportError:
    pass

_SEPTA_DIR = _BACKEND_DIR / "septa"
_FARES_DIR = _BACKEND_DIR / "fares"

for d in (_SEPTA_DIR, str(_SEPTA_DIR)):
    if d not in sys.path:
        sys.path.insert(0, str(d))

from septa_transit_options import (  # noqa: E402
    MAX_CANDIDATES,
    TYPE_LABEL,
    _flatten_transit_view_all,
    _format_distance_meters,
    _format_duration_seconds,
    _haversine_miles,
    _load_google_maps_key,
    _next_vehicle_eta_line,
    _normalize_lat_lon_order,
    _parse_lat_lon,
    filter_rows_by_transport,
    geocode_destination,
    merge_septa_transit_locations,
    pick_top_diverse_stops,
    reverse_geocode,
    route_matrix,
    septa_next_to_arrive_blurb,
    septa_arrivals_blurb,
    septa_transit_view_blurb,
    septa_trip_info_for_stop,
    transit_trip_to_destination_info,
)
from get_train_timings import fetch_json  # noqa: E402
from get_closest_station import closest_regional_rail_station  # noqa: E402

_FARES_FILE = _FARES_DIR / "philly-fare-api"


def _load_fares_module():
    import importlib.machinery
    loader = importlib.machinery.SourceFileLoader("fares", str(_FARES_FILE))
    spec = importlib.util.spec_from_loader("fares", loader, origin=str(_FARES_FILE))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


fares_mod = _load_fares_module()

PHILADELPHIA_TZ = ZoneInfo("America/New_York")


# ---------------------------------------------------------------------------
# Crime API
# ---------------------------------------------------------------------------
def call_crime_api(
    start: str,
    end: str,
    port: int | str = 8000,
    *,
    start_lat: float | None = None,
    start_lng: float | None = None,
    end_lat: float | None = None,
    end_lng: float | None = None,
) -> dict:
    """POST /calculate-score. Pass coordinates when already geocoded to skip extra Google Geocoding in Crime API."""
    url = f"http://localhost:{port}/calculate-score"
    payload: dict = {"start": start, "end": end}
    if start_lat is not None and start_lng is not None:
        payload["start_coords"] = {"lat": start_lat, "lng": start_lng}
    if end_lat is not None and end_lng is not None:
        payload["end_coords"] = {"lat": end_lat, "lng": end_lng}
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        try:
            err_body = json.loads(e.read().decode())
            return err_body
        except Exception:
            return {"success": False, "error": f"Crime API HTTP {e.code}"}
    except urllib.error.URLError as e:
        return {
            "success": False,
            "error": f"Crime API unreachable (is it running on port {port}?): {e}",
        }
    except Exception as e:
        return {"success": False, "error": str(e)}


def call_crime_rideshare_score(
    pickup_lat: float,
    pickup_lng: float,
    dropoff_lat: float,
    dropoff_lng: float,
    drive_polyline: list,
    drive_distance_m: float | None,
    port: int | str = 8000,
) -> dict:
    """POST /score-rideshare — crime near pickup & drop-off only (station-style buffers; no corridor along the drive)."""
    url = f"http://localhost:{port}/score-rideshare"
    payload = {
        "pickup": {"lat": pickup_lat, "lng": pickup_lng},
        "dropoff": {"lat": dropoff_lat, "lng": dropoff_lng},
        "drive_polyline": drive_polyline or [],
        "drive_distance_m": drive_distance_m,
    }
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        try:
            err_body = json.loads(e.read().decode())
            return err_body
        except Exception:
            return {"success": False, "error": f"Crime API HTTP {e.code}"}
    except urllib.error.URLError as e:
        return {
            "success": False,
            "error": f"Crime API unreachable (is it running on port {port}?): {e}",
        }
    except Exception as e:
        return {"success": False, "error": str(e)}


def enrich_fares_rideshare_safety(
    fares_section: dict,
    start_lat: float,
    start_lng: float,
    end_lat: float,
    end_lng: float,
    port: int | str,
) -> dict:
    rs = fares_section.get("rideshare")
    if not rs:
        return fares_section
    poly = rs.get("drive_polyline") or []
    dist_m = rs.get("drive_distance_m")
    data = call_crime_rideshare_score(
        start_lat,
        start_lng,
        end_lat,
        end_lng,
        poly,
        dist_m,
        port=port,
    )
    if data.get("success"):
        out = {k: v for k, v in data.items() if k != "success"}
        rs["safety"] = out
    else:
        print(f"  [rideshare safety] {data.get('error', 'unknown')}")
    fares_section["rideshare"] = rs
    return fares_section


# ---------------------------------------------------------------------------
# Build safety section
# ---------------------------------------------------------------------------
def _parse_route_block(route_raw: dict) -> dict:
    walk_dist_m = route_raw.get("distance_meters")
    walk_dur_s = route_raw.get("duration_seconds")
    return {
        "polyline_coordinates": route_raw.get("polyline_coordinates", []),
        "route_segments": route_raw.get("route_segments", []),
        "distance_meters": walk_dist_m,
        "distance_miles": round(walk_dist_m * 0.000621371, 2) if walk_dist_m else None,
        "duration_seconds": walk_dur_s,
        "duration_minutes": round(walk_dur_s / 60, 1) if walk_dur_s else None,
        "buffer_radius_m": route_raw.get("buffer_radius_m", 50),
    }


def build_safety_section(crime_data: dict) -> dict:
    if not crime_data.get("success"):
        return {
            "available": False,
            "error": crime_data.get("error", "Unknown error"),
        }

    route_raw = crime_data.get("route") or {}

    section = {
        "available": True,
        "routes_analyzed": crime_data.get("routes_analyzed", 1),
        "same_route": crime_data.get("same_route", True),
        "score": crime_data.get("score"),
        "badge": crime_data.get("badge"),
        "base_safety_score": crime_data.get("base_safety_score"),
        "time_of_day": crime_data.get("time_of_day"),
        "travel_mode": crime_data.get("travel_mode", "walking"),
        "transit_segments": crime_data.get("transit_segments", []),
        "transit_label": crime_data.get("transit_label"),
        "walking_time_estimate": crime_data.get("time_estimate"),
        "walking_distance": crime_data.get("distance"),
        "walking_route": _parse_route_block(route_raw),
        "incident_summary": crime_data.get("incident_summary", {}),
        "danger_zones": crime_data.get("danger_zones", []),
        "incidents": crime_data.get("incidents", []),
    }

    safest_raw = crime_data.get("safest_route")
    if safest_raw:
        sr = safest_raw.get("route") or {}
        section["safest_route"] = {
            "score": safest_raw.get("score"),
            "badge": safest_raw.get("badge"),
            "base_safety_score": safest_raw.get("base_safety_score"),
            "time_of_day": safest_raw.get("time_of_day"),
            "travel_mode": safest_raw.get("travel_mode", "walking"),
            "transit_segments": safest_raw.get("transit_segments", []),
            "transit_label": safest_raw.get("transit_label"),
            "walking_time_estimate": safest_raw.get("time_estimate"),
            "walking_distance": safest_raw.get("distance"),
            "walking_route": _parse_route_block(sr),
            "incident_summary": safest_raw.get("incident_summary", {}),
            "danger_zones": safest_raw.get("danger_zones", []),
        }

    alts = crime_data.get("sidebar_alternatives")
    if alts:
        section["sidebar_alternatives"] = []
        for item in alts:
            rr = item.get("route") or {}
            section["sidebar_alternatives"].append(
                {
                    "id": item.get("id"),
                    "score": item.get("score"),
                    "badge": item.get("badge"),
                    "base_safety_score": item.get("base_safety_score"),
                    "time_of_day": item.get("time_of_day"),
                    "travel_mode": item.get("travel_mode", "walking"),
                    "transit_segments": item.get("transit_segments", []),
                    "transit_label": item.get("transit_label"),
                    "walking_time_estimate": item.get("time_estimate"),
                    "walking_distance": item.get("distance"),
                    "walking_route": _parse_route_block(rr),
                    "incident_summary": item.get("incident_summary", {}),
                    "danger_zones": item.get("danger_zones", []),
                }
            )

    return section


# ---------------------------------------------------------------------------
# Build transit section
# ---------------------------------------------------------------------------
DEFAULT_TRANSIT_STOPS = 4


def build_transit_data(
    user_lat: float,
    user_lng: float,
    dest_lat: float,
    dest_lng: float,
    destination_query: str,
    api_key: str,
    n: int = DEFAULT_TRANSIT_STOPS,
    transport: str = "all",
) -> dict:
    rows = merge_septa_transit_locations(user_lat, user_lng)
    rows = filter_rows_by_transport(rows, transport)

    if not rows:
        return {"available": False, "error": "No SEPTA stops found near your location."}

    scored: list[tuple[float, dict, tuple[float, float]]] = []
    for row in rows:
        coords = _parse_lat_lon(row)
        if coords is None:
            continue
        la, lo = coords
        scored.append((_haversine_miles(user_lat, user_lng, la, lo), row, (la, lo)))
    scored.sort(key=lambda t: t[0])

    nearest_subway = None
    if transport in ("all", "subway"):
        for t in scored:
            if t[1].get("location_type") == "subway_stations":
                nearest_subway = t
                break

    def _identity(item):
        _d, row, pt = item
        return (str(row.get("location_id") or ""), round(pt[0], 6), round(pt[1], 6))

    scored = scored[:MAX_CANDIDATES]
    if nearest_subway is not None:
        top_ids = {_identity(t) for t in scored}
        if _identity(nearest_subway) not in top_ids:
            scored = list(scored[:-1]) + [nearest_subway]

    points = [c[2] for c in scored]

    try:
        matrix_walk = route_matrix(user_lat, user_lng, points, api_key, "WALK")
    except RuntimeError as e:
        return {"available": False, "error": f"Walking matrix failed: {e}"}

    try:
        matrix_drive = route_matrix(user_lat, user_lng, points, api_key, "DRIVE")
    except RuntimeError:
        matrix_drive = [None] * len(scored)

    enriched = []
    for (h_mi, row, pt), el_w, el_d in zip(scored, matrix_walk, matrix_drive):
        walk_m = None
        if el_w and el_w.get("status") == "OK" and "distance" in el_w:
            walk_m = float(el_w["distance"]["value"])
        enriched.append((walk_m, row, pt, el_w, el_d))

    enriched.sort(key=lambda t: (t[0] is None, t[0] if t[0] is not None else 0.0))
    top = pick_top_diverse_stops(enriched, n)

    try:
        transit_view_all = fetch_json("TransitViewAll/index.php")
    except Exception:
        transit_view_all = {}

    veh_flat = _flatten_transit_view_all(transit_view_all)

    def _enrich_one_stop(
        args: tuple[
            int,
            float | None,
            dict,
            tuple[float, float],
            dict | None,
            dict | None,
        ],
    ) -> dict:
        rank, _walk_m, row, (sla, slo), el_w, el_d = args
        name = (row.get("location_name") or "").strip() or "(unnamed)"
        lt = row.get("location_type") or "?"
        lt_human = TYPE_LABEL.get(lt, lt)
        lid = str(row.get("location_id") or "").strip()

        walk_info = _extract_leg(el_w)
        drive_info = _extract_leg(el_d)

        ride_info = None
        try:
            tr = transit_trip_to_destination_info(sla, slo, dest_lat, dest_lng, api_key)
            if tr:
                ride_info = {
                    "duration_sec": tr.duration_sec,
                    "duration_display": _format_duration_seconds(tr.duration_sec) if tr.duration_sec else None,
                    "distance_m": tr.distance_m,
                    "distance_display": _format_distance_meters(tr.distance_m) if tr.distance_m else None,
                    "first_departure": tr.first_departure_clock_et,
                    "last_arrival": tr.last_arrival_clock_et,
                    "segments": list(tr.segment_labels),
                }
        except RuntimeError:
            pass

        schedule_text = septa_trip_info_for_stop(row, destination_query, transit_view_all)
        next_vehicle = _next_vehicle_eta_line(name, lid, veh_flat)

        nta_data = None
        if lt == "rail_stations":
            nta_data = _get_next_trains_data(name, destination_query)

        arrivals_text = None
        if lt == "rail_stations":
            arrivals_text = septa_arrivals_blurb(name, results=6)

        stop_entry: dict = {
            "rank": rank,
            "name": name,
            "type": lt_human,
            "type_raw": lt,
            "septa_id": lid,
            "coordinates": {"lat": sla, "lng": slo},
            "haversine_miles": round(_haversine_miles(user_lat, user_lng, sla, slo), 3),
            "access": {
                "walk": walk_info,
                "drive": drive_info,
            },
            "ride_to_destination": ride_info,
            "schedule_info": schedule_text,
            "next_vehicle_eta": next_vehicle,
        }

        if nta_data:
            stop_entry["next_trains"] = nta_data
        if arrivals_text:
            stop_entry["station_departures"] = arrivals_text
        return stop_entry

    def _closest_rail_block() -> dict | None:
        try:
            result = closest_regional_rail_station(user_lat, user_lng)
            if result:
                rail_row, rail_dist = result
                return {
                    "name": rail_row.get("location_name", "?"),
                    "septa_id": str(rail_row.get("location_id", "?")),
                    "distance_miles": round(rail_dist, 3),
                    "coordinates": {
                        "lat": float(rail_row.get("location_lat", 0)),
                        "lng": float(rail_row.get("location_lon", 0)),
                    },
                }
        except Exception:
            pass
        return None

    stop_tasks = [
        (rank, walk_m, row, (sla, slo), el_w, el_d)
        for rank, (walk_m, row, (sla, slo), el_w, el_d) in enumerate(top, start=1)
    ]
    n_tasks = len(stop_tasks)
    workers = min(8, max(1, n_tasks + 1))
    if n_tasks == 0:
        stops_out = []
        closest_rail = _closest_rail_block()
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            fut_rail = pool.submit(_closest_rail_block)
            stops_out = list(pool.map(_enrich_one_stop, stop_tasks))
            closest_rail = fut_rail.result()

    return {
        "available": True,
        "transport_filter": transport,
        "total_stops_found": len(rows),
        "stops_returned": len(stops_out),
        "closest_regional_rail": closest_rail,
        "stops": stops_out,
    }


def _extract_leg(el: dict | None) -> dict:
    if not el or el.get("status") != "OK":
        return {"available": False}
    try:
        dist_m = float(el["distance"]["value"])
        dur_sec = float(el["duration"]["value"])
        return {
            "available": True,
            "distance_m": dist_m,
            "distance_display": _format_distance_meters(dist_m),
            "duration_sec": int(dur_sec),
            "duration_display": _format_duration_seconds(dur_sec),
        }
    except (KeyError, TypeError, ValueError):
        return {"available": False}


def _get_next_trains_data(origin_station: str, dest_station: str) -> list[dict] | None:
    try:
        data = fetch_json(
            "NextToArrive/index.php",
            {"req1": origin_station.strip(), "req2": dest_station.strip(), "req3": 5},
        )
    except Exception:
        return None

    if not isinstance(data, list) or not data:
        return None

    trains = []
    for row in data:
        if not isinstance(row, dict):
            continue
        trains.append({
            "train_id": row.get("orig_train", "?"),
            "line": row.get("orig_line", "?"),
            "departure_time": row.get("orig_departure_time", "?"),
            "arrival_time": row.get("orig_arrival_time", "?"),
            "delay": row.get("orig_delay", "?"),
            "is_direct": str(row.get("isdirect", "")).lower() == "true",
        })
    return trains if trains else None


# ---------------------------------------------------------------------------
# Google Directions API — driving route for rideshare
# ---------------------------------------------------------------------------
def get_driving_route(
    start_lat: float,
    start_lng: float,
    end_lat: float,
    end_lng: float,
    api_key: str,
) -> dict | None:
    """Fetch actual driving route from Google Directions API.
    Returns dict with polyline_coordinates, distance_meters, duration_seconds
    or None on failure."""
    params = urllib.parse.urlencode({
        "origin": f"{start_lat},{start_lng}",
        "destination": f"{end_lat},{end_lng}",
        "mode": "driving",
        "departure_time": "now",
        "key": api_key,
    })
    url = f"https://maps.googleapis.com/maps/api/directions/json?{params}"
    try:
        import ssl
        ctx = ssl.create_default_context()
        try:
            import certifi
            ctx.load_verify_locations(certifi.where())
        except ImportError:
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
        req = urllib.request.Request(url, method="GET")
        with urllib.request.urlopen(req, timeout=15, context=ctx) as resp:
            data = json.loads(resp.read().decode())
    except Exception as e:
        print(f"  [driving route] request failed: {e}")
        return None

    if data.get("status") != "OK" or not data.get("routes"):
        print(f"  [driving route] status={data.get('status')}")
        return None

    route = data["routes"][0]
    leg = route["legs"][0]

    distance_m = leg["distance"]["value"]
    duration_s = leg["duration_in_traffic"]["value"] if "duration_in_traffic" in leg else leg["duration"]["value"]

    overview = route.get("overview_polyline", {}).get("points", "")
    coords = _decode_google_polyline(overview) if overview else []

    return {
        "polyline_coordinates": coords,
        "distance_meters": distance_m,
        "duration_seconds": duration_s,
    }


def _decode_google_polyline(encoded: str) -> list[list[float]]:
    """Decode a Google encoded polyline into [[lng, lat], ...]."""
    coords = []
    idx, lat, lng = 0, 0, 0
    while idx < len(encoded):
        for is_lng in (False, True):
            shift, result = 0, 0
            while True:
                b = ord(encoded[idx]) - 63
                idx += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lng:
                lng += delta
            else:
                lat += delta
        coords.append([lng / 1e5, lat / 1e5])
    return coords


# ---------------------------------------------------------------------------
# Build fares section — uses actual Google driving route
# ---------------------------------------------------------------------------
def build_fares_data(
    start_lat: float,
    start_lng: float,
    end_lat: float,
    end_lng: float,
    api_key: str,
) -> dict:
    straight = fares_mod.haversine_miles(start_lat, start_lng, end_lat, end_lng)

    driving = get_driving_route(start_lat, start_lng, end_lat, end_lng, api_key)

    if driving:
        road_miles = driving["distance_meters"] * 0.000621371
        drive_minutes = driving["duration_seconds"] / 60.0
        distance_source = "google_directions_driving"
        duration_source = "google_directions_driving"
        drive_polyline = driving["polyline_coordinates"]
        drive_distance_m = driving["distance_meters"]
        drive_duration_s = driving["duration_seconds"]
    else:
        road_miles = fares_mod.estimate_road_miles(straight, road_factor=1.25)
        drive_minutes = fares_mod.estimate_duration_minutes(road_miles, avg_mph=22.0)
        distance_source = "haversine_estimated"
        duration_source = "estimated_22mph"
        drive_polyline = []
        drive_distance_m = None
        drive_duration_s = None

    current_hour = datetime.now(PHILADELPHIA_TZ).hour
    surge = fares_mod.get_surge_multiplier(hour=current_hour)

    surge_reasons = {
        1.0: "normal hours (no surge)",
        1.3: "morning rush (7–9 AM)",
        1.4: "late night (10 PM–2 AM)",
        1.5: "evening rush (5–8 PM)",
    }

    fare_estimates = {}
    for ride_type, pricing in fares_mod.PRICING.items():
        fare = fares_mod.estimate_fare(ride_type, road_miles, drive_minutes, surge)
        fare_estimates[ride_type] = {
            "fare_usd": fare,
            "fare_display": f"${fare:.2f}",
            "pricing": {
                "base": pricing["base"],
                "per_mile": pricing["per_mile"],
                "per_minute": pricing["per_minute"],
                "min_fare": pricing["min_fare"],
            },
        }

    return {
        "rideshare": {
            "straight_line_miles": round(straight, 4),
            "road_miles": round(road_miles, 4),
            "distance_source": distance_source,
            "estimated_drive_minutes": round(drive_minutes, 2),
            "duration_source": duration_source,
            "current_hour": current_hour,
            "surge_multiplier": surge,
            "surge_reason": surge_reasons.get(surge, f"surge {surge}x"),
            "estimates": fare_estimates,
            "drive_polyline": drive_polyline,
            "drive_distance_m": drive_distance_m,
            "drive_duration_s": drive_duration_s,
        },
        "septa_fares": {
            "base_fare_usd": 2.50,
            "regional_rail_note": "Regional Rail fares vary by zone ($2.50–$10.25). Check septa.org for exact pricing.",
            "key_plus_note": "SEPTA Key card recommended for discounted fares across all modes.",
        },
    }


# ---------------------------------------------------------------------------
# Terminal summary
# ---------------------------------------------------------------------------
def print_summary(output: dict) -> None:
    locs = output["locations"]
    safety = output["safety"]
    transit = output["transit"]
    fares = output["fares"]

    print()
    print("=" * 60)
    print("  SUMMARY")
    print("=" * 60)

    print(f"  From: {locs['start']['resolved_address']}")
    print(f"  To:   {locs['end']['resolved_address']}")
    print(f"  Straight-line: {locs['straight_line_miles']} mi")
    print()

    if safety.get("available"):
        wr = safety.get("walking_route", {})
        print(f"  SAFETY: score {safety['score']}/100 [{safety['badge']}]")
        print(f"  Walking route: {wr.get('distance_miles', '?')} mi, {wr.get('duration_minutes', '?')} min")
        s = safety.get("incident_summary", {})
        print(f"  Incidents within 50m: {s.get('total_incidents', 0)}")
        print(f"  Danger zones: {len(safety.get('danger_zones', []))}")
        by_type = s.get("by_type", [])
        if by_type:
            top3 = ", ".join(f"{t['name']} ({t['count']})" for t in by_type[:3])
            print(f"  Top crime types: {top3}")
    else:
        print(f"  SAFETY: unavailable — {safety.get('error', '?')}")

    print()
    if transit.get("available"):
        print(f"  TRANSIT: {transit['stops_returned']} SEPTA stops returned")
        cr = transit.get("closest_regional_rail")
        if cr:
            print(f"  Closest Regional Rail: {cr['name']} ({cr['distance_miles']} mi)")
    else:
        print(f"  TRANSIT: unavailable — {transit.get('error', '?')}")

    print()
    rs = fares.get("rideshare", {})
    rs_safe = rs.get("safety") or {}
    print(f"  FARES ({rs.get('distance_source', '?')}):")
    print(f"  Route distance: {rs.get('road_miles', '?')} mi, ~{rs.get('estimated_drive_minutes', '?')} min")
    if rs_safe.get("score") is not None:
        print(
            f"  Rideshare safety (pickup/drop-off): {rs_safe['score']}/100 [{rs_safe.get('badge', '?')}] "
            f"— {rs_safe.get('incident_summary', {}).get('total_incidents', 0)} incidents in endpoint buffers"
        )
    print(f"  Surge: {rs.get('surge_multiplier', '?')}x ({rs.get('surge_reason', '?')})")
    for ride_type, info in rs.get("estimates", {}).items():
        print(f"    {ride_type}: {info['fare_display']}")

    print()


# ---------------------------------------------------------------------------
# Main orchestrator
# ---------------------------------------------------------------------------
def build_combined_output(
    start_name: str,
    end_name: str,
    n_stops: int = DEFAULT_TRANSIT_STOPS,
    transport: str = "all",
) -> dict:
    now_et = datetime.now(PHILADELPHIA_TZ)
    now_utc = datetime.now(timezone.utc)

    api_key = _load_google_maps_key()
    crime_port = os.environ.get("CRIME_PORT", "8000")

    print(f"[1/6] Geocoding start: {start_name!r}")
    start_lat, start_lng = geocode_destination(
        start_name, api_key, origin_lat=39.9526, origin_lng=-75.1652
    )

    print(f"[2/6] Geocoding end + reverse geocodes (parallel)…")
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as geo_pool:
        fut_end = geo_pool.submit(
            functools.partial(
                geocode_destination,
                end_name,
                api_key,
                origin_lat=start_lat,
                origin_lng=start_lng,
            )
        )
        fut_rev_start = geo_pool.submit(reverse_geocode, start_lat, start_lng, api_key)
        end_lat, end_lng = fut_end.result()
        fut_rev_end = geo_pool.submit(reverse_geocode, end_lat, end_lng, api_key)
        start_address = fut_rev_start.result()
        end_address = fut_rev_end.result()

    straight_miles = fares_mod.haversine_miles(start_lat, start_lng, end_lat, end_lng)

    print(
        f"[3/6] Crime + transit + fares (parallel) — Crime API (port {crime_port}), "
        f"SEPTA ({transport}), rideshare…"
    )

    def _fetch_crime() -> dict:
        return call_crime_api(
            start_address,
            end_address,
            port=crime_port,
            start_lat=start_lat,
            start_lng=start_lng,
            end_lat=end_lat,
            end_lng=end_lng,
        )

    def _fetch_transit() -> dict:
        return build_transit_data(
            start_lat,
            start_lng,
            end_lat,
            end_lng,
            end_name,
            api_key,
            n=n_stops,
            transport=transport,
        )

    def _fetch_fares() -> dict:
        return build_fares_data(
            start_lat,
            start_lng,
            end_lat,
            end_lng,
            api_key=api_key,
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
        fut_crime = executor.submit(_fetch_crime)
        fut_transit = executor.submit(_fetch_transit)
        fut_fares = executor.submit(_fetch_fares)
        crime_data = fut_crime.result()
        transit_section = fut_transit.result()
        fares_section = fut_fares.result()

    fares_section = enrich_fares_rideshare_safety(
        fares_section,
        start_lat,
        start_lng,
        end_lat,
        end_lng,
        crime_port,
    )

    safety_section = build_safety_section(crime_data)

    if safety_section["available"]:
        n_routes = safety_section.get("routes_analyzed", 1)
        sc = safety_section["score"]
        badge = safety_section["badge"]
        n_inc = safety_section.get("incident_summary", {}).get("total_incidents", 0)
        n_zones = len(safety_section.get("danger_zones", []))
        fastest_mode = safety_section.get("travel_mode", "walking").capitalize()
        print(f"       Analyzed {n_routes} route(s)")
        print(f"       Fastest ({fastest_mode}): {sc}/100 [{badge}] — {n_inc} incidents, {n_zones} danger zones")
        if safety_section.get("transit_label"):
            print(f"         via {safety_section['transit_label']}")
        sr = safety_section.get("safest_route")
        if sr and not safety_section.get("same_route", True):
            safest_mode = sr.get("travel_mode", "walking").capitalize()
            sr_inc = sr.get("incident_summary", {}).get("total_incidents", 0)
            print(f"       Safest  ({safest_mode}): {sr['score']}/100 [{sr['badge']}] — {sr_inc} incidents")
            if sr.get("transit_label"):
                print(f"         via {sr['transit_label']}")

    routed_dist_m = None
    routed_dur_s = None
    wr = safety_section.get("walking_route", {})
    if wr.get("distance_meters"):
        routed_dist_m = wr["distance_meters"]
        routed_dur_s = wr.get("duration_seconds")

    print("[4/6] Assembling final output...")

    output = {
        "meta": {
            "generated_at_utc": now_utc.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "generated_at_et": now_et.strftime("%Y-%m-%d %I:%M %p %Z"),
            "version": "1.1.0",
            "source": "SafeRoute Combined Backend",
        },
        "query": {
            "start": start_name,
            "end": end_name,
            "transport_filter": transport,
            "max_stops_requested": n_stops,
        },
        "locations": {
            "start": {
                "input": start_name,
                "resolved_address": start_address,
                "coordinates": {"lat": round(start_lat, 6), "lng": round(start_lng, 6)},
            },
            "end": {
                "input": end_name,
                "resolved_address": end_address,
                "coordinates": {"lat": round(end_lat, 6), "lng": round(end_lng, 6)},
            },
            "straight_line_miles": round(straight_miles, 4),
        },
        "safety": safety_section,
        "transit": transit_section,
        "fares": fares_section,
    }

    return output


def main() -> int:
    p = argparse.ArgumentParser(
        description="SafeRoute Combined Backend — crime + transit + fares in one JSON output.",
        epilog=(
            "Examples:\n"
            '  python run.py --start "30th Street Station" --end "City Hall"\n'
            '  python run.py --start "University City" --end "Temple University" -n 10\n'
            '  python run.py --start "Rittenhouse Square" --end "Reading Terminal Market" --transport bus\n'
            "  python run.py   (interactive prompts)"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument("--start", "-s", default=None, help="Starting location (name or address)")
    p.add_argument("--end", "-e", default=None, help="Destination (name or address)")
    p.add_argument(
        "-n",
        type=int,
        default=DEFAULT_TRANSIT_STOPS,
        help=f"Number of transit stops to return (default {DEFAULT_TRANSIT_STOPS})",
    )
    p.add_argument(
        "--transport", "--mode",
        choices=("all", "bus", "trolley", "subway", "train"),
        default="all",
        help="Filter transit modes (default: all)",
    )
    p.add_argument(
        "-o", "--output",
        default=None,
        help="Output JSON filename (default: saferoute_output.json in this directory)",
    )

    args = p.parse_args()

    start = args.start
    end = args.end

    if start is None:
        start = input("Starting location: ").strip()
    if end is None:
        end = input("Destination: ").strip()

    if not start or not end:
        print("Both start and end locations are required.", file=sys.stderr)
        return 2

    print()
    print("=" * 60)
    print("  SafeRoute — Combined Backend")
    print("=" * 60)
    print(f"  From: {start}")
    print(f"  To:   {end}")
    print("=" * 60)
    print()

    try:
        result = build_combined_output(
            start_name=start,
            end_name=end,
            n_stops=args.n,
            transport=args.transport,
        )
    except RuntimeError as e:
        print(f"\nError: {e}", file=sys.stderr)
        return 1
    except Exception as e:
        print(f"\nUnexpected error: {e}", file=sys.stderr)
        return 1

    print_summary(result)

    json_str = json.dumps(result, indent=2, ensure_ascii=False)

    out_file = args.output or str(_MAIN_DIR / "saferoute_output.json")
    with open(out_file, "w", encoding="utf-8") as f:
        f.write(json_str)
        f.write("\n")

    print(f"JSON written to: {out_file}")
    print()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
