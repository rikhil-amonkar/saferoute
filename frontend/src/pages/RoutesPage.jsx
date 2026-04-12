import { useMemo } from 'react'
import { motion } from 'framer-motion'
import {
  Footprints, Bus, TrainFront, Train, Car,
  Clock, DollarSign, ArrowRight, MapPin,
  AlertTriangle, Navigation, Sun, Moon,
} from 'lucide-react'
import { RouteMap } from '@/components/RouteMap'
import { cn } from '@/lib/utils'
import { rideshareTimeAdjustment } from '@/lib/timeOfDay'
import {
  TIER_BADGE_CONFIG,
  TIER_FALLBACK_KEY,
  resolveSafetyBadgeKey,
  scoreColor,
  badgeKeyFromScore,
} from '@/lib/safetyTier'

function distanceIcon(route) {
  if (route.isRideshare) return Car
  if (route.isTransit) return transitIcon(route.transitSegments)
  return Footprints
}

function transitIcon(segments) {
  const vt = segments?.[0]?.vehicle_type || ''
  if (vt === 'SUBWAY' || vt === 'HEAVY_RAIL') return TrainFront
  if (vt === 'COMMUTER_TRAIN' || vt === 'RAIL') return Train
  return Bus
}

function transitTypeLabel(seg) {
  const vt = seg?.vehicle_type || ''
  if (vt === 'BUS') return 'Bus'
  if (vt === 'SUBWAY' || vt === 'HEAVY_RAIL') return 'Subway'
  if (vt === 'COMMUTER_TRAIN' || vt === 'RAIL') return 'Train'
  if (vt === 'TRAM') return 'Trolley'
  return 'Transit'
}

function formatETTime(isoStr) {
  if (!isoStr) return null
  try {
    const d = new Date(isoStr)
    if (isNaN(d.getTime())) return null
    return d.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true })
  } catch { return null }
}

function formatDuration(seconds) {
  if (!seconds) return null
  const m = Math.round(seconds / 60)
  return `${m} min`
}

function formatDistance(meters) {
  if (!meters) return null
  const mi = (meters * 0.000621371).toFixed(1)
  return `${mi} mi`
}

function fmtMeters(m) {
  if (!m || m <= 0) return null
  if (m < 160) {
    const ft = Math.round(m * 3.28084)
    const rounded = Math.max(5, Math.round(ft / 5) * 5)
    return `${rounded} ft`
  }
  return `${(m * 0.000621371).toFixed(2)} mi`
}

function fmtSec(s) {
  if (!s || s <= 0) return null
  const m = Math.round(s / 60)
  return m < 1 ? '< 1 min' : `${m} min`
}

/** Walking distance and optional duration; only includes known parts (no "—" placeholders). */
function walkDistanceTimeLine(meters, seconds) {
  const d = meters && meters > 0 ? fmtMeters(meters) : null
  const t = fmtSec(seconds)
  if (d && t) return `${d} · ${t}`
  if (d) return d
  if (t) return t
  return null
}

function joinDetail(parts) {
  return parts.filter(Boolean).join(' · ')
}

/** Short mode chain for sidebar (SEPTA bus / rail / subway / trolley). */
function transitModeSummary(segments) {
  if (!segments?.length) return null
  const labels = segments.map((s) => {
    const vt = s?.vehicle_type || ''
    if (vt === 'BUS') return 'Bus'
    if (vt === 'SUBWAY' || vt === 'HEAVY_RAIL') return 'Subway'
    if (vt === 'COMMUTER_TRAIN' || vt === 'RAIL') return 'Train'
    if (vt === 'TRAM') return 'Trolley'
    return 'Transit'
  })
  return [...new Set(labels)].join(' → ')
}

const TRANSIT_SIDEBAR_MAX = 5
const UBER_SIDEBAR_MAX = 3
const UBER_TIER_ORDER = { uberBlack: 0, uberXL: 1, uberX: 2 }

