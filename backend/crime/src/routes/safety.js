const express = require('express');
const router = express.Router();
const db = require('../db/supabase');
const { getRouteData, getTransitRoutes } = require('../services/googleMaps');
const { calculateFinalScore, getBadgeColor } = require('../utils/math');
const { applyTimeOfDayToScore } = require('../utils/timeOfDay');
const { ageDaysSql, decayMultiplierSql, HISTORY_WINDOW_DAYS } = require('../utils/incidentDecay');

const _AGE_SQL = ageDaysSql();
const _DECAY_SQL = decayMultiplierSql(_AGE_SQL);

/** Buffer (m) around the route polyline for crime matching. */
const ROUTE_CRIME_BUFFER_M = 50;
/** Buffer (m) around each transit stop (subway/bus/trolley/rail) from Google stop locations. */
const STATION_CRIME_BUFFER_M = Math.max(
    50,
    parseInt(process.env.CRIME_STATION_BUFFER_M || '160', 10) || 160
);
/** Added to distance normalization per distinct stop (transit) so scores don’t over-penalize many-stop trips. */
const METERS_PER_TRANSIT_STOP_NORM = Math.max(
    0,
    parseInt(process.env.CRIME_TRANSIT_STOP_METERS_NORM || '220', 10) || 220
);
/** Uber/rideshare: crime search radius (m) at pickup & drop-off only — smaller than transit station buffers. */
const RIDESHARE_ENDPOINT_BUFFER_M = Math.max(
    15,
    parseInt(process.env.CRIME_RIDESHARE_BUFFER_M || '30', 10) || 30
);
/**
 * In-vehicle trips are safer than standing on the street; cap how low the *displayed* score can go
 * after pickup/drop-off crime + time-of-day (still reflects unsafe endpoints, but not walking-level lows).
 */
const RIDESHARE_MIN_FINAL_SCORE = Math.max(
    0,
    Math.min(100, parseInt(process.env.CRIME_RIDESHARE_MIN_FINAL_SCORE || '45', 10) || 45)
);

/** Top-N walking + SEPTA-style transit options for the Routes tab sidebar (safest first). */
const SIDEBAR_TRANSIT_WALKING_LIMIT = 5;

function routeFingerprintForDedup(scored) {
    const tm = scored.travel_mode || 'walking';
    const ts = (scored.transit_segments || []).map(x => `${x.vehicle_type}:${x.line_name || ''}`).join('|');
    const dur = scored.route?.duration_seconds ?? 0;
    return `${tm}|${ts}|${Math.round(dur / 45)}`;
}

/** Cap rows returned for scoring UI (smaller = faster JSON + less JS clustering work). */
const INCIDENT_DETAIL_LIMIT = Math.min(
    200,
    Math.max(50, parseInt(process.env.CRIME_INCIDENT_DETAIL_LIMIT || '100', 10) || 100)
);

/**
 * $1 = GeoJSON LineString (route to score)
 * $2 = JSON array of { lat, lng } for transit stops (may be []); incidents within STATION_CRIME_BUFFER_M
 *     of any stop count (SEPTA / station-area risk even when not “on” the vehicle path).
 */
const combinedRouteScoreQuery = `
WITH near AS (
    SELECT
        i.*,
        ST_Y(i.the_geom::geometry) AS incident_lat,
        ST_X(i.the_geom::geometry) AS incident_lng,
        ST_Distance(
            i.the_geom::geography,
            ST_GeomFromGeoJSON($1)::geography
        ) AS distance_from_route_m,
        (i.danger_weight * ${_DECAY_SQL}) AS decayed_danger_weight
    FROM incidents_2026_cleaned i
    WHERE ST_DWithin(
        i.the_geom::geography,
        ST_GeomFromGeoJSON($1)::geography,
        ${ROUTE_CRIME_BUFFER_M}
    )
    OR (
        jsonb_array_length(COALESCE($2::jsonb, '[]'::jsonb)) > 0
        AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE($2::jsonb, '[]'::jsonb)) AS elem
            WHERE (elem ? 'lat') AND (elem ? 'lng')
              AND ST_DWithin(
                i.the_geom::geography,
                ST_SetSRID(ST_MakePoint(
                    (elem->>'lng')::double precision,
                    (elem->>'lat')::double precision
                ), 4326)::geography,
                ${STATION_CRIME_BUFFER_M}
              )
        )
    )
)
SELECT
    COALESCE((SELECT SUM(decayed_danger_weight) FROM near), 0)::float8 AS raw_danger_score,
    (
        SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json)
        FROM (
            SELECT * FROM near
            ORDER BY decayed_danger_weight DESC
            LIMIT ${INCIDENT_DETAIL_LIMIT}
        ) t
    ) AS incidents_json;
`;

