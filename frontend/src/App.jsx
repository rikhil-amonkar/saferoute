import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { APIProvider } from '@vis.gl/react-google-maps'
import { TopBar } from '@/components/TopBar'
import { TabBar } from '@/components/TabBar'
import { EmptyState } from '@/components/EmptyState'
import { fetchRouteData } from '@/api'
import RoutesPage from '@/pages/RoutesPage'
import SafetyBreakdownPage from '@/pages/SafetyBreakdownPage'
import { Loader2, MapPin } from 'lucide-react'
import { normalizeQuery, hashGoogleLocation } from '@/lib/locationHash'
import {
  loadSavedSearchInputs,
  persistSearchInputs,
  clearSavedSearchInputs,
  loadPersistedRouteResult,
  loadPersistedSelectedRouteId,
  persistRouteResult,
  persistSelectedRouteId,
  clearPersistedRouteResult,
} from '@/lib/searchStorage'

const GMAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || ''

export default function App() {
  const [searchStart, setSearchStart] = useState(() => loadSavedSearchInputs().start)
  const [searchEnd, setSearchEnd] = useState(() => loadSavedSearchInputs().end)

  useEffect(() => {
    persistSearchInputs(searchStart, searchEnd)
  }, [searchStart, searchEnd])

  const [data, setData] = useState(() => loadPersistedRouteResult())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [activeTab, setActiveTab] = useState('routes')
  const [elapsed, setElapsed] = useState(0)
  const timerRef = useRef(null)
  /** After a successful analyze: normalized inputs + Google fingerprints for skip-on-repeat */
  const lastSuccessRef = useRef({
    normStart: '',
    normEnd: '',
    startHash: '',
    endHash: '',
  })
  const [cacheNotice, setCacheNotice] = useState(null)
  const cacheNoticeTimerRef = useRef(null)
  /** Synced with Routes sidebar: which option is on the map (also drives Safety breakdown). */
  const [selectedRouteId, setSelectedRouteId] = useState(() => loadPersistedSelectedRouteId())

  /** After refresh: align search bars with the restored trip (matches map + API payload). */
  useLayoutEffect(() => {
    const d = loadPersistedRouteResult()
    if (!d?.query) return
    if (d.query.start) setSearchStart(d.query.start)
    if (d.query.end) setSearchEnd(d.query.end)
  }, [])

  useEffect(() => {
    if (data) persistRouteResult(data)
    else clearPersistedRouteResult()
  }, [data])

  useEffect(() => {
    if (!data) return
    persistSelectedRouteId(selectedRouteId)
  }, [data, selectedRouteId])

  useEffect(() => {
    if (!data?.locations?.start || !data?.locations?.end) return
    lastSuccessRef.current = {
      normStart: normalizeQuery(data.query?.start ?? ''),
      normEnd: normalizeQuery(data.query?.end ?? ''),
      startHash: hashGoogleLocation(data.locations.start),
      endHash: hashGoogleLocation(data.locations.end),
    }
  }, [data])

  useEffect(() => {
    if (loading) {
      setElapsed(0)
      timerRef.current = setInterval(() => setElapsed(e => e + 0.1), 100)
    } else {
      clearInterval(timerRef.current)
    }
    return () => clearInterval(timerRef.current)
  }, [loading])

  const handleLogoClick = () => {
    setData(null)
    setError(null)
    setSelectedRouteId(null)
    setCacheNotice(null)
    setActiveTab('routes')
    setSearchStart('')
    setSearchEnd('')
    clearSavedSearchInputs()
    lastSuccessRef.current = {
      normStart: '',
      normEnd: '',
      startHash: '',
      endHash: '',
    }
  }

  const handleSearch = async ({ start, end }) => {
    const ns = normalizeQuery(start)
    const ne = normalizeQuery(end)
    const prev = lastSuccessRef.current

    const fingerprintsMatch =
      data?.locations?.start &&
      data?.locations?.end &&
      hashGoogleLocation(data.locations.start) === prev.startHash &&
      hashGoogleLocation(data.locations.end) === prev.endHash

    if (
      data &&
      prev.normStart === ns &&
      prev.normEnd === ne &&
      prev.normStart !== '' &&
      fingerprintsMatch
    ) {
      const loc = data.locations
      if (cacheNoticeTimerRef.current) {
        clearTimeout(cacheNoticeTimerRef.current)
      }
      setCacheNotice({
        startHash: prev.startHash,
        endHash: prev.endHash,
        start: loc.start,
        end: loc.end,
      })
      cacheNoticeTimerRef.current = window.setTimeout(() => {
        setCacheNotice(null)
        cacheNoticeTimerRef.current = null
      }, 8000)
      return
    }

    setLoading(true)
    setError(null)
    setCacheNotice(null)
    // Keep existing route data visible until the new response arrives (no flash to empty state)

    try {
      const result = await fetchRouteData(start, end)
      setSelectedRouteId(null)
      setData(result)
      setActiveTab('routes')
    } catch (err) {
      setError(err.message || 'Something went wrong. Make sure the backend servers are running.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <APIProvider
      apiKey={GMAPS_KEY}
      libraries={['places']}
      region="us"
      language="en"
      onError={(err) => {
        console.error('[Google Maps API]', err)
      }}
    >
      <div className="min-h-screen">
        {!String(GMAPS_KEY || '').trim() && (
          <div className="max-w-[1400px] mx-auto px-4 pt-3">
            <div className="rounded-lg border border-red-200 bg-red-50/95 px-3 py-2 text-sm text-red-800">
              Set <code className="text-xs font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in the repo root{' '}
              <code className="text-xs font-mono">.env</code> and restart{' '}
              <code className="text-xs font-mono">npm run dev</code> for address autocomplete.
            </div>
          </div>
        )}
        <TopBar
          start={searchStart}
          end={searchEnd}
          onStartChange={setSearchStart}
          onEndChange={setSearchEnd}
          onSearch={handleSearch}
          loading={loading}
          onLogoClick={handleLogoClick}
        />
        <TabBar activeTab={activeTab} onTabChange={setActiveTab} />

        <AnimatePresence>
          {cacheNotice && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="max-w-[1400px] mx-auto px-4 mt-3"
            >
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/90 backdrop-blur-sm px-4 py-3 text-sm text-emerald-950 shadow-sm">
                <p className="font-semibold text-emerald-900 mb-2">
                  Same locations as your last analysis — cached result (no new request).
                </p>
                <div className="grid gap-2 sm:grid-cols-2 text-xs text-emerald-900/90">
                  <div className="flex gap-2 items-start">
                    <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
                    <div>
                      <span className="font-medium">Start</span>
                      <span className="ml-1 font-mono text-[11px] text-emerald-800">
                        #{cacheNotice.startHash}
                      </span>
                      <div className="text-neutral-600 mt-0.5 tabular-nums">
                        {cacheNotice.start?.coordinates?.lat?.toFixed(5)},{' '}
                        {cacheNotice.start?.coordinates?.lng?.toFixed(5)}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 items-start">
                    <MapPin className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
                    <div>
                      <span className="font-medium">Destination</span>
                      <span className="ml-1 font-mono text-[11px] text-emerald-800">
                        #{cacheNotice.endHash}
                      </span>
                      <div className="text-neutral-600 mt-0.5 tabular-nums">
                        {cacheNotice.end?.coordinates?.lat?.toFixed(5)},{' '}
                        {cacheNotice.end?.coordinates?.lng?.toFixed(5)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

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
            <motion.div key={activeTab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {activeTab === 'routes' && (
                <>
                  {loading && !data && <LoadingScreen elapsed={elapsed} key="initial-load" />}
                  {!loading && !data && <EmptyState tab="overview" />}
                  {data && (
                    <RoutesPage
                      data={data}
                      selectedRouteId={selectedRouteId}
                      onSelectRoute={setSelectedRouteId}
                    />
                  )}
                </>
              )}
              {activeTab === 'safety' && (
                <SafetyBreakdownPage data={data} selectedRouteId={selectedRouteId} />
              )}
            </motion.div>
          </AnimatePresence>
          <AnimatePresence>
            {loading && data && <RefetchOverlay elapsed={elapsed} key="refetch" />}
          </AnimatePresence>
        </main>
      </div>
    </APIProvider>
  )
}

function RefetchOverlay({ elapsed }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-40 flex items-center justify-center p-6 bg-neutral-900/20 backdrop-blur-[2px]"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading updated routes"
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.96, opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-sm rounded-2xl border border-white/60 bg-white/85 px-6 py-5 text-center shadow-2xl backdrop-blur-md"
      >
        <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-neutral-500" />
        <p className="text-sm font-semibold text-neutral-900">Updating your routes…</p>
        <p className="mt-0.5 text-xs text-neutral-500">Safety, transit, and fares</p>
        <p className="mt-3 tabular-nums text-xl font-bold text-neutral-800">
          {elapsed.toFixed(1)}
          <span className="ml-1 text-sm font-semibold text-neutral-400">s</span>
        </p>
      </motion.div>
    </motion.div>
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

