import { motion } from 'framer-motion'
import {
  ShieldCheck, Shield, ShieldAlert,
  Clock, DollarSign, Footprints, Bus, TrainFront, Train,
  ArrowRight, MapPin, AlertTriangle,
} from 'lucide-react'
import { RouteMap } from '@/components/RouteMap'
import { EmptyState } from '@/components/EmptyState'
import { cn } from '@/lib/utils'

const badgeCfg = {
  Green: { bg: 'bg-emerald-50', text: 'text-emerald-700', ring: 'ring-emerald-200', icon: ShieldCheck, label: 'Safe' },
  Yellow: { bg: 'bg-amber-50', text: 'text-amber-700', ring: 'ring-amber-200', icon: Shield, label: 'Moderate' },
  Red: { bg: 'bg-red-50', text: 'text-red-700', ring: 'ring-red-200', icon: ShieldAlert, label: 'Caution' },
}

function formatETTime(isoStr) {
  if (!isoStr) return null
  try {
    const d = new Date(isoStr)
    if (isNaN(d.getTime())) return null
    return d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true })
  } catch { return null }
}

function modeIcon(segments) {
  const vt = segments?.[0]?.vehicle_type || ''
  if (vt === 'SUBWAY' || vt === 'HEAVY_RAIL') return TrainFront
  if (vt === 'COMMUTER_TRAIN' || vt === 'RAIL') return Train
  return Bus
}

export default function OverviewPage({ data }) {
  if (!data) return <EmptyState tab="overview" />

  const safety = data.safety
  if (!safety?.available) return <EmptyState tab="overview" />

  const sameRoute = safety.same_route ?? true
  const route = sameRoute ? safety : (safety.safest_route || safety)
  const mode = route.travel_mode || 'walking'
  const isTransit = mode === 'transit'
  const segments = route.transit_segments || []
  const cfg = badgeCfg[route.badge] || badgeCfg.Green
  const BadgeIcon = cfg.icon
  const septaFare = data.fares?.septa_fares?.base_fare_usd
  const incidents = route.incident_summary?.total_incidents ?? safety.incident_summary?.total_incidents ?? 0
  const zones = route.danger_zones?.length ?? safety.danger_zones?.length ?? 0

  const currentTime = new Date().toLocaleTimeString('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  })

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="space-y-4">

      {/* Score bar */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="glass rounded-2xl px-5 py-4 flex items-center gap-4"
      >
        <div className={cn('flex items-center justify-center w-12 h-12 rounded-xl text-xl font-bold', cfg.bg, cfg.text)}>
          {route.score ?? safety.score}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <div className={cn('inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ring-1', cfg.bg, cfg.text, cfg.ring)}>
              <BadgeIcon className="h-3.5 w-3.5" />
              {cfg.label}
            </div>
            <span className="text-xs text-neutral-400">{currentTime}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-600">
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-neutral-400" />
              {route.walking_time_estimate || safety.walking_time_estimate}
            </span>
            <span className="flex items-center gap-1">
              <Footprints className="h-3.5 w-3.5 text-neutral-400" />
              {route.walking_distance || safety.walking_distance}
            </span>
            <span className="flex items-center gap-1">
              <DollarSign className="h-3.5 w-3.5 text-neutral-400" />
              <span className="font-semibold">{isTransit ? (septaFare ? `$${septaFare.toFixed(2)}` : '$2.50') : 'Free'}</span>
            </span>
            {incidents > 0 && (
              <span className="flex items-center gap-1 text-neutral-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                {incidents} incidents · {zones} zones
              </span>
            )}
          </div>
        </div>
      </motion.div>

      {/* Map */}
      <RouteMap
        safety={data.safety}
        locations={data.locations}
        dangerZones={data.safety?.danger_zones}
        className="h-[400px]"
      />

      {/* Route description under map */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
        className="glass rounded-2xl px-5 py-4"
      >
        {isTransit && segments.length > 0 ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Step icon={Footprints} label="Walk" green />
              <ArrowRight className="h-3 w-3 text-neutral-300" />
              {segments.map((seg, i) => {
                const Icon = modeIcon([seg])
                const depTime = formatETTime(seg.departure_time)
                return (
                  <div key={i} className="contents">
                    <Step
                      icon={Icon}
                      label={`${seg.line_name || seg.vehicle_name} · ${seg.num_stops} stops${depTime ? ` · ${depTime}` : ''}`}
                      dark
                    />
                    {i < segments.length - 1 && <ArrowRight className="h-3 w-3 text-neutral-300" />}
                  </div>
                )
              })}
              <ArrowRight className="h-3 w-3 text-neutral-300" />
              <Step icon={Footprints} label="Walk" green />
              <ArrowRight className="h-3 w-3 text-neutral-300" />
              <Step icon={MapPin} label="Arrive" />
            </div>
            <p className="text-xs text-neutral-400">
              Green sections are walking — crime data applies there.
              Black sections are on transit — you're safe inside.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Step icon={Footprints} label={`Walk ${route.walking_distance || safety.walking_distance}`} green />
              <ArrowRight className="h-3 w-3 text-neutral-300" />
              <Step icon={MapPin} label="Arrive" />
            </div>
            <p className="text-xs text-neutral-400">
              Entire route is walking — all crime circles on the map are relevant.
            </p>
          </div>
        )}
      </motion.div>

      <p className="text-center text-[11px] text-neutral-400 pt-1 pb-4">
        {data.meta?.generated_at_et} · SafeRoute v{data.meta?.version}
      </p>
    </motion.div>
  )
}

function Step({ icon: Icon, label, green, dark }) {
  return (
    <div className={cn(
      'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium',
      green ? 'bg-green-50 text-green-700' :
        dark ? 'bg-neutral-900 text-white' :
          'bg-neutral-100 text-neutral-600'
    )}>
      <Icon className="h-3.5 w-3.5" />
      {label}
    </div>
  )
}
