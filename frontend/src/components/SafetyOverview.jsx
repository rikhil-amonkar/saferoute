import { motion } from 'framer-motion'
import { ShieldCheck, Shield, ShieldAlert, Footprints, Clock, AlertTriangle, MapPin, Route, Bus, TrainFront } from 'lucide-react'
import { cn } from '@/lib/utils'

const badgeConfig = {
  Green: {
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    ring: 'ring-emerald-200',
    trackColor: 'text-emerald-100',
    strokeColor: 'text-emerald-500',
    icon: ShieldCheck,
    label: 'Safe',
  },
  Yellow: {
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    ring: 'ring-amber-200',
    trackColor: 'text-amber-100',
    strokeColor: 'text-amber-500',
    icon: Shield,
    label: 'Moderate',
  },
  Red: {
    bg: 'bg-red-50',
    text: 'text-red-700',
    ring: 'ring-red-200',
    trackColor: 'text-red-100',
    strokeColor: 'text-red-500',
    icon: ShieldAlert,
    label: 'Caution',
  },
}

function ScoreRing({ score, badge, size = 'lg' }) {
  const cfg = badgeConfig[badge] || badgeConfig.Green
  const isSmall = size === 'sm'
  const radius = isSmall ? 40 : 54
  const circumference = 2 * Math.PI * radius
  const progress = ((100 - score) / 100) * circumference
  const viewBox = isSmall ? '0 0 96 96' : '0 0 128 128'
  const cx = isSmall ? 48 : 64
  const sw = isSmall ? 8 : 10

  return (
    <div className={cn('relative', isSmall ? 'w-24 h-24' : 'w-36 h-36')}>
      <svg className="w-full h-full -rotate-90" viewBox={viewBox}>
        <circle cx={cx} cy={cx} r={radius} fill="none" strokeWidth={sw}
          className={cfg.trackColor} stroke="currentColor" />
        <motion.circle cx={cx} cy={cx} r={radius} fill="none" strokeWidth={sw}
          className={cfg.strokeColor} stroke="currentColor"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: progress }}
          transition={{ duration: 1.2, ease: [0.25, 0.46, 0.45, 0.94], delay: 0.3 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <motion.span
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.5, duration: 0.4 }}
          className={cn('font-bold text-neutral-900', isSmall ? 'text-xl' : 'text-3xl')}
        >
          {score}
        </motion.span>
        <span className={cn('text-neutral-500', isSmall ? 'text-[10px] -mt-0.5' : 'text-xs -mt-0.5')}>/ 100</span>
      </div>
    </div>
  )
}

function ModeTag({ mode, transitLabel, className = '' }) {
  const isTransit = mode === 'transit'
  const ModeIcon = isTransit ? Bus : Footprints
  const label = isTransit ? (transitLabel || 'Transit') : 'Walking'

  return (
    <div className={cn(
      'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium',
      isTransit
        ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/60'
        : 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200/60',
      className
    )}>
      <ModeIcon className="h-3 w-3" />
      {label}
    </div>
  )
}

