import { Component, useMemo, useEffect, useState, useCallback } from 'react'
import { Map, useMap, useApiIsLoaded, Polyline, Circle } from '@vis.gl/react-google-maps'
import { motion } from 'framer-motion'
import { Maximize2 } from 'lucide-react'

const mapStyles = [
  { elementType: 'geometry', stylers: [{ color: '#f5f5f5' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#bdbdbd' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f5f5f5' }] },
  { featureType: 'administrative.land_parcel', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#e0e0e0' }] },
  { featureType: 'road', elementType: 'labels', stylers: [{ visibility: 'simplified' }] },
  { featureType: 'road.arterial', elementType: 'labels.text.fill', stylers: [{ color: '#9e9e9e' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#dadada' }] },
  { featureType: 'road.local', elementType: 'labels.text.fill', stylers: [{ color: '#bdbdbd' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#c9d6df' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#9e9e9e' }] },
]

class MapErrorBoundary extends Component {
  state = { hasError: false }
  static getDerivedStateFromError() { return { hasError: true } }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center bg-red-50 rounded-2xl p-6 h-full">
          <p className="text-sm font-medium text-red-700">Map rendering error</p>
        </div>
      )
    }
    return this.props.children
  }
}

function parseCoords(polyCoords) {
  if (!polyCoords || polyCoords.length === 0) return null
  return polyCoords.map(([lng, lat]) => ({ lat, lng }))
}

function parseSegments(segs) {
  if (!segs || segs.length === 0) return null
  return segs
    .filter(s => s.coordinates && s.coordinates.length >= 2)
    .map(s => ({ mode: s.mode, coords: s.coordinates.map(([lng, lat]) => ({ lat, lng })) }))
}

function isNearWalking(zone, walkSegs, threshold = 0.003) {
  if (!walkSegs || walkSegs.length === 0) return true
  for (const seg of walkSegs) {
    for (const pt of seg.coords) {
      if (Math.abs(pt.lat - zone.center.lat) < threshold && Math.abs(pt.lng - zone.center.lng) < threshold) return true
    }
  }
  return false
}

function metersPerPixelAtZoom(lat, zoom) {
  return (156543.03392 * Math.cos(lat * Math.PI / 180)) / Math.pow(2, zoom)
}

const FIT_PADDING = { top: 48, right: 48, bottom: 48, left: 48 }

function fitMapToCoords(map, allCoords) {
  if (!map || !allCoords || allCoords.length === 0) return
  try {
    if (typeof google === 'undefined' || !google.maps) return
    const bounds = new google.maps.LatLngBounds()
    allCoords.forEach((c) => bounds.extend(c))
    map.fitBounds(bounds, FIT_PADDING)
  } catch {}
}

function BoundsController({ allCoords }) {
  const map = useMap()
  useEffect(() => {
    fitMapToCoords(map, allCoords)
  }, [map, allCoords])
  return null
}

function RefitRouteButton({ allCoords }) {
  const map = useMap()
  const onClick = useCallback(() => {
    fitMapToCoords(map, allCoords)
  }, [map, allCoords])

  if (!allCoords || allCoords.length === 0) return null

  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute top-3 right-3 z-10 flex items-center gap-1.5 rounded-lg border border-neutral-200/90 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-neutral-800 shadow-md backdrop-blur-sm transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400"
      title="Fit route and markers in view"
      aria-label="Fit route and markers in view"
    >
      <Maximize2 className="h-3.5 w-3.5 shrink-0" />
      <span className="hidden sm:inline">Fit view</span>
    </button>
  )
}

function useZoomRadius(defaultPixels = 8) {
  const map = useMap()
  const [radius, setRadius] = useState(20)

  const update = useCallback(() => {
    if (!map) return
    const zoom = map.getZoom()
    const center = map.getCenter()
    if (!zoom || !center) return
    const mpp = metersPerPixelAtZoom(center.lat(), zoom)
    setRadius(Math.max(2, mpp * defaultPixels))
  }, [map, defaultPixels])

  useEffect(() => {
    if (!map) return
    update()
    const listener = map.addListener('zoom_changed', update)
    return () => listener?.remove?.() || google.maps.event.removeListener(listener)
  }, [map, update])

  return radius
}

function MapContent({ segments, coords, zones, startCoord, endCoord, hasSegments, isRideshare, rideshareCoords, allCoords }) {
  const markerRadius = useZoomRadius(8)

  return (
    <>
      <BoundsController allCoords={allCoords} />
      <RefitRouteButton allCoords={allCoords} />

      {isRideshare && rideshareCoords && rideshareCoords.length > 1 && (
        <>
          <Polyline path={rideshareCoords} strokeColor="#11111115" strokeWeight={10} strokeOpacity={1} zIndex={1} />
          <Polyline path={rideshareCoords} strokeColor="#111111" strokeWeight={4} strokeOpacity={0.7} zIndex={2} />
        </>
      )}

      {isRideshare && (!rideshareCoords || rideshareCoords.length < 2) && startCoord && endCoord && (
        <Polyline path={[startCoord, endCoord]} strokeColor="#111111" strokeWeight={3} strokeOpacity={0.3} zIndex={1} />
      )}

      {!isRideshare && hasSegments && segments.map((seg, i) => (
        seg.mode === 'walking' ? (
          <div key={`w-${i}`}>
            <Polyline path={seg.coords} strokeColor="#16a34a20" strokeWeight={10} strokeOpacity={1} zIndex={3} />
            <Polyline path={seg.coords} strokeColor="#16a34a" strokeWeight={5} strokeOpacity={0.9} zIndex={4} />
          </div>
        ) : (
          <div key={`r-${i}`}>
            <Polyline path={seg.coords} strokeColor="#11111110" strokeWeight={10} strokeOpacity={1} zIndex={1} />
            <Polyline path={seg.coords} strokeColor="#111111" strokeWeight={4} strokeOpacity={0.7} zIndex={2} />
          </div>
        )
      ))}

      {!isRideshare && !hasSegments && coords && (
        <>
          <Polyline path={coords} strokeColor="#16a34a20" strokeWeight={10} strokeOpacity={1} zIndex={3} />
          <Polyline path={coords} strokeColor="#16a34a" strokeWeight={5} strokeOpacity={0.9} zIndex={4} />
        </>
      )}

      {!isRideshare && zones.map((z, i) => (
        <Circle
          key={i}
          center={{ lat: z.center.lat, lng: z.center.lng }}
          radius={z.radius_m || 50}
          strokeColor="#ef4444"
          strokeWeight={1}
          strokeOpacity={0.4}
          fillColor="#ef4444"
          fillOpacity={0.12}
          zIndex={5}
          clickable={false}
        />
      ))}

      {startCoord && (
        <Circle center={startCoord} radius={markerRadius} strokeColor="#16a34a" strokeWeight={3} strokeOpacity={1} fillColor="#ffffff" fillOpacity={1} zIndex={10} clickable={false} />
      )}
      {endCoord && (
        <Circle center={endCoord} radius={markerRadius} strokeColor="#111111" strokeWeight={3} strokeOpacity={1} fillColor="#111111" fillOpacity={1} zIndex={10} clickable={false} />
      )}
    </>
  )
}

export function RouteMap({
  polylineCoordinates,
  routeSegments,
  dangerZones = [],
  locations,
  isTransit = false,
  isRideshare = false,
  ridesharePolyline,
  className = '',
}) {
  const apiIsLoaded = useApiIsLoaded()

  const segments = useMemo(() => parseSegments(routeSegments), [routeSegments])
  const coords = useMemo(() => parseCoords(polylineCoordinates), [polylineCoordinates])
  const rideshareCoords = useMemo(() => parseCoords(ridesharePolyline), [ridesharePolyline])

  const hasSegments = segments && segments.length > 0
  const walkSegs = hasSegments ? segments.filter(s => s.mode === 'walking') : null

  const startCoord = locations?.start?.coordinates || null
  const endCoord = locations?.end?.coordinates || null

  const allCoords = useMemo(() => {
    const pts = []
    if (rideshareCoords && rideshareCoords.length > 0) pts.push(...rideshareCoords)
    else if (coords && coords.length > 0) pts.push(...coords)
    else if (hasSegments && segments) pts.push(...segments.flatMap((s) => s.coords))
    if (startCoord) pts.push(startCoord)
    if (endCoord) pts.push(endCoord)
    return pts.length > 0 ? pts : null
  }, [coords, segments, hasSegments, startCoord, endCoord, rideshareCoords])

  const filteredZones = useMemo(() => {
    if (!dangerZones || dangerZones.length === 0) return []
    if (!hasSegments) return dangerZones
    return dangerZones.filter(z => isNearWalking(z, walkSegs))
  }, [dangerZones, hasSegments, walkSegs])
  const center = coords
    ? coords[Math.floor(coords.length / 2)]
    : rideshareCoords
      ? rideshareCoords[Math.floor(rideshareCoords.length / 2)]
      : startCoord || { lat: 39.9526, lng: -75.1652 }

  if (!apiIsLoaded) {
    return (
      <div className={`flex items-center justify-center bg-neutral-100 rounded-2xl ${className}`}>
        <p className="text-sm text-neutral-400">Loading map...</p>
      </div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className={`rounded-2xl overflow-hidden border border-neutral-200/60 relative ${className}`}
    >
      <MapErrorBoundary>
        <Map
          defaultCenter={center}
          defaultZoom={14}
          gestureHandling="cooperative"
          disableDefaultUI
          zoomControl
          clickableIcons={false}
          styles={mapStyles}
          style={{ width: '100%', height: '100%' }}
        >
          <MapContent
            segments={segments}
            coords={coords}
            zones={filteredZones}
            startCoord={startCoord}
            endCoord={endCoord}
            hasSegments={hasSegments}
            isRideshare={isRideshare}
            rideshareCoords={rideshareCoords}
            allCoords={allCoords}
          />
        </Map>
      </MapErrorBoundary>

      {(coords || isRideshare || rideshareCoords) && (
        <div className="absolute bottom-3 left-3 flex flex-col gap-1 bg-white/92 backdrop-blur-sm rounded-lg px-2.5 py-2 shadow-sm border border-neutral-200/60 text-[11px]">
          {isRideshare ? (
            <div className="flex items-center gap-1.5">
              <span className="w-4 h-1 bg-neutral-800 rounded-full" />
              <span className="text-neutral-600 font-medium">Driving route</span>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <span className="w-4 h-1 bg-green-600 rounded-full" />
                <span className="text-neutral-600 font-medium">Walking</span>
              </div>
              {isTransit && (
                <div className="flex items-center gap-1.5">
                  <span className="w-4 h-1 bg-neutral-800 rounded-full" />
                  <span className="text-neutral-600 font-medium">On transit</span>
                </div>
              )}
              {filteredZones.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-400/20 border border-red-400/40" />
                  <span className="text-neutral-600 font-medium">Incident area</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </motion.div>
  )
}
