import { motion } from 'framer-motion'
import { Clock, ShieldCheck, TrendingDown, MapPin, Bus, TrainFront, Footprints, AlertTriangle, ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export function RouteDetails({ safety, meta }) {
  if (!safety?.available) return null

  const sameRoute = safety.same_route ?? true
  const safest = safety.safest_route || safety
  const fastest = safety

  const currentTimeET = meta?.generated_at_et || new Date().toLocaleString('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
  })

  const safestIsTransit = (safest.travel_mode || 'walking') === 'transit'
  const segments = safest.transit_segments || []

  const safestTimeMins = parseInt(safest.walking_time_estimate || safest.time_estimate) || 0
  const fastestTimeMins = parseInt(fastest.walking_time_estimate) || 0
  const timeDiff = fastestTimeMins > 0 ? safestTimeMins - fastestTimeMins : 0
  const scoreDiff = (fastest.score || 0) - (safest.score || 0)

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.15 }}
      className="glass rounded-2xl p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Route Breakdown</h3>
        <span className="text-xs text-neutral-400 flex items-center gap-1.5">
          <Clock className="h-3 w-3" />
          {currentTimeET}
        </span>
      </div>

      {/* Journey flow */}
      {safestIsTransit && segments.length > 0 ? (
        <div className="flex items-center gap-2 flex-wrap">
          <JourneyStep icon={Footprints} label="Walk to stop" subtle />
          <ArrowRight className="h-3 w-3 text-neutral-300 shrink-0" />
          {segments.map((seg, i) => {
            const Icon = (seg.vehicle_type === 'SUBWAY' || seg.vehicle_type === 'HEAVY_RAIL') ? TrainFront : Bus
            return (
              <div key={i} className="contents">
                <JourneyStep
                  icon={Icon}
                  label={`${seg.line_name || seg.vehicle_name}`}
                  sub={`${seg.departure_stop} → ${seg.arrival_stop}`}
                  accent
                />
                {i < segments.length - 1 && <ArrowRight className="h-3 w-3 text-neutral-300 shrink-0" />}
              </div>
            )
          })}
          <ArrowRight className="h-3 w-3 text-neutral-300 shrink-0" />
          <JourneyStep icon={Footprints} label="Walk to destination" subtle />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <JourneyStep icon={Footprints} label={`Walk ${safest.walking_distance || safety.walking_distance}`} />
          <ArrowRight className="h-3 w-3 text-neutral-300" />
          <JourneyStep icon={MapPin} label="Destination" />
        </div>
      )}

      {/* Savings comparison */}
      {!sameRoute && (scoreDiff > 0 || timeDiff !== 0) && (
        <div className="flex flex-wrap gap-3 pt-2 border-t border-neutral-100/80">
          {scoreDiff > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-green-50/70 rounded-lg">
              <ShieldCheck className="h-4 w-4 text-green-600" />
              <span className="text-xs font-semibold text-green-700">
                {scoreDiff} pts safer than fastest
              </span>
            </div>
          )}
          {timeDiff > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-50/70 rounded-lg">
              <Clock className="h-4 w-4 text-amber-600" />
              <span className="text-xs font-semibold text-amber-700">
                +{timeDiff} min longer
              </span>
            </div>
          )}
          {timeDiff < 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-green-50/70 rounded-lg">
              <TrendingDown className="h-4 w-4 text-green-600" />
              <span className="text-xs font-semibold text-green-700">
                {Math.abs(timeDiff)} min faster AND safer
              </span>
            </div>
          )}
        </div>
      )}

      {/* Incident summary */}
      {(safest.incident_summary?.total_incidents ?? safety.incident_summary?.total_incidents) > 0 && (
        <div className="flex items-center gap-2 text-xs text-neutral-500 pt-1">
          <AlertTriangle className="h-3.5 w-3.5 text-neutral-400" />
          <span>
            {safest.incident_summary?.total_incidents ?? safety.incident_summary?.total_incidents} incidents
            near {sameRoute ? 'route' : 'safest route'} &middot;{' '}
            {safety.danger_zones?.length || safest.danger_zones?.length || 0} danger zones
          </span>
        </div>
      )}
    </motion.div>
  )
}

function JourneyStep({ icon: Icon, label, sub, accent, subtle }) {
  return (
    <div className={cn(
      'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs',
      accent ? 'bg-blue-50 text-blue-700 font-semibold' :
        subtle ? 'bg-neutral-100/70 text-neutral-500' :
          'bg-neutral-100/70 text-neutral-700 font-medium'
    )}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
      {sub && <span className="text-blue-400 font-normal hidden sm:inline">({sub})</span>}
    </div>
  )
}
