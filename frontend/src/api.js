async function requestJson(url, options = {}) {
  const res = await fetch(url, options)
  const contentType = res.headers.get('content-type') || ''
  const data = contentType.includes('application/json') ? await res.json() : await res.text()
  if (!res.ok) {
    const detail = typeof data === 'object' && data?.detail ? data.detail : `HTTP ${res.status}`
    throw new Error(detail)
  }
  return data
}

export function fetchHealth() {
  return requestJson('/api/health')
}

export function fetchScenarios() {
  return requestJson('/api/scenarios')
}

export function searchData(params = {}) {
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      qs.set(k, String(v).trim())
    }
  })
  const query = qs.toString()
  return requestJson(`/api/search${query ? `?${query}` : ''}`)
}

export function replayWithThresholds(payload) {
  return requestJson('/api/replay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function ingestScenarioJson(rawJsonString) {
  return requestJson('/api/scenarios/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: rawJsonString,
  })
}

export function fetchFramesPage(params = {}) {
  const qs = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      qs.set(k, String(v).trim())
    }
  })
  const query = qs.toString()
  return requestJson(`/api/frames${query ? `?${query}` : ''}`)
}

export function fetchFramesForScenario(scenarioId, limit = 500, includeObservations = false) {
  return fetchFramesPage({
    scenario_id: scenarioId,
    limit,
    include_observations: includeObservations ? 'true' : undefined,
  })
}

export function fetchEventsForScenario(scenarioId) {
  const qs = scenarioId ? `?scenario_id=${encodeURIComponent(scenarioId)}` : ''
  return requestJson(`/api/events${qs}`)
}

export function fetchSummary(scenarioId, apiKeyOverride = '') {
  const qs = scenarioId ? `?scenario_id=${encodeURIComponent(scenarioId)}` : ''
  const headers = apiKeyOverride ? { 'X-Gemini-API-Key': apiKeyOverride } : undefined
  return requestJson(`/api/agent/summary${qs}`, headers ? { headers } : {})
}

export function askAnalyst(payload, apiKeyOverride = '') {
  const headers = { 'Content-Type': 'application/json' }
  if (apiKeyOverride) headers['X-Gemini-API-Key'] = apiKeyOverride
  return requestJson('/api/agent/ask', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
}

export function fetchVoiceStatus() {
  return requestJson('/api/voice/status')
}

export async function transcribeAudioBlob(blob, filename = 'recording.webm') {
  const form = new FormData()
  form.append('file', blob, filename)
  return requestJson('/api/voice/transcribe', {
    method: 'POST',
    body: form,
  })
}

export async function synthesizeSpeechBlob(text) {
  const res = await fetch('/api/voice/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (!res.ok) {
    const contentType = res.headers.get('content-type') || ''
    const data = contentType.includes('application/json') ? await res.json() : await res.text()
    const detail = typeof data === 'object' && data?.detail ? data.detail : `HTTP ${res.status}`
    throw new Error(detail)
  }
  return res.blob()
}
