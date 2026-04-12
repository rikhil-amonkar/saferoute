import { motion } from 'framer-motion'
import { RouteMap } from '@/components/RouteMap'
import { DangerZonesList } from '@/components/DangerZonesList'
import { IncidentBreakdown } from '@/components/IncidentBreakdown'
import { EmptyState } from '@/components/EmptyState'
import { ShieldCheck, Shield, ShieldAlert, AlertTriangle, MapPin } from 'lucide-react'
import { cn } from '@/lib/utils'

const badgeCfg = {
  Green: { bg: 'bg-emerald-50', text: 'text-emerald-700', ring: 'ring-emerald-200', icon: ShieldCheck, label: 'Safe' },
  Yellow: { bg: 'bg-amber-50', text: 'text-amber-700', ring: 'ring-amber-200', icon: Shield, label: 'Moderate' },
  Red: { bg: 'bg-red-50', text: 'text-red-700', ring: 'ring-red-200', icon: ShieldAlert, label: 'Caution' },
}

export default function SafetyPage({ safety, locations }) {
  if (!safety?.available) return <EmptyState tab="safety" />

  const sameRoute = safety.same_route ?? true
  const safest = safety.safest_route || safety
  const fastest = safety
  const cfg = badgeCfg[safest.badge || safety.badge] || badgeCfg.Green
  const BadgeIcon = cfg.icon

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="space-y-5"
    >
      {/* Score header */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="glass rounded-2xl p-5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className={cn('flex items-center justify-center w-16 h-16 rounded-2xl text-2xl font-bold', cfg.bg, cfg.text)}>
              {safest.score ?? safety.score}
            </div>
            <div>
              <div className={cn('inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold ring-1 mb-1', cfg.bg, cfg.text, cfg.ring)}>
                <BadgeIcon className="h-4 w-4" />
                {cfg.label}
              </div>
              <p className="text-xs text-neutral-500 mt-1">
                Safety score for {sameRoute ? 'your route' : 'safest route'} · lower is better
              </p>
            </div>
          </div>

          {!sameRoute && (
            <div className="text-right">
              <p className="text-xs text-neutral-400 mb-1">Fastest route score</p>
              <span className="text-lg font-bold text-neutral-600">{fastest.score}</span>
              <span className="text-xs text-neutral-400">/100</span>
            </div>
          )}
        </div>

        <div className="flex gap-6 mt-4 pt-3 border-t border-neutral-100/80 text-xs text-neutral-500">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-neutral-400" />
            {safest.incident_summary?.total_incidents ?? safety.incident_summary?.total_incidents ?? 0} incidents nearby
          </span>
          <span className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-neutral-400" />
            {safest.danger_zones?.length ?? safety.danger_zones?.length ?? 0} danger zones
          </span>
          {safety.routes_analyzed > 1 && (
            <span className="ml-auto text-neutral-400">
              {safety.routes_analyzed} routes analyzed
            </span>
          )}
        </div>
      </motion.div>

      <RouteMap
        safety={safety}
        locations={locations}
        dangerZones={safety.danger_zones}
        className="h-[350px]"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <DangerZonesList zones={safety.danger_zones} />
        <IncidentBreakdown safety={safety} />
      </div>
    </motion.div>
  )
}
