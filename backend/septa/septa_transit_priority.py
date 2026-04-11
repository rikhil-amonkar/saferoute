#!/usr/bin/env python3
"""
Rank nearby SEPTA options: walk/drive access, time until a vehicle can reach the stop,
Google Transit duration to your destination, and short SEPTA live/schedule lines.

Uses the same data sources as ``septa_transit_options.py`` (needs ``GOOGLE_MAPS_API_KEY``).
"""

from __future__ import annotations

import argparse
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pathlib

_septa_dir = pathlib.Path(__file__).resolve().parent
if str(_septa_dir) not in sys.path:
    sys.path.insert(0, str(_septa_dir))

from septa_transit_options import (  # noqa: E402
    MAX_CANDIDATES,
    TRANSPORT_CHOICES,
    TYPE_LABEL,
    TransitRideInfo,
    filter_rows_by_transport,
    geocode_destination,
    merge_septa_transit_locations,
    route_matrix,
    transport_filter_label,
    septa_next_to_arrive_blurb,
    transit_trip_to_destination_info,
    _flatten_transit_view_all,
    _format_duration_seconds,
    _format_distance_meters,
    _haversine_miles,
    _load_google_maps_key,
    _normalize_lat_lon_order,
    _parse_lat_lon,
    _vehicle_serves_stop,
)
from get_train_timings import fetch_json  # noqa: E402

PHILADELPHIA_TZ = ZoneInfo("America/New_York")


@dataclass
class RankedOption:
    stop_name: str
    mode: str
    location_type: str
    stop_id: str
    walk_m: float | None
    walk_sec: float | None
    drive_m: float | None
    drive_sec: float | None
    offset_sec: float | None
    slack_sec: float | None
    transit_to_dest_sec: int | None
    transit_ride: TransitRideInfo | None
    catchable: bool | None
    sort_key: tuple[float | int, ...]


def _leg_meters_seconds(el: dict | None) -> tuple[float | None, float | None]:
    if not el or el.get("status") != "OK":
        return None, None
    try:
        return float(el["distance"]["value"]), float(el["duration"]["value"])
    except (KeyError, TypeError, ValueError):
        return None, None


def _vehicle_offset_sec(v: dict) -> float | None:
    raw = v.get("Offset_sec")
    if raw is None:
        return None
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def _format_clock_et(dt: datetime) -> str:
    s = dt.strftime("%I:%M %p %Z")
    if len(s) > 1 and s[0] == "0" and s[1] != ":":
        s = s[1:]
    return s


def _et_arrival_clock(seconds_from_now: float | None) -> str:
    if seconds_from_now is None:
        return "—"
    t = datetime.now(PHILADELPHIA_TZ) + timedelta(seconds=seconds_from_now)
    return _format_clock_et(t)


def _best_live_slack(
    stop_name: str,
    stop_id: str,
    vehicles: list[dict],
    walk_sec: float | None,
) -> tuple[float | None, float | None]:
    matches = [v for v in vehicles if _vehicle_serves_stop(stop_name, stop_id, v)]
    if not matches:
        return None, None

    best_slack: float | None = None
    best_off: float | None = None
    for v in matches:
        off = _vehicle_offset_sec(v)
        if off is None:
            continue
        if walk_sec is None:
            best_off = off if best_off is None else min(best_off, off)
            continue
        slack = off - walk_sec
        if best_slack is None or slack > best_slack:
            best_slack = slack
            best_off = off

    if best_off is None:
        return None, None
    if walk_sec is None:
        return best_off, None
    assert best_slack is not None
    return best_off, best_slack


def _bus_trolley_detail_lines(
    stop_name: str,
    stop_id: str,
    vehicles: list[dict],
    walk_sec: float | None,
    limit: int = 4,
) -> list[str]:
    matches = [v for v in vehicles if _vehicle_serves_stop(stop_name, stop_id, v)]
    if not matches:
        return ["No live bus/trolley matched for this stop right now."]

    if walk_sec is not None:

        def slack_key(v: dict) -> float:
            off = _vehicle_offset_sec(v)
            if off is None:
                return -1e12
            return off - walk_sec

        matches.sort(key=slack_key, reverse=True)
    else:

        def sort_key(v: dict) -> float:
            raw = v.get("Offset_sec", "0")
            try:
                return abs(float(raw))
            except (TypeError, ValueError):
                return 0.0

        matches.sort(key=sort_key)
    out: list[str] = []
    for i, v in enumerate(matches[:limit], start=1):
        rid = v.get("route_id", "?")
        dest = v.get("destination", "?")
        late = v.get("late", "?")
        off = _vehicle_offset_sec(v)
        if off is None:
            timing = "time unknown"
        elif off <= 0:
            timing = "at or past this stop (SEPTA feed)"
        else:
            timing = f"~{_format_duration_seconds(off)} until here (~{_et_arrival_clock(off)})"
        out.append(
            f"  {i}. Route {rid} toward {dest} · delay {late} min vs timetable · {timing}"
        )
    return out


