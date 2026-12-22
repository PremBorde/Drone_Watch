export const SCHEMATIC_ZONES = ['main_gate', 'emergency_exit', 'courtyard', 'parking_lot']

export function formatIst(iso, includeDate = true) {
  if (!iso) return '—'
  try {
    const opts = {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }
    if (includeDate) {
      opts.month = 'short'
      opts.day = '2-digit'
    }
    return new Intl.DateTimeFormat('en-IN', opts).format(new Date(iso))
  } catch {
    return iso
  }
}

export function formatZone(zone) {
  if (!zone) return 'Unknown location'
  const clean = String(zone).replaceAll('_', ' ').trim()
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

export function formatSourceLabel(source) {
  if (source === 'simulated') return 'Simulation'
  if (source === 'prerecorded') return 'Prerecorded video'
  if (source === 'reviewer_input') return 'Reviewer input'
  if (source === 'live') return 'Live telemetry'
  return 'Mixed sources'
}

export function formatIncidentTitle(alert) {
  if (!alert) return 'Incident'
  if (alert.rule_name === 'blocked_emergency_exit') {
    return 'Blocked emergency exit'
  }
  if (alert.rule_name === 'loitering') {
    return 'Person loitering'
  }
  // Remove redundant parenthesized zone suffix if present
  const raw = String(alert.title || 'Security alert')
  const idx = raw.indexOf(' (')
  return idx > 0 ? raw.slice(0, idx) : raw
}

export function severityRank(severity) {
  if (severity === 'critical') return 0
  if (severity === 'high') return 1
  if (severity === 'medium') return 2
  return 3
}

export function sortAlertsByPriority(alerts) {
  return [...(alerts || [])].sort((a, b) => {
    const diff = severityRank(a.severity) - severityRank(b.severity)
    if (diff !== 0) return diff
    return new Date(b.triggered_at).getTime() - new Date(a.triggered_at).getTime()
  })
}

export function formatDuration(seconds) {
  if (seconds === undefined || seconds === null || Number.isNaN(Number(seconds))) return '—'
  const s = Math.round(Number(seconds))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s % 60
  return rem > 0 ? `${m}m ${rem}s (${s}s)` : `${m}m (${s}s)`
}

export function buildReplayExplanation(alert, eventsById, thresholds) {
  const threshold =
    alert.rule_name === 'loitering'
      ? thresholds.loitering_threshold_seconds
      : thresholds.blocked_exit_threshold_seconds
  const linkedEvent = eventsById.get(alert.event_id)
  const totalDwell =
    linkedEvent !== undefined ? Math.round(linkedEvent.observed_dwell_seconds) : null

  if (totalDwell !== null && totalDwell < threshold) {
    const shortfall = threshold - totalDwell
    return `Visit lasted ${totalDwell}s and ended ${shortfall}s before the ${threshold}s threshold.`
  }
  if (alert.dwell_seconds !== undefined && alert.dwell_seconds < threshold) {
    const shortfall = Math.round(threshold - alert.dwell_seconds)
    return `Observed dwell (${Math.round(alert.dwell_seconds)}s) ended ${shortfall}s before the ${threshold}s threshold.`
  }
  return `No longer meets the ${threshold}s threshold (previously triggered at ${alert.triggered_frame_id}).`
}
