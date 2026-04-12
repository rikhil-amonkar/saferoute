import { ShieldCheck, Shield, ShieldAlert } from 'lucide-react'

/** Used when a badge key is missing from config (mid-scale). */
export const TIER_FALLBACK_KEY = 'S3'

/**
 * Six tiers: 0–50 = single “most red” band; 51–100 steps every 10 points (S2–S6).
 * S1: 0–50, S2: 51–60, S3: 61–70, S4: 71–80, S5: 81–90, S6: 91–100.
 */
export function tierFromScore(score) {
  const s = Math.max(0, Math.min(100, Math.round(Number(score) || 0)))
  if (s <= 50) return 1
  if (s <= 60) return 2
  if (s <= 70) return 3
  if (s <= 80) return 4
  if (s <= 90) return 5
  return 6
}

export function badgeKeyFromScore(score) {
  return `S${tierFromScore(score)}`
}

/**
 * API sends S1–S6. Legacy S7–S10 (old 10-bin) and Green/Yellow/Red are remapped using score when possible.
 */
export function resolveSafetyBadgeKey(badge, score) {
  const b = badge != null ? String(badge) : ''
  if (/^S[1-6]$/.test(b)) return b
  const s = score != null && Number.isFinite(Number(score)) ? Number(score) : null
  if (/^S([7-9]|10)$/.test(b)) return s != null ? badgeKeyFromScore(s) : TIER_FALLBACK_KEY
  if (b === 'Green') return s != null ? badgeKeyFromScore(s) : 'S6'
  if (b === 'Yellow') return s != null ? badgeKeyFromScore(s) : 'S3'
  if (b === 'Red') return s != null ? badgeKeyFromScore(s) : 'S1'
  return badgeKeyFromScore(s ?? 50)
}

/**
 * Translucent tinted backgrounds for numeric score bubbles (sidebar + route detail).
 * Solid `TIER_BADGE_CONFIG.bg` is unchanged for pill badges elsewhere.
 */
const SCORE_BUBBLE_BY_TIER = {
  S6: { bg: 'bg-emerald-600/25', text: 'text-emerald-900' },
  S5: { bg: 'bg-green-700/25', text: 'text-green-900' },
  S4: { bg: 'bg-yellow-400/35', text: 'text-yellow-950' },
  S3: { bg: 'bg-amber-600/25', text: 'text-amber-950' },
  S2: { bg: 'bg-orange-600/25', text: 'text-orange-950' },
  S1: { bg: 'bg-red-700/25', text: 'text-red-950' },
}

/** Numeric score → translucent bubble fill + readable text (sidebar score circle, route panel, etc.). */
export function scoreColor(score) {
  const key = badgeKeyFromScore(score)
  return SCORE_BUBBLE_BY_TIER[key] || SCORE_BUBBLE_BY_TIER.S3
}

const iconHigh = ShieldCheck
const iconMid = Shield
const iconLow = ShieldAlert

/**
 * Traffic-light style: saturated green → yellow → orange → red. Mid tiers skew warm (no lime / chartreuse).
 * S1 = stop red · S2–S3 = orange / amber · S4 = yellow light · S5–S6 = go green.
 */
export const TIER_BADGE_CONFIG = {
  S6: {
    bg: 'bg-emerald-600',
    text: 'text-white',
    ring: 'ring-emerald-700',
    border: 'border-emerald-700',
    trackColor: 'text-emerald-200',
    strokeColor: 'text-emerald-600',
    icon: iconHigh,
    label: 'Excellent',
  },
  S5: {
    bg: 'bg-green-700',
    text: 'text-white',
    ring: 'ring-green-800',
    border: 'border-green-800',
    trackColor: 'text-green-200',
    strokeColor: 'text-green-700',
    icon: iconHigh,
    label: 'Very good',
  },
  S4: {
    bg: 'bg-yellow-400',
    text: 'text-yellow-950',
    ring: 'ring-yellow-600',
    border: 'border-yellow-600',
    trackColor: 'text-yellow-200',
    strokeColor: 'text-yellow-500',
    icon: iconMid,
    label: 'Good',
  },
  S3: {
    bg: 'bg-amber-600',
    text: 'text-white',
    ring: 'ring-amber-800',
    border: 'border-amber-800',
    trackColor: 'text-amber-200',
    strokeColor: 'text-amber-600',
    icon: iconMid,
    label: 'Fair',
  },
  S2: {
    bg: 'bg-orange-600',
    text: 'text-white',
    ring: 'ring-orange-800',
    border: 'border-orange-800',
    trackColor: 'text-orange-200',
    strokeColor: 'text-orange-700',
    icon: iconLow,
    label: 'Caution',
  },
  S1: {
    bg: 'bg-red-700',
    text: 'text-white',
    ring: 'ring-red-900',
    border: 'border-red-900',
    trackColor: 'text-red-300',
    strokeColor: 'text-red-800',
    icon: iconLow,
    label: 'Critical',
  },
}

export function getTierLabel(badgeKey) {
  if (badgeKey != null && TIER_BADGE_CONFIG[badgeKey]) return TIER_BADGE_CONFIG[badgeKey].label
  return String(badgeKey ?? '—')
}
