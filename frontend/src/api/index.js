const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080'

export async function fetchRouteData(start, end) {
  const url = `${API_BASE}/api/route`
  console.debug('[API] POST', url, { start, end })

  let res
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ start, end }),
    })
  } catch (networkErr) {
    console.error('[API] Network error — is the backend running?', networkErr)
    throw new Error(`Cannot reach backend at ${API_BASE}. Is the server running?`)
  }

  console.debug('[API] Response status:', res.status, res.statusText)

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    console.error('[API] Error response body:', body)
    throw new Error(body.detail || `Route analysis failed (HTTP ${res.status})`)
  }

  const data = await res.json()
  console.debug('[API] Response data keys:', Object.keys(data))
  console.debug('[API] safety available:', data.safety?.available, '| transit available:', data.transit?.available)
  console.debug('[API] route coords count:', data.safety?.walking_route?.polyline_coordinates?.length ?? 0)
  console.debug('[API] danger zones:', data.safety?.danger_zones?.length ?? 0)
  return data
}
