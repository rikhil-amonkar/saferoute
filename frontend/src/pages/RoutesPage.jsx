import { useState, useMemo } from 'react'
import { motion } from 'framer-motion'
import {
  ShieldCheck, Shield, ShieldAlert,
  Footprints, Bus, TrainFront, Train, Car,
  Clock, DollarSign, ArrowRight, MapPin,
  AlertTriangle, Navigation,
} from 'lucide-react'
import { RouteMap } from '@/components/RouteMap'
import { cn } from '@/lib/utils'

const badgeCfg = {
  Green: { bg: 'bg-emerald-50', text: 'text-emerald-700', ring: 'ring-emerald-200', icon: ShieldCheck, label: 'Safe' },
  Yellow: { bg: 'bg-amber-50', text: 'text-amber-700', ring: 'ring-amber-200', icon: Shield, label: 'Moderate' },
  Red: { bg: 'bg-red-50', text: 'text-red-700', ring: 'ring-red-200', icon: ShieldAlert, label: 'Caution' },
}

function transitIcon(segments) {
  const vt = segments?.[0]?.vehicle_type || ''
  if (vt === 'SUBWAY' || vt === 'HEAVY_RAIL') return TrainFront
  if (vt === 'COMMUTER_TRAIN' || vt === 'RAIL') return Train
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

function buildRoutes(data) {
  if (!data?.safety?.available) return []

  const safety = data.safety
  const fares = data.fares
  const sameRoute = safety.same_route ?? true
  const routes = []

  const safest = sameRoute ? safety : (safety.safest_route || safety)
  const safestMode = safest.travel_mode || 'walking'
  const safestIsTransit = safestMode === 'transit'

  routes.push({
    id: 'safest',
    label: sameRoute ? 'Best Route' : 'Safest Route',
    sublabel: safestIsTransit ? (safest.transit_label || 'Transit') : 'Walking',
    mode: safestMode,
    icon: safestIsTransit ? transitIcon(safest.transit_segments) : Footprints,
    score: safest.score ?? safety.score,
    badge: safest.badge ?? safety.badge,
    time: safest.walking_time_estimate || safety.walking_time_estimate,
    distance: safest.walking_distance || safety.walking_distance,
    fare: safestIsTransit ? '$2.50' : 'Free',
    transitSegments: safest.transit_segments || [],
    polylineCoordinates: safest.walking_route?.polyline_coordinates || safety.walking_route?.polyline_coordinates,
    routeSegments: safest.walking_route?.route_segments || safety.walking_route?.route_segments,
    dangerZones: safest.danger_zones || safety.danger_zones || [],
    isTransit: safestIsTransit,
    isRideshare: false,
    incidents: safest.incident_summary?.total_incidents ?? safety.incident_summary?.total_incidents ?? 0,
    zones: safest.danger_zones?.length ?? safety.danger_zones?.length ?? 0,
  })

  if (!sameRoute) {
    const fastMode = safety.travel_mode || 'walking'
    const fastIsTransit = fastMode === 'transit'
    routes.push({
      id: 'fastest',
      label: 'Fastest Route',
      sublabel: fastIsTransit ? (safety.transit_label || 'Transit') : 'Walking',
      mode: fastMode,
      icon: fastIsTransit ? transitIcon(safety.transit_segments) : Footprints,
      score: safety.score,
      badge: safety.badge,
      time: safety.walking_time_estimate,
      distance: safety.walking_distance,
      fare: fastIsTransit ? '$2.50' : 'Free',
      transitSegments: safety.transit_segments || [],
      polylineCoordinates: safety.walking_route?.polyline_coordinates,
      routeSegments: safety.walking_route?.route_segments,
      dangerZones: safety.danger_zones || [],
      isTransit: fastIsTransit,
      isRideshare: false,
      incidents: safety.incident_summary?.total_incidents ?? 0,
      zones: safety.danger_zones?.length ?? 0,
    })
  }

  const rs = fares?.rideshare
  if (rs?.estimates) {
    const driveTime = `~${Math.round(rs.estimated_drive_minutes || 0)} min`
    const driveDist = `${(rs.road_miles || 0).toFixed(1)} mi`
    const surgeNote = rs.surge_multiplier > 1 ? ` (${rs.surge_reason})` : ''

    for (const [key, est] of Object.entries(rs.estimates)) {
      const labels = { uberX: 'UberX', uberXL: 'UberXL', uberBlack: 'Uber Black' }
      routes.push({
        id: key,
        label: labels[key] || key,
        sublabel: `Direct ride${surgeNote}`,
        mode: 'rideshare',
        icon: Car,
        score: 100,
        badge: 'Green',
        time: driveTime,
        distance: driveDist,
        fare: est.fare_display,
        transitSegments: [],
        polylineCoordinates: null,
        routeSegments: null,
        dangerZones: [],
        isTransit: false,
        isRideshare: true,
        incidents: 0,
        zones: 0,
      })
    }
  }

  return routes.map((r, i) => ({ ...r, rank: i + 1 }))
}

export default function RoutesPage({ data }) {
  const routes = useMemo(() => buildRoutes(data), [data])
  const [selectedId, setSelectedId] = useState(null)

  const activeId = selectedId || routes[0]?.id
  const selected = routes.find(r => r.id === activeId) || routes[0]

  if (!data || routes.length === 0) return null

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-4">
        {/* Sidebar */}
        <div className="lg:row-span-2 space-y-2 order-2 lg:order-1">
          <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider px-1 mb-1">
            {routes.length} routes · ranked by safety
          </p>
          {routes.map((route) => (
            <SidebarCard
              key={route.id}
              route={route}
              isActive={route.id === activeId}
              onClick={() => setSelectedId(route.id)}
            />
          ))}
        </div>

        {/* Map */}
        <div className="order-1 lg:order-2">
          <RouteMap
            polylineCoordinates={selected?.polylineCoordinates}
            routeSegments={selected?.routeSegments}
            dangerZones={selected?.dangerZones}
            locations={data.locations}
            isTransit={selected?.isTransit}
            isRideshare={selected?.isRideshare}
            className="h-[350px] lg:h-[420px]"
          />
        </div>

        {/* Description under map */}
        <div className="order-3">
          <RouteDescription route={selected} data={data} />
        </div>
      </div>

      <p className="text-center text-[10px] text-neutral-400 mt-4 pb-4">
        {data.meta?.generated_at_et} · SafeRoute v{data.meta?.version}
      </p>
    </motion.div>
  )
}


