import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, ChevronDown, MapPin } from 'lucide-react'
import { cn } from '@/lib/utils'

const severityConfig = {
  high: { bar: 'bg-red-500', bg: 'bg-red-50/60', border: 'border-red-200/50', text: 'text-red-700', label: 'High' },
  medium: { bar: 'bg-amber-500', bg: 'bg-amber-50/60', border: 'border-amber-200/50', text: 'text-amber-700', label: 'Medium' },
  low: { bar: 'bg-emerald-500', bg: 'bg-emerald-50/60', border: 'border-emerald-200/50', text: 'text-emerald-700', label: 'Low' },
}

export function DangerZonesList({ zones }) {
  const [expandedIdx, setExpandedIdx] = useState(null)

  if (!zones || zones.length === 0) return null

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.2 }}
      className="glass rounded-2xl p-6"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider">
          Danger Zones
        </h2>
        <span className="text-xs text-neutral-400">{zones.length} hotspots</span>
      </div>

      <div className="space-y-2">
        {zones.slice(0, 10).map((zone, i) => {
          const sev = severityConfig[zone.severity] || severityConfig.low
          const isExpanded = expandedIdx === i

          return (
            <div key={i} className={cn('rounded-xl border overflow-hidden', sev.border)}>
              <button
                onClick={() => setExpandedIdx(isExpanded ? null : i)}
                className={cn('w-full flex items-center gap-3 p-3 text-left transition-colors', sev.bg, 'hover:brightness-95')}
              >
                <div className={cn('w-1 h-10 rounded-full flex-shrink-0', sev.bar)} />

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className={cn('h-3.5 w-3.5', sev.text)} />
                    <span className={cn('text-sm font-semibold', sev.text)}>{sev.label} risk</span>
                    <span className="text-xs text-neutral-500">
                      {zone.incident_count} incident{zone.incident_count !== 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {(zone.incident_types || []).slice(0, 3).map((t) => (
                      <span key={t.type} className="text-[11px] text-neutral-600 bg-white/60 px-1.5 py-0.5 rounded">
                        {t.type} ({t.count})
                      </span>
                    ))}
                  </div>
                </div>

                <ChevronDown className={cn(
                  'h-4 w-4 text-neutral-400 transition-transform',
                  isExpanded && 'rotate-180'
                )} />
              </button>

              <AnimatePresence>
                {isExpanded && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="px-4 pb-3 pt-1 space-y-1.5 border-t border-neutral-100/60">
                      <div className="flex items-center gap-1 text-[11px] text-neutral-500 mb-2">
                        <MapPin className="h-3 w-3" />
                        {zone.center.lat.toFixed(5)}, {zone.center.lng.toFixed(5)}
                        <span className="ml-auto">weight: {zone.total_danger_weight}</span>
                      </div>
                      {(zone.incidents || []).slice(0, 6).map((inc, j) => (
                        <div key={j} className="flex items-center justify-between text-xs text-neutral-600 py-1 border-b border-neutral-100/40 last:border-0">
                          <span className="font-medium">{inc.type || 'Unknown'}</span>
                          <div className="flex items-center gap-3 text-neutral-400">
                            {inc.date && <span>{new Date(inc.date).toLocaleDateString()}</span>}
                            <span>{inc.distance_from_route_m?.toFixed(0)}m away</span>
                          </div>
                        </div>
                      ))}
                      {(zone.incidents?.length || 0) > 6 && (
                        <p className="text-[11px] text-neutral-400 pt-1">
                          + {zone.incidents.length - 6} more incidents
                        </p>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )
        })}
      </div>
    </motion.div>
  )
}
