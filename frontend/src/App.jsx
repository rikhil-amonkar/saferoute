import { useState, useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { APIProvider } from '@vis.gl/react-google-maps'
import { TopBar } from '@/components/TopBar'
import { TabBar } from '@/components/TabBar'
import { EmptyState } from '@/components/EmptyState'
import { fetchRouteData } from '@/api'
import RoutesPage from '@/pages/RoutesPage'
import { Loader2, Construction } from 'lucide-react'

const GMAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''

export default function App() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [activeTab, setActiveTab] = useState('routes')
  const [elapsed, setElapsed] = useState(0)
  const timerRef = useRef(null)

  useEffect(() => {
    if (loading) {
      setElapsed(0)
      timerRef.current = setInterval(() => setElapsed(e => e + 0.1), 100)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [loading])

  const handleSearch = async ({ start, end }) => {
    setLoading(true)
    setError(null)
    setData(null)

    try {
      const result = await fetchRouteData(start, end)
      setData(result)
      setActiveTab('routes')
    } catch (err) {
      setError(err.message || 'Something went wrong. Make sure the backend servers are running.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <APIProvider apiKey={GMAPS_KEY}>
      <div className="min-h-screen">
        <TopBar onSearch={handleSearch} loading={loading} />
        <TabBar activeTab={activeTab} onTabChange={setActiveTab} />

        {error && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="max-w-[1400px] mx-auto mt-4 px-4"
          >
            <div className="p-4 bg-red-50/80 backdrop-blur-sm border border-red-200/60 rounded-xl text-sm text-red-700 text-center">
              {error}
            </div>
          </motion.div>
        )}

        <main className="max-w-[1400px] mx-auto px-4 mt-5">
          <AnimatePresence mode="wait">
            {loading ? (
              <LoadingScreen elapsed={elapsed} key="loading" />
            ) : (
              <motion.div key={activeTab}>
                {activeTab === 'routes' && (
                  data ? <RoutesPage data={data} /> : <EmptyState tab="overview" />
                )}
                {activeTab === 'more' && <MorePlaceholder />}
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>
    </APIProvider>
  )
}

function LoadingScreen({ elapsed }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3 }}
      className="flex flex-col items-center justify-center py-32"
    >
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
        className="mb-6"
      >
        <Loader2 className="h-10 w-10 text-neutral-400" />
      </motion.div>

      <h2 className="text-lg font-semibold text-neutral-700 mb-2">Analyzing routes...</h2>
      <p className="text-sm text-neutral-400 mb-4">
        Checking safety scores, transit options & fares
      </p>

      <div className="tabular-nums text-3xl font-bold text-neutral-800">
        {elapsed.toFixed(1)}<span className="text-lg text-neutral-400 ml-1">s</span>
      </div>

      <div className="mt-6 flex gap-2">
        {['Crime data', 'SEPTA stops', 'Fare estimates'].map((step, i) => (
          <motion.div
            key={step}
            initial={{ opacity: 0.3 }}
            animate={{ opacity: elapsed > i * 3 ? 1 : 0.3 }}
            className="text-[10px] font-medium text-neutral-400 bg-neutral-100 px-2.5 py-1 rounded-full"
          >
            {step}
          </motion.div>
        ))}
      </div>
    </motion.div>
  )
}

function MorePlaceholder() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex flex-col items-center justify-center py-32"
    >
      <div className="flex items-center justify-center w-16 h-16 rounded-2xl bg-neutral-100 mb-5">
        <Construction className="h-7 w-7 text-neutral-400" />
      </div>
      <h3 className="text-lg font-semibold text-neutral-700 mb-2">Coming Soon</h3>
      <p className="text-sm text-neutral-500 text-center max-w-sm">
        This section is under construction. More features will be added here.
      </p>
    </motion.div>
  )
}