def _rail_detail_lines(stop_name: str, destination: str) -> list[str]:
    nta = septa_next_to_arrive_blurb(stop_name, destination, n=3)
    if nta:
        lines = ["Regional Rail (schedule / station times from SEPTA):"]
        for part in nta.splitlines():
            lines.append(f"  {part}")
        return lines
    return ["No Regional Rail Next-to-Arrive data for this name."]


def _sort_key(
    catchable: bool | None,
    slack_sec: float | None,
    transit_sec: int | None,
    walk_sec: float | None,
) -> tuple[float | int, ...]:
    t_walk = walk_sec if walk_sec is not None else 1e9
    t_tr = transit_sec if transit_sec is not None else 1e9
    if catchable is True and slack_sec is not None:
        return (0.0, -slack_sec, t_tr, t_walk)
    if catchable is None:
        return (1.0, t_walk + t_tr, t_tr, t_walk)
    return (2.0, -slack_sec if slack_sec is not None else 0.0, t_tr, t_walk)


def run(
    user_lat: float,
    user_lng: float,
    destination: str,
    n: int,
    api_key: str,
    transport: str = "all",
) -> int:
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

    def _id(item: tuple[float, dict, tuple[float, float]]) -> tuple[str, float, float]:
        _d, row, pt = item
        return (str(row.get("location_id") or ""), round(pt[0], 6), round(pt[1], 6))

    scored = scored[:MAX_CANDIDATES]
    if nearest_subway is not None and _id(nearest_subway) not in {_id(t) for t in scored}:
        scored = list(scored[:-1]) + [nearest_subway]

    points = [c[2] for c in scored]
    try:
        matrix_walk = route_matrix(user_lat, user_lng, points, api_key, "WALK")
    except RuntimeError as e:
        print(e, file=sys.stderr)
        return 1

    try:
        matrix_drive = route_matrix(user_lat, user_lng, points, api_key, "DRIVE")
    except RuntimeError:
        matrix_drive = [None] * len(scored)

    try:
        transit_view_all = fetch_json("TransitViewAll/index.php")
    except Exception:
        transit_view_all = {}
    vehicles = _flatten_transit_view_all(transit_view_all)

    now_et = _format_clock_et(datetime.now(PHILADELPHIA_TZ))

    options: list[RankedOption] = []
    for (_h, row, (sla, slo)), el_w, el_d in zip(scored, matrix_walk, matrix_drive):
        walk_m, walk_sec = _leg_meters_seconds(el_w)
        drive_m, drive_sec = _leg_meters_seconds(el_d)

        name = (row.get("location_name") or "").strip() or "(unnamed)"
        lt = row.get("location_type") or "?"
        lid = str(row.get("location_id") or "").strip()
        mode = TYPE_LABEL.get(lt, lt)

        try:
            tr_info = transit_trip_to_destination_info(sla, slo, dest_lat, dest_lng, api_key)
        except RuntimeError:
            tr_info = None
        tr_sec = tr_info.duration_sec if tr_info else None

        offset_sec: float | None = None
        slack_sec: float | None = None
        catchable: bool | None = None

        if lt in ("bus_stops", "trolley_stops"):
            off, slack = _best_live_slack(name, lid, vehicles, walk_sec)
            offset_sec = off
            slack_sec = slack
            if walk_sec is None or off is None or slack is None:
                catchable = None
            else:
                catchable = slack >= 0
        elif lt == "subway_stations":
            catchable = None
        else:
            catchable = None

        sk = _sort_key(catchable, slack_sec, tr_sec, walk_sec)
        options.append(
            RankedOption(
                stop_name=name,
                mode=mode,
                location_type=lt,
                stop_id=lid,
                walk_m=walk_m,
                walk_sec=walk_sec,
                drive_m=drive_m,
                drive_sec=drive_sec,
                offset_sec=offset_sec,
                slack_sec=slack_sec,
                transit_to_dest_sec=tr_sec,
                transit_ride=tr_info,
                catchable=catchable,
                sort_key=sk,
            )
        )

    options.sort(key=lambda o: o.sort_key)

    print()
    print(f"Now (Philadelphia time): {now_et}")
    print(f"Transport filter: {transport_filter_label(transport)}")
    print(f"Destination: {destination.strip()}")
    print("Ranked best first (you can reach the stop before the next vehicle when marked yes).")
    print("—" * 56)
    for i, o in enumerate(options[:n], 1):
        wm = _format_distance_meters(o.walk_m) if o.walk_m is not None else "—"
        ws = _format_duration_seconds(o.walk_sec) if o.walk_sec is not None else "—"
        dm = _format_distance_meters(o.drive_m) if o.drive_m is not None else "—"
        ds = _format_duration_seconds(o.drive_sec) if o.drive_sec is not None else "—"
        trip = (
            _format_duration_seconds(o.transit_to_dest_sec)
            if o.transit_to_dest_sec is not None
            else "—"
        )

        print(f"{i}. {o.stop_name} · {o.mode}")
        print(f"   Walk to stop: {wm} · {ws}")
        print(f"   Drive to stop: {dm} · {ds}")
        if o.location_type in ("bus_stops", "trolley_stops") and o.offset_sec is not None:
            print(
                f"   Next vehicle reaches this stop in: ~{_format_duration_seconds(o.offset_sec)} "
                f"(~{_et_arrival_clock(o.offset_sec)})"
            )
            if o.walk_sec is not None and o.slack_sec is not None:
                ok = o.slack_sec >= 0
                print(
                    f"   You can make it before it leaves: {'yes' if ok else 'no'} "
                    f"(buffer ~{_format_duration_seconds(o.slack_sec)} after your walk)"
                )
        elif o.location_type == "subway_stations":
            print("   Next train: use platform displays (live buses on street may show below).")
        else:
            print("   Next train: see SEPTA details (Regional Rail uses schedules).")

        print(f"   Ride from this stop to destination: ~{trip} (Google Transit)")
        tr = o.transit_ride
        if tr is not None:
            if tr.segment_labels:
                print(f"   Scheduled (each leg): {' · '.join(tr.segment_labels)}")
            elif tr.first_departure_clock_et or tr.last_arrival_clock_et:
                dep = tr.first_departure_clock_et or "—"
                arr = tr.last_arrival_clock_et or "—"
                print(f"   Scheduled: first board ~{dep} · arrive at destination ~{arr}")
        print("   More detail:")
        if o.location_type in ("bus_stops", "trolley_stops"):
            for line in _bus_trolley_detail_lines(o.stop_name, o.stop_id, vehicles, o.walk_sec):
                print(line)
        elif o.location_type == "rail_stations":
            for line in _rail_detail_lines(o.stop_name, destination):
                print(line)
        else:
            print(
                "  Subway: trip time above is from Google Transit; check SEPTA for live subway times."
            )

        if i < min(n, len(options)):
            print()

    print()
    return 0


def main() -> int:
    p = argparse.ArgumentParser(
        description="Rank SEPTA stops: access, time to vehicle, trip to destination, delays.",
    )
    p.add_argument("--lat", type=float, required=True)
    p.add_argument("--lon", type=float, required=True)
    p.add_argument("-d", "--destination", required=True)
    p.add_argument("-n", type=int, default=10, metavar="N", help="how many results (default 10)")
    p.add_argument(
        "--transport",
        "--mode",
        choices=TRANSPORT_CHOICES,
        default="all",
        metavar="MODE",
        help="all (default), bus, trolley, subway, or train (Regional Rail)",
    )
    args = p.parse_args()
    lat, lon = _normalize_lat_lon_order(args.lat, args.lon)
    if not (-90 <= lat <= 90) or not (-180 <= lon <= 180):
        print("Invalid latitude/longitude.", file=sys.stderr)
        return 2
    if args.n <= 0:
        print("-n must be positive.", file=sys.stderr)
        return 2
    key = _load_google_maps_key()
    return run(lat, lon, args.destination.strip(), args.n, key, transport=args.transport)


if __name__ == "__main__":
    raise SystemExit(main())
