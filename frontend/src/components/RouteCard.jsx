import { motion } from 'framer-motion'
import { Clock, DollarSign, ArrowRight, Repeat, Train, Footprints, Bus, TrainFront } from 'lucide-react'
import { SafetyBadge } from './SafetyBadge'
import { cn } from '@/lib/utils'

const modeIcons = {
  'Regional Rail': Train,
  'Subway': Train,
  'Bus': Bus,
  'Trolley': TrainFront,
  'Walking': Footprints,
}

export function RouteCard({ route, index }) {
  const Icon = modeIcons[route.mode] || Train

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        delay: index * 0.08,
        duration: 0.45,
        ease: [0.25, 0.46, 0.45, 0.94],
      }}
      whileHover={{
        y: -3,
        boxShadow: '0 20px 60px rgba(0,0,0,0.08)',
        transition: { duration: 0.2 },
      }}
      className="glass rounded-2xl p-5 cursor-default group"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3">
          <div className={cn(
            'flex items-center justify-center w-10 h-10 rounded-xl transition-colors duration-200',
            'bg-neutral-100/80 group-hover:bg-neutral-200/80'
          )}>
            <Icon className="h-5 w-5 text-neutral-600" />
          </div>
          <div>
            <h3 className="font-semibold text-neutral-900 text-[15px]">{route.mode}</h3>
            <p className="text-sm text-neutral-500">{route.line}</p>
          </div>
        </div>
        <SafetyBadge badge={route.badge} score={route.safetyScore} size="sm" />
      </div>

      <div className="flex items-center gap-2 text-sm text-neutral-600 mb-4">
        <span className="font-medium truncate max-w-[40%]">{route.from}</span>
        <ArrowRight className="h-3.5 w-3.5 text-neutral-300 flex-shrink-0" />
        <span className="font-medium truncate max-w-[40%]">{route.to}</span>
      </div>

      <div className="flex items-center gap-4 text-sm flex-wrap">
        <div className="flex items-center gap-1.5 text-neutral-600">
          <Clock className="h-3.5 w-3.5 text-neutral-400" />
          <span>{route.duration}</span>
        </div>
        {route.departure && (
          <span className="text-neutral-400">
            {route.departure} - {route.arrival}
          </span>
        )}
        <div className="flex items-center gap-1.5 text-neutral-600">
          <DollarSign className="h-3.5 w-3.5 text-neutral-400" />
          <span>{route.cost}</span>
        </div>
        {route.transfers > 0 && (
          <div className="flex items-center gap-1.5 text-neutral-500">
            <Repeat className="h-3.5 w-3.5" />
            <span>{route.transfers} transfer{route.transfers > 1 ? 's' : ''}</span>
          </div>
        )}
      </div>

      {route.segments && route.segments.length > 0 && (
        <div className="mt-3.5 pt-3.5 border-t border-neutral-100/80">
          <div className="flex flex-wrap gap-1.5">
            {route.segments.map((seg, i) => (
              <span
                key={i}
                className="text-xs text-neutral-500 bg-neutral-100/60 px-2.5 py-1 rounded-lg"
              >
                {seg}
              </span>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  )
}
