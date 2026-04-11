import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export function StationCombobox({ stations, value, onChange, placeholder, icon: Icon }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const containerRef = useRef(null)
  const inputRef = useRef(null)

  const filtered = stations.filter(s =>
    s.toLowerCase().includes(search.toLowerCase())
  )

  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const handleSelect = (station) => {
    onChange(station)
    setOpen(false)
    setSearch('')
    inputRef.current?.blur()
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        {Icon && (
          <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400 pointer-events-none" />
        )}
        <input
          ref={inputRef}
          value={open ? search : value}
          onChange={(e) => {
            setSearch(e.target.value)
            if (!open) setOpen(true)
          }}
          onFocus={() => {
            setOpen(true)
            setSearch('')
          }}
          placeholder={placeholder}
          className={cn(
            'flex h-12 w-full rounded-xl border border-neutral-200/80 bg-white/60 backdrop-blur-sm',
            'pr-10 py-2 text-sm text-neutral-900 transition-all duration-200',
            'placeholder:text-neutral-400',
            'hover:border-neutral-300 hover:bg-white/70',
            'focus:outline-none focus:ring-2 focus:ring-neutral-200 focus:border-transparent focus:bg-white/80',
            Icon ? 'pl-10' : 'pl-4'
          )}
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && (
            <button
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
                setSearch('')
                inputRef.current?.focus()
              }}
              className="p-0.5 rounded-md hover:bg-neutral-100 transition-colors"
            >
              <X className="h-3.5 w-3.5 text-neutral-400" />
            </button>
          )}
          <ChevronDown className={cn(
            'h-3.5 w-3.5 text-neutral-400 transition-transform duration-200',
            open && 'rotate-180'
          )} />
        </div>
      </div>

      <AnimatePresence>
        {open && filtered.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className={cn(
              'absolute z-50 mt-1.5 w-full max-h-56 overflow-y-auto rounded-xl',
              'bg-white/92 backdrop-blur-2xl border border-neutral-200/60',
              'shadow-glass-lg scrollbar-hide'
            )}
          >
            <div className="py-1">
              {filtered.map(station => (
                <button
                  key={station}
                  onClick={() => handleSelect(station)}
                  className={cn(
                    'flex w-full items-center px-4 py-2.5 text-sm text-left',
                    'transition-colors duration-100',
                    'hover:bg-neutral-100/80',
                    value === station && 'bg-neutral-50 font-medium text-neutral-900'
                  )}
                >
                  {station}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