function getWalkingSegments(routeSegs) {
  if (!routeSegs || routeSegs.length === 0) return []
  return routeSegs.filter(s => s.mode === 'walking')
}

function mapSidebarAlternativeToRoute(alt, segmentRank, septaFare) {
  const isTransit = alt.travel_mode === 'transit'
  const Icon = isTransit ? transitIcon(alt.transit_segments) : Footprints
  const modeSummary = transitModeSummary(alt.transit_segments)
  const label = isTransit ? (alt.transit_label || 'SEPTA transit') : 'Walking'
  const sublabel = isTransit
    ? (modeSummary || alt.transit_label || 'Transit')
    : 'On foot'
  const wr = alt.walking_route || {}

  return {
    id: alt.id,
    segment: 'transit',
    segmentRank,
    label,
    sublabel,
    mode: isTransit ? 'transit' : 'walking',
    icon: Icon,
    score: alt.score ?? 0,
    badge: alt.badge ?? badgeKeyFromScore(alt.score ?? 0),
    time: alt.walking_time_estimate,
    distance: alt.walking_distance,
    fare: isTransit ? (septaFare ? `$${septaFare.toFixed(2)}` : '$2.50') : 'Free',
    transitSegments: alt.transit_segments || [],
    polylineCoordinates: wr.polyline_coordinates,
    routeSegments: wr.route_segments,
    dangerZones: alt.danger_zones || [],
    isTransit,
    isRideshare: false,
    ridesharePolyline: null,
    incidents: alt.incident_summary?.total_incidents ?? 0,
    zones: alt.danger_zones?.length ?? 0,
    timeOfDay: alt.time_of_day,
    baseSafetyScore: alt.base_safety_score,
    incidentSummary: alt.incident_summary,
  }
}

/** When the crime API does not return sidebar_alternatives (older server). */
function legacyTransitWalkingRoutes(safety, septaFare) {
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
    fare: safestIsTransit ? (septaFare ? `$${septaFare.toFixed(2)}` : '$2.50') : 'Free',
    transitSegments: safest.transit_segments || [],
    polylineCoordinates: safest.walking_route?.polyline_coordinates || safety.walking_route?.polyline_coordinates,
    routeSegments: safest.walking_route?.route_segments || safety.walking_route?.route_segments,
    dangerZones: safest.danger_zones || safety.danger_zones || [],
    isTransit: safestIsTransit,
    isRideshare: false,
    ridesharePolyline: null,
    incidents: safest.incident_summary?.total_incidents ?? safety.incident_summary?.total_incidents ?? 0,
    zones: safest.danger_zones?.length ?? safety.danger_zones?.length ?? 0,
    timeOfDay: safest.time_of_day ?? safety.time_of_day,
    baseSafetyScore: safest.base_safety_score ?? safety.base_safety_score,
    incidentSummary: safest.incident_summary ?? safety.incident_summary,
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
      fare: fastIsTransit ? (septaFare ? `$${septaFare.toFixed(2)}` : '$2.50') : 'Free',
      transitSegments: safety.transit_segments || [],
      polylineCoordinates: safety.walking_route?.polyline_coordinates,
      routeSegments: safety.walking_route?.route_segments,
      dangerZones: safety.danger_zones || [],
      isTransit: fastIsTransit,
      isRideshare: false,
      ridesharePolyline: null,
      incidents: safety.incident_summary?.total_incidents ?? 0,
      zones: safety.danger_zones?.length ?? 0,
      timeOfDay: safety.time_of_day,
      baseSafetyScore: safety.base_safety_score,
      incidentSummary: safety.incident_summary,
    })
  }

  routes.sort((a, b) => b.score - a.score)
  return routes.slice(0, TRANSIT_SIDEBAR_MAX).map((r, i) => ({
    ...r,
    id: `tw-${i}`,
    segment: 'transit',
    segmentRank: i + 1,
  }))
}

