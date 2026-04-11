import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Train, Bus, TrainFront, Footprints, Car, Clock, ArrowRight, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

const modeIcons = {
  'Regional Rail': Train,
  'Subway': Train,
  'Bus': Bus,
  'Trolley': TrainFront,
}

const modeBg = {
  'Regional Rail': 'bg-purple-100 text-purple-600',
  'Subway': 'bg-blue-100 text-blue-600',
  'Bus': 'bg-sky-100 text-sky-600',
  'Trolley': 'bg-teal-100 text-teal-600',
}

export function TransitStops({ stops }) {
  if (!stops || stops.length === 0) return null

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.25 }}
      className="glass rounded-2xl p-6"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold text-neutral-500 uppercase tracking-wider">
          Transit Options
        </h2>
        <span className="text-xs text-neutral-400">{stops.length} nearby stops</span>
      </div>

      <div className="space-y-2.5">
        {stops.map((stop, i) => (
          <StopCard key={stop.septa_id || i} stop={stop} index={i} />
        ))}
      </div>
    </motion.div>
  )
}

function StopCard({ stop, index }) {
  const [expanded, setExpanded] = useState(false)
  const Icon = modeIcons[stop.type] || Bus
  const iconClass = modeBg[stop.type] || 'bg-neutral-100 text-neutral-600'
  const walk = stop.access?.walk || {}
  const drive = stop.access?.drive || {}
  const ride = stop.ride_to_destination

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className="rounded-xl border border-neutral-200/60 bg-white/50 overflow-hidden"
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-3 p-3.5 text-left hover:bg-neutral-50/50 transition-colors"
      >
        <div className={cn('flex items-center justify-center w-9 h-9 rounded-lg', iconClass)}>
          <Icon className="h-4.5 w-4.5" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-neutral-900 truncate">{stop.name}</h3>
            <span className="text-[11px] font-medium text-neutral-400 flex-shrink-0">{stop.type}</span>
          </div>
          <div className="flex items-center gap-3 mt-0.5 text-xs text-neutral-500">
            {walk.available && (
              <span className="flex items-center gap-1">
                <Footprints className="h-3 w-3" /> {walk.duration_display}
              </span>
            )}
            {ride && (
              <span className="flex items-center gap-1">
                <ArrowRight className="h-3 w-3" /> {ride.duration_display} to dest
              </span>
            )}
          </div>
        </div>

        <ChevronDown className={cn(
          'h-4 w-4 text-neutral-400 transition-transform flex-shrink-0',
          expanded && 'rotate-180'
        )} />
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-3.5 pt-1 space-y-2.5 border-t border-neutral-100/60">
              <div className="grid grid-cols-2 gap-2">
                <MiniStat icon={Footprints} label="Walk" value={walk.available ? `${walk.distance_display} · ${walk.duration_display}` : 'N/A'} />
                <MiniStat icon={Car} label="Drive" value={drive.available ? `${drive.distance_display} · ${drive.duration_display}` : 'N/A'} />
                {ride && (
                  <>
                    <MiniStat icon={Clock} label="Ride time" value={ride.duration_display || '—'} />
                    <MiniStat icon={ArrowRight} label="Ride dist" value={ride.distance_display || '—'} />
                  </>
                )}
              </div>

              {ride?.segments?.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {ride.segments.map((seg, j) => (
                    <span key={j} className="text-[11px] bg-neutral-100/70 text-neutral-600 px-2 py-0.5 rounded-md">
                      {seg}
                    </span>
                  ))}
                </div>
              )}

              {stop.next_vehicle_eta && (
                <p className="text-xs text-blue-600 bg-blue-50/60 px-2.5 py-1.5 rounded-lg">
                  {stop.next_vehicle_eta}
                </p>
              )}

              {stop.next_trains && (
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-neutral-500">Upcoming trains</p>
                  {stop.next_trains.slice(0, 3).map((train, j) => (
                    <div key={j} className="flex items-center justify-between text-xs text-neutral-600">
                      <span className="font-medium">{train.line} #{train.train_id}</span>
                      <span>{train.departure_time} → {train.arrival_time}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

function MiniStat({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-1.5">
      <Icon className="h-3 w-3 text-neutral-400 mt-0.5" />
      <div>
        <p className="text-[11px] text-neutral-400">{label}</p>
        <p className="text-xs font-medium text-neutral-700">{value}</p>
      </div>
    </div>
  )
}
