import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MotionConfig } from 'framer-motion'
import {
  Activity,
  Bot,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Film,
  FlaskConical,
  LayoutDashboard,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  ShieldAlert,
} from 'lucide-react'
import {
  fetchFramesForScenario,
  fetchHealth,
  fetchScenarios,
  ingestScenarioJson,
  replayWithThresholds,
  searchData,
} from './api.js'
import AnalystPanel from './components/AnalystPanel.jsx'
import AnalystWorkspace from './components/AnalystWorkspace.jsx'
import IngestModal from './components/IngestModal.jsx'
import InteractiveTimeline from './components/InteractiveTimeline.jsx'
import InvestigationsView from './components/InvestigationsView.jsx'
import {
  CriticalAlertBanner,
  NotificationBell,
  NotificationToasts,
} from './components/NotificationCenter.jsx'
import PropertySchematic from './components/PropertySchematic.jsx'
import SimulationLabView from './components/SimulationLabView.jsx'
import VideoIntelligence from './components/VideoIntelligence.jsx'
import {
  formatDuration,
  formatIncidentTitle,
  formatIst,
  formatSourceLabel,
  formatZone,
  sortAlertsByPriority,
} from './utils/format.js'
import {
  buildAlertKey,
  loadReadKeys,
  saveReadKeys,
  toNotification,
} from './utils/notifications.js'

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'video', label: 'Video Intelligence', icon: Film },
  { id: 'investigations', label: 'Investigations', icon: Search },
  { id: 'simulation', label: 'Simulation Lab', icon: FlaskConical },
  { id: 'analyst', label: 'AI Analyst', icon: Bot },
]