function buildTransitWalkingSidebar(safety, septaFare) {
  const alts = safety.sidebar_alternatives
  if (alts?.length) {
    return alts
      .slice(0, TRANSIT_SIDEBAR_MAX)
      .map((alt, i) => mapSidebarAlternativeToRoute(alt, i + 1, septaFare))
  }
  return legacyTransitWalkingRoutes(safety, septaFare)
}

function buildUberSidebar(fares) {
  const rs = fares?.rideshare
  if (!rs?.estimates) return []

  const drivePoly = rs.drive_polyline || []
  const driveDistM = rs.drive_distance_m
  const driveDurS = rs.drive_duration_s
  const driveTime = driveDurS ? formatDuration(driveDurS) : `~${Math.round(rs.estimated_drive_minutes || 0)} min`
  const driveDist = driveDistM ? formatDistance(driveDistM) : `${(rs.road_miles || 0).toFixed(1)} mi`
  const surgeNote = rs.surge_multiplier > 1 ? ` (${rs.surge_reason})` : ''

  const safety = rs.safety
  const hasCrimeScore =
    safety?.score != null && Number.isFinite(Number(safety.score))
  const rtFallback = rideshareTimeAdjustment()

  const items = Object.entries(rs.estimates).map(([key, est]) => {
    const labels = { uberX: 'UberX', uberXL: 'UberXL', uberBlack: 'Uber Black' }
    const uberScore = hasCrimeScore
      ? Math.max(0, Math.min(100, Math.round(Number(safety.score))))
      : Math.max(0, Math.min(100, 75 + rtFallback.adjustment))
    const tod = hasCrimeScore && safety.time_of_day
      ? {
          period: safety.time_of_day.period,
          label: safety.time_of_day.label,
          adjustment: safety.time_of_day.adjustment,
          applies_to: safety.time_of_day.applies_to || 'rideshare',
        }
      : {
          period: rtFallback.period,
          label: rtFallback.label,
          adjustment: rtFallback.adjustment,
          applies_to: 'rideshare',
        }
    const dz = safety?.danger_zones
    const incN = safety?.incident_summary?.total_incidents
    const zonesN = Array.isArray(dz) ? dz.length : 0
    return {
      id: key,
      segment: 'uber',
      label: labels[key] || key,
      sublabel: `Direct ride${surgeNote}`,
      mode: 'rideshare',
      icon: Car,
      score: uberScore,
      badge: hasCrimeScore
        ? (safety.badge ?? badgeKeyFromScore(uberScore))
        : badgeKeyFromScore(uberScore),
      time: driveTime,
      distance: driveDist,
      fare: est.fare_display,
      transitSegments: [],
      polylineCoordinates: null,
      routeSegments: null,
      dangerZones: dz || [],
      isTransit: false,
      isRideshare: true,
      ridesharePolyline: drivePoly.length > 0 ? drivePoly : null,
      incidents: typeof incN === 'number' ? incN : 0,
      zones: zonesN,
      timeOfDay: tod,
      baseSafetyScore: hasCrimeScore ? (safety.base_safety_score ?? uberScore) : 75,
      incidentSummary: safety?.incident_summary ?? null,
    }
  })

  items.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    return (UBER_TIER_ORDER[a.id] ?? 9) - (UBER_TIER_ORDER[b.id] ?? 9)
  })

  return items.slice(0, UBER_SIDEBAR_MAX).map((r, i) => ({
    ...r,
    segmentRank: i + 1,
  }))
}

export function buildRoutes(data) {
  if (!data?.safety?.available) return []

  const safety = data.safety
  const fares = data.fares
  const septaFare = fares?.septa_fares?.base_fare_usd

  const transitWalking = buildTransitWalkingSidebar(safety, septaFare)
  const uber = buildUberSidebar(fares)

  const combined = [...transitWalking, ...uber]
  return combined.map((r, i) => ({ ...r, rank: i + 1 }))
}

