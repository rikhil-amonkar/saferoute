const express = require('express');
const router = express.Router();
const db = require('../db/supabase');
const { getRouteData, getTransitRoute } = require('../services/googleMaps');
const { calculateFinalScore, getBadgeColor } = require('../utils/math');
const { applyTimeOfDayToScore } = require('../utils/timeOfDay');
const { ageDaysSql, decayMultiplierSql, HISTORY_WINDOW_DAYS } = require('../utils/incidentDecay');

const _AGE_SQL = ageDaysSql();
const _DECAY_SQL = decayMultiplierSql(_AGE_SQL);

/** Cap rows returned for scoring UI (smaller = faster JSON + less JS clustering work). */
const INCIDENT_DETAIL_LIMIT = Math.min(
    200,
    Math.max(50, parseInt(process.env.CRIME_INCIDENT_DETAIL_LIMIT || '100', 10) || 100)
);

/** Single DB round-trip: sum + top N incidents (one ST_DWithin scan). */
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
        50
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

async function scoreOneRoute(routeData) {
    const geoJSONToScore = routeData.walkingGeoJSONLineString || routeData.geoJSONLineString;
    const distanceForNorm = routeData.walkingDistanceMeters || routeData.distanceMeters;
    const routeGeoJSON = JSON.stringify(geoJSONToScore);

    const { rows: scoreRows } = await db.query(combinedRouteScoreQuery, [routeGeoJSON]);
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
    const finalScore = tod.score;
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

        const [walkingRoutes, transitRoute] = await Promise.all([
            getRouteData(start, end, coordOpts),
            getTransitRoute(start, end, coordOpts).catch(err => {
                console.warn('[safety] Transit route fetch failed:', err.message);
                return null;
            }),
        ]);

        const allRoutes = [...walkingRoutes];
        if (transitRoute) {
            allRoutes.push(transitRoute);
        }

        console.log(`[safety] Scoring ${allRoutes.length} route(s): ${walkingRoutes.length} walking + ${transitRoute ? 1 : 0} transit`);

        const scored = await Promise.all(allRoutes.map(r => scoreOneRoute(r)));

        const fastestIdx = scored.reduce((best, cur, i) =>
            cur.route.duration_seconds < scored[best].route.duration_seconds ? i : best, 0);

        const safestIdx = scored.reduce((best, cur, i) =>
            cur.score > scored[best].score ? i : best, 0);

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
