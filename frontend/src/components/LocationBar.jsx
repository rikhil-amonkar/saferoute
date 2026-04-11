import { motion } from 'framer-motion'
import { MapPin, Navigation, ArrowRight, Ruler } from 'lucide-react'

export function LocationBar({ locations }) {
  if (!locations) return null

  const { start, end, straight_line_miles } = locations

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="w-full glass-subtle rounded-xl px-5 py-3 flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Navigation className="h-4 w-4 text-blue-500 flex-shrink-0" />
        <span className="text-sm text-neutral-700 truncate">{start?.resolved_address}</span>
      </div>

      <ArrowRight className="h-4 w-4 text-neutral-300 flex-shrink-0 hidden sm:block" />

      <div className="flex items-center gap-2 min-w-0 flex-1">
        <MapPin className="h-4 w-4 text-red-500 flex-shrink-0" />
        <span className="text-sm text-neutral-700 truncate">{end?.resolved_address}</span>
      </div>

      {straight_line_miles && (
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <Ruler className="h-3.5 w-3.5 text-neutral-400" />
          <span className="text-xs font-medium text-neutral-500">{straight_line_miles} mi</span>
        </div>
      )}
    </motion.div>
  )
}
