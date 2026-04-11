function calculateFinalScore(rawDangerScore, routeDistanceMeters) {
    if (!routeDistanceMeters || routeDistanceMeters === 0) return 0;

    let normalizedScore = (rawDangerScore / routeDistanceMeters) * 100;
    normalizedScore = Math.min(normalizedScore, 100);

    return Math.round(normalizedScore);
}

function getBadgeColor(score) {
    if (score < 30) return 'Green';
    if (score < 70) return 'Yellow';
    return 'Red';
}

module.exports = { calculateFinalScore, getBadgeColor };