export default function RoutesPage({ data, selectedRouteId, onSelectRoute }) {
  const routes = useMemo(() => buildRoutes(data), [data])
  const activeId = selectedRouteId ?? routes[0]?.id
  const selected = routes.find(r => r.id === activeId) || routes[0]
  const uberRoutes = routes.filter(r => r.segment === 'uber')
  const transitRoutes = routes.filter(r => r.segment !== 'uber')

  if (!data || routes.length === 0) return null

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4">
        {/* Sidebar */}
        <div className="lg:row-span-2 space-y-4 order-2 lg:order-1">
          <div className="space-y-2.5">
            <p className="text-sm font-extrabold text-neutral-600 uppercase tracking-wider px-1">
              Alternate transit · {transitRoutes.length} options
            </p>
            <p className="text-xs text-neutral-500 px-1 -mt-1 mb-1">
              Walking, bus, trolley, subway &amp; rail (GTFS + SEPTA feeds) · safest first
            </p>
            {transitRoutes.map((route) => (
              <SidebarCard
                key={route.id}
                route={route}
                isActive={route.id === activeId}
                onClick={() => onSelectRoute(route.id)}
              />
            ))}
          </div>

          {uberRoutes.length > 0 && (
            <div className="rounded-2xl border border-neutral-200/70 bg-neutral-50/60 p-3 space-y-2.5">
              <div className="px-0.5">
                <p className="text-sm font-extrabold text-neutral-800 uppercase tracking-wider">
                  Uber
                </p>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {uberRoutes.length} options · ranked by safety
                </p>
              </div>
              {uberRoutes.map((route) => (
                <SidebarCard
                  key={route.id}
                  route={route}
                  isActive={route.id === activeId}
                  onClick={() => onSelectRoute(route.id)}
                />
              ))}
            </div>
          )}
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
            ridesharePolyline={selected?.ridesharePolyline}
            className="h-[350px] lg:h-[440px]"
          />
        </div>

        {/* Description under map */}
        <div className="order-3">
          <RouteDescription route={selected} data={data} />
        </div>
      </div>

      <p className="text-center text-xs text-neutral-400 mt-4 pb-4">
        {data.meta?.generated_at_et} · SafeRoute v{data.meta?.version}
      </p>
    </motion.div>
  )
}


function SidebarCard({ route, isActive, onClick }) {
  const Icon = route.icon

  return (
    <motion.button
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      className={cn(
        'w-full text-left rounded-xl p-3.5 transition-all duration-200 border',
        isActive
          ? 'bg-white shadow-md border-green-200/80 ring-1 ring-green-100'
          : 'bg-white/50 border-neutral-200/40 hover:bg-white/80 hover:border-neutral-200/60'
      )}
    >
      <div className="flex items-start gap-3">
        <span className={cn(
          'text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5',
          isActive ? 'bg-green-600 text-white' : 'bg-neutral-200 text-neutral-500'
        )}>
          {route.segmentRank ?? route.rank}
        </span>

        <div className="flex-1 min-w-0">
          <span className="text-sm font-bold text-neutral-900 block mb-1">{route.label}</span>

          <div className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold mb-2',
            route.isRideshare ? 'bg-neutral-900 text-white' : route.isTransit ? 'bg-blue-50 text-blue-700' : 'bg-neutral-100 text-neutral-600'
          )}>
            <Icon className="h-3.5 w-3.5" />
            {route.sublabel}
          </div>

          <div className="flex items-center gap-3 text-xs text-neutral-500">
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {route.time}
            </span>
            <span className="flex items-center gap-1">
              {(() => { const DI = distanceIcon(route); return <DI className="h-3.5 w-3.5" /> })()}
              {route.distance}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-sm font-bold', scoreColor(route.score).bg, scoreColor(route.score).text)}>
            {route.score}
          </div>
          <span className={cn(
            'text-xs font-bold',
            route.fare === 'Free' ? 'text-green-600' : 'text-neutral-800'
          )}>{route.fare}</span>
        </div>
      </div>
    </motion.button>
  )
}


