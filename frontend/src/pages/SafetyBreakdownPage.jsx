import { useMemo } from 'react'
import { motion } from 'framer-motion'
import {
  Shield,
  Route as RouteIcon,
  Clock,
  TrainFront,
  Scale,
  Database,
  Radar,
  Info,
  MapPin,
  Navigation,
} from 'lucide-react'
import { buildRoutes } from '@/pages/RoutesPage'
import { getTierLabel, resolveSafetyBadgeKey } from '@/lib/safetyTier'

const BUFFER_RADIUS_M = 50
const HISTORY_WINDOW_DAYS = 90

const SLICE_COLORS = [
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#8b5cf6',
  '#0ea5e9',
  '#f97316',
  '#14b8a6',
  '#d946ef',
  '#65a30d',
  '#ec4899',
]

function polar(cx, cy, r, angleRad) {
  return [cx + r * Math.cos(angleRad), cy + r * Math.sin(angleRad)]
}

function wedgePath(cx, cy, r, a0, a1) {
  const [x0, y0] = polar(cx, cy, r, a0)
  const [x1, y1] = polar(cx, cy, r, a1)
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`
}

function SafetyScoreDonut({ score, empty, subtitle }) {
  const pct = Math.max(0, Math.min(100, Number(score) || 0)) / 100
  const size = 200
  const cx = 100
  const cy = 100
  const r = 72
  const stroke = 14
  const c = 2 * Math.PI * r
  const dash = `${pct * c} ${c}`

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="drop-shadow-sm" aria-hidden>
        <circle cx={cx} cy={cy} r={r} fill="none" stroke="#e5e5e5" strokeWidth={stroke} />
        {!empty && (
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="none"
            stroke="#10b981"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={dash}
            transform={`rotate(-90 ${cx} ${cy})`}
          />
        )}
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          className="fill-neutral-900"
          style={{ fontSize: '28px', fontWeight: 700 }}
        >
          {empty ? '—' : Math.round(Number(score) || 0)}
        </text>
        <text x={cx} y={cy + 18} textAnchor="middle" className="fill-neutral-500" style={{ fontSize: '12px', fontWeight: 500 }}>
          {subtitle || (empty ? 'Select a route on Routes' : 'Safety index (0–100)')}
        </text>
      </svg>
      <p className="mt-3 max-w-xs text-center text-xs text-neutral-500">
        The green arc shows this option’s score out of 100. The gray remainder is the complement (visual only)—not a
        separate measured input.
      </p>
    </div>
  )
}

function IncidentMixPie({ byType, routeLabel }) {
  const slices = useMemo(() => {
    if (!byType?.length) return []
    const total = byType.reduce((s, x) => s + (x.count || 0), 0)
    if (total <= 0) return []
    let a = -Math.PI / 2
    return byType.map((row, i) => {
      const frac = (row.count || 0) / total
      const a0 = a
      const a1 = a + frac * 2 * Math.PI
      a = a1
      return {
        name: row.name,
        count: row.count,
        frac,
        path: wedgePath(100, 100, 92, a0, a1),
        colorIdx: i,
      }
    })
  }, [byType])

  if (slices.length === 0) return null

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white/80 p-5 shadow-sm">
      <h3 className="text-sm font-bold text-neutral-900">Incident mix along this route</h3>
      <p className="mt-1 text-xs text-neutral-500">
        Weighted Philadelphia crime categories within the corridor for <span className="font-medium text-neutral-700">{routeLabel}</span>.
        Shares add to 100% of the incidents sampled for scoring (not dollar amounts or fares).
      </p>
      <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
        <svg width={200} height={200} viewBox="0 0 200 200" className="shrink-0">
          {slices.map((s, i) => (
            <path
              key={`${s.name}-${i}`}
              d={s.path}
              fill={SLICE_COLORS[i % SLICE_COLORS.length]}
              stroke="white"
              strokeWidth={2}
            />
          ))}
        </svg>
        <ul className="min-w-0 flex-1 space-y-2 text-xs">
          {slices.map((s, i) => (
            <li key={s.name} className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm"
                  style={{ backgroundColor: SLICE_COLORS[i % SLICE_COLORS.length] }}
                />
                <span className="truncate text-neutral-700">{s.name}</span>
              </span>
              <span className="shrink-0 tabular-nums text-neutral-500">
                {s.count} ({Math.round(s.frac * 100)}%)
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

const METHODOLOGY = [
  {
    icon: Database,
    title: 'Open crime incidents',
    body: 'We aggregate Philadelphia crime records, each with a severity weight. Your score reflects exposure along your path—not city-wide averages.',
  },
  {
    icon: RouteIcon,
    title: 'Route corridor',
    body: `Incidents are counted within about ${BUFFER_RADIUS_M} meters of your walking or transit path so the score matches where you actually travel.`,
  },
  {
    icon: Radar,
    title: 'Recency decay',
    body: `Recent incidents matter more than old ones. A dual exponential decay over roughly ${HISTORY_WINDOW_DAYS} days keeps the model responsive without ignoring longer-term patterns.`,
  },
  {
    icon: Scale,
    title: 'Distance-normalized exposure',
    body: 'Raw exposure is scaled by route length and the history window so longer trips are not automatically “worse”—we measure density of weighted risk, not a raw sum alone.',
  },
  {
    icon: Clock,
    title: 'Time of day (Eastern)',
    body: 'Walking at night carries a larger adjustment than riding rail; buses sit in between. Penalties are small so the map stays readable.',
  },
  {
    icon: TrainFront,
    title: 'Transit mode blend',
    body: 'For transit routes, penalties are blended across segments (bus vs subway vs regional rail) by segment length or duration.',
  },
  {
    icon: Shield,
    title: 'Badge bands',
    body: 'Scores map to six steps (S1–S6): 0–50 is the most red (S1); above 50, each 10-point band gets its own color (51–60 … 91–100)—same as your route cards.',
  },
]

export default function SafetyBreakdownPage({ data, selectedRouteId }) {
  const routes = useMemo(() => buildRoutes(data), [data])
  const effectiveId = selectedRouteId ?? routes[0]?.id
  const selected = routes.find((r) => r.id === effectiveId) || routes[0]

  const safety = data?.safety
  const available = safety?.available
  const locations = data?.locations
  const query = data?.query

  const isRideshare = selected?.isRideshare
  /** Rideshare rows from combined backend include `incidentSummary` when crime `/score-rideshare` ran. */
  const rideshareCrimeScored = Boolean(isRideshare && selected?.incidentSummary)
  const isCorridor = selected && !selected.isRideshare
  const showCorridorCopy = isCorridor || rideshareCrimeScored

  const score = selected?.score
  const base = selected?.baseSafetyScore
  const tod = selected?.timeOfDay
  const incidentSummary = selected?.incidentSummary
  const byType = incidentSummary?.by_type

  const showScore = available && selected && score != null
  const empty = !data || !available || !selected

  const tripLine =
    locations?.start?.resolved_address && locations?.end?.resolved_address
      ? `${locations.start.resolved_address} → ${locations.end.resolved_address}`
      : query?.start && query?.end
        ? `${query.start} → ${query.end}`
        : null

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto max-w-3xl pb-16"
    >
      <div className="mb-6 text-center">
        <h2 className="text-xl font-bold tracking-tight text-neutral-900">Safety breakdown</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-neutral-600">
          Numbers below match the route you last selected on the <span className="font-medium text-neutral-800">Routes</span>{' '}
          tab (same highlight as the map). Switch cards there, then come back here—no extra search needed.
        </p>
      </div>

      {tripLine && (
        <div className="mb-6 flex flex-col gap-2 rounded-xl border border-neutral-200/80 bg-white/90 px-4 py-3 text-sm shadow-sm sm:flex-row sm:items-start sm:gap-3">
          <Navigation className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" aria-hidden />
          <div className="min-w-0 text-left">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">Current trip</p>
            <p className="mt-0.5 text-neutral-800">{tripLine}</p>
            {locations?.straight_line_miles != null && (
              <p className="mt-1 text-xs text-neutral-500">
                Straight-line distance ≈ {Number(locations.straight_line_miles).toFixed(2)} mi between endpoints
              </p>
            )}
          </div>
        </div>
      )}

      {selected && available && (
        <div className="mb-6 rounded-xl border border-emerald-100 bg-emerald-50/50 px-4 py-3 text-sm">
          <p className="font-semibold text-emerald-950">Selected option</p>
          <p className="mt-1 text-emerald-900/90">
            <span className="font-bold">{selected.label}</span>
            {selected.rank != null && (
              <span className="text-emerald-800/80"> · rank #{selected.rank} by safety score</span>
            )}
            <span className="text-neutral-600"> · </span>
            <span className="text-neutral-800">{selected.sublabel}</span>
            {isCorridor && (
              <span className="text-neutral-600">
                {' '}
                ({selected.isTransit ? 'SEPTA-style transit path scored on walking + transit legs' : 'walking path scored on foot'})
              </span>
            )}
            {isRideshare && !rideshareCrimeScored && (
              <span className="text-neutral-600">
                {' '}
                — fallback score uses time-of-day only (crime service unavailable for pickup/drop-off scoring).
              </span>
            )}
            {rideshareCrimeScored && (
              <span className="text-neutral-600">
                {' '}
                — tight pickup & drop-off buffers only (~30m; not the path between).
              </span>
            )}
          </p>
        </div>
      )}

      <div className="mb-10 grid gap-8 rounded-2xl border border-neutral-200/80 bg-gradient-to-b from-white to-neutral-50/80 p-6 shadow-sm md:grid-cols-2 md:items-start">
        <SafetyScoreDonut
          score={showScore ? score : 0}
          empty={empty}
          subtitle={
            empty
              ? 'Analyze a route first'
              : isRideshare && !rideshareCrimeScored
                ? 'Time-of-day index'
                : 'Corridor safety index'
          }
        />
        <div className="space-y-3 text-sm text-neutral-700">
          <h3 className="font-semibold text-neutral-900">
            {isRideshare && !rideshareCrimeScored
              ? 'Rideshare safety index (contextual)'
              : 'Corridor-based safety score'}
          </h3>
          {isRideshare && selected && !rideshareCrimeScored && (
            <p className="text-xs leading-relaxed text-neutral-600">
              This number blends a neutral baseline with your current time-of-day (Eastern). When the crime service is
              available, this page will show incident mix and stats for pickup and drop-off areas only.
            </p>
          )}
          {rideshareCrimeScored && selected && (
            <p className="text-xs leading-relaxed text-neutral-600">
              Weighted incidents are counted only within ~30m of pickup and drop-off (tighter than transit station
              buffers). Crimes along the ride path are not included. Raw exposure is scaled by a fixed reference length
              for those two points, then adjusted lightly for time of day (Eastern).
            </p>
          )}
          {isCorridor && selected && (
            <p className="text-xs leading-relaxed text-neutral-600">
              Built from weighted incidents in a {BUFFER_RADIUS_M} m buffer around this option’s path, normalized by
              route length and a {HISTORY_WINDOW_DAYS}-day history window, then adjusted for time of day and (if
              transit) vehicle type per segment.
            </p>
          )}
          {available && selected && !empty && (
            <dl className="grid gap-2 text-xs sm:grid-cols-2">
              <div className="rounded-lg bg-white/90 px-3 py-2 ring-1 ring-neutral-200/80">
                <dt className="text-neutral-500">Final safety index (0–100)</dt>
                <dd className="text-lg font-bold tabular-nums text-neutral-900">{Math.round(score ?? 0)}</dd>
                <dd className="mt-0.5 text-[11px] text-neutral-500">Higher = safer. Same scale as the route card.</dd>
              </div>
              <div className="rounded-lg bg-white/90 px-3 py-2 ring-1 ring-neutral-200/80">
                <dt className="text-neutral-500">Base score (before time-of-day)</dt>
                <dd className="text-lg font-bold tabular-nums text-neutral-900">
                  {base != null ? Math.round(base) : '—'}
                </dd>
                <dd className="mt-0.5 text-[11px] text-neutral-500">
                  {rideshareCrimeScored ? 'Crime-normalized before the time-of-day step.' : 'Crime-normalized from corridor exposure only.'}
                </dd>
              </div>
              <div className="rounded-lg bg-white/90 px-3 py-2 ring-1 ring-neutral-200/80">
                <dt className="text-neutral-500">Badge</dt>
                <dd className="font-semibold text-neutral-900">
                  {selected.badge
                    ? `${resolveSafetyBadgeKey(selected.badge, selected.score)} — ${getTierLabel(resolveSafetyBadgeKey(selected.badge, selected.score))}`
                    : '—'}
                </dd>
              </div>
              <div className="rounded-lg bg-white/90 px-3 py-2 ring-1 ring-neutral-200/80">
                <dt className="text-neutral-500">On-map stats (this option)</dt>
                <dd className="text-neutral-900">
                  {showCorridorCopy ? (
                    <>
                      <span className="font-medium">{selected.zones}</span> danger zone
                      {selected.zones === 1 ? '' : 's'}
                      {' · '}
                      <span className="font-medium">{selected.incidents}</span> incident
                      {selected.incidents === 1 ? '' : 's'} in sample
                    </>
                  ) : (
                    <>Door-to-door ride — no corridor incident count for this card.</>
                  )}
                </dd>
              </div>
              {tod && (
                <div className="rounded-lg bg-white/90 px-3 py-2 ring-1 ring-neutral-200/80 sm:col-span-2">
                  <dt className="text-neutral-500">Time-of-day adjustment</dt>
                  <dd className="font-semibold text-neutral-900">
                    {tod.adjustment === 0 ? 'None' : `${tod.adjustment > 0 ? '+' : ''}${tod.adjustment} points`} ·{' '}
                    {tod.period_label || tod.period}
                  </dd>
                  <dd className="mt-1 text-[11px] text-neutral-500">
                    Final ({Math.round(score ?? 0)}) = base ({base != null ? Math.round(base) : '—'}) + adjustment (
                    {tod.adjustment ?? 0}). Applies to {tod.applies_to === 'transit' ? 'transit' : tod.applies_to === 'rideshare' ? 'rideshare context' : 'walking'}
                    {tod.hour_et != null && ` · ~${tod.hour_et}:00 Eastern`}.
                  </dd>
                </div>
              )}
            </dl>
          )}
          {!available && data && (
            <p className="rounded-lg border border-amber-200/80 bg-amber-50/90 px-3 py-2 text-xs text-amber-900">
              Safety data was not available for the last query
              {safety?.error ? `: ${safety.error}` : '.'} Run another route or check the Crime API.
            </p>
          )}
          {!data && (
            <p className="flex items-start gap-2 text-xs text-neutral-500">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />
              Enter start and destination on the Routes tab and analyze. Then select a route card; this page will
              mirror that choice.
            </p>
          )}
          {showCorridorCopy && incidentSummary?.raw_danger_score != null && (
            <p className="text-xs text-neutral-600">
              <span className="font-medium text-neutral-800">Raw weighted exposure</span> (before inversion to 0–100):{' '}
              <span className="font-mono tabular-nums text-neutral-900">
                {Number(incidentSummary.raw_danger_score).toFixed(1)}
              </span>
              . Lower raw values (after normalization) generally mean a higher safety index.
            </p>
          )}
        </div>
      </div>

      {byType?.length > 0 && showCorridorCopy && available && (
        <IncidentMixPie byType={byType} routeLabel={selected.label} />
      )}

      <div className="mt-10 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-neutral-800">
          <Info className="h-4 w-4 text-neutral-500" />
          What goes into the corridor score
        </div>
        <ul className="space-y-3">
          {METHODOLOGY.map((m) => {
            const Icon = m.icon
            return (
              <li
                key={m.title}
                className="flex gap-3 rounded-xl border border-neutral-200/60 bg-white/90 px-4 py-3 shadow-sm"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-semibold text-neutral-900">{m.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-neutral-600">{m.body}</p>
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </motion.div>
  )
}
