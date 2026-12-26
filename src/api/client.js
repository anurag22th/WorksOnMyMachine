const BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
const TOKEN_KEY = 'scholarone_token'

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore storage errors
  }
}

export function apiUrl(path) {
  // In dev with Vite proxy, prefer relative /api paths unless an explicit base URL is different
  if (!BASE) return path
  return `${BASE}${path}`
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, headers = {}, isFormData = false, rawResponse = false } = options
  const token = getToken()
  const finalHeaders = { ...headers }
  if (token && !finalHeaders.Authorization) {
    finalHeaders.Authorization = `Bearer ${token}`
  }
  if (body && !isFormData && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json'
  }

  const res = await fetch(apiUrl(path), {
    method,
    headers: finalHeaders,
    body: isFormData ? body : body ? JSON.stringify(body) : undefined,
    credentials: 'include',
  })

  if (rawResponse) {
    if (!res.ok) {
      let msg = `Request failed (${res.status})`
      try {
        const err = await res.json()
        msg = err.detail || msg
      } catch {
        // ignore
      }
      const error = new Error(msg)
      error.status = res.status
      throw error
    }
    return res
  }

  let data = null
  const text = await res.text()
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = { raw: text }
    }
  }

  if (!res.ok) {
    const detail = data?.detail
    const msg = Array.isArray(detail)
      ? detail.map((d) => d.msg || String(d)).join('; ')
      : detail || `Request failed (${res.status})`
    const error = new Error(msg)
    error.status = res.status
    error.data = data
    throw error
  }
  return data
}

export async function downloadProtectedFile(path, filename = 'download') {
  const res = await apiRequest(path, { rawResponse: true })
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export async function fetchProtectedBlobUrl(path) {
  const res = await apiRequest(path, { rawResponse: true })
  const blob = await res.blob()
  return { url: URL.createObjectURL(blob), type: blob.type }
}
