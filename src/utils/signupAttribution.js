const KEY = 'pondero:signup-attribution'
const fields = ['source', 'medium', 'campaign', 'term', 'content']

export function readSignupAttribution() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY)) ?? { source: 'direct' }
  } catch {
    return { source: 'direct' }
  }
}

export function captureSignupAttribution(search) {
  const params = new URLSearchParams(search)
  const attribution = Object.fromEntries(fields.flatMap(field => {
    const value = params.get(`utm_${field}`)?.trim().slice(0, 120)
    return value ? [[field, value]] : []
  }))
  if (!Object.keys(attribution).length) return
  try {
    if (!sessionStorage.getItem(KEY)) {
      sessionStorage.setItem(KEY, JSON.stringify({ source: 'campaign', ...attribution }))
    }
  } catch {
    // Registration remains available if browser storage is disabled.
  }
}

export function clearSignupAttribution() {
  try { sessionStorage.removeItem(KEY) } catch { /* Browser storage is optional. */ }
}
