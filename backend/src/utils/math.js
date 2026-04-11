// src/utils/math.js

function calculateFinalScore(rawDangerScore, routeDistanceMeters) {
    // 1. Prevent dividing by zero if the route is broken
    if (!routeDistanceMeters || routeDistanceMeters === 0) return 0;
    
    // 2. Normalize: We want the risk per 100 meters
    // (Adjust the * 100 multiplier during testing to make the scores look right)
    let normalizedScore = (rawDangerScore / routeDistanceMeters) * 100;
    
    // 3. Cap the score at 100 for the UI
    normalizedScore = Math.min(normalizedScore, 100);
    
    // 4. Return a clean integer
    return Math.round(normalizedScore);
}

function getBadgeColor(score) {
    if (score < 30) return 'Green';
    if (score < 70) return 'Yellow';
    return 'Red';
}

module.exports = { calculateFinalScore, getBadgeColor };