function SidebarCard({ route, isActive, onClick }) {
  const cfg = badgeCfg[route.badge] || badgeCfg.Green
  const Icon = route.icon

  return (
    <motion.button
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      className={cn(
        'w-full text-left rounded-xl p-3 transition-all duration-200 border',
        isActive
          ? 'bg-white shadow-md border-green-200/80 ring-1 ring-green-100'
          : 'bg-white/50 border-neutral-200/40 hover:bg-white/80 hover:border-neutral-200/60'
      )}
    >
      <div className="flex items-start gap-2.5">
        <div className="flex items-center justify-center shrink-0">
          <span className={cn(
            'text-xs font-bold w-5 h-5 rounded-full flex items-center justify-center',
            isActive ? 'bg-green-600 text-white' : 'bg-neutral-200 text-neutral-500'
          )}>
            {route.rank}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-1">
            <span className="text-sm font-semibold text-neutral-900 truncate">{route.label}</span>
          </div>

          <div className="flex items-center gap-1.5 mb-1.5">
            <div className={cn('inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold',
              route.isRideshare ? 'bg-neutral-900 text-white' : route.isTransit ? 'bg-blue-50 text-blue-700' : 'bg-neutral-100 text-neutral-600'
            )}>
              <Icon className="h-3 w-3" />
              {route.sublabel}
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-neutral-500">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {route.time}
            </span>
            <span className="flex items-center gap-1">
              <Footprints className="h-3 w-3" />
              {route.distance}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <div className={cn(
            'w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold',
            cfg.bg, cfg.text
          )}>
            {route.score}
          </div>
          <span className="text-[10px] font-bold text-neutral-800">{route.fare}</span>
        </div>
      </div>
    </motion.button>
  )
}