export default function App() {
  const [activePage, setActivePage] = useState('overview')
  const [rightOpen, setRightOpen] = useState(true)
  const [rightTab, setRightTab] = useState('incidents') // incidents | evidence | analyst

  const [health, setHealth] = useState(null)
  const [scenarios, setScenarios] = useState([])
  const [selectedScenario, setSelectedScenario] = useState('')
  const [statusOpen, setStatusOpen] = useState(false)

  const [workspaceData, setWorkspaceData] = useState({ alerts: [], events: [], frames: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const [selectedAlertId, setSelectedAlertId] = useState(null)
  const [selectedEventId, setSelectedEventId] = useState(null)
  const [selectedZoneOverride, setSelectedZoneOverride] = useState(null)

  // Evidence inspector state (inside collapsible right panel)
  const [evidenceTarget, setEvidenceTarget] = useState({ scenarioId: null, frameId: null, alert: null })
  const [evidenceFrames, setEvidenceFrames] = useState([])
  const [evidenceLoading, setEvidenceLoading] = useState(false)
  const [evidenceError, setEvidenceError] = useState(null)
  const [copiedFid, setCopiedFid] = useState(false)

  // Simulation Lab replay state
  const [replayResult, setReplayResult] = useState(null)
  const [replaying, setReplaying] = useState(false)
  const [replayError, setReplayError] = useState(null)

  // Add scenario modal
  const [ingestOpen, setIngestOpen] = useState(false)
  const [ingestNotice, setIngestNotice] = useState(null)

  // Shared AI Analyst conversation state (synced between Quick Analyst & AI Analyst workspace)
  const [analystMessages, setAnalystMessages] = useState([])
  const [analystQuestion, setAnalystQuestion] = useState('')
  const [analystBusy, setAnalystBusy] = useState(false)
  const analystMsgIdRef = useRef(0)

  // Global security notification center state
  const [notifications, setNotifications] = useState([])
  const [toasts, setToasts] = useState([])
  const [dismissedBannerKeys, setDismissedBannerKeys] = useState(() => {
    try {
      const raw = window.sessionStorage.getItem('dronewatch_dismissed_banners_v1')
      return raw ? new Set(JSON.parse(raw)) : new Set()
    } catch {
      return new Set()
    }
  })
  const seenAlertKeysRef = useRef(new Set())
  const readAlertKeysRef = useRef(loadReadKeys())
  const toastSeqRef = useRef(0)

  const enqueueToast = useCallback((notif) => {
    toastSeqRef.current += 1
    const toastId = `toast-${toastSeqRef.current}`
    setToasts((prev) => [{ ...notif, toastId }, ...prev].slice(0, 4))
  }, [])

  const handleDismissToast = useCallback((toastId) => {
    setToasts((prev) => prev.filter((item) => item.toastId !== toastId))
  }, [])

  const registerAlerts = useCallback(
    (alerts, origin = 'historical', showToasts = false) => {
      if (!Array.isArray(alerts) || alerts.length === 0) return
      const fresh = []
      for (const al of alerts) {
        const key = buildAlertKey(al, origin)
        if (seenAlertKeysRef.current.has(key)) continue
        seenAlertKeysRef.current.add(key)
        fresh.push(toNotification(al, origin, readAlertKeysRef.current))
      }
      if (fresh.length === 0) return
      setNotifications((prev) => [...fresh, ...prev].slice(0, 100))
      if (showToasts) {
        fresh.slice(0, 3).forEach((n) => enqueueToast(n))
      }
    },
    [enqueueToast],
  )

  const markNotificationRead = useCallback((key) => {
    readAlertKeysRef.current.add(key)
    saveReadKeys(readAlertKeysRef.current)
    setNotifications((prev) => prev.map((n) => (n.key === key ? { ...n, read: true } : n)))
  }, [])

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      prev.forEach((n) => readAlertKeysRef.current.add(n.key))
      saveReadKeys(readAlertKeysRef.current)
      return prev.map((n) => ({ ...n, read: true }))
    })
  }, [])

  const handlePushAnalystMessage = useCallback((msg) => {
    analystMsgIdRef.current += 1
    const nextId = analystMsgIdRef.current
    setAnalystMessages((prev) => [...prev, { id: nextId, ...msg }])
  }, [])

  const handleClearAnalyst = useCallback(() => {
    setAnalystMessages([])
    setAnalystQuestion('')
  }, [])

  const reqRef = useRef(0)

  const refreshWorkspace = useCallback(async (scenarioId) => {
    const reqId = ++reqRef.current
    const data = await searchData({ scenario_id: scenarioId || undefined, limit: 200 })
    if (reqId !== reqRef.current) return null
    setWorkspaceData(data)
    const sorted = sortAlertsByPriority(data.alerts)
    setSelectedAlertId(sorted[0]?.alert_id ?? null)
    setSelectedEventId(sorted[0]?.event_id ?? data.events[data.events.length - 1]?.event_id ?? null)
    setSelectedZoneOverride(null)
    return data
  }, [])

  const loadInitial = useCallback(async () => {
    const reqId = ++reqRef.current
    try {
      const [h, sc, data] = await Promise.all([
        fetchHealth(),
        fetchScenarios(),
        searchData({ limit: 200 }),
      ])
      if (reqId !== reqRef.current) return
      setHealth(h)
      setScenarios(sc.scenarios || [])
      setWorkspaceData(data)
      registerAlerts(data.alerts, 'historical', false)
      const sorted = sortAlertsByPriority(data.alerts)
      setSelectedAlertId(sorted[0]?.alert_id ?? null)
      setSelectedEventId(sorted[0]?.event_id ?? data.events[data.events.length - 1]?.event_id ?? null)
      setError(null)
    } catch (err) {
      if (reqId !== reqRef.current) return
      setError(err instanceof Error ? err.message : 'Unable to reach DroneWatch API')
    } finally {
      if (reqId === reqRef.current) setLoading(false)
    }
  }, [registerAlerts])

  useEffect(() => {
    let active = true
    async function init() {
      const reqId = ++reqRef.current
      try {
        const [h, sc, data] = await Promise.all([
          fetchHealth(),
          fetchScenarios(),
          searchData({ limit: 200 }),
        ])
        if (!active || reqId !== reqRef.current) return
        setHealth(h)
        setScenarios(sc.scenarios || [])
        setWorkspaceData(data)
        registerAlerts(data.alerts, 'historical', false)
        const sorted = sortAlertsByPriority(data.alerts)
        setSelectedAlertId(sorted[0]?.alert_id ?? null)
        setSelectedEventId(
          sorted[0]?.event_id ?? data.events[data.events.length - 1]?.event_id ?? null,
        )
        setError(null)
      } catch (err) {
        if (active && reqId === reqRef.current) {
          setError(err instanceof Error ? err.message : 'Unable to reach DroneWatch API')
        }
      } finally {
        if (active && reqId === reqRef.current) setLoading(false)
      }
    }
    init()
    return () => {
      active = false
    }
  }, [registerAlerts])

  async function handleScenarioChange(nextScenario) {
    setSelectedScenario(nextScenario)
    setAnalystMessages([])
    setAnalystQuestion('')
    setReplayResult(null)
    setReplayError(null)
    setError(null)
    try {
      await refreshWorkspace(nextScenario)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scenario')
    }
  }

  async function handleInspectFrame(scenarioId, frameId, alertObj = null) {
    if (activePage !== 'analyst') {
      setRightOpen(true)
      setRightTab('evidence')
    }
    setEvidenceTarget({ scenarioId, frameId, alert: alertObj })
    setEvidenceLoading(true)
    setEvidenceError(null)
    try {
      const res = await fetchFramesForScenario(scenarioId, 500, true)
      setEvidenceFrames(res.frames || [])
    } catch (err) {
      setEvidenceError(err instanceof Error ? err.message : 'Unable to load scenario frames')
    } finally {
      setEvidenceLoading(false)
    }
  }

  async function handleCiteFrame(frameId) {
    const match = workspaceData.frames.find((f) => f.frame_id === frameId)
    if (match) {
      await handleInspectFrame(match.scenario_id, frameId, null)
      return
    }
    if (selectedScenario) {
      await handleInspectFrame(selectedScenario, frameId, null)
      return
    }
    try {
      const res = await searchData({ q: frameId, limit: 20 })
      const exact = res.frames.find((f) => f.frame_id === frameId)
      if (exact) {
        await handleInspectFrame(exact.scenario_id, frameId, null)
      } else {
        setRightOpen(true)
        setRightTab('evidence')
        setEvidenceTarget({ scenarioId: 'all', frameId, alert: null })
        setEvidenceFrames([])
      }
    } catch {
      setRightOpen(true)
      setRightTab('evidence')
      setEvidenceTarget({ scenarioId: 'all', frameId, alert: null })
      setEvidenceFrames([])
    }
  }

  async function handleReplay(payload) {
    setReplaying(true)
    setReplayError(null)
    try {
      const res = await replayWithThresholds(payload)
      setReplayResult(res)
      const addedAlerts = res?.diff?.added || []
      if (addedAlerts.length > 0) {
        registerAlerts(addedAlerts, 'simulation', true)
      }
    } catch (err) {
      setReplayError(err instanceof Error ? err.message : 'Replay failed')
    } finally {
      setReplaying(false)
    }
  }

  async function handleIngestSubmit(rawJson) {
    const result = await ingestScenarioJson(rawJson)
    const sc = await fetchScenarios()
    setScenarios(sc.scenarios || [])
    setSelectedScenario(result.scenario_id)
    setAnalystMessages([])
    setAnalystQuestion('')
    setReplayResult(null)
    setReplayError(null)
    const freshData = await refreshWorkspace(result.scenario_id)
    const ingestedAlerts = result.alerts?.length ? result.alerts : freshData?.alerts || []
    if (ingestedAlerts.length > 0) {
      registerAlerts(ingestedAlerts, 'live_ingest', true)
    }
    return result
  }

  function handleOpenNotification(notif) {
    if (!notif?.alert) return
    markNotificationRead(notif.key)
    const al = notif.alert
    setSelectedZoneOverride(null)
    setSelectedAlertId(al.alert_id)
    setSelectedEventId(al.event_id)
    if (notif.origin === 'simulation') {
      setActivePage('simulation')
      handleInspectFrame(al.scenario_id, al.triggered_frame_id, al)
      return
    }
    if (activePage !== 'overview' && activePage !== 'analyst') {
      setActivePage('overview')
    }
    handleInspectFrame(al.scenario_id, al.triggered_frame_id, al)
  }

  const sortedAlerts = useMemo(
    () => sortAlertsByPriority(workspaceData.alerts),
    [workspaceData.alerts],
  )

  function handleZoneClick(zoneId) {
    setSelectedZoneOverride(zoneId)
    const alertInZone = sortedAlerts.find((a) => a.zone === zoneId)
    if (alertInZone) {
      setSelectedAlertId(alertInZone.alert_id)
      setSelectedEventId(alertInZone.event_id)
      return
    }
    const evInZone = workspaceData.events.find((ev) => ev.zone === zoneId)
    if (evInZone) {
      setSelectedAlertId(null)
      setSelectedEventId(evInZone.event_id)
      return
    }
    setSelectedAlertId(null)
    setSelectedEventId(null)
  }

  const eventsById = useMemo(() => {
    const map = new Map()
    workspaceData.events.forEach((ev) => map.set(ev.event_id, ev))
    return map
  }, [workspaceData.events])

  const framesByKey = useMemo(() => {
    const map = new Map()
    workspaceData.frames.forEach((fr) => map.set(`${fr.scenario_id}:${fr.frame_id}`, fr))
    return map
  }, [workspaceData.frames])

  const selectedAlert = selectedZoneOverride
    ? sortedAlerts.find((a) => a.alert_id === selectedAlertId) || null
    : sortedAlerts.find((a) => a.alert_id === selectedAlertId) || sortedAlerts[0] || null
  const selectedEvent = selectedZoneOverride
    ? (selectedEventId ? eventsById.get(selectedEventId) : null) || null
    : (selectedEventId ? eventsById.get(selectedEventId) : null) ||
      (selectedAlert ? eventsById.get(selectedAlert.event_id) : null) ||
      workspaceData.events[workspaceData.events.length - 1] ||
      null

  const selectedTriggerFrame = selectedAlert
    ? framesByKey.get(`${selectedAlert.scenario_id}:${selectedAlert.triggered_frame_id}`) || null
    : selectedEvent
      ? framesByKey.get(`${selectedEvent.scenario_id}:${selectedEvent.first_frame_id}`) || null
      : null

  const schematicZone = selectedZoneOverride || selectedAlert?.zone || selectedEvent?.zone || ''
  const schematicSeverity = selectedAlert?.severity || null
  const schematicObject = selectedAlert?.object_type || selectedEvent?.object_type || null
  const zoneHasObservations = Boolean(selectedAlert || selectedEvent)

  const activeScenarioObj = scenarios.find((s) => s.scenario_id === selectedScenario) || null
  const sourceLabel = activeScenarioObj
    ? formatSourceLabel(activeScenarioObj.source)
    : (() => {
        const distinct = new Set(scenarios.map((s) => s.source))
        if (distinct.size === 1) return formatSourceLabel([...distinct][0])
        return scenarios.length > 0 ? 'Mixed' : 'No data'
      })()

  const totalIndexedFrames = selectedScenario
    ? (activeScenarioObj?.stored_frames ?? workspaceData.total_frames ?? workspaceData.frames.length)
    : scenarios.reduce((sum, s) => sum + (s.stored_frames || 0), 0)

  const evFrameIdx = evidenceFrames.findIndex(
    (f) => f.scenario_id === evidenceTarget.scenarioId && f.frame_id === evidenceTarget.frameId,
  )
  const evFrame = evFrameIdx >= 0 ? evidenceFrames[evFrameIdx] : null
  const evPrev = evFrameIdx > 0 ? evidenceFrames[evFrameIdx - 1] : null
  const evNext = evFrameIdx >= 0 && evFrameIdx < evidenceFrames.length - 1 ? evidenceFrames[evFrameIdx + 1] : null

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#f5f1e8] text-[#1a1d1e]">
        {/* Sticky Single-Row Compact Top Navigation (NO permanent left sidebar) */}
        <header className="sticky top-0 z-30 border-b border-[#dbd0bd] bg-[#fafaf7]/95 backdrop-blur-xs">
          <div className="mx-auto flex h-12 max-w-[1600px] items-center justify-between gap-2 px-3 sm:px-4">
            {/* Brand + inline 4-workspace nav */}
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex shrink-0 items-center gap-2">
                <img src="/dronewatch-logo.svg" alt="DroneWatch AI" className="h-6 w-6 rounded" />
                <span className="text-[13px] font-semibold tracking-[-0.015em] text-[#1a1d1e]">
                  DroneWatch
                </span>
                <span className="hidden rounded border border-[#dbd0bd] bg-[#f5f1e8] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#575248] xl:inline-block">
                  {sourceLabel}
                </span>
              </div>

              <span className="hidden h-4 w-px bg-[#dbd0bd] md:inline-block" />

              <nav
                aria-label="Workspaces"
                className="flex items-center gap-0.5 overflow-x-auto"
              >
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon
                  const active = activePage === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActivePage(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition ${
                        active
                          ? 'bg-[#1b4d3e] text-[#fafaf7]'
                          : 'text-[#575248] hover:bg-[#ebe3d3]/70 hover:text-[#1a1d1e]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{item.label}</span>
                    </button>
                  )
                })}
              </nav>
            </div>

            {/* Global Controls */}
            <div className="flex shrink-0 items-center gap-1.5">
              <select
                aria-label="Select scenario"
                value={selectedScenario}
                onChange={(e) => handleScenarioChange(e.target.value)}
                className="max-w-[155px] rounded-md border border-[#dbd0bd] bg-[#f5f1e8] px-2 py-1 text-[11.5px] font-medium text-[#1a1d1e] focus:border-[#1b4d3e] focus:outline-none md:max-w-[200px]"
              >
                <option value="">All scenarios ({scenarios.length})</option>
                {scenarios.map((s) => (
                  <option key={s.scenario_id} value={s.scenario_id}>
                    {s.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setIngestOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border border-[#dbd0bd] bg-white px-2 py-1 text-[11.5px] font-medium text-[#1a1d1e] hover:bg-[#ebe3d3]"
                title="Add scenario"
              >
                <Plus className="h-3 w-3" />
                <span className="hidden lg:inline">Add</span>
              </button>

              <span className="hidden text-[10px] font-medium text-[#6e685e] xl:inline">IST</span>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setStatusOpen((v) => !v)}
                  aria-label="Backend status"
                  className="inline-flex items-center gap-1 rounded-md border border-[#dbd0bd] bg-white px-2 py-1 text-[11px] text-[#3a3c3d] hover:bg-[#ebe3d3]"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${health ? 'bg-[#16a34a]' : 'bg-red-500'}`}
                  />
                  <span className="hidden xl:inline">{health ? 'Online' : 'Offline'}</span>
                </button>
                {statusOpen && (
                  <div className="absolute right-0 top-8 z-40 w-52 rounded-lg border border-[#dbd0bd] bg-[#fafaf7] p-2.5 text-[11px] shadow-lg">
                    <p className="font-semibold text-[#1a1d1e]">System Status</p>
                    <dl className="mt-1.5 space-y-1 text-[#6e685e]">
                      <div className="flex justify-between">
                        <dt>API</dt>
                        <dd className="font-medium text-[#1b4d3e]">{health ? `v${health.version}` : 'Down'}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>Scenarios</dt>
                        <dd className="tabular-nums text-[#1a1d1e]">{scenarios.length}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>Timezone</dt>
                        <dd className="font-mono text-[10px] text-[#1a1d1e]">Asia/Kolkata</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>AI Analyst</dt>
                        <dd className="text-[#1a1d1e]">{health?.ai_configured ? 'Gemini' : 'Fallback'}</dd>
                      </div>
                    </dl>
                  </div>
                )}
              </div>

              <NotificationBell
                notifications={notifications}
                onOpenNotification={handleOpenNotification}
                onMarkAllRead={markAllNotificationsRead}
              />

              <button
                type="button"
                onClick={() => setRightOpen((v) => !v)}
                disabled={activePage === 'analyst'}
                aria-label={rightOpen ? 'Collapse side panel' : 'Expand side panel'}
                title={
                  activePage === 'analyst'
                    ? 'Evidence panel is built into AI Analyst'
                    : rightOpen
                      ? 'Collapse side panel'
                      : 'Expand side panel'
                }
                className="inline-flex items-center justify-center rounded-md border border-[#dbd0bd] bg-white p-1 text-[#3a3c3d] hover:bg-[#ebe3d3] disabled:opacity-40"
              >
                {rightOpen ? (
                  <PanelRightClose className="h-3.5 w-3.5" />
                ) : (
                  <PanelRightOpen className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace + Collapsible Right-Side Contextual Panel */}
        <div className="mx-auto flex max-w-[1600px] flex-col gap-3 px-3 py-3 sm:px-4 lg:flex-row">
          {/* Central Workspace */}
          <main className="min-w-0 flex-1 space-y-3">
            {ingestNotice && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900">
                <span>
                  Ingested <strong>{ingestNotice.scenario_id}</strong> ({ingestNotice.frames_inserted}{' '}
                  new, {ingestNotice.frames_skipped_duplicate} skipped, {ingestNotice.events_count}{' '}
                  events, {ingestNotice.alerts_count} alerts).
                </span>
                <button
                  type="button"
                  onClick={() => setIngestNotice(null)}
                  className="font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {error && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-900">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => {
                    setLoading(true)
                    setError(null)
                    loadInitial()
                  }}
                  className="rounded border border-red-300 bg-white px-2.5 py-1 font-medium"
                >
                  Retry
                </button>
              </div>
            )}

            {loading ? (
              <div className="rounded-xl border border-[#dbd0bd] bg-[#fafaf7] p-12 text-center text-sm text-[#6e685e]">
                Loading DroneWatch command center…
              </div>
            ) : activePage === 'overview' ? (
              <>
                <CriticalAlertBanner
                  notification={
                    notifications.find(
                      (n) =>
                        n.severity === 'critical' &&
                        n.origin !== 'simulation' &&
                        !dismissedBannerKeys.has(n.key),
                    ) || null
                  }
                  onInspect={handleOpenNotification}
                  onDismiss={(key) =>
                    setDismissedBannerKeys((prev) => {
                      const next = new Set(prev)
                      next.add(key)
                      try {
                        window.sessionStorage.setItem(
                          'dronewatch_dismissed_banners_v1',
                          JSON.stringify(Array.from(next)),
                        )
                      } catch {
                        // Ignore storage errors
                      }
                      return next
                    })
                  }
                />

                {/* Compact Single-Row Hairline Metrics Bar */}
                <div className="grid grid-cols-2 divide-y divide-[#ebe3d3] rounded-lg border border-[#dbd0bd] bg-[#fafaf7] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="flex items-baseline justify-between gap-2 px-3 py-2">
                    <span className="text-[11px] font-medium text-[#6e685e]">Indexed frames</span>
                    <span className="tabular-nums text-[15px] font-semibold text-[#1a1d1e]">
                      {totalIndexedFrames}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 px-3 py-2">
                    <span className="text-[11px] font-medium text-[#6e685e]">Tracked events</span>
                    <span className="tabular-nums text-[15px] font-semibold text-[#1a1d1e]">
                      {workspaceData.events.length}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 px-3 py-2">
                    <span className="text-[11px] font-medium text-[#6e685e]">Security alerts</span>
                    <span
                      className={`tabular-nums text-[15px] font-semibold ${
                        sortedAlerts.length > 0 ? 'text-red-700' : 'text-[#1b4d3e]'
                      }`}
                    >
                      {sortedAlerts.length}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2 px-3 py-2">
                    <span className="text-[11px] font-medium text-[#6e685e]">Source</span>
                    <span className="truncate text-[12px] font-semibold text-[#1b4d3e]">
                      {sourceLabel}
                      {!activeScenarioObj && (
                        <span className="ml-1 font-normal text-[#6e685e]">· {scenarios.length}</span>
                      )}
                    </span>
                  </div>
                </div>

                {/* Architectural Site Plan */}
                <PropertySchematic
                  selectedZone={schematicZone}
                  severity={schematicSeverity}
                  selectedFrame={selectedTriggerFrame}
                  observedObjectType={schematicObject}
                  zoneHasObservations={zoneHasObservations}
                  onSelectZone={handleZoneClick}
                  onBackToSitePlan={() => {
                    setSelectedZoneOverride(null)
                    handleScenarioChange('')
                  }}
                  onOpenVideoIntelligence={
                    activeScenarioObj?.source === 'prerecorded'
                      ? () => setActivePage('video')
                      : undefined
                  }
                />

                {/* Interactive Timeline */}
                <InteractiveTimeline
                  events={workspaceData.events}
                  alerts={sortedAlerts}
                  selectedEventId={selectedEvent?.event_id}
                  isMixed={!selectedScenario}
                  onSelectEvent={(ev, al) => {
                    setSelectedZoneOverride(null)
                    setSelectedEventId(ev.event_id)
                    setSelectedAlertId(al?.alert_id ?? null)
                    handleInspectFrame(
                      ev.scenario_id,
                      al?.triggered_frame_id || ev.first_frame_id,
                      al || null,
                    )
                  }}
                />
              </>
            ) : activePage === 'video' ? (
              <VideoIntelligence
                scenarios={scenarios}
                selectedScenario={selectedScenario}
                onSelectScenario={handleScenarioChange}
                events={workspaceData.events}
                alerts={sortedAlerts}
                onInspectFrame={handleInspectFrame}
              />
            ) : activePage === 'investigations' ? (
              <InvestigationsView
                scenarios={scenarios}
                selectedScenario={selectedScenario}
                onSelectScenario={handleScenarioChange}
                onInspectFrame={handleInspectFrame}
              />
            ) : activePage === 'analyst' ? (
              <AnalystWorkspace
                selectedScenario={selectedScenario}
                aiConfigured={Boolean(health?.ai_configured)}
                messages={analystMessages}
                onPushMessage={handlePushAnalystMessage}
                onClear={handleClearAnalyst}
                question={analystQuestion}
                setQuestion={setAnalystQuestion}
                busy={analystBusy}
                setBusy={setAnalystBusy}
                onCiteFrame={handleCiteFrame}
                evidenceFrame={evFrame}
                evidenceFrames={evidenceFrames}
                evidenceIdx={evFrameIdx}
                evidenceLoading={evidenceLoading}
                evidenceError={evidenceError}
                evidenceAlert={evidenceTarget.alert}
                onInspectFrame={handleInspectFrame}
                onOpenVideoIntelligence={(scId) => {
                  if (scId && scId !== selectedScenario) handleScenarioChange(scId)
                  setActivePage('video')
                }}
              />
            ) : (
              <SimulationLabView
                scenarios={scenarios}
                selectedScenario={selectedScenario}
                baselineThresholds={health?.thresholds}
                eventsById={eventsById}
                replayResult={replayResult}
                replaying={replaying}
                replayError={replayError}
                onSelectScenario={handleScenarioChange}
                onReplay={handleReplay}
                onResetReplay={() => {
                  setReplayResult(null)
                  setReplayError(null)
                }}
                onIngest={handleIngestSubmit}
                onInspectFrame={handleInspectFrame}
              />
            )}
          </main>

          {/* Collapsible Right-Side Contextual Panel: Incidents / Evidence / AI Analyst */}
          {rightOpen && activePage !== 'analyst' && (
            <aside
              aria-label="Contextual panel"
              className="flex w-full shrink-0 flex-col overflow-hidden rounded-lg border border-[#dbd0bd] bg-[#fafaf7] lg:sticky lg:top-[60px] lg:h-[calc(100vh-72px)] lg:w-[360px]"
            >
              {/* Panel tabs */}
              <div className="grid grid-cols-3 border-b border-[#ebe3d3] bg-[#f5f1e8]/70 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setRightTab('incidents')}
                  className={`inline-flex items-center justify-center gap-1 border-b-2 py-2 transition ${
                    rightTab === 'incidents'
                      ? 'border-[#1b4d3e] bg-[#fafaf7] text-[#1b4d3e]'
                      : 'border-transparent text-[#6e685e] hover:text-[#1a1d1e]'
                  }`}
                >
                  <ShieldAlert className="h-3 w-3" />
                  Incidents ({sortedAlerts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('evidence')}
                  className={`inline-flex items-center justify-center gap-1 border-b-2 py-2 transition ${
                    rightTab === 'evidence'
                      ? 'border-[#1b4d3e] bg-[#fafaf7] text-[#1b4d3e]'
                      : 'border-transparent text-[#6e685e] hover:text-[#1a1d1e]'
                  }`}
                >
                  <Activity className="h-3 w-3" />
                  Evidence
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('analyst')}
                  className={`inline-flex items-center justify-center gap-1 border-b-2 py-2 transition ${
                    rightTab === 'analyst'
                      ? 'border-[#1b4d3e] bg-[#fafaf7] text-[#1b4d3e]'
                      : 'border-transparent text-[#6e685e] hover:text-[#1a1d1e]'
                  }`}
                >
                  <Bot className="h-3 w-3" />
                  Analyst
                </button>
              </div>

              {/* Independent scrolling panel body */}
              <div className="flex-1 overflow-y-auto">
                {rightTab === 'incidents' ? (
                  sortedAlerts.length === 0 ? (
                    <div className="space-y-3 p-5 text-xs text-[#6e685e]">
                      <p className="text-sm font-semibold text-[#1a1d1e]">No alerts triggered.</p>
                      <p>All observed events stayed within deterministic thresholds.</p>
                      {selectedEvent && (
                        <div className="rounded-lg border border-[#dbd0bd] bg-white p-3">
                          <p className="font-medium text-[#1a1d1e]">Latest event</p>
                          <p className="mt-1 text-[#3a3c3d]">{selectedEvent.context_note}</p>
                          <button
                            type="button"
                            onClick={() =>
                              handleInspectFrame(
                                selectedEvent.scenario_id,
                                selectedEvent.first_frame_id,
                                null,
                              )
                            }
                            className="mt-2 font-semibold text-[#1b4d3e] hover:underline"
                          >
                            View evidence ({selectedEvent.first_frame_id})
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <ul className="divide-y divide-[#ebe3d3]">
                      {sortedAlerts.map((al) => {
                        const isCrit = al.severity === 'critical'
                        const linkedEv = eventsById.get(al.event_id)
                        const isSel = selectedAlert?.alert_id === al.alert_id
                        return (
                          <li
                            key={al.alert_id}
                            className={`p-3 ${isSel ? 'bg-[#f5f1e8]/60' : 'bg-[#fafaf7]'}`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedZoneOverride(null)
                                setSelectedAlertId(al.alert_id)
                                setSelectedEventId(al.event_id)
                              }}
                              className="w-full text-left"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide ${
                                    isCrit ? 'text-red-700' : 'text-amber-700'
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      isCrit ? 'bg-red-600' : 'bg-amber-500'
                                    }`}
                                  />
                                  {al.severity}
                                </span>
                                <span className="font-mono text-[10px] text-[#6e685e]">
                                  {al.triggered_frame_id}
                                </span>
                              </div>
                              <h3 className="mt-0.5 text-[13px] font-semibold leading-tight text-[#1a1d1e]">
                                {formatIncidentTitle(al)}
                              </h3>
                              <p className="mt-0.5 tabular-nums text-[10.5px] text-[#6e685e]">
                                {formatZone(al.zone)} · {formatIst(al.triggered_at)} IST
                                {linkedEv?.track_id ? (
                                  <>
                                    {' · '}
                                    <span className="rounded bg-[#ebe3d3]/80 px-1 py-0.5 font-mono text-[9.5px] text-[#1b4d3e]">
                                      {linkedEv.track_id}
                                    </span>
                                  </>
                                ) : null}
                              </p>
                            </button>

                            <div className="mt-2 flex items-center gap-3 border-y border-[#ebe3d3] py-1 text-[10.5px] tabular-nums text-[#575248]">
                              <span>
                                Trigger <strong className="text-[#1a1d1e]">{Math.round(al.dwell_seconds)}s</strong>
                              </span>
                              <span>
                                Rule <strong className="text-[#1a1d1e]">{al.threshold_seconds}s</strong>
                              </span>
                              <span>
                                Visit{' '}
                                <strong className="text-[#1a1d1e]">
                                  {linkedEv ? formatDuration(linkedEv.observed_dwell_seconds) : '—'}
                                </strong>
                              </span>
                            </div>

                            <p className="mt-2 rounded border border-[#cbe0d7] bg-[#e6f0ec]/60 px-2 py-1.5 text-[11px] leading-snug text-[#143a2e]">
                              {al.recommendation}
                            </p>

                            <div className="mt-2 flex items-center justify-between gap-2">
                              <span className="truncate font-mono text-[9.5px] text-[#6e685e]">
                                {al.event_id}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedZoneOverride(null)
                                  setSelectedAlertId(al.alert_id)
                                  setSelectedEventId(al.event_id)
                                  handleInspectFrame(al.scenario_id, al.triggered_frame_id, al)
                                }}
                                className="rounded bg-[#1b4d3e] px-2.5 py-1 text-[11px] font-medium text-[#fafaf7] hover:bg-[#143a2e]"
                              >
                                View evidence
                              </button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )
                ) : rightTab === 'evidence' ? (
                  <div className="space-y-3 p-4 text-xs">
                    {evidenceLoading ? (
                      <p className="text-[#6e685e]">Loading exact frame evidence…</p>
                    ) : evidenceError ? (
                      <p className="rounded border border-red-200 bg-red-50 p-3 text-red-900">
                        {evidenceError}
                      </p>
                    ) : !evFrame ? (
                      <div className="rounded-lg border border-dashed border-[#c8bca6] bg-[#f5f1e8] p-4 text-[#6e685e]">
                        Select any incident, event, timeline marker, or frame citation to inspect
                        its exact indexed evidence.
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#dbd0bd] bg-white px-3 py-2">
                          <code className="font-mono text-xs font-semibold text-[#1a1d1e]">
                            {evFrame.frame_id}
                          </code>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(evFrame.frame_id)
                                setCopiedFid(true)
                                setTimeout(() => setCopiedFid(false), 1200)
                              } catch {
                                // ignore
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] px-2 py-0.5 text-[10px] text-[#3a3c3d] hover:bg-[#ebe3d3]"
                          >
                            {copiedFid ? (
                              <Check className="h-3 w-3 text-[#16a34a]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedFid ? 'Copied' : 'Copy'}
                          </button>
                        </div>

                        {evidenceTarget.alert && (
                          <div
                            className={`rounded-md border p-2.5 text-xs ${
                              evidenceTarget.alert.severity === 'critical'
                                ? 'border-red-200 bg-red-50 text-red-900'
                                : 'border-amber-200 bg-amber-50 text-amber-900'
                            }`}
                          >
                            <strong>Trigger frame:</strong> {evidenceTarget.alert.recommendation}
                          </div>
                        )}

                        <p className="rounded-lg border border-[#ebe3d3] bg-[#f5f1e8] p-3 leading-relaxed text-[#1a1d1e]">
                          {evFrame.description}
                        </p>

                        <dl className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded border border-[#ebe3d3] bg-white p-2">
                            <dt className="text-[#6e685e]">Time (IST)</dt>
                            <dd className="mt-0.5 tabular-nums font-medium text-[#1a1d1e]">
                              {formatIst(evFrame.timestamp)}
                            </dd>
                          </div>
                          <div className="rounded border border-[#ebe3d3] bg-white p-2">
                            <dt className="text-[#6e685e]">Location</dt>
                            <dd className="mt-0.5 font-medium text-[#1a1d1e]">
                              {formatZone(evFrame.location)}
                            </dd>
                          </div>
                          <div className="rounded border border-[#ebe3d3] bg-white p-2">
                            <dt className="text-[#6e685e]">Source</dt>
                            <dd className="mt-0.5 font-medium text-[#1a1d1e]">
                              {formatSourceLabel(evFrame.source)}
                            </dd>
                          </div>
                          <div className="rounded border border-[#ebe3d3] bg-white p-2">
                            <dt className="text-[#6e685e]">Objects</dt>
                            <dd className="mt-0.5 tabular-nums font-medium text-[#1a1d1e]">
                              {evFrame.observation_count === 0 ? 'Empty frame' : evFrame.observation_count}
                            </dd>
                          </div>
                        </dl>

                        <div className="rounded-lg border border-[#ebe3d3] bg-white p-2.5 text-[11px]">
                          <p className="font-semibold text-[#6e685e]">Telemetry</p>
                          {evFrame.telemetry ? (
                            <p className="mt-1 tabular-nums text-[#1a1d1e]">
                              Alt {evFrame.telemetry.altitude_m ?? '—'}m · Battery{' '}
                              {evFrame.telemetry.battery_pct ?? '—'}% · Hdg{' '}
                              {evFrame.telemetry.heading_deg ?? '—'}°
                            </p>
                          ) : (
                            <p className="mt-1 text-[#6e685e]">Telemetry missing for this frame.</p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            disabled={!evPrev}
                            onClick={() => evPrev && handleInspectFrame(evPrev.scenario_id, evPrev.frame_id, null)}
                            className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] bg-white px-2.5 py-1 hover:bg-[#ebe3d3] disabled:opacity-40"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" /> Prev
                          </button>
                          <span className="tabular-nums text-[11px] text-[#6e685e]">
                            {evFrameIdx + 1} / {evidenceFrames.length}
                          </span>
                          <button
                            type="button"
                            disabled={!evNext}
                            onClick={() => evNext && handleInspectFrame(evNext.scenario_id, evNext.frame_id, null)}
                            className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] bg-white px-2.5 py-1 hover:bg-[#ebe3d3] disabled:opacity-40"
                          >
                            Next <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="h-full p-2">
                    <AnalystPanel
                      selectedScenario={selectedScenario}
                      aiConfigured={Boolean(health?.ai_configured)}
                      messages={analystMessages}
                      onPushMessage={handlePushAnalystMessage}
                      onClear={handleClearAnalyst}
                      question={analystQuestion}
                      setQuestion={setAnalystQuestion}
                      busy={analystBusy}
                      setBusy={setAnalystBusy}
                      onCiteFrame={handleCiteFrame}
                      onExpand={() => setActivePage('analyst')}
                    />
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>

        <IngestModal
          open={ingestOpen}
          onClose={(result) => {
            setIngestOpen(false)
            if (result) setIngestNotice(result)
          }}
          onIngest={handleIngestSubmit}
        />

        <NotificationToasts
          toasts={toasts}
          onInspect={(t) => {
            handleDismissToast(t.toastId)
            handleOpenNotification(t)
          }}
          onDismiss={handleDismissToast}
        />
      </div>
    </MotionConfig>
  )
}
