/** Eastern time hour (0–23) in America/New_York */
export function getEasternHour() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const h = parts.find((p) => p.type === 'hour')
  return h ? parseInt(h.value, 10) : 12
}

function getPeriod(hour) {
  if (hour >= 22 || hour < 5) return 'night'
  if (hour < 7) return 'dawn'
  if (hour < 18) return 'day'
  return 'evening'
}

/** Small rideshare-only adjustment (no walking exposure; night driving still has modest risk). */
export function rideshareTimeAdjustment() {
  const period = getPeriod(getEasternHour())
  if (period === 'night') return { adjustment: -2, period, label: 'Late night (Eastern)' }
  if (period === 'evening' || period === 'dawn') return { adjustment: -1, period, label: period === 'dawn' ? 'Early morning (Eastern)' : 'Evening (Eastern)' }
  return { adjustment: 0, period: 'day', label: 'Daytime (Eastern)' }
}