function RouteDescription({ route, data }) {
  if (!route) return null

  const cfg = badgeCfg[route.badge] || badgeCfg.Green
  const BadgeIcon = cfg.icon
  const fares = data.fares
  const septaFare = fares?.septa_fares?.base_fare_usd

  const costRows = []
  const distRows = []

  if (route.isRideshare) {
    const rs = fares?.rideshare
    const est = rs?.estimates?.[route.id]
    costRows.push({ label: route.label, amount: est?.fare_display || route.fare })
    distRows.push({ label: 'Drive', distance: route.distance, time: route.time })
  } else if (route.isTransit && route.transitSegments.length > 0) {
    costRows.push({ label: 'Walk to stop', amount: 'Free' })
    for (const seg of route.transitSegments) {
      costRows.push({
        label: `${seg.line_name || seg.vehicle_name || 'Transit'} fare`,
        amount: septaFare ? `$${septaFare.toFixed(2)}` : '$2.50',
      })
    }
    costRows.push({ label: 'Walk to destination', amount: 'Free' })

    distRows.push({ label: 'Walk to stop', distance: '—', time: '—' })
    for (const seg of route.transitSegments) {
      const depTime = formatETTime(seg.departure_time)
      distRows.push({
        label: `${seg.line_name || seg.vehicle_name || 'Transit'} (${seg.num_stops} stops)`,
        distance: '—',
        time: depTime ? `departs ${depTime}` : '—',
      })
    }
    distRows.push({ label: 'Walk to destination', distance: '—', time: '—' })
  } else {
    costRows.push({ label: 'Walking', amount: 'Free' })
    distRows.push({ label: 'Walk entire route', distance: route.distance, time: route.time })
  }

  const totalFare = route.isRideshare
    ? route.fare
    : route.isTransit
      ? (septaFare ? `$${septaFare.toFixed(2)}` : '$2.50')
      : 'Free'

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.05 }}
      className="glass rounded-2xl px-5 py-4 space-y-4"
    >
      {/* Score + badge row */}
      <div className="flex items-center gap-3">
        <div className={cn('flex items-center justify-center w-10 h-10 rounded-xl text-base font-bold', cfg.bg, cfg.text)}>
          {route.score}
        </div>
        <div className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ring-1', cfg.bg, cfg.text, cfg.ring)}>
          <BadgeIcon className="h-3.5 w-3.5" />
          {cfg.label}
        </div>
        <span className="text-xs text-neutral-400 ml-auto">{route.time} · {route.distance}</span>
      </div>

      {/* Journey flow */}
      <div>
        <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-2">Journey</p>
        <JourneyFlow route={route} />
      </div>

      {/* Cost breakdown */}
      <div>
        <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-2">Cost</p>
        <div className="space-y-1">
          {costRows.map((r, i) => (
            <div key={i} className="flex justify-between text-xs">
              <span className="text-neutral-500">{r.label}</span>
              <span className="font-medium text-neutral-700">{r.amount}</span>
            </div>
          ))}
          <div className="flex justify-between text-xs pt-1 border-t border-neutral-100">
            <span className="font-semibold text-neutral-700">Total</span>
            <span className="font-bold text-neutral-900">{totalFare}</span>
          </div>
        </div>
      </div>

      {/* Distance breakdown */}
      <div>
        <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mb-2">Distance & Time</p>
        <div className="space-y-1">
          {distRows.map((r, i) => (
            <div key={i} className="flex justify-between text-xs">
              <span className="text-neutral-500">{r.label}</span>
              <span className="font-medium text-neutral-700">{r.distance} · {r.time}</span>
            </div>
          ))}
          <div className="flex justify-between text-xs pt-1 border-t border-neutral-100">
            <span className="font-semibold text-neutral-700">Total</span>
            <span className="font-bold text-neutral-900">{route.distance} · {route.time}</span>
          </div>
        </div>
      </div>

      {/* Incident note */}
      {route.incidents > 0 && (
        <div className="flex items-center gap-2 text-xs text-neutral-400 pt-1">
          <AlertTriangle className="h-3.5 w-3.5" />
          {route.incidents} incidents near walking path · {route.zones} danger zones
        </div>
      )}

      {route.isRideshare && (
        <p className="text-xs text-neutral-400">
          No walking exposure — you're in a vehicle the entire trip. Safety score is 100.
        </p>
      )}

      {!route.isRideshare && route.isTransit && (
        <p className="text-xs text-neutral-400">
          Green on map = walking (crime data applies). Black = on transit (safe inside vehicle).
        </p>
      )}

      {!route.isRideshare && !route.isTransit && (
        <p className="text-xs text-neutral-400">
          Entire route is walking — all incident circles on the map are relevant to your path.
        </p>
      )}
    </motion.div>
  )
}


function JourneyFlow({ route }) {
  if (route.isRideshare) {
    return (
      <div className="flex items-center gap-1.5 flex-wrap">
        <Pill icon={Navigation} label="Pickup" />
        <ArrowRight className="h-3 w-3 text-neutral-300" />
        <Pill icon={Car} label={`${route.label} · ${route.time}`} dark />
        <ArrowRight className="h-3 w-3 text-neutral-300" />
        <Pill icon={MapPin} label="Drop off" />
      </div>
    )
  }

  if (route.isTransit && route.transitSegments.length > 0) {
    return (
      <div className="flex items-center gap-1.5 flex-wrap">
        <Pill icon={Footprints} label="Walk" green />
        <ArrowRight className="h-3 w-3 text-neutral-300" />
        {route.transitSegments.map((seg, i) => {
          const Icon = transitIcon([seg])
          const depTime = formatETTime(seg.departure_time)
          return (
            <div key={i} className="contents">
              <Pill
                icon={Icon}
                label={`${seg.line_name || seg.vehicle_name || 'Transit'} · ${seg.num_stops} stops${depTime ? ` · ${depTime}` : ''}`}
                dark
              />
              {i < route.transitSegments.length - 1 && <ArrowRight className="h-3 w-3 text-neutral-300" />}
            </div>
          )
        })}
        <ArrowRight className="h-3 w-3 text-neutral-300" />
        <Pill icon={Footprints} label="Walk" green />
        <ArrowRight className="h-3 w-3 text-neutral-300" />
        <Pill icon={MapPin} label="Arrive" />
      </div>
    )
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <Pill icon={Footprints} label={`Walk ${route.distance}`} green />
      <ArrowRight className="h-3 w-3 text-neutral-300" />
      <Pill icon={MapPin} label="Arrive" />
    </div>
  )
}

function Pill({ icon: Icon, label, green, dark }) {
  return (
    <div className={cn(
      'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium',
      green ? 'bg-green-50 text-green-700' :
        dark ? 'bg-neutral-900 text-white' :
          'bg-neutral-100 text-neutral-600'
    )}>
      <Icon className="h-3 w-3" />
      {label}
    </div>
  )
}
