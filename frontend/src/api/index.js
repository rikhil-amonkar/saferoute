const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080'

export async function fetchRouteData(start, end) {
  const res = await fetch(`${API_BASE}/api/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ start, end }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.detail || 'Route analysis failed')
  }
  return res.json()
}
