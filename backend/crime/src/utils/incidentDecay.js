/**
 * Recency weighting + Option A (per-day scale vs ~3 month history).
 * Two exponentials: fast (≈weeks) + slow (≈months) so recent rows matter more
 * per effective day; older rows are damped like a monthly background rate.
 */

const HISTORY_WINDOW_DAYS = 90;
const DECAY_FAST = 32;
const DECAY_SLOW = 95;
const BLEND_FAST = 0.65;
const BLEND_SLOW = 0.35;

/** Age in days; missing timestamp → treated as HISTORY_WINDOW_DAYS old */
function ageDaysSql(timestampCol = '"timestamp"') {
    return `GREATEST(0, EXTRACT(EPOCH FROM (NOW() - COALESCE(${timestampCol}::timestamptz, NOW() - INTERVAL '${HISTORY_WINDOW_DAYS} days'))) / 86400.0)`;
}

/** 0..1 multiplier from age */
function decayMultiplierSql(ageExpr) {
    return `(
    ${BLEND_FAST} * EXP(-LEAST(${ageExpr}, 500) / ${DECAY_FAST}.0)
    + ${BLEND_SLOW} * EXP(-LEAST(${ageExpr}, 500) / ${DECAY_SLOW}.0)
  )`;
}

module.exports = {
    HISTORY_WINDOW_DAYS,
    ageDaysSql,
    decayMultiplierSql,
};
