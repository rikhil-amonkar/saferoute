import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Header } from '@/components/Header'
import { SearchPanel } from '@/components/SearchPanel'
import { LocationBar } from '@/components/LocationBar'
import { SafetyOverview } from '@/components/SafetyOverview'
import { FareComparison } from '@/components/FareComparison'
import { DangerZonesList } from '@/components/DangerZonesList'
import { TransitStops } from '@/components/TransitStopCard'
import { IncidentBreakdown } from '@/components/IncidentBreakdown'
import { fetchRouteData } from '@/api'

export default function HomePage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const handleSearch = async ({ start, end }) => {
    setLoading(true)
    setError(null)
    setData(null)

    try {
      const result = await fetchRouteData(start, end)
      setData(result)
    } catch (err) {
      console.error(err)
      setError(err.message || 'Something went wrong. Make sure the backend servers are running.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="min-h-screen pb-20"
    >
      <div className="px-4">
        <Header />
        <SearchPanel onSearch={handleSearch} loading={loading} />
      </div>

      {error && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-5xl mx-auto mt-6 px-4"
        >
          <div className="p-4 bg-red-50/80 backdrop-blur-sm border border-red-200/60 rounded-xl text-sm text-red-700 text-center">
            {error}
          </div>
        </motion.div>
      )}

      <AnimatePresence>
        {data && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4 }}
            className="max-w-5xl mx-auto mt-8 px-4 space-y-5"
          >
            <LocationBar locations={data.locations} />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <SafetyOverview safety={data.safety} />
              <FareComparison fares={data.fares} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <DangerZonesList zones={data.safety?.danger_zones} />
              <IncidentBreakdown safety={data.safety} />
            </div>

            <TransitStops stops={data.transit?.stops} />

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4 }}
              className="text-center text-xs text-neutral-400 pt-4 pb-8"
            >
              Generated {data.meta?.generated_at_et} &middot; v{data.meta?.version}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
