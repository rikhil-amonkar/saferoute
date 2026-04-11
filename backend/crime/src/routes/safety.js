const express = require('express');
const router = express.Router();
const db = require('../db/supabase');
const { getRouteData } = require('../services/googleMaps');
const { calculateFinalScore, getBadgeColor } = require('../utils/math');

router.post('/calculate-score', async (req, res) => {
    try {
        const { start, end } = req.body;

        const routeData = await getRouteData(start, end);

        const query = `
            SELECT COALESCE(SUM(danger_weight), 0) as raw_danger_score
            FROM incidents_2026_cleaned
            WHERE ST_DWithin(
                the_geom::geography, 
                ST_GeomFromGeoJSON($1)::geography, 
                50 
            );
        `;
        const dbResult = await db.query(query, [JSON.stringify(routeData.geoJSONLineString)]);
        const rawScore = dbResult.rows[0].raw_danger_score;

        const finalScore = calculateFinalScore(rawScore, routeData.distanceMeters);
        const badge = getBadgeColor(finalScore);
        const miles = (routeData.distanceMeters * 0.000621371).toFixed(1);

        res.json({
            success: true,
            time_estimate: Math.round(routeData.timeSeconds / 60) + " mins",
            distance: miles + " mi",
            score: finalScore,
            badge: badge
        });

    } catch (error) {
        console.error("Route Error:", error);
        res.status(500).json({ success: false, error: "Calculation failed" });
    }
});

module.exports = router;
