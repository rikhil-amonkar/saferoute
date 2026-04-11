import { motion } from 'framer-motion'
import { DollarSign, TrendingUp, Car, Train } from 'lucide-react'
import { cn } from '@/lib/utils'

export function FareComparison({ fares }) {
  if (!fares) return null

  const rs = fares.rideshare || {}
  const septa = fares.septa_fares || {}
  const estimates = rs.estimates || {}

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.15 }}
      className="glass rounded-2xl p-6"
    >
      <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider mb-5">
        Fare Estimates
      </h2>

      <div className="space-y-3">
        <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/50">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-100">
              <Train className="h-4 w-4 text-emerald-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-emerald-800">SEPTA</p>
              <p className="text-xs text-emerald-600">Best value</p>
            </div>
          </div>
          <p className="text-lg font-bold text-emerald-700">${septa.base_fare_usd?.toFixed(2)}</p>
        </div>

        {Object.entries(estimates).map(([type, info]) => (
          <div key={type} className="flex items-center justify-between p-3 rounded-xl bg-neutral-50/60 border border-neutral-200/50">
            <div className="flex items-center gap-2.5">
              <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-neutral-100">
                <Car className="h-4 w-4 text-neutral-600" />
              </div>
              <div>
                <p className="text-sm font-semibold text-neutral-800">{formatRideType(type)}</p>
                <p className="text-xs text-neutral-500">{info.fare_display}</p>
              </div>
            </div>
            <p className="text-lg font-bold text-neutral-700">{info.fare_display}</p>
          </div>
        ))}
      </div>

      {rs.surge_multiplier > 1 && (
        <div className="mt-4 flex items-center gap-2 p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/50">
          <TrendingUp className="h-4 w-4 text-amber-600 flex-shrink-0" />
          <p className="text-xs text-amber-700">
            <span className="font-semibold">{rs.surge_multiplier}x surge</span> — {rs.surge_reason}
          </p>
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-neutral-100/80">
        <div className="flex items-center justify-between text-xs text-neutral-500">
          <span>Route: {rs.road_miles} mi</span>
          <span>~{rs.estimated_drive_minutes} min</span>
        </div>
      </div>
    </motion.div>
  )
}

function formatRideType(type) {
  const map = { uberX: 'UberX', uberXL: 'UberXL', uberBlack: 'Uber Black' }
  return map[type] || type
}