function TimeOfDayHint({ tod }) {
  if (!tod) return null
  const isDay = tod.period === 'day'
  const Icon = isDay ? Sun : Moon
  const adj = tod.adjustment
  const applies = tod.applies_to

  let sub = null
  if (applies === 'walking' && adj !== 0) {
    sub = 'Night and evening lower the score a bit more for walking than for transit.'
  } else if (applies === 'transit' && adj !== 0) {
    sub = 'Rail, subway, and trolley are adjusted lightly; buses a bit more (stops and waits).'
  } else if (applies === 'rideshare' && adj !== 0) {
    sub = 'Small evening or late-night tweak — you are not on the street for this trip.'
  }

  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-neutral-200/60 bg-neutral-50/50 px-3 py-2.5">
      <Icon className={cn('h-4 w-4 shrink-0 mt-0.5', isDay ? 'text-amber-500' : 'text-indigo-500')} aria-hidden />
      <div className="min-w-0 text-sm leading-snug">
        <span className="font-semibold text-neutral-900">Time of day</span>
        <span className="text-neutral-600"> · {tod.label}</span>
        {adj !== 0 ? (
          <span className="text-neutral-800">
            {' · '}
            <span className="font-medium">{adj} pts</span>
            {' vs. daytime baseline'}
          </span>
        ) : (
          <span className="text-neutral-600"> · no extra penalty</span>
        )}
        {sub && <p className="text-xs text-neutral-500 mt-1.5">{sub}</p>}
      </div>
    </div>
  )
}

