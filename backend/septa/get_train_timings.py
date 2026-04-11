#!/usr/bin/env python3
"""
Terminal helper for SEPTA's public JSON APIs (no API key).

Base: http://www3.septa.org/api/

For geolocation + destination with Google Maps walking/transit distances and ranked
nearby SEPTA stops, use septa_transit_options.py in this folder.
"""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request

BASE = "http://www3.septa.org/api"
USER_AGENT = "septa_cli/1.0 (+http://www.septa.com)"


def fetch_json(path: str, params: dict[str, str | int] | None = None) -> object:
    url = f"{BASE}/{path}"
    if params:
        q = urllib.parse.urlencode(
            {k: str(v) for k, v in params.items()},
            safe="",
        )
        url = f"{url}?{q}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=45) as resp:
        raw = resp.read().decode()
    return json.loads(raw)


def show_next_to_arrive(from_station: str, to_station: str, results: int) -> int:
    data = fetch_json(
        "NextToArrive/index.php",
        {"req1": from_station, "req2": to_station, "req3": results},
    )
    if not isinstance(data, list) or not data:
        print("No trips found (empty response). Check station names.", file=sys.stderr)
        return 1
    print(f"Next trains: {from_station!r} → {to_station!r}\n")
    for i, row in enumerate(data, 1):
        if not isinstance(row, dict):
            continue
        train = row.get("orig_train", "?")
        line = row.get("orig_line", "?")
        dep = row.get("orig_departure_time", "?")
        arr = row.get("orig_arrival_time", "?")
        delay = row.get("orig_delay", "?")
        direct = row.get("isdirect", "")
        d = "direct" if str(direct).lower() == "true" else "connection"
        print(f"  {i}. Train {train}  {line}")
        print(f"     Depart {dep}  →  Arrive {arr}  ({delay})  [{d}]")
        print()
    return 0


def main() -> int:
    from_station = input("From station: ").strip()
    to_station = input("To station: ").strip()
    raw_n = input("Number of trains (n): ").strip()

    try:
        results = int(raw_n)
    except ValueError:
        print("n must be a positive integer.", file=sys.stderr)
        return 2
    if results <= 0:
        print("n must be a positive integer.", file=sys.stderr)
        return 2

    if not from_station or not to_station:
        print("Both stations are required.", file=sys.stderr)
        return 2

    try:
        return show_next_to_arrive(from_station, to_station, results)
    except urllib.error.HTTPError as e:
        print(f"HTTP error: {e}", file=sys.stderr)
        return 1
    except urllib.error.URLError as e:
        print(f"Network error: {e}", file=sys.stderr)
        return 1
    except json.JSONDecodeError as e:
        print(f"Bad JSON from API: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