/**
 * $1 = JSON array of { lat, lng } — rideshare pickup & drop-off only (no driving corridor).
 * Incidents within RIDESHARE_ENDPOINT_BUFFER_M of any listed point count (deduped per incident row).
 */
const rideshareEndpointsOnlyScoreQuery = `
WITH near AS (
    SELECT
        i.*,
        ST_Y(i.the_geom::geometry) AS incident_lat,
        ST_X(i.the_geom::geometry) AS incident_lng,
        (
            SELECT MIN(ST_Distance(
                i.the_geom::geography,
                ST_SetSRID(ST_MakePoint(
                    (elem->>'lng')::double precision,
                    (elem->>'lat')::double precision
                ), 4326)::geography
            ))
            FROM jsonb_array_elements(COALESCE($1::jsonb, '[]'::jsonb)) AS elem
            WHERE (elem ? 'lat') AND (elem ? 'lng')
        ) AS distance_from_route_m,
        (i.danger_weight * ${_DECAY_SQL}) AS decayed_danger_weight
    FROM incidents_2026_cleaned i
    WHERE jsonb_array_length(COALESCE($1::jsonb, '[]'::jsonb)) > 0
    AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE($1::jsonb, '[]'::jsonb)) AS elem
        WHERE (elem ? 'lat') AND (elem ? 'lng')
          AND ST_DWithin(
            i.the_geom::geography,
            ST_SetSRID(ST_MakePoint(
                (elem->>'lng')::double precision,
                (elem->>'lat')::double precision
            ), 4326)::geography,
            ${RIDESHARE_ENDPOINT_BUFFER_M}
          )
    )
)
SELECT
    COALESCE((SELECT SUM(decayed_danger_weight) FROM near), 0)::float8 AS raw_danger_score,
    (
        SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json)
        FROM (
            SELECT * FROM near
            ORDER BY decayed_danger_weight DESC
            LIMIT ${INCIDENT_DETAIL_LIMIT}
        ) t
    ) AS incidents_json;
`;

