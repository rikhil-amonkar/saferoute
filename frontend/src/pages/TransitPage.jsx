import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Footprints, Bus, TrainFront, Train, MapPin, Navigation,
  Clock, DollarSign, ShieldCheck, Shield, ShieldAlert,
  ChevronDown, AlertTriangle, Car,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/components/EmptyState'

const badgeCfg = {
  Green: { bg: 'bg-emerald-50', text: 'text-emerald-700', icon: ShieldCheck, label: 'Safe' },
  Yellow: { bg: 'bg-amber-50', text: 'text-amber-700', icon: Shield, label: 'Moderate' },
  Red: { bg: 'bg-red-50', text: 'text-red-700', icon: ShieldAlert, label: 'Caution' },
}

function modeIcon(vehicleType) {
  if (vehicleType === 'SUBWAY' || vehicleType === 'HEAVY_RAIL') return TrainFront
  if (vehicleType === 'COMMUTER_TRAIN' || vehicleType === 'RAIL') return Train
  return Bus
}

function formatETTime(isoStr) {
  if (!isoStr) return null
  try {
    const d = new Date(isoStr)
    if (isNaN(d.getTime())) return null
    return d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true })
  } catch { return null }
}

export default function TransitPage({ transit, safety, fares }) {
  if (!transit?.available && !safety?.available) return <EmptyState tab="transit" />

  const sameRoute = safety?.same_route ?? true
  const route = sameRoute ? safety : (safety?.safest_route || safety || {})
  const mode = route?.travel_mode || 'walking'
  const isTransit = mode === 'transit'
  const segments = route?.transit_segments || []
  const badge = badgeCfg[route?.badge] || badgeCfg.Green
  const BadgeIcon = badge.icon
  const septaFare = fares?.septa_fares?.base_fare_usd
  const incidents = route?.incident_summary?.total_incidents ?? safety?.incident_summary?.total_incidents ?? 0
  const zones = route?.danger_zones?.length ?? safety?.danger_zones?.length ?? 0

  const steps = buildSteps(route, safety, segments, isTransit, septaFare)

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }} className="space-y-4">

      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="glass rounded-2xl px-5 py-4"
      >
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">Journey Details</h2>
          <div className="flex items-center gap-3 text-xs text-neutral-400">
            <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {route?.walking_time_estimate || safety?.walking_time_estimate}</span>
            {isTransit && septaFare && <span className="flex items-center gap-1"><DollarSign className="h-3 w-3" /> ${septaFare.toFixed(2)}</span>}
          </div>
        </div>

        <div className="flex items-center gap-3 mb-4">
          <div className={cn('flex items-center justify-center w-10 h-10 rounded-xl text-base font-bold', badge.bg, badge.text)}>
            {route?.score ?? safety?.score}
          </div>
          <div className={cn('inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold ring-1', badge.bg, badge.text, badge.bg.replace('bg-', 'ring-').replace('/50', '-200'))}>
            <BadgeIcon className="h-3.5 w-3.5" />
            {badge.label}
          </div>
          {incidents > 0 && (
            <span className="text-xs text-neutral-400 flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" /> {incidents} incidents · {zones} zones
            </span>
          )}
        </div>

        {/* Timeline */}
        <div className="relative ml-4">
          <div className="absolute left-0 top-3 bottom-3 w-px bg-neutral-200/80" />
          {steps.map((step, i) => {
            const Icon = step.icon
            const isEndpoint = step.type === 'origin' || step.type === 'destination'
            return (
              <div key={i} className="relative flex items-start gap-3 pb-4 last:pb-0">
                <div className={cn(
                  'relative z-10 flex items-center justify-center rounded-full shrink-0 -ml-2.5',
                  isEndpoint ? 'w-5 h-5 bg-neutral-900 text-white' :
                    step.type === 'transit' ? 'w-5 h-5 bg-neutral-800 text-white' :
                      'w-5 h-5 bg-green-100 text-green-700'
                )}>
                  <Icon className="h-2.5 w-2.5" />
                </div>
                <div className="flex-1 min-w-0 pt-0.5">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      'text-sm font-medium',
                      isEndpoint ? 'text-neutral-900' :
                        step.type === 'transit' ? 'text-neutral-800' : 'text-green-700'
                    )}>
                      {step.label}
                    </span>
                    {step.fare && (
                      <span className="text-[10px] font-medium text-neutral-400 bg-neutral-100/70 px-1.5 py-0.5 rounded">{step.fare}</span>
                    )}
                  </div>
                  {step.detail && <p className="text-xs text-neutral-400 mt-0.5">{step.detail}</p>}
                </div>
              </div>
            )
          })}
        </div>
      </motion.div>

      {/* Nearby SEPTA stops — accordion */}
      {transit?.available && transit.stops?.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.15 }}
          className="glass rounded-2xl p-5"
        >
          <h2 className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-3">
            Nearby SEPTA Stops · {transit.stops.length}
          </h2>
          <div className="space-y-1.5">
            {transit.stops.map((stop, i) => (
              <StopAccordion key={stop.septa_id || i} stop={stop} index={i} />
            ))}
          </div>
        </motion.div>
      )}
    </motion.div>
  )
}

