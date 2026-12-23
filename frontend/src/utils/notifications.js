const READ_STORAGE_KEY = 'dronewatch_read_alert_keys_v1'

export function buildAlertKey(alert, origin = 'historical') {
  return [
    alert.scenario_id || '',
    alert.rule_name || '',
    alert.zone || '',
    alert.object_type || '',
    alert.triggered_frame_id || '',
    alert.event_id || alert.alert_id || '',
    origin,
  ].join('::')
}

export function loadReadKeys() {
  try {
    const raw = window.localStorage.getItem(READ_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set()
  } catch {
    return new Set()
  }
}

export function saveReadKeys(keySet) {
  try {
    window.localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(Array.from(keySet).slice(-500)))
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function toNotification(alert, origin = 'historical', readKeys = new Set()) {
  const key = buildAlertKey(alert, origin)
  return {
    key,
    alert,
    origin, // 'historical' | 'live_ingest' | 'simulation'
    severity: alert.severity || 'high',
    createdAt: new Date().toISOString(),
    read: origin === 'historical' ? readKeys.has(key) : false,
  }
}

export function originBadge(origin) {
  if (origin === 'simulation') {
    return {
      label: 'SIMULATION',
      className: 'border-dashed border-amber-400 bg-amber-50 text-amber-800',
    }
  }
  if (origin === 'live_ingest') {
    return {
      label: 'NEW INGEST',
      className: 'border-red-300 bg-red-50 text-red-700',
    }
  }
  return {
    label: 'HISTORICAL',
    className: 'border-[#dbd0bd] bg-[#f5f1e8] text-[#575248]',
  }
}