function parseCoords(obj) {
    if (!obj || obj.lat == null || obj.lng == null) return null;
    const lat = Number(obj.lat);
    const lng = Number(obj.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return { lat, lng };
}

/**
 * Transit routes sometimes have no decoded walking polyline; googleMaps falls back to [[0,0]],
 * which makes the DB query score crime near null island → raw danger 0 → safety score 100.
 * Use real walking legs when present; otherwise score the full itinerary (walk + transit path).
 */
function isDegenerateWalkingGeo(geo) {
    if (!geo || !Array.isArray(geo.coordinates) || geo.coordinates.length < 2) return true;
    const [lng, lat] = geo.coordinates[0];
    if (Math.abs(lat) < 0.02 && Math.abs(lng) < 0.02) return true;
    return false;
}

function clampNormMeters(m) {
    return m > 0 ? m : 1;
}

function pickScoringGeometry(routeData) {
    const full = routeData.geoJSONLineString;
    const walk = routeData.walkingGeoJSONLineString;
    const nStops = (routeData.transit_stop_locations || []).length;
    const stopNorm =
        routeData.travel_mode === 'transit' ? nStops * METERS_PER_TRANSIT_STOP_NORM : 0;

    if (!routeData || routeData.travel_mode !== 'transit') {
        return {
            geo: full,
            distanceMeters: clampNormMeters(routeData.distanceMeters || 0),
        };
    }

    if (walk && !isDegenerateWalkingGeo(walk)) {
        const walkM = routeData.walkingDistanceMeters;
        if (walkM && walkM > 0) {
            return { geo: walk, distanceMeters: clampNormMeters(walkM + stopNorm) };
        }
    }

    return {
        geo: full,
        distanceMeters: clampNormMeters((routeData.distanceMeters || 0) + stopNorm),
    };
}

/**
 * Walking-only: longer trips cross more street exposure in Philly. Penalty applies after
 * time-of-day. Env overrides optional.
 */
const WALK_SOFT_CAP_MIN = Math.max(5, parseInt(process.env.CRIME_WALK_SOFT_CAP_MIN || '30', 10) || 30);
const WALK_DURATION_PENALTY_BASE = Number.parseFloat(process.env.CRIME_WALK_DURATION_PENALTY_BASE || '2.5') || 2.5;
const WALK_DURATION_PENALTY_PER_MIN = Number.parseFloat(process.env.CRIME_WALK_DURATION_PENALTY_PER_MIN || '0.48') || 0.48;
const WALK_DURATION_PENALTY_MAX = Math.min(45, parseFloat(process.env.CRIME_WALK_DURATION_PENALTY_MAX || '30') || 30);

function walkingExposurePenaltyPoints(durationSeconds) {
    const min = (durationSeconds || 0) / 60;
    if (min <= WALK_SOFT_CAP_MIN) return 0;
    const over = min - WALK_SOFT_CAP_MIN;
    return Math.min(
        WALK_DURATION_PENALTY_MAX,
        WALK_DURATION_PENALTY_BASE + over * WALK_DURATION_PENALTY_PER_MIN
    );
}

function isWalkingOverSoftTimeLimit(scored) {
    if ((scored.travel_mode || 'walking') !== 'walking') return false;
    return (scored.route?.duration_seconds || 0) > WALK_SOFT_CAP_MIN * 60;
}

/** Sidebar order: final safety score, then shorter trip (practicality). */
function sidebarPreferenceScore(s) {
    return s.score;
}

async function scoreOneRoute(routeData) {
    const { geo: geoJSONToScore, distanceMeters: distanceForNorm } = pickScoringGeometry(routeData);
    const routeGeoJSON = JSON.stringify(geoJSONToScore);
    const stopsJson = JSON.stringify(routeData.transit_stop_locations || []);

    const { rows: scoreRows } = await db.query(combinedRouteScoreQuery, [routeGeoJSON, stopsJson]);
    const agg = scoreRows[0];
    const rawScore = agg.raw_danger_score;
    let incidentRows = agg.incidents_json;
    if (!incidentRows) {
        incidentRows = [];
    } else if (!Array.isArray(incidentRows)) {
        incidentRows = [];
    }

    const incidentsResult = { rows: incidentRows };
    const baseScore = calculateFinalScore(rawScore, distanceForNorm);
    const tod = applyTimeOfDayToScore(
        baseScore,
        routeData.travel_mode || 'walking',
        routeData.transit_segments || [],
    );
    let finalScore = tod.score;
    let walkDurationPenalty = 0;
    if ((routeData.travel_mode || 'walking') === 'walking') {
        walkDurationPenalty = walkingExposurePenaltyPoints(routeData.timeSeconds || 0);
        if (walkDurationPenalty > 0) {
            finalScore = Math.max(0, Math.round(finalScore - walkDurationPenalty));
        }
    }
    const badge = getBadgeColor(finalScore);
    const miles = (routeData.distanceMeters * 0.000621371).toFixed(1);

    const incidents = incidentsResult.rows.map(row => {
        const { the_geom, geometry, 'Unnamed: 0': _idx, ...fields } = row;
        return fields;
    });

    const dangerZones = buildDangerZones(incidents, geoJSONToScore.coordinates);

    return {
        score: finalScore,
        badge,
        base_safety_score: tod.base_score,
        time_of_day: {
            period: tod.period,
            label: tod.period_label,
            adjustment: tod.adjustment,
            hour_et: tod.hour_et,
            applies_to: tod.applies_to,
            walk_duration_penalty: walkDurationPenalty > 0 ? walkDurationPenalty : undefined,
        },
        raw_danger_score: parseFloat(rawScore) || 0,
        time_estimate: Math.round(routeData.timeSeconds / 60) + " mins",
        distance: miles + " mi",
        travel_mode: routeData.travel_mode || 'walking',
        transit_segments: routeData.transit_segments || [],
        route: {
            polyline_coordinates: routeData.geoJSONLineString.coordinates,
            route_segments: routeData.route_segments || [],
            distance_meters: routeData.distanceMeters,
            duration_seconds: routeData.timeSeconds,
            buffer_radius_m: 50,
        },
        incident_summary: {
            total_incidents: incidents.length,
            raw_danger_score: parseFloat(rawScore) || 0,
            history_window_days: HISTORY_WINDOW_DAYS,
            normalized_score: finalScore,
            base_safety_score: tod.base_score,
            by_type: countByField(incidents, 'crime_type'),
            transit_stops_scored: (routeData.transit_stop_locations || []).length,
            station_buffer_m: routeData.travel_mode === 'transit' ? STATION_CRIME_BUFFER_M : null,
            walk_soft_cap_minutes: routeData.travel_mode === 'walking' ? WALK_SOFT_CAP_MIN : null,
            walk_duration_penalty: routeData.travel_mode === 'walking' ? walkDurationPenalty : null,
        },
        danger_zones: dangerZones,
        incidents,
    };
}

router.post('/calculate-score', async (req, res) => {
    try {
        const { start, end, start_coords, end_coords } = req.body;

        if (!start || !end) {
            return res.status(400).json({
                success: false,
                error: "Both 'start' and 'end' are required"
            });
        }

        const coordOpts = {};
        const sc = parseCoords(start_coords);
        const ec = parseCoords(end_coords);
        if (sc) coordOpts.originLatLng = sc;
        if (ec) coordOpts.destLatLng = ec;

        const [walkingRoutes, transitRoutesRaw] = await Promise.all([
            getRouteData(start, end, coordOpts),
            getTransitRoutes(start, end, coordOpts).catch(err => {
                console.warn('[safety] Transit routes fetch failed:', err.message);
                return [];
            }),
        ]);

        const transitRoutes = Array.isArray(transitRoutesRaw) ? transitRoutesRaw : [];
        const allRoutes = [...walkingRoutes, ...transitRoutes];

        console.log(`[safety] Scoring ${allRoutes.length} route(s): ${walkingRoutes.length} walking + ${transitRoutes.length} transit`);

        const scored = await Promise.all(allRoutes.map(r => scoreOneRoute(r)));

        const fastestIdx = scored.reduce((best, cur, i) =>
            cur.route.duration_seconds < scored[best].route.duration_seconds ? i : best, 0);

        let safestIdx = scored.reduce((best, cur, i) =>
            cur.score > scored[best].score ? i : best, 0);

        // Walks over the soft time cap cannot be labeled "safest" if any shorter-time option exists.
        if (isWalkingOverSoftTimeLimit(scored[safestIdx])) {
            const notLongWalk = scored
                .map((s, i) => ({ i, s }))
                .filter(({ s }) => !isWalkingOverSoftTimeLimit(s));
            if (notLongWalk.length > 0) {
                safestIdx = notLongWalk.reduce((best, cur) =>
                    cur.s.score > best.s.score ? cur : best).i;
            }
        }

        const fastest = scored[fastestIdx];
        const safest = scored[safestIdx];

        const sameRoute = fastestIdx === safestIdx;

        function buildTransitLabel(segments) {
            if (!segments || segments.length === 0) return null;
            return segments.map(s => {
                const name = s.line_name || s.vehicle_name;
                return `${s.vehicle_name} ${name}`.trim();
            }).join(' → ');
        }

        const sortedForSidebar = [...scored].sort((a, b) => {
            const pa = sidebarPreferenceScore(a);
            const pb = sidebarPreferenceScore(b);
            if (pb !== pa) return pb - pa;
            const da = a.route?.duration_seconds ?? Number.POSITIVE_INFINITY;
            const db = b.route?.duration_seconds ?? Number.POSITIVE_INFINITY;
            return da - db;
        });
        const seenFp = new Set();
        const rankedSidebar = [];
        for (const s of sortedForSidebar) {
            const fp = routeFingerprintForDedup(s);
            if (seenFp.has(fp)) continue;
            seenFp.add(fp);
            rankedSidebar.push(s);
            if (rankedSidebar.length >= SIDEBAR_TRANSIT_WALKING_LIMIT) break;
        }

        const sidebar_alternatives = rankedSidebar.map((s, i) => ({
            id: `tw-${i}`,
            score: s.score,
            badge: s.badge,
            base_safety_score: s.base_safety_score,
            time_of_day: s.time_of_day,
            time_estimate: s.time_estimate,
            distance: s.distance,
            travel_mode: s.travel_mode,
            transit_segments: s.transit_segments,
            transit_label: buildTransitLabel(s.transit_segments),
            route: s.route,
            incident_summary: s.incident_summary,
            danger_zones: s.danger_zones,
        }));

        res.json({
            success: true,
            routes_analyzed: scored.length,
            same_route: sameRoute,

            score: fastest.score,
            badge: fastest.badge,
            base_safety_score: fastest.base_safety_score,
            time_of_day: fastest.time_of_day,
            time_estimate: fastest.time_estimate,
            distance: fastest.distance,
            travel_mode: fastest.travel_mode,
            transit_segments: fastest.transit_segments,
            transit_label: buildTransitLabel(fastest.transit_segments),
            route: {
                start_input: start,
                end_input: end,
                ...fastest.route,
            },
            incident_summary: fastest.incident_summary,
            danger_zones: fastest.danger_zones,
            incidents: fastest.incidents,

            safest_route: {
                score: safest.score,
                badge: safest.badge,
                base_safety_score: safest.base_safety_score,
                time_of_day: safest.time_of_day,
                time_estimate: safest.time_estimate,
                distance: safest.distance,
                travel_mode: safest.travel_mode,
                transit_segments: safest.transit_segments,
                transit_label: buildTransitLabel(safest.transit_segments),
                route: safest.route,
                incident_summary: safest.incident_summary,
                danger_zones: safest.danger_zones,
            },

            sidebar_alternatives,
        });

    } catch (error) {
        console.error("Route Error:", error);
        res.status(500).json({
            success: false,
            error: error.message || "Calculation failed"
        });
    }
});

function countByField(incidents, field) {
    const counts = {};
    for (const inc of incidents) {
        const val = inc[field] || 'Unknown';
        counts[val] = (counts[val] || 0) + 1;
    }
    return Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ name, count }));
}

