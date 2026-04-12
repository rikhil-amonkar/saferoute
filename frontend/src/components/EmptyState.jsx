import { motion } from 'framer-motion'
import { MapPinOff, TrainFront, ShieldQuestion } from 'lucide-react'

const configs = {
  overview: {
    icon: MapPinOff,
    title: 'No Route Selected',
    description: 'Enter a starting point and destination above to see your route overview, safety score, and fare estimates.',
  },
  transit: {
    icon: TrainFront,
    title: 'No Schedules',
    description: 'Search for a route to view nearby SEPTA stops, schedules, walking distances, and ride times to your destination.',
  },
  safety: {
    icon: ShieldQuestion,
    title: 'No Safety Data',
    description: 'Analyze a route to view danger zones, incident hotspots, and crime type breakdowns along your walking path.',
  },
}

export function EmptyState({ tab = 'overview' }) {
  const cfg = configs[tab] || configs.overview
  const Icon = cfg.icon

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="flex flex-col items-center justify-center py-24 px-6"
    >
      <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-neutral-100/80 mb-5">
        <Icon className="h-7 w-7 text-neutral-400" />
      </div>

      <h3 className="text-lg font-semibold text-neutral-700 mb-2">{cfg.title}</h3>
      <p className="text-sm text-neutral-500 text-center max-w-sm leading-relaxed">
        {cfg.description}
      </p>

      <div className="mt-6 flex items-center gap-2">
        <div className="w-8 h-0.5 rounded-full bg-neutral-200" />
        <div className="w-2 h-0.5 rounded-full bg-neutral-200" />
        <div className="w-2 h-0.5 rounded-full bg-neutral-200" />
      </div>
    </motion.div>
  )
}
