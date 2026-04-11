import { motion } from 'framer-motion'
import { ShieldCheck, Shield, ShieldAlert, Footprints, Clock, AlertTriangle, MapPin } from 'lucide-react'
import { cn } from '@/lib/utils'

const badgeConfig = {
  Green: {
    gradient: 'from-emerald-500 to-emerald-600',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    ring: 'ring-emerald-200',
    trackColor: 'text-emerald-100',
    strokeColor: 'text-emerald-500',
    icon: ShieldCheck,
    label: 'Safe',
  },
  Yellow: {
    gradient: 'from-amber-500 to-orange-500',
    bg: 'bg-amber-50',
    text: 'text-amber-700',
    ring: 'ring-amber-200',
    trackColor: 'text-amber-100',
    strokeColor: 'text-amber-500',
    icon: Shield,
    label: 'Moderate',
  },
  Red: {
    gradient: 'from-red-500 to-red-600',
    bg: 'bg-red-50',
    text: 'text-red-700',
    ring: 'ring-red-200',
    trackColor: 'text-red-100',
    strokeColor: 'text-red-500',
    icon: ShieldAlert,
    label: 'Caution',
  },
}

function ScoreRing({ score, badge }) {
  const cfg = badgeConfig[badge] || badgeConfig.Green
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const progress = ((100 - score) / 100) * circumference

  return (
    <div className="relative w-36 h-36">
      <svg className="w-full h-full -rotate-90" viewBox="0 0 128 128">
        <circle cx="64" cy="64" r={radius} fill="none" strokeWidth="10"
          className={cfg.trackColor} stroke="currentColor" />
        <motion.circle cx="64" cy="64" r={radius} fill="none" strokeWidth="10"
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
          className="text-3xl font-bold text-neutral-900"
        >
          {score}
        </motion.span>
        <span className="text-xs text-neutral-500 -mt-0.5">/ 100</span>
      </div>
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

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1 }}
      className="glass rounded-2xl p-6"
    >
      <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider mb-5">
        Safety Analysis
      </h2>

      <div className="flex items-center gap-6">
        <ScoreRing score={safety.score} badge={safety.badge} />

        <div className="flex-1 space-y-3">
          <div className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ring-1',
            cfg.bg, cfg.text, cfg.ring
          )}>
            <Icon className="h-4 w-4" />
            {cfg.label}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Stat icon={Footprints} label="Distance" value={route.distance_miles ? `${route.distance_miles} mi` : safety.walking_distance} />
            <Stat icon={Clock} label="Walk time" value={route.duration_minutes ? `${route.duration_minutes} min` : safety.walking_time_estimate} />
            <Stat icon={AlertTriangle} label="Incidents" value={summary.total_incidents} />
            <Stat icon={MapPin} label="Danger zones" value={safety.danger_zones?.length || 0} />
          </div>
        </div>
      </div>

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