function RouteDescription({ route, data }) {
  if (!route) return null

  const tierKey = resolveSafetyBadgeKey(route.badge, route.score)
  const cfg = TIER_BADGE_CONFIG[tierKey] || TIER_BADGE_CONFIG[TIER_FALLBACK_KEY]
  const BadgeIcon = cfg.icon
  const fares = data.fares
  const septaFare = fares?.septa_fares?.base_fare_usd

  const walkSegs = getWalkingSegments(route.routeSegments)
  const firstWalk = walkSegs[0]
  const lastWalk = walkSegs[walkSegs.length - 1]

  const costRows = []
  const distRows = []

  if (route.isRideshare) {
    const rs = fares?.rideshare
    const est = rs?.estimates?.[route.id]
    costRows.push({ label: route.label, amount: est?.fare_display || route.fare, free: false })
    distRows.push({
      label: 'Drive',
      detail: joinDetail([route.distance, route.time]),
    })
  } else if (route.isTransit && route.transitSegments.length > 0) {
    const walkToLine = walkDistanceTimeLine(firstWalk?.distance_meters, firstWalk?.duration_seconds)
    costRows.push({
      label: walkToLine ? `Walk to stop · ${walkToLine}` : 'Walk to stop',
      amount: 'Free',
      free: true,
    })

    for (const seg of route.transitSegments) {
      const typeLabel = transitTypeLabel(seg)
      const name = seg.line_name || seg.vehicle_name || 'Transit'
      costRows.push({
        label: `${typeLabel} #${name} fare`,
        amount: septaFare ? `$${septaFare.toFixed(2)}` : '$2.50',
        free: false,
      })
    }

    if (lastWalk && walkSegs.length > 1) {
      const walkFromLine = walkDistanceTimeLine(lastWalk.distance_meters, lastWalk.duration_seconds)
      costRows.push({
        label: walkFromLine ? `Walk to destination · ${walkFromLine}` : 'Walk to destination',
        amount: 'Free',
        free: true,
      })
    }

    distRows.push({
      label: 'Walk to stop',
      detail: walkToLine || 'Walking',
    })

    for (const seg of route.transitSegments) {
      const typeLabel = transitTypeLabel(seg)
      const name = seg.line_name || seg.vehicle_name || 'Transit'
      const depTime = formatETTime(seg.departure_time)
      const stops = seg.num_stops != null && seg.num_stops > 0 ? `${seg.num_stops} stops` : null
      const dep = depTime ? `Departs ${depTime} ET` : null
      distRows.push({
        label: `${typeLabel} #${name}`,
        detail: joinDetail([stops, dep]) || 'On board',
      })
    }

    if (lastWalk && walkSegs.length > 1) {
      const walkFromLine = walkDistanceTimeLine(lastWalk.distance_meters, lastWalk.duration_seconds)
      distRows.push({
        label: 'Walk to destination',
        detail: walkFromLine || 'Short walk',
      })
    }
  } else {
    costRows.push({ label: 'Walking', amount: 'Free', free: true })
    distRows.push({
      label: 'Walk entire route',
      detail: joinDetail([route.distance, route.time]),
    })
  }

  const totalFare = route.isRideshare
    ? route.fare
    : route.isTransit
      ? (septaFare ? `$${septaFare.toFixed(2)}` : '$2.50')
      : 'Free'
  const totalIsFree = totalFare === 'Free'

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.05 }}
      className="glass rounded-2xl px-6 py-5 space-y-5"
    >
      {/* Score + badge row */}
      <div className="flex items-center gap-4">
        <div className={cn('flex items-center justify-center w-12 h-12 rounded-xl text-lg font-bold', scoreColor(route.score).bg, scoreColor(route.score).text)}>
          {route.score}
        </div>
        <div className={cn('inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ring-1', cfg.bg, cfg.text, cfg.ring)}>
          <BadgeIcon className="h-4 w-4" />
          {cfg.label}
        </div>
        <span className="text-sm text-neutral-400 ml-auto">{route.time} · {route.distance}</span>
      </div>

      <TimeOfDayHint tod={route.timeOfDay} />

      {/* Journey flow */}
      <div>
        <h3 className="text-base font-extrabold text-neutral-900 mb-3 border-b border-neutral-200/50 pb-2">Journey</h3>
        <JourneyFlow route={route} walkSegs={walkSegs} />
      </div>

      {/* Cost breakdown */}
      <div>
        <h3 className="text-base font-extrabold text-neutral-900 mb-3 border-b border-neutral-200/50 pb-2">Cost</h3>
        <div className="space-y-2.5">
          {costRows.map((r, i) => (
            <div key={i} className="flex justify-between gap-4 text-sm items-baseline">
              <span className="text-neutral-600 text-left">{r.label}</span>
              <span className={cn('font-medium shrink-0 text-right', r.free ? 'text-green-600 font-semibold' : 'text-neutral-800')}>
                {r.amount}
              </span>
            </div>
          ))}
          <div className="flex justify-between gap-4 text-sm pt-2 border-t border-neutral-200/60 items-baseline">
            <span className="font-bold text-neutral-800">Total</span>
            <span className={cn('font-bold shrink-0 text-right', totalIsFree ? 'text-green-600' : 'text-neutral-900')}>
              {totalFare}
            </span>
          </div>
        </div>
      </div>

      {/* Distance breakdown */}
      <div>
        <h3 className="text-base font-extrabold text-neutral-900 mb-3 border-b border-neutral-200/50 pb-2">Distance & Time</h3>
        <div className="space-y-2">
          {distRows.map((r, i) => (
            <div key={i} className="flex justify-between gap-4 text-sm items-baseline">
              <span className="text-neutral-600 shrink-0">{r.label}</span>
              <span className="font-medium text-neutral-800 text-right">{r.detail}</span>
            </div>
          ))}
          <div className="flex justify-between gap-4 text-sm pt-2 border-t border-neutral-200/60 items-baseline">
            <span className="font-bold text-neutral-800">Total</span>
            <span className="font-bold text-neutral-900 text-right">{joinDetail([route.distance, route.time])}</span>
          </div>
        </div>
      </div>

      {/* Notes */}
      {route.incidents > 0 && (
        <div className="flex items-center gap-2 text-sm text-neutral-500 pt-1">
          <AlertTriangle className="h-4 w-4" />
          {route.incidents} incidents near walking path · {route.zones} danger zones
        </div>
      )}

      {route.isRideshare && (
        <p className="text-sm text-neutral-400">
          No walking exposure — you are in a vehicle the whole trip. Safety uses crime within a small radius (~30m) of pickup and drop-off only, not along the driving route, plus a small late-night adjustment. Displayed scores are floored so unsafe curb areas cannot push the index as low as an on-foot corridor would.
        </p>
      )}

      {!route.isRideshare && route.isTransit && (
        <p className="text-sm text-neutral-400">
          Green on map = walking (crime data applies). Black = on transit (safe inside vehicle).
        </p>
      )}

      {!route.isRideshare && !route.isTransit && (
        <p className="text-sm text-neutral-400">
          Entire route is walking — all incident circles on the map are relevant to your path.
        </p>
      )}
    </motion.div>
  )
}


