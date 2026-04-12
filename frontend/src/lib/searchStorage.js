const KEY_START = 'saferoute_start'
const KEY_END = 'saferoute_end'

/** Full last `/api/route` JSON so refresh keeps map + routes + safety tab. */
const KEY_LAST_RESULT = 'saferoute_last_result'
const KEY_SELECTED_ROUTE = 'saferoute_selected_route_id'

export function loadSavedSearchInputs() {
  if (typeof window === 'undefined') return { start: '', end: '' }
  try {
    return {
      start: localStorage.getItem(KEY_START) ?? '',
      end: localStorage.getItem(KEY_END) ?? '',
    }
  } catch {
    return { start: '', end: '' }
  }
}

export function persistSearchInputs(start, end) {
  try {
    localStorage.setItem(KEY_START, start)
    localStorage.setItem(KEY_END, end)
  } catch {
    /* ignore quota / private mode */
  }
}

export function clearSavedSearchInputs() {
  try {
    localStorage.removeItem(KEY_START)
    localStorage.removeItem(KEY_END)
  } catch {
    /* ignore */
  }
}

export function loadPersistedRouteResult() {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(KEY_LAST_RESULT)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    if (!parsed.locations?.start?.coordinates || !parsed.locations?.end?.coordinates) return null
    return parsed
  } catch {
    try {
      localStorage.removeItem(KEY_LAST_RESULT)
    } catch {
      /* ignore */
    }
    return null
  }
}

export function loadPersistedSelectedRouteId() {
  if (typeof window === 'undefined') return null
  try {
    const id = localStorage.getItem(KEY_SELECTED_ROUTE)
    return id && String(id).trim() ? String(id).trim() : null
  } catch {
    return null
  }
}

export function persistRouteResult(data) {
  try {
    localStorage.setItem(KEY_LAST_RESULT, JSON.stringify(data))
  } catch (e) {
    console.warn('[SafeRoute] Could not persist route result (quota or private mode)', e)
  }
}

export function persistSelectedRouteId(routeId) {
  try {
    if (routeId) localStorage.setItem(KEY_SELECTED_ROUTE, routeId)
    else localStorage.removeItem(KEY_SELECTED_ROUTE)
  } catch {
    /* ignore */
  }
}

export function clearPersistedRouteResult() {
  try {
    localStorage.removeItem(KEY_LAST_RESULT)
    localStorage.removeItem(KEY_SELECTED_ROUTE)
  } catch {
    /* ignore */
  }
}
