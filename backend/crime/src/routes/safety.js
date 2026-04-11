const express = require('express');
const router = express.Router();
const db = require('../db/supabase');
const { getRouteData } = require('../services/googleMaps');
const { calculateFinalScore, getBadgeColor } = require('../utils/math');

router.post('/calculate-score', async (req, res) => {
    try {
        const { start, end } = req.body;

        if (!start || !end) {
            return res.status(400).json({
                success: false,
                error: "Both 'start' and 'end' are required"
            });
        }

        const routeData = await getRouteData(start, end);
        const routeGeoJSON = JSON.stringify(routeData.geoJSONLineString);

        const scoreQuery = `
            SELECT COALESCE(SUM(danger_weight), 0) as raw_danger_score
            FROM incidents_2026_cleaned
            WHERE ST_DWithin(
                the_geom::geography, 
                ST_GeomFromGeoJSON($1)::geography, 
                50 
            );
        `;

        const incidentsQuery = `
            SELECT
                *,
                ST_Y(the_geom::geometry) as incident_lat,
                ST_X(the_geom::geometry) as incident_lng,
                ST_Distance(
                    the_geom::geography,
                    ST_GeomFromGeoJSON($1)::geography
                ) as distance_from_route_m
            FROM incidents_2026_cleaned
            WHERE ST_DWithin(
                the_geom::geography,
                ST_GeomFromGeoJSON($1)::geography,
                50
            )
            ORDER BY danger_weight DESC
            LIMIT 200;
        `;

        const [scoreResult, incidentsResult] = await Promise.all([
            db.query(scoreQuery, [routeGeoJSON]),
            db.query(incidentsQuery, [routeGeoJSON]),
        ]);

        const rawScore = scoreResult.rows[0].raw_danger_score;
        const finalScore = calculateFinalScore(rawScore, routeData.distanceMeters);
        const badge = getBadgeColor(finalScore);
        const miles = (routeData.distanceMeters * 0.000621371).toFixed(1);

        const incidents = incidentsResult.rows.map(row => {
            const { the_geom, geometry, 'Unnamed: 0': _idx, ...fields } = row;
            return fields;
        });

        const dangerZones = buildDangerZones(incidents, routeData.geoJSONLineString.coordinates);

        res.json({
            success: true,
            score: finalScore,
            badge: badge,
            time_estimate: Math.round(routeData.timeSeconds / 60) + " mins",
            distance: miles + " mi",
            route: {
                start_input: start,
                end_input: end,
                polyline_coordinates: routeData.geoJSONLineString.coordinates,
                distance_meters: routeData.distanceMeters,
                duration_seconds: routeData.timeSeconds,
                buffer_radius_m: 50,
            },
            incident_summary: {
                total_incidents: incidents.length,
                raw_danger_score: parseFloat(rawScore) || 0,
                normalized_score: finalScore,
                by_type: countByField(incidents, 'crime_type'),
            },
            danger_zones: dangerZones,
            incidents: incidents,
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
        const totalWeight = cluster.reduce((s, c) => s + (parseFloat(c.danger_weight) || 0), 0);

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
                weight: parseFloat(c.danger_weight) || 0,
                date: c.timestamp || null,
                distance_from_route_m: parseFloat(c.distance_from_route_m) || null,
            })),
        });
    }

    zones.sort((a, b) => b.total_danger_weight - a.total_danger_weight);
    return zones;
}

module.exports = router;
