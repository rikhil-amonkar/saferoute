import { motion } from 'framer-motion'
import {
  ShieldCheck, Shield, ShieldAlert,
  Footprints, Bus, TrainFront, Train,
  Clock, DollarSign, ArrowRight, Sparkles,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const badgeConfig = {
  Green: { bg: 'bg-emerald-50', text: 'text-emerald-700', ring: 'ring-emerald-200', icon: ShieldCheck, label: 'Safe' },
  Yellow: { bg: 'bg-amber-50', text: 'text-amber-700', ring: 'ring-amber-200', icon: Shield, label: 'Moderate' },
  Red: { bg: 'bg-red-50', text: 'text-red-700', ring: 'ring-red-200', icon: ShieldAlert, label: 'Caution' },
}

function formatETTime(isoStr) {
  if (!isoStr) return null
  try {
    const d = new Date(isoStr)
    if (isNaN(d.getTime())) return null
    return d.toLocaleTimeString('en-US', {
      timeZone: 'America/New_York',
      hour: 'numeric', minute: '2-digit', hour12: true,
    })
  } catch { return null }
}

function modeIcon(mode, segments) {
  if (mode !== 'transit') return Footprints
  const vt = segments?.[0]?.vehicle_type || ''
  if (vt === 'SUBWAY' || vt === 'HEAVY_RAIL') return TrainFront
  if (vt === 'COMMUTER_TRAIN' || vt === 'RAIL') return Train
  return Bus
}

function modeLabel(mode, transitLabel) {
  if (mode !== 'transit') return 'Walk'
  return transitLabel || 'Transit'
}

function fare(mode) {
  return mode === 'transit' ? '$2.50' : 'Free'
}

function ScoreBadge({ score, badge, size = 'md' }) {
  const cfg = badgeConfig[badge] || badgeConfig.Green
  const Icon = cfg.icon
  const dim = size === 'lg' ? 'w-14 h-14' : 'w-11 h-11'
  const textSize = size === 'lg' ? 'text-lg' : 'text-base'

  return (
    <div className={cn('relative flex items-center justify-center rounded-xl', dim, cfg.bg, 'ring-1', cfg.ring)}>
      <span className={cn('font-bold', textSize, cfg.text)}>{score}</span>
    </div>
  )
}

function RouteCardInner({ route, label, accent, recommended, delay = 0 }) {
  if (!route) return null

  const mode = route.travel_mode || 'walking'
  const MIcon = modeIcon(mode, route.transit_segments)
  const ml = modeLabel(mode, route.transit_label)
  const cfg = badgeConfig[route.badge] || badgeConfig.Green
  const segments = route.transit_segments || []
  const isTransit = mode === 'transit'

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay }}
      className={cn(
        'rounded-2xl p-5 border relative overflow-hidden',
        recommended
          ? 'bg-gradient-to-br from-green-50/80 to-emerald-50/40 border-green-200/60 shadow-sm'
          : 'bg-white/60 border-neutral-200/60'
      )}
    >
      {recommended && (
        <div className="absolute top-3 right-3 flex items-center gap-1 px-2 py-0.5 rounded-md bg-green-600 text-white text-[10px] font-semibold uppercase tracking-wider">
          <Sparkles className="h-3 w-3" />
          Recommended
        </div>
      )}

      <div className="flex items-center gap-2 mb-4">
        <div className={cn(
          'w-2 h-6 rounded-full',
          recommended ? 'bg-green-500' : 'bg-neutral-300'
        )} />
        <span className={cn(
          'text-xs font-bold uppercase tracking-wider',
          recommended ? 'text-green-700' : 'text-neutral-500'
        )}>
          {label}
        </span>
      </div>

      <div className="flex items-start gap-4">
        <ScoreBadge score={route.score} badge={route.badge} size={recommended ? 'lg' : 'md'} />

        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold',
              isTransit ? 'bg-blue-50 text-blue-700' : 'bg-neutral-100 text-neutral-600'
            )}>
              <MIcon className="h-3.5 w-3.5" />
              {ml}
            </div>
            <div className={cn(
              'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold ring-1',
              cfg.bg, cfg.text, cfg.ring,
            )}>
              <cfg.icon className="h-3 w-3" />
              {cfg.label}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-600">
            <span className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-neutral-400" />
              <span className="font-medium">{route.walking_time_estimate || route.time_estimate}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Footprints className="h-3.5 w-3.5 text-neutral-400" />
              <span>{route.walking_distance || route.distance}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <DollarSign className="h-3.5 w-3.5 text-neutral-400" />
              <span className="font-semibold">{fare(mode)}</span>
            </span>
          </div>

          {isTransit && segments.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
              {segments.map((seg, i) => {
                const depTime = formatETTime(seg.departure_time)
                return (
                  <span key={i} className="inline-flex items-center gap-1 bg-blue-50/60 text-blue-600 px-2 py-0.5 rounded-md">
                    {seg.vehicle_type === 'SUBWAY' || seg.vehicle_type === 'HEAVY_RAIL'
                      ? <TrainFront className="h-3 w-3" />
                      : <Bus className="h-3 w-3" />
                    }
                    {seg.line_name || seg.vehicle_name}
                    <span className="text-blue-400">&middot; {seg.num_stops} stops</span>
                    {depTime && <span className="text-blue-400">&middot; {depTime}</span>}
                  </span>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  )
}

export function RouteCards({ safety }) {
  if (!safety?.available) return null

  const sameRoute = safety.same_route ?? true
  const safest = safety.safest_route || safety
  const fastest = safety

  if (sameRoute) {
    return (
      <RouteCardInner
        route={{
          score: safety.score,
          badge: safety.badge,
          travel_mode: safety.travel_mode,
          transit_label: safety.transit_label,
          transit_segments: safety.transit_segments,
          walking_time_estimate: safety.walking_time_estimate,
          walking_distance: safety.walking_distance,
        }}
        label="Best Route"
        recommended
      />
    )
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <RouteCardInner
        route={safest}
        label="Safest Route"
        recommended
        delay={0}
      />
      <RouteCardInner
        route={{
          score: fastest.score,
          badge: fastest.badge,
          travel_mode: fastest.travel_mode,
          transit_label: fastest.transit_label,
          transit_segments: fastest.transit_segments,
          walking_time_estimate: fastest.walking_time_estimate,
          walking_distance: fastest.walking_distance,
        }}
        label="Fastest Route"
        delay={0.08}
      />
    </div>
  )
}
