const { HISTORY_WINDOW_DAYS } = require('./incidentDecay');

/**
 * rawDangerScore = SUM(danger_weight * recency_decay) from SQL (not annualized).
 * Divide by HISTORY_WINDOW_DAYS so the score reflects ~per-day weighted exposure
 * over the reference period instead of stacking a full quarter into one number.
 */
function calculateFinalScore(rawDangerScore, routeDistanceMeters) {
    if (!routeDistanceMeters || routeDistanceMeters === 0) return 100;

    const perDayWeighted = rawDangerScore / HISTORY_WINDOW_DAYS;
    let dangerNormalized = (perDayWeighted / routeDistanceMeters) * 100;
    dangerNormalized = Math.min(dangerNormalized, 100);

    // Invert: 100 = safest, 0 = most dangerous
    return Math.round(100 - dangerNormalized);
}

function getBadgeColor(score) {
    // score is now 0–100 where 100 = safest
    if (score >= 70) return 'Green';
    if (score >= 30) return 'Yellow';
    return 'Red';
}

module.exports = { calculateFinalScore, getBadgeColor };