function JourneyFlow({ route, walkSegs }) {
  if (route.isRideshare) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        <Pill icon={Navigation} label="Pickup" />
        <ArrowRight className="h-4 w-4 text-neutral-300" />
        <Pill icon={Car} label={`${route.label} · ${route.time}`} dark />
        <ArrowRight className="h-4 w-4 text-neutral-300" />
        <Pill icon={MapPin} label="Drop off" />
      </div>
    )
  }

  if (route.isTransit && route.transitSegments.length > 0) {
    const firstWalk = walkSegs?.[0]
    const lastWalk = walkSegs?.length > 1 ? walkSegs[walkSegs.length - 1] : null
    const walkToTime = fmtSec(firstWalk?.duration_seconds)
    const walkFromTime = fmtSec(lastWalk?.duration_seconds)

    return (
      <div className="flex items-center gap-2 flex-wrap">
        <Pill icon={Footprints} label={walkToTime ? `Walk ${walkToTime}` : 'Walk'} green />
        <ArrowRight className="h-4 w-4 text-neutral-300" />
        {route.transitSegments.map((seg, i) => {
          const Icon = transitIcon([seg])
          const typeLabel = transitTypeLabel(seg)
          const name = seg.line_name || seg.vehicle_name || ''
          const depTime = formatETTime(seg.departure_time)
          const pillLabel = `${typeLabel} #${name} · ${seg.num_stops} stops${depTime ? ` · ${depTime}` : ''}`
          return (
            <div key={i} className="contents">
              <Pill icon={Icon} label={pillLabel} dark />
              {i < route.transitSegments.length - 1 && <ArrowRight className="h-4 w-4 text-neutral-300" />}
            </div>
          )
        })}
        <ArrowRight className="h-4 w-4 text-neutral-300" />
        <Pill icon={Footprints} label={walkFromTime ? `Walk ${walkFromTime}` : 'Walk'} green />
        <ArrowRight className="h-4 w-4 text-neutral-300" />
        <Pill icon={MapPin} label="Arrive" />
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Pill icon={Footprints} label={`Walk ${route.distance}`} green />
      <ArrowRight className="h-4 w-4 text-neutral-300" />
      <Pill icon={MapPin} label="Arrive" />
    </div>
  )
}

function Pill({ icon: Icon, label, green, dark }) {
  return (
    <div className={cn(
      'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold',
      green ? 'bg-green-700 text-white' :
        dark ? 'bg-neutral-900 text-white' :
          'bg-neutral-100 text-neutral-600'
    )}>
      <Icon className="h-4 w-4" />
      {label}
    </div>
  )
}
