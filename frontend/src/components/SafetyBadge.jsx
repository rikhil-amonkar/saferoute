import { cn } from '@/lib/utils'
import { TIER_BADGE_CONFIG, TIER_FALLBACK_KEY, resolveSafetyBadgeKey } from '@/lib/safetyTier'

export function SafetyBadge({ badge, score, size = 'default' }) {
  const tierKey = resolveSafetyBadgeKey(badge, score)
  const c = TIER_BADGE_CONFIG[tierKey] || TIER_BADGE_CONFIG[TIER_FALLBACK_KEY]
  const Icon = c.icon

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium ring-1',
        c.bg, c.text, c.border, c.ring,
        size === 'sm' ? 'px-2.5 py-0.5 text-xs' : 'px-3.5 py-1.5 text-sm'
      )}
    >
      <Icon className={cn(size === 'sm' ? 'h-3 w-3' : 'h-4 w-4')} />
      <span>{c.label}</span>
      {score !== undefined && (
        <span className="opacity-50 font-normal">{score}</span>
      )}
    </div>
  )
}