export function SafetyOverview({ safety }) {
  if (!safety?.available) return null

  const cfg = badgeConfig[safety.badge] || badgeConfig.Green
  const Icon = cfg.icon
  const summary = safety.incident_summary || {}
  const route = safety.walking_route || {}
  const topTypes = (summary.by_type || []).slice(0, 4)
  const safest = safety.safest_route
  const sameRoute = safety.same_route ?? true

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1 }}
      className="glass rounded-2xl p-6"
    >
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider">
          Safety Analysis
        </h2>
        {safety.routes_analyzed > 1 && (
          <span className="text-[11px] text-neutral-400 flex items-center gap-1">
            <Route className="h-3 w-3" />
            {safety.routes_analyzed} routes analyzed
          </span>
        )}
      </div>

      {!sameRoute && safest ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            {/* Fastest route */}
            <div className="rounded-xl border border-neutral-200/60 bg-white/50 p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-3 h-0.5 bg-neutral-900 rounded-full" />
                <span className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">Fastest</span>
              </div>
              <ModeTag
                mode={safety.travel_mode}
                transitLabel={safety.transit_label}
                className="mb-3"
              />
              <div className="flex items-center gap-3">
                <ScoreRing score={safety.score} badge={safety.badge} size="sm" />
                <div className="space-y-1.5">
                  <Badge cfg={cfg} Icon={Icon} />
                  <p className="text-xs text-neutral-500">{safety.walking_distance} &middot; {safety.walking_time_estimate}</p>
                  <p className="text-xs text-neutral-400">{summary.total_incidents} incidents</p>
                </div>
              </div>
            </div>

            {/* Safest route */}
            <div className="rounded-xl border border-green-200/60 bg-green-50/30 p-4">
              <div className="flex items-center gap-2 mb-2">
                {safest.travel_mode === 'transit' ? (
                  <span className="w-3 h-0 border-t-2 border-dashed border-green-600" />
                ) : (
                  <span className="w-3 h-0.5 bg-green-600 rounded-full" />
                )}
                <span className="text-xs font-semibold text-green-700 uppercase tracking-wider">Safest</span>
              </div>
              <ModeTag
                mode={safest.travel_mode}
                transitLabel={safest.transit_label}
                className="mb-3"
              />
              {(() => {
                const sCfg = badgeConfig[safest.badge] || badgeConfig.Green
                const SIcon = sCfg.icon
                return (
                  <div className="flex items-center gap-3">
                    <ScoreRing score={safest.score} badge={safest.badge} size="sm" />
                    <div className="space-y-1.5">
                      <Badge cfg={sCfg} Icon={SIcon} />
                      <p className="text-xs text-neutral-500">{safest.walking_distance} &middot; {safest.walking_time_estimate}</p>
                      <p className="text-xs text-neutral-400">{safest.incident_summary?.total_incidents ?? '—'} incidents</p>
                    </div>
                  </div>
                )
              })()}

              {/* Transit segment details */}
              {safest.travel_mode === 'transit' && safest.transit_segments?.length > 0 && (
                <div className="mt-3 pt-3 border-t border-green-200/60 space-y-1.5">
                  {safest.transit_segments.map((seg, i) => (
                    <div key={i} className="flex items-center gap-2 text-[11px] text-neutral-600">
                      {seg.vehicle_type === 'SUBWAY' || seg.vehicle_type === 'HEAVY_RAIL'
                        ? <TrainFront className="h-3 w-3 text-blue-500 shrink-0" />
                        : <Bus className="h-3 w-3 text-blue-500 shrink-0" />
                      }
                      <span className="font-medium">{seg.line_name || seg.vehicle_name}</span>
                      <span className="text-neutral-400">{seg.departure_stop} → {seg.arrival_stop}</span>
                      <span className="text-neutral-400 ml-auto">{seg.num_stops} stops</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Stat icon={AlertTriangle} label="Incidents (fastest)" value={summary.total_incidents} />
            <Stat icon={AlertTriangle} label="Incidents (safest)" value={safest.incident_summary?.total_incidents} />
            <Stat icon={MapPin} label="Danger zones (fastest)" value={safety.danger_zones?.length || 0} />
            <Stat icon={MapPin} label="Danger zones (safest)" value={safest.danger_zones?.length || 0} />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <ModeTag
            mode={safety.travel_mode}
            transitLabel={safety.transit_label}
          />
          <div className="flex items-center gap-6">
            <ScoreRing score={safety.score} badge={safety.badge} />

            <div className="flex-1 space-y-3">
              <Badge cfg={cfg} Icon={Icon} />

              <div className="grid grid-cols-2 gap-2">
                <Stat icon={Footprints} label="Distance" value={route.distance_miles ? `${route.distance_miles} mi` : safety.walking_distance} />
                <Stat icon={Clock} label="Walk time" value={route.duration_minutes ? `${route.duration_minutes} min` : safety.walking_time_estimate} />
                <Stat icon={AlertTriangle} label="Incidents" value={summary.total_incidents} />
                <Stat icon={MapPin} label="Danger zones" value={safety.danger_zones?.length || 0} />
              </div>
            </div>
          </div>
        </div>
      )}

      {topTypes.length > 0 && (
        <div className="mt-5 pt-4 border-t border-neutral-100/80">
          <p className="text-xs font-medium text-neutral-500 mb-2">Top crime types nearby</p>
          <div className="flex flex-wrap gap-1.5">
            {topTypes.map((t) => (
              <span key={t.name}
                className="text-xs bg-neutral-100/70 text-neutral-600 px-2.5 py-1 rounded-lg">
                {t.name} ({t.count})
              </span>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  )
}

function Badge({ cfg, Icon }) {
  return (
    <div className={cn(
      'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ring-1',
      cfg.bg, cfg.text, cfg.ring
    )}>
      <Icon className="h-4 w-4" />
      {cfg.label}
    </div>
  )
}

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-3.5 w-3.5 text-neutral-400" />
      <div>
        <p className="text-xs text-neutral-500">{label}</p>
        <p className="text-sm font-semibold text-neutral-800">{value ?? '—'}</p>
      </div>
    </div>
  )
}