function buildSteps(route, safety, segments, isTransit, septaFare) {
  const steps = []
  steps.push({ type: 'origin', icon: Navigation, label: 'Start' })

  if (isTransit && segments.length > 0) {
    steps.push({
      type: 'walk',
      icon: Footprints,
      label: 'Walk to stop',
      detail: segments[0]?.departure_stop ? `→ ${segments[0].departure_stop}` : null,
    })

    for (const seg of segments) {
      const Icon = modeIcon(seg.vehicle_type)
      const depTime = formatETTime(seg.departure_time)
      steps.push({
        type: 'transit',
        icon: Icon,
        label: `${seg.vehicle_name || ''} ${seg.line_name || ''}`.trim() || 'Transit',
        detail: `${seg.departure_stop || '?'} → ${seg.arrival_stop || '?'} · ${seg.num_stops} stops${depTime ? ` · departs ${depTime}` : ''}`,
        fare: septaFare ? `$${septaFare.toFixed(2)}` : null,
      })
    }

    steps.push({
      type: 'walk',
      icon: Footprints,
      label: 'Walk to destination',
      detail: segments[segments.length - 1]?.arrival_stop ? `from ${segments[segments.length - 1].arrival_stop}` : null,
    })
  } else {
    steps.push({
      type: 'walk',
      icon: Footprints,
      label: `Walk ${route?.walking_distance || safety?.walking_distance || ''}`.trim(),
      detail: route?.walking_time_estimate || safety?.walking_time_estimate || null,
      fare: 'Free',
    })
  }

  steps.push({ type: 'destination', icon: MapPin, label: 'Destination' })
  return steps
}

function StopAccordion({ stop, index }) {
  const [open, setOpen] = useState(false)
  const walk = stop.access?.walk || {}
  const drive = stop.access?.drive || {}
  const ride = stop.ride_to_destination

  const typeIcons = { 'Regional Rail': Train, 'Subway': TrainFront, 'Bus': Bus, 'Trolley': TrainFront }
  const typeBg = { 'Regional Rail': 'bg-purple-50 text-purple-600', 'Subway': 'bg-blue-50 text-blue-600', 'Bus': 'bg-sky-50 text-sky-600', 'Trolley': 'bg-teal-50 text-teal-600' }

  const Icon = typeIcons[stop.type] || Bus
  const iconCls = typeBg[stop.type] || 'bg-neutral-50 text-neutral-600'

  return (
    <div className="rounded-xl border border-neutral-200/50 bg-white/40 overflow-hidden">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-neutral-50/40 transition-colors">
        <div className={cn('flex items-center justify-center w-7 h-7 rounded-lg shrink-0', iconCls)}>
          <Icon className="h-3.5 w-3.5" />
        </div>
        <div className="flex-1 min-w-0">
          <span className="text-sm font-medium text-neutral-800 truncate block">{stop.name}</span>
          <span className="text-[11px] text-neutral-400">
            {stop.type}
            {walk.available && ` · ${walk.duration_display} walk`}
          </span>
        </div>
        <ChevronDown className={cn('h-4 w-4 text-neutral-400 transition-transform shrink-0', open && 'rotate-180')} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
            <div className="px-3 pb-3 pt-1 space-y-2 border-t border-neutral-100/50">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <Stat icon={Footprints} label="Walk" value={walk.available ? `${walk.distance_display} · ${walk.duration_display}` : 'N/A'} />
                <Stat icon={Car} label="Drive" value={drive.available ? `${drive.distance_display} · ${drive.duration_display}` : 'N/A'} />
                {ride && (
                  <>
                    <Stat icon={Clock} label="Ride time" value={ride.duration_display} />
                    <Stat icon={MapPin} label="Ride dist" value={ride.distance_display} />
                  </>
                )}
              </div>
              {stop.next_vehicle_eta && (
                <p className="text-xs text-blue-600 bg-blue-50/50 px-2.5 py-1.5 rounded-lg">{stop.next_vehicle_eta}</p>
              )}
              {stop.next_trains?.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-neutral-500">Upcoming</p>
                  {stop.next_trains.slice(0, 3).map((t, j) => (
                    <div key={j} className="flex justify-between text-xs text-neutral-600">
                      <span className="font-medium">{t.line} #{t.train_id}</span>
                      <span>{t.departure_time} → {t.arrival_time}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-1.5">
      <Icon className="h-3 w-3 text-neutral-400 mt-0.5 shrink-0" />
      <div>
        <p className="text-[10px] text-neutral-400">{label}</p>
        <p className="text-xs font-medium text-neutral-700">{value || '—'}</p>
      </div>
    </div>
  )
}
