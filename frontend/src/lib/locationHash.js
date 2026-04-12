/**
 * Fingerprints for locations using the backend's Google-resolved address + coordinates.
 * Used to detect identical trips and skip redundant API calls when the user re-submits
 * the same start/destination text as the last successful analysis.
 */

export function normalizeQuery(s) {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

function roundCoord(n, decimals = 5) {
  const f = Number(n)
  if (!Number.isFinite(f)) return 0
  const p = 10 ** decimals
  return Math.round(f * p) / p
}

/** Deterministic hex hash from a canonical Google Maps–style location string. */
export function djb2Hex(str) {
  let h = 5381
  for (let i = 0; i < str.length; i += 1) {
    h = ((h << 5) + h) ^ str.charCodeAt(i)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/**
 * Hash a single place as returned in API `locations.start` / `locations.end`.
 * Combines resolved formatted address with rounded lat/lng (canonical Google result).
 */
export function hashGoogleLocation(loc) {
  if (!loc?.coordinates) return ''
  const addr = (loc.resolved_address || loc.input || '').trim().toLowerCase()
  const lat = roundCoord(loc.coordinates.lat, 5)
  const lng = roundCoord(loc.coordinates.lng, 5)
  return djb2Hex(`${addr}@${lat},${lng}`)
}

export function tripPairKey(startHash, endHash) {
  return `${startHash}:${endHash}`
}
