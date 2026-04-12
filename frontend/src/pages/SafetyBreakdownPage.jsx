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
} from 'lucide-react'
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

/** Filled pie wedge; angles in radians, counterclockwise from +x; screen y increases down so sweep matches typical pie charts starting from top. */
function wedgePath(cx, cy, r, a0, a1) {
  const [x0, y0] = polar(cx, cy, r, a0)
  const [x1, y1] = polar(cx, cy, r, a1)
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1} Z`
}

function SafetyScoreDonut({ score, empty }) {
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
          {empty ? 'Run a route to score' : 'Safety index (0–100)'}
        </text>
      </svg>
      <p className="mt-3 max-w-xs text-center text-xs text-neutral-500">
        The green arc is your safety score out of 100. The gray arc is the complement (risk margin)—for reading the
        index at a glance, not a separate data source.
      </p>
    </div>
  )
}

function IncidentMixPie({ byType }) {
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
      <h3 className="text-sm font-bold text-neutral-900">Incident mix near your route</h3>
      <p className="mt-1 text-xs text-neutral-500">
        Share of weighted incidents by crime category (top categories from Open Data Philly). This explains what
        types of events feed the score—not dollar amounts or transit fares.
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
    body: 'Green (70+), Yellow (30–69), Red (under 30) translate the 0–100 index into a quick visual cue—same thresholds as your route cards.',
  },
]

export default function SafetyBreakdownPage({ data }) {
  const safety = data?.safety
  const available = safety?.available
  const score = safety?.score
  const base = safety?.base_safety_score
  const tod = safety?.time_of_day
  const incidentSummary = safety?.incident_summary
  const byType = incidentSummary?.by_type

  const showScore = available && score != null

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="mx-auto max-w-3xl pb-16"
    >
      <div className="mb-8 text-center">
        <h2 className="text-xl font-bold tracking-tight text-neutral-900">Safety breakdown</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-neutral-600">
          How SafeRoute turns city data into a single safety index—without mixing in fares, ride-hailing, or transit
          pricing. Use the Routes tab for trip comparisons; this tab explains the score itself.
        </p>
      </div>

      <div className="mb-10 grid gap-8 rounded-2xl border border-neutral-200/80 bg-gradient-to-b from-white to-neutral-50/80 p-6 shadow-sm md:grid-cols-2 md:items-center">
        <SafetyScoreDonut score={showScore ? score : 0} empty={!showScore} />
        <div className="space-y-3 text-sm text-neutral-700">
          <h3 className="font-semibold text-neutral-900">General safety score</h3>
          {available && (
            <dl className="grid gap-2 text-xs sm:grid-cols-2">
              <div className="rounded-lg bg-white/90 px-3 py-2 ring-1 ring-neutral-200/80">
                <dt className="text-neutral-500">Final index</dt>
                <dd className="text-lg font-bold tabular-nums text-neutral-900">{score ?? '—'}</dd>
              </div>
              <div className="rounded-lg bg-white/90 px-3 py-2 ring-1 ring-neutral-200/80">
                <dt className="text-neutral-500">Base (crime-normalized)</dt>
                <dd className="text-lg font-bold tabular-nums text-neutral-900">{base ?? '—'}</dd>
              </div>
              {tod && (
                <>
                  <div className="rounded-lg bg-white/90 px-3 py-2 ring-1 ring-neutral-200/80 sm:col-span-2">
                    <dt className="text-neutral-500">Time-of-day adjustment</dt>
                    <dd className="font-semibold text-neutral-900">
                      {tod.adjustment === 0 ? 'None' : `${tod.adjustment > 0 ? '+' : ''}${tod.adjustment} pts`} ·{' '}
                      {tod.period_label || tod.period}
                    </dd>
                    <dd className="mt-1 text-[11px] text-neutral-500">
                      Applies to {tod.applies_to === 'transit' ? 'transit' : 'walking'} · hour ET ~{tod.hour_et}
                    </dd>
                  </div>
                </>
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
            <p className="text-xs text-neutral-500">
              Enter start and destination on the Routes tab and analyze a trip. Your latest safety index will appear
              here with the donut chart and incident mix.
            </p>
          )}
          {incidentSummary?.raw_danger_score != null && (
            <p className="text-xs text-neutral-500">
              Raw weighted exposure (before inversion to 0–100):{' '}
              <span className="font-mono tabular-nums text-neutral-700">{Number(incidentSummary.raw_danger_score).toFixed(1)}</span>
              {' · '}
              {incidentSummary.total_incidents != null && (
                <span>
                  up to {incidentSummary.total_incidents} incidents in corridor sample
                </span>
              )}
            </p>
          )}
        </div>
      </div>

      {byType?.length > 0 && available && <IncidentMixPie byType={byType} />}

      <div className="mt-10 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-neutral-800">
          <Info className="h-4 w-4 text-neutral-500" />
          What goes into the score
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
