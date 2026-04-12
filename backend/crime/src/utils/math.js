function calculateFinalScore(rawDangerScore, routeDistanceMeters) {
    if (!routeDistanceMeters || routeDistanceMeters === 0) return 100;

    let dangerNormalized = (rawDangerScore / routeDistanceMeters) * 100;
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