function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (x) => (x * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

/** Sum segment lengths for [[lng,lat], ...] polylines. */
function polylineLengthMeters(coords) {
    if (!coords || coords.length < 2) return 0;
    let sum = 0;
    for (let i = 1; i < coords.length; i++) {
        const [lng1, lat1] = coords[i - 1];
        const [lng2, lat2] = coords[i];
        if (
            !Number.isFinite(lat1) ||
            !Number.isFinite(lng1) ||
            !Number.isFinite(lat2) ||
            !Number.isFinite(lng2)
        ) {
            continue;
        }
        sum += haversineMeters(lat1, lng1, lat2, lng2);
    }
    return sum;
}

/**
 * Crime near pickup and drop-off only (tight RIDESHARE_ENDPOINT_BUFFER_M). Does not use the
 * driving polyline — incidents along the ride path are excluded.
 */
async function scoreRideshareCorridor({ pickup, dropoff, drivePolylineCoords, driveDistanceM }) {
    const endpointLine = [
        [pickup.lng, pickup.lat],
        [dropoff.lng, dropoff.lat],
    ];
    let coords = Array.isArray(drivePolylineCoords) ? drivePolylineCoords : [];
    if (coords.length < 2) {
        coords = endpointLine;
    }

    const stopsPayload = JSON.stringify([
        { lat: pickup.lat, lng: pickup.lng },
        { lat: dropoff.lat, lng: dropoff.lng },
    ]);

    // Fixed reference length for scoring: two endpoint radii (no drive distance).
    const distanceForNorm = clampNormMeters(2 * RIDESHARE_ENDPOINT_BUFFER_M);

    const { rows: scoreRows } = await db.query(rideshareEndpointsOnlyScoreQuery, [stopsPayload]);
    const agg = scoreRows[0];
    const rawScore = agg.raw_danger_score;
    let incidentRows = agg.incidents_json;
    if (!incidentRows) {
        incidentRows = [];
    } else if (!Array.isArray(incidentRows)) {
        incidentRows = [];
    }

    const baseScore = calculateFinalScore(parseFloat(rawScore) || 0, distanceForNorm);
    const tod = applyTimeOfDayToScore(baseScore, 'rideshare', []);
    const scoreBeforeFloor = tod.score;
    const finalScore = Math.min(
        100,
        Math.max(RIDESHARE_MIN_FINAL_SCORE, scoreBeforeFloor)
    );
    const badge = getBadgeColor(finalScore);

    const incidents = incidentRows.map((row) => {
        const { the_geom, geometry, 'Unnamed: 0': _idx, ...fields } = row;
        return fields;
    });

    // Cluster zones along pickup→dropoff segment; incidents are only from endpoint buffers.
    const dangerZones = buildDangerZones(incidents, endpointLine);

    return {
        score: finalScore,
        badge,
        base_safety_score: tod.base_score,
        time_of_day: {
            period: tod.period,
            label: tod.period_label,
            adjustment: tod.adjustment,
            hour_et: tod.hour_et,
            applies_to: tod.applies_to,
        },
        raw_danger_score: parseFloat(rawScore) || 0,
        unfloored_score: scoreBeforeFloor,
        rideshare_score_floor: RIDESHARE_MIN_FINAL_SCORE,
        travel_mode: 'rideshare',
        route: {
            polyline_coordinates: coords,
            distance_meters: Number(driveDistanceM) || polylineLengthMeters(coords) || null,
            buffer_radius_m: null,
        },
        incident_summary: {
            total_incidents: incidents.length,
            raw_danger_score: parseFloat(rawScore) || 0,
            history_window_days: HISTORY_WINDOW_DAYS,
            normalized_score: finalScore,
            base_safety_score: tod.base_score,
            unfloored_safety_score: scoreBeforeFloor,
            rideshare_floor: RIDESHARE_MIN_FINAL_SCORE,
            by_type: countByField(incidents, 'crime_type'),
            endpoint_buffers_scored: 2,
            scoring_mode: 'pickup_dropoff_only',
            route_buffer_m: null,
            station_buffer_m: RIDESHARE_ENDPOINT_BUFFER_M,
        },
        danger_zones: dangerZones,
        incidents,
    };
}

router.post('/score-rideshare', async (req, res) => {
    try {
        const { pickup, dropoff, drive_polyline, drive_distance_m } = req.body || {};
        const p = parseCoords(pickup);
        const d = parseCoords(dropoff);
        if (!p || !d) {
            return res.status(400).json({
                success: false,
                error: "Valid 'pickup' and 'dropoff' objects with lat/lng are required",
            });
        }

        const scored = await scoreRideshareCorridor({
            pickup: p,
            dropoff: d,
            drivePolylineCoords: drive_polyline,
            driveDistanceM: drive_distance_m,
        });

        res.json({
            success: true,
            ...scored,
        });
    } catch (error) {
        console.error('[score-rideshare]', error);
        res.status(500).json({
            success: false,
            error: error.message || 'Rideshare scoring failed',
        });
    }
});

function buildDangerZones(incidents, routeCoords) {
    if (!incidents.length || !routeCoords.length) return [];

    const ZONE_RADIUS_DEG = 0.0008;
    const zones = [];
    const assigned = new Set();

    for (let i = 0; i < incidents.length; i++) {
        if (assigned.has(i)) continue;

        const anchor = incidents[i];
        const aLat = parseFloat(anchor.incident_lat);
        const aLng = parseFloat(anchor.incident_lng);
        if (isNaN(aLat) || isNaN(aLng)) continue;

        const cluster = [anchor];
        assigned.add(i);

        for (let j = i + 1; j < incidents.length; j++) {
            if (assigned.has(j)) continue;
            const other = incidents[j];
            const oLat = parseFloat(other.incident_lat);
            const oLng = parseFloat(other.incident_lng);
            if (isNaN(oLat) || isNaN(oLng)) continue;

            const dLat = aLat - oLat;
            const dLng = aLng - oLng;
            if (Math.sqrt(dLat * dLat + dLng * dLng) <= ZONE_RADIUS_DEG) {
                cluster.push(other);
                assigned.add(j);
            }
        }

        const centerLat = cluster.reduce((s, c) => s + parseFloat(c.incident_lat), 0) / cluster.length;
        const centerLng = cluster.reduce((s, c) => s + parseFloat(c.incident_lng), 0) / cluster.length;
        const totalWeight = cluster.reduce((s, c) => {
            const w = parseFloat(c.decayed_danger_weight);
            return s + (Number.isFinite(w) ? w : (parseFloat(c.danger_weight) || 0));
        }, 0);

        const typeBreakdown = {};
        for (const c of cluster) {
            const t = c.crime_type || 'Unknown';
            typeBreakdown[t] = (typeBreakdown[t] || 0) + 1;
        }

        zones.push({
            center: { lat: parseFloat(centerLat.toFixed(6)), lng: parseFloat(centerLng.toFixed(6)) },
            radius_m: 50,
            incident_count: cluster.length,
            total_danger_weight: parseFloat(totalWeight.toFixed(2)),
            severity: totalWeight >= 10 ? 'high' : totalWeight >= 4 ? 'medium' : 'low',
            incident_types: Object.entries(typeBreakdown)
                .sort((a, b) => b[1] - a[1])
                .map(([type, count]) => ({ type, count })),
            incidents: cluster.map(c => ({
                lat: parseFloat(c.incident_lat),
                lng: parseFloat(c.incident_lng),
                type: c.crime_type || null,
                weight: (() => {
                    const dw = parseFloat(c.decayed_danger_weight);
                    return Number.isFinite(dw) ? dw : (parseFloat(c.danger_weight) || 0);
                })(),
                date: c.timestamp || null,
                distance_from_route_m: parseFloat(c.distance_from_route_m) || null,
            })),
        });
    }

    zones.sort((a, b) => b.total_danger_weight - a.total_danger_weight);
    return zones;
}

module.exports = router;
