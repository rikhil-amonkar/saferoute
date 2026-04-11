import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { BarChart3, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export function IncidentBreakdown({ safety }) {
  const [showAll, setShowAll] = useState(false)

  if (!safety?.available) return null

  const summary = safety.incident_summary || {}
  const byType = summary.by_type || []
  const maxCount = byType[0]?.count || 1

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.3 }}
      className="glass rounded-2xl p-6"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider">
          Incident Breakdown
        </h2>
        <span className="text-xs text-neutral-400">{summary.total_incidents} total</span>
      </div>

      <div className="space-y-2">
        {byType.slice(0, showAll ? byType.length : 6).map((item, i) => {
          const pct = (item.count / maxCount) * 100

          return (
            <motion.div
              key={item.name}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.04 }}
              className="group"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-neutral-700">{item.name}</span>
                <span className="text-xs text-neutral-500">{item.count}</span>
              </div>
              <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden">
                <motion.div
                  className={cn('h-full rounded-full', barColor(item.name))}
                  initial={{ width: 0 }}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.6, delay: 0.2 + i * 0.04 }}
                />
              </div>
            </motion.div>
          )
        })}
      </div>

      {byType.length > 6 && (
        <button
          onClick={() => setShowAll(!showAll)}
          className="mt-3 flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-700 transition-colors"
        >
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showAll && 'rotate-180')} />
          {showAll ? 'Show less' : `Show all ${byType.length} types`}
        </button>
      )}
    </motion.div>
  )
}

function barColor(crimeType) {
  const t = crimeType.toLowerCase()
  if (t.includes('assault') || t.includes('robbery') || t.includes('firearm') || t.includes('rape') || t.includes('homicide'))
    return 'bg-red-400'
  if (t.includes('theft') || t.includes('burglary') || t.includes('vehicle'))
    return 'bg-amber-400'
  return 'bg-blue-400'
}
