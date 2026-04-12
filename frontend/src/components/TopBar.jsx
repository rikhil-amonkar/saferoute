import { motion } from 'framer-motion'
import { Shield, Navigation, MapPin, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PlacesAutocompleteField } from '@/components/PlacesAutocompleteField'

export function TopBar({ start, end, onStartChange, onEndChange, onSearch, loading, onLogoClick }) {
  const handleSubmit = (e) => {
    e.preventDefault()
    if (start.trim() && end.trim() && !loading) {
      onSearch({ start: start.trim(), end: end.trim() })
    }
  }

  const isValid = start.trim() && end.trim()

  return (
    <motion.header
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="sticky top-0 z-50 overflow-visible glass-strong border-b border-neutral-200/40"
    >
      <div className="max-w-[1400px] mx-auto px-4 py-3">
        <form onSubmit={handleSubmit} className="flex items-center gap-3">
          <button
            type="button"
            onClick={onLogoClick}
            className="flex items-center gap-2 flex-shrink-0 rounded-lg px-1 py-0.5 -ml-1 text-left transition-colors hover:bg-neutral-100/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
            title="Back to start"
            aria-label="SafeRoute home — return to first screen"
          >
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-neutral-900 text-white">
              <Shield className="h-4 w-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-neutral-900 hidden sm:block">
              SafeRoute
            </span>
          </button>

          <div className="flex items-center gap-2 flex-1 min-w-0">
            <PlacesAutocompleteField
              id="saferoute-start"
              value={start}
              onChange={onStartChange}
              placeholder="Start"
              icon={Navigation}
              disabled={loading}
            />
            <PlacesAutocompleteField
              id="saferoute-end"
              value={end}
              onChange={onEndChange}
              placeholder="Destination"
              icon={MapPin}
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            disabled={!isValid || loading}
            className={cn(
              'flex items-center justify-center h-9 px-4 rounded-lg text-sm font-medium flex-shrink-0',
              'transition-all duration-200',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400',
              'disabled:opacity-40 disabled:pointer-events-none',
              'bg-neutral-900 text-white hover:bg-neutral-800 active:bg-neutral-950'
            )}
          >
            {loading ? (
              <motion.span
                animate={{ rotate: 360 }}
                transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }}
                className="inline-block h-4 w-4 border-2 border-white/30 border-t-white rounded-full"
              />
            ) : (
              <span className="flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Analyze</span>
              </span>
            )}
          </button>
        </form>
      </div>
    </motion.header>
  )
}
