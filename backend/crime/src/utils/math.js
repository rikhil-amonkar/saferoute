const { HISTORY_WINDOW_DAYS } = require('./incidentDecay');

/**
 * The old formula used `(perDayWeighted / distance) * 100`, which is ~1e-4 for typical
 * Philly raw values — everything rounded to a safety score of 100. Multiply by this
 * sensitivity so dangerNormalized spans ~0–100 in realistic conditions.
 * Override with env CRIME_SCORE_SENSITIVITY (e.g. 40000–110000).
 */
function scoreSensitivity() {
    const raw = process.env.CRIME_SCORE_SENSITIVITY;
    const n = raw != null && raw !== '' ? Number.parseFloat(raw) : 78000;
    return Number.isFinite(n) && n > 0 ? n : 78000;
}

/**
 * rawDangerScore = SUM(danger_weight * recency_decay) from SQL (not annualized).
 * Divide by HISTORY_WINDOW_DAYS so the score reflects ~per-day weighted exposure
 * over the reference period instead of stacking a full quarter into one number.
 */
function calculateFinalScore(rawDangerScore, routeDistanceMeters) {
    if (!routeDistanceMeters || routeDistanceMeters === 0) return 100;

    const perDayWeighted = rawDangerScore / HISTORY_WINDOW_DAYS;
    let dangerNormalized = (perDayWeighted / routeDistanceMeters) * scoreSensitivity();
    dangerNormalized = Math.min(dangerNormalized, 100);

    // Invert: 100 = safest, 0 = most dangerous
    return Math.round(100 - dangerNormalized);
}

/**
 * Six tiers (matches frontend `safetyTier.js`): 0–50 → S1 (most red);
 * 51–60 … 91–100 → S2–S6 (10-point bands above 50).
 */
function getBadgeColor(score) {
    const s = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
    let tier;
    if (s <= 50) tier = 1;
    else if (s <= 60) tier = 2;
    else if (s <= 70) tier = 3;
    else if (s <= 80) tier = 4;
    else if (s <= 90) tier = 5;
    else tier = 6;
    return `S${tier}`;
}

module.exports = { calculateFinalScore, getBadgeColor, scoreSensitivity };
