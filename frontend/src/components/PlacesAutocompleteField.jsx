import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  APILoadingStatus,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMapsLibrary,
} from '@vis.gl/react-google-maps'
import { cn } from '@/lib/utils'

/** Philadelphia metro bias (matches typical SEPTA / SafeRoute usage) */
const LOCATION_BIAS = {
  north: 40.14,
  south: 39.78,
  east: -74.92,
  west: -75.42,
}

const MAX_RESULTS = 5
const DEBOUNCE_MS = 220

function getPhillyLatLngBounds() {
  if (typeof google === 'undefined') return null
  return new google.maps.LatLngBounds(
    new google.maps.LatLng(LOCATION_BIAS.south, LOCATION_BIAS.west),
    new google.maps.LatLng(LOCATION_BIAS.north, LOCATION_BIAS.east)
  )
}

/**
 * Google Places Autocomplete (AutocompleteService) with custom dropdown.
 * Requires APIProvider + Places library (loaded via useMapsLibrary).
 */
export function PlacesAutocompleteField({
  value,
  onChange,
  placeholder,
  icon: Icon,
  id,
  disabled,
  className,
}) {
  const isLoaded = useApiIsLoaded()
  const apiStatus = useApiLoadingStatus()
  const placesLib = useMapsLibrary('places')
  const service = useMemo(() => {
    if (!isLoaded || !placesLib || typeof google === 'undefined') return null
    try {
      return new google.maps.places.AutocompleteService()
    } catch {
      return null
    }
  }, [isLoaded, placesLib])

  const [open, setOpen] = useState(false)
  const [predictions, setPredictions] = useState([])
  const [highlight, setHighlight] = useState(0)
  const [placesHint, setPlacesHint] = useState(null)
  const debounceRef = useRef(null)
  const wrapRef = useRef(null)
  const listboxId = `${id}-predictions`

  const fetchPredictions = useCallback(
    (input) => {
      if (!service || !input.trim()) {
        setPredictions([])
        setPlacesHint(null)
        return
      }

      const bounds = getPhillyLatLngBounds()
      const PlacesStatus = google.maps.places.PlacesServiceStatus

      const hintForStatus = (status) => {
        if (status === PlacesStatus.REQUEST_DENIED) {
          return (
            'Places API denied this key. In Google Cloud: enable “Places API” (and billing), use a ' +
            'Browser key or unrestricted key, and under Key restrictions → Website restrictions add ' +
            'http://localhost:5173/* (and your production URL).'
          )
        }
        if (status === PlacesStatus.INVALID_REQUEST) {
          return (
            'Places returned INVALID_REQUEST (malformed query). Open the browser console for details.'
          )
        }
        if (status === PlacesStatus.OVER_QUERY_LIMIT) {
          return 'Places quota exceeded. Try again later.'
        }
        if (status === PlacesStatus.ZERO_RESULTS) {
          return null
        }
        return `Places error: ${status}`
      }

      const applyResults = (results, status) => {
        if (status === PlacesStatus.OK && results?.length) {
          setPlacesHint(null)
          setPredictions(results.slice(0, MAX_RESULTS))
          setHighlight(0)
          return
        }

        setPredictions([])

        if (status !== PlacesStatus.ZERO_RESULTS) {
          console.error('[PlacesAutocomplete]', { status, inputPreview: input.slice(0, 60) })
        }

        setPlacesHint(hintForStatus(status))
      }

      /**
       * Try progressively simpler requests. REQUEST_DENIED will fail on all; INVALID_REQUEST
       * often clears once optional fields are removed.
       */
      const run = (step) => {
        /** @type {google.maps.places.AutocompletionRequest} */
        let request
        if (step === 0 && bounds) {
          request = {
            input,
            componentRestrictions: { country: 'us' },
            locationBias: bounds,
          }
        } else if (step === 1) {
          request = {
            input,
            componentRestrictions: { country: 'us' },
          }
        } else {
          request = { input }
        }

        service.getPlacePredictions(request, (results, status) => {
          if (status === PlacesStatus.INVALID_REQUEST && step < 2) {
            run(step + 1)
            return
          }
          applyResults(results, status)
        })
      }

      run(0)
    },
    [service]
  )

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  useEffect(() => {
    const onDocDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocDown)
    return () => document.removeEventListener('mousedown', onDocDown)
  }, [])

  const valueRef = useRef(value)
  valueRef.current = value

  /** When the Places service becomes ready, fetch once if the input already has text. */
  useEffect(() => {
    if (!service) return
    const v = valueRef.current.trim()
    if (!v) return
    fetchPredictions(v)
    setOpen(true)
  }, [service, fetchPredictions])

  const handleChange = (e) => {
    const v = e.target.value
    onChange(v)
    if (!service) return
    clearTimeout(debounceRef.current)
    debounceRef.current = window.setTimeout(() => {
      fetchPredictions(v)
      setOpen(true)
    }, DEBOUNCE_MS)
  }

  const applyPrediction = (p) => {
    onChange(p.description)
    setPredictions([])
    setOpen(false)
  }

  const onKeyDown = (e) => {
    if (!open || predictions.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => (h + 1) % predictions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => (h - 1 + predictions.length) % predictions.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      applyPrediction(predictions[highlight])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const onFocus = () => {
    if (service && value.trim()) {
      fetchPredictions(value)
      setOpen(true)
    }
  }

  const mapsLoadError =
    apiStatus === APILoadingStatus.AUTH_FAILURE || apiStatus === APILoadingStatus.FAILED
  const mapsLoading = apiStatus === APILoadingStatus.LOADING || apiStatus === APILoadingStatus.NOT_LOADED
  /** Avoid duplicate banners when two fields mount under the same APIProvider */
  const showGlobalMapsStatus = id === 'saferoute-start'

  return (
    <div ref={wrapRef} className={cn('relative flex-1 min-w-0', className)}>
      {showGlobalMapsStatus && mapsLoadError && (
        <p className="mb-1 text-[11px] text-amber-800 bg-amber-50/90 border border-amber-200/80 rounded px-2 py-1">
          Google Maps failed to load. Check <code className="text-[10px]">VITE_GOOGLE_MAPS_API_KEY</code>, billing,
          and referrers for <code className="text-[10px]">localhost</code>.
        </p>
      )}
      <div className="relative">
        {Icon && (
          <Icon className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400 pointer-events-none z-[1]" />
        )}
        <input
          id={id}
          type="text"
          value={value}
          onChange={handleChange}
          onKeyDown={onKeyDown}
          onFocus={onFocus}
          placeholder={placeholder}
          disabled={disabled}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          className={cn(
            'w-full h-9 rounded-lg border border-neutral-200/80 bg-white/60 backdrop-blur-sm',
            Icon && 'pl-8 pr-3',
            !Icon && 'px-3',
            'text-sm text-neutral-900 placeholder:text-neutral-400',
            'focus:outline-none focus:ring-2 focus:ring-neutral-200 focus:border-transparent',
            'transition-all duration-200'
          )}
        />
        {open && predictions.length > 0 && (
          <ul
            id={listboxId}
            role="listbox"
            className={cn(
              'absolute left-0 right-0 top-full z-[100] mt-1 max-h-48 overflow-y-auto rounded-lg border border-neutral-200/90 bg-white py-1 shadow-lg',
              'text-sm'
            )}
          >
          {predictions.map((p, i) => {
            const main = p.structured_formatting?.main_text ?? p.description
            const secondary = p.structured_formatting?.secondary_text
            const active = i === highlight
            return (
              <li key={p.place_id} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={cn(
                    'flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left transition-colors',
                    active ? 'bg-neutral-100' : 'bg-white hover:bg-neutral-100'
                  )}
                  onMouseEnter={() => setHighlight(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyPrediction(p)}
                >
                  <span className="font-medium text-neutral-900">{main}</span>
                  {secondary ? (
                    <span className="text-xs text-neutral-500 line-clamp-2">{secondary}</span>
                  ) : null}
                </button>
              </li>
            )
          })}
          </ul>
        )}
      </div>
      {showGlobalMapsStatus && mapsLoading && !mapsLoadError && (
        <p className="mt-0.5 text-[10px] text-neutral-400">Loading address suggestions…</p>
      )}
      {placesHint && !mapsLoadError && (
        <p className="mt-0.5 text-[10px] text-amber-700">{placesHint}</p>
      )}
    </div>
  )
}
