/**
 * Time-of-day adjustment for safety scores (Philadelphia / Eastern).
 * Walking is affected most; rail/subway/trolley/train less; bus in between.
 * Penalties are small (max single-digit) so the map score stays interpretable.
 */

const PERIOD_LABELS = {
    day: 'Daytime (Eastern)',
    evening: 'Evening (Eastern)',
    night: 'Late night (Eastern)',
    dawn: 'Early morning (Eastern)',
};

/** Negative = subtract from safety score (100 = safest). */
const PENALTIES = {
    day: { walk: 0, rail: 0, bus: 0 },
    evening: { walk: -2, rail: -1, bus: -1 },
    night: { walk: -6, rail: -2, bus: -3 },
    dawn: { walk: -3, rail: -1, bus: -2 },
};

function getEasternHour() {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/New_York',
        hour: 'numeric',
        hourCycle: 'h23',
    }).formatToParts(new Date());
    const h = parts.find((p) => p.type === 'hour');
    return h ? parseInt(h.value, 10) : 12;
}

function getPeriod(hour) {
    if (hour >= 22 || hour < 5) return 'night';
    if (hour < 7) return 'dawn';
    if (hour < 18) return 'day';
    return 'evening';
}

function classifyVehicle(vt) {
    const v = String(vt || '').toUpperCase();
    if (v === 'BUS') return 'bus';
    if (['SUBWAY', 'HEAVY_RAIL', 'COMMUTER_TRAIN', 'RAIL', 'TRAM'].includes(v)) return 'rail';
    return 'bus';
}

function penaltyForKind(period, kind) {
    const p = PENALTIES[period];
    if (kind === 'rail') return p.rail;
    return p.bus;
}

/**
 * Weighted average penalty across transit segments (by distance, else duration).
 */
function computeTransitPenalty(transitSegments, period) {
    const p = PENALTIES[period];
    if (!transitSegments.length) return p.rail;

    let wSum = 0;
    let penSum = 0;
    for (const seg of transitSegments) {
        const w = Math.max(
            1,
            seg.distance_meters || 0,
            (seg.duration_seconds || 0) * 2,
        );
        const kind = classifyVehicle(seg.vehicle_type);
        const pen = penaltyForKind(period, kind);
        penSum += pen * w;
        wSum += w;
    }
    return Math.round(penSum / wSum);
}

/**
 * @param {number} baseScore - Crime-normalized score (0–100, higher = safer)
 * @param {string} travelMode - 'walking' | 'transit' | 'rideshare'
 * @param {object[]} transitSegments
 * @returns {{ score: number, adjustment: number, period: string, period_label: string, hour_et: number, applies_to: string, base_score: number }}
 */
function applyTimeOfDayToScore(baseScore, travelMode, transitSegments) {
    const hour = getEasternHour();
    const period = getPeriod(hour);
    const p = PENALTIES[period];

    let adjustment = 0;
    let appliesTo = 'walking';

    if (travelMode === 'rideshare') {
        // Mostly in-vehicle; small night penalty (same magnitude as rail).
        adjustment = p.rail;
        appliesTo = 'rideshare';
    } else if (travelMode === 'transit' && transitSegments && transitSegments.length > 0) {
        adjustment = computeTransitPenalty(transitSegments, period);
        appliesTo = 'transit';
    } else {
        adjustment = p.walk;
        appliesTo = 'walking';
    }

    const score = Math.max(0, Math.min(100, Math.round(baseScore + adjustment)));

    return {
        score,
        adjustment,
        period,
        period_label: PERIOD_LABELS[period] || PERIOD_LABELS.day,
        hour_et: hour,
        applies_to: appliesTo,
        base_score: baseScore,
    };
}

module.exports = {
    applyTimeOfDayToScore,
    getEasternHour,
    getPeriod,
};
