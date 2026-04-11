import { useState } from 'react'
import { motion } from 'framer-motion'
import { Navigation, MapPin, ArrowRight } from 'lucide-react'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'

export function SearchPanel({ onSearch, loading }) {
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')

  const handleSubmit = (e) => {
    e.preventDefault()
    if (start.trim() && end.trim()) {
      onSearch({ start: start.trim(), end: end.trim() })
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.2, ease: [0.25, 0.46, 0.45, 0.94] }}
      className="w-full max-w-lg mx-auto glass-strong rounded-2xl p-6"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="relative">
          <div className="absolute left-[21px] top-[24px] bottom-[24px] w-px bg-neutral-200 z-0 pointer-events-none" />
          <div className="relative z-10 space-y-3">
            <Input
              icon={Navigation}
              placeholder="Starting point (e.g. 30th Street Station)"
              value={start}
              onChange={e => setStart(e.target.value)}
            />
            <Input
              icon={MapPin}
              placeholder="Destination (e.g. City Hall)"
              value={end}
              onChange={e => setEnd(e.target.value)}
            />
          </div>
        </div>

        <Button
          type="submit"
          disabled={!start.trim() || !end.trim() || loading}
          className="w-full mt-2"
          size="lg"
        >
          {loading ? (
            <span className="flex items-center gap-2.5">
              <motion.span
                animate={{ rotate: 360 }}
                transition={{ repeat: Infinity, duration: 0.8, ease: 'linear' }}
                className="inline-block h-4 w-4 border-2 border-white/30 border-t-white rounded-full"
              />
              Analyzing routes &amp; safety...
            </span>
          ) : (
            <span className="flex items-center gap-2">
              Analyze Route
              <ArrowRight className="h-4 w-4" />
            </span>
          )}
        </Button>
      </form>
    </motion.div>
  )
}
