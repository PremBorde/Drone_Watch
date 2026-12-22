import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchHealth,
  fetchScenarios,
  ingestScenarioJson,
  replayWithThresholds,
  searchData,
} from './api.js'
import AnalystPanel from './components/AnalystPanel.jsx'
import IngestModal from './components/IngestModal.jsx'
import ReplayPanel from './components/ReplayPanel.jsx'

function formatIst(iso) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function sourceBadgeStyle(source) {
  if (source === 'simulated') return 'border-amber-700/70 bg-amber-950/60 text-amber-300'
  if (source === 'prerecorded') return 'border-emerald-700/70 bg-emerald-950/60 text-emerald-300'
  if (source === 'reviewer_input') return 'border-sky-700/70 bg-sky-950/60 text-sky-300'
  return 'border-slate-700 bg-slate-800 text-slate-300'
}

export default function App() {
  const [health, setHealth] = useState(null)
  const [scenarios, setScenarios] = useState([])
  const [selectedScenario, setSelectedScenario] = useState('')
  const [filters, setFilters] = useState({ object_type: '', zone: '', q: '' })
  const [results, setResults] = useState({ alerts: [], events: [], frames: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const [replayResult, setReplayResult] = useState(null)
  const [replaying, setReplaying] = useState(false)

  const [selectedEvent, setSelectedEvent] = useState(null)
  const [focusedFrameId, setFocusedFrameId] = useState(null)
  const [ingestOpen, setIngestOpen] = useState(false)
  const [ingestNotice, setIngestNotice] = useState(null)

  const loadResults = useCallback(async (scenarioId, activeFilters) => {
    const data = await searchData({
      scenario_id: scenarioId || undefined,
      object_type: activeFilters.object_type || undefined,
      zone: activeFilters.zone || undefined,
      q: activeFilters.q || undefined,
    })
    setResults(data)
    setSelectedEvent(null)
    setFocusedFrameId(null)
  }, [])

  useEffect(() => {
    let active = true
    async function init() {
      try {
        const [h, sc] = await Promise.all([fetchHealth(), fetchScenarios()])
        const data = await searchData({})
        if (!active) return
        setHealth(h)
        setScenarios(sc.scenarios || [])
        setResults(data)
        setError(null)
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to reach DroneWatch API')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    init()
    return () => {
      active = false
    }
  }, [])

  async function handleScenarioChange(nextScenario) {
    setSelectedScenario(nextScenario)
    setReplayResult(null)
    try {
      await loadResults(nextScenario, filters)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scenario')
    }
  }

  async function handleSearchSubmit(e) {
    e?.preventDefault()
    setError(null)
    try {
      await loadResults(selectedScenario, filters)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed')
    }
  }

  async function applyQuickFilter(nextScenario, nextFilters) {
    setSelectedScenario(nextScenario)
    setFilters(nextFilters)
    setReplayResult(null)
    setError(null)
    try {
      await loadResults(nextScenario, nextFilters)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Filter failed')
    }
  }

  async function handleReplay(payload) {
    setReplaying(true)
    setError(null)
    try {
      const res = await replayWithThresholds(payload)
      setReplayResult(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Replay failed')
    } finally {
      setReplaying(false)
    }
  }

  async function handleIngestSubmit(rawJson) {
    const result = await ingestScenarioJson(rawJson)
    const sc = await fetchScenarios()
    setScenarios(sc.scenarios || [])
    setSelectedScenario(result.scenario_id)
    setReplayResult(null)
    await loadResults(result.scenario_id, { object_type: '', zone: '', q: '' })
    return result
  }

  const activeAlerts = replayResult ? replayResult.alerts : results.alerts
  const alertFrameSet = useMemo(
    () => new Set(activeAlerts.map((a) => `${a.scenario_id}:${a.triggered_frame_id}`)),
    [activeAlerts],
  )

  const visibleFrames = useMemo(() => {
    if (!selectedEvent) return results.frames
    const start = new Date(selectedEvent.start_time).getTime()
    const end = new Date(selectedEvent.last_seen_time).getTime()
    return results.frames.filter((f) => {
      if (f.scenario_id !== selectedEvent.scenario_id) return false
      const t = new Date(f.timestamp).getTime()
      return t >= start && t <= end
    })
  }, [results.frames, selectedEvent])

  const activeScenarioObj = scenarios.find((s) => s.scenario_id === selectedScenario)

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-7xl px-5 py-6">
        {/* Top Bar */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-white">DroneWatch AI</h1>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase ${sourceBadgeStyle(
                  activeScenarioObj?.source || 'simulated',
                )}`}
              >
                {activeScenarioObj ? activeScenarioObj.source : 'simulated dataset'}
              </span>
              {health && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-800/70 bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  API ok · {health.timezone}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Deterministic frame-by-frame security analyst · Alerts never decided by an LLM · AI
              analyst:{' '}
              <span className="text-slate-300">
                {health?.ai_configured ? 'Gemini ready' : 'Fallback mode (rule & SQL only)'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select scenario"
              value={selectedScenario}
              onChange={(e) => handleScenarioChange(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All scenarios ({scenarios.length})</option>
              {scenarios.map((s) => (
                <option key={s.scenario_id} value={s.scenario_id}>
                  {s.name} ({s.stored_frames} frames)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setIngestOpen(true)}
              className="rounded-lg border border-sky-600/70 bg-sky-950/60 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-900/60"
            >
              + Add Scenario
            </button>
          </div>
        </header>

        {ingestNotice && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-emerald-800/80 bg-emerald-950/50 px-4 py-2.5 text-xs text-emerald-200">
            <span>
              Ingested <strong>{ingestNotice.scenario_id}</strong>: {ingestNotice.frames_inserted}{' '}
              new frame(s), {ingestNotice.frames_skipped_duplicate} duplicate(s) skipped,{' '}
              {ingestNotice.events_count} event(s), {ingestNotice.alerts_count} alert(s).
            </span>
            <button
              type="button"
              onClick={() => setIngestNotice(null)}
              className="text-emerald-300 hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-rose-800 bg-rose-950/50 px-4 py-3 text-xs text-rose-200">
            Error: {error}
          </div>
        )}

        {/* Differentiator: Threshold Replay */}
        <ReplayPanel
          selectedScenario={selectedScenario}
          baselineThresholds={health?.thresholds}
          replayResult={replayResult}
          replaying={replaying}
          onReplay={handleReplay}
          onResetReplay={() => setReplayResult(null)}
        />

        {/* Milestone 5: Optional Read-Only AI Analyst */}
        <AnalystPanel
          selectedScenario={selectedScenario}
          aiConfigured={Boolean(health?.ai_configured)}
          onCiteFrame={(frameId) => {
            setSelectedEvent(null)
            setFocusedFrameId(frameId)
          }}
        />

        {/* Deterministic Search Bar */}
        <section className="mt-5 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
          <form onSubmit={handleSearchSubmit} className="grid gap-3 md:grid-cols-5">
            <input
              type="text"
              placeholder="Search text (e.g. Ford, gate, missing)…"
              value={filters.q}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:border-sky-500 focus:outline-none md:col-span-2"
            />
            <select
              value={filters.object_type}
              onChange={(e) => setFilters((f) => ({ ...f, object_type: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All objects</option>
              <option value="person">Person</option>
              <option value="truck">Truck</option>
              <option value="van">Van</option>
              <option value="car">Car</option>
            </select>
            <select
              value={filters.zone}
              onChange={(e) => setFilters((f) => ({ ...f, zone: e.target.value }))}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">All zones</option>
              <option value="main_gate">Main gate</option>
              <option value="emergency_exit">Emergency exit</option>
              <option value="courtyard">Courtyard</option>
              <option value="parking_lot">Parking lot</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-white"
            >
              Search
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-slate-500">Quick reviewer queries:</span>
            <button
              type="button"
              onClick={() =>
                applyQuickFilter('sim-blue-f150-twice', {
                  object_type: 'truck',
                  zone: '',
                  q: '',
                })
              }
              className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-300 hover:border-sky-500 hover:text-sky-200"
            >
              All truck events (F150 ×2)
            </button>
            <button
              type="button"
              onClick={() =>
                applyQuickFilter('sim-midnight-loitering', {
                  object_type: 'person',
                  zone: 'main_gate',
                  q: '',
                })
              }
              className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-300 hover:border-sky-500 hover:text-sky-200"
            >
              Midnight gate loitering
            </button>
            <button
              type="button"
              onClick={() =>
                applyQuickFilter('sim-blocked-exit', {
                  object_type: '',
                  zone: 'emergency_exit',
                  q: '',
                })
              }
              className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-300 hover:border-sky-500 hover:text-sky-200"
            >
              Emergency exit scenario
            </button>
            <button
              type="button"
              onClick={() => applyQuickFilter('', { object_type: '', zone: '', q: '' })}
              className="rounded-full border border-slate-700 px-2.5 py-1 text-slate-400 hover:text-white"
            >
              Clear filters
            </button>
          </div>
        </section>

        {/* Summary KPIs */}
        <div className="mt-5 grid grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">
              Active Alerts {replayResult ? '(Replay)' : '(Baseline)'}
            </p>
            <p className="mt-1 text-2xl font-semibold text-white">{activeAlerts.length}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Tracked Events</p>
            <p className="mt-1 text-2xl font-semibold text-white">{results.events.length}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Indexed Frames</p>
            <p className="mt-1 text-2xl font-semibold text-white">{results.frames.length}</p>
          </div>
        </div>

        {/* Main Workspace */}
        {loading ? (
          <div className="mt-8 rounded-xl border border-slate-800 bg-slate-900/40 p-10 text-center text-sm text-slate-400">
            Loading indexed frames and events…
          </div>
        ) : (
          <div className="mt-5 grid gap-5 lg:grid-cols-12">
            {/* Left Column: Alerts + Event Timeline */}
            <div className="space-y-5 lg:col-span-7">
              <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                    Alerts &amp; Recommendations
                  </h2>
                  {replayResult && (
                    <span className="rounded bg-sky-950 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                      Showing replay ({replayResult.thresholds.loitering_threshold_seconds}s)
                    </span>
                  )}
                </div>

                {activeAlerts.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
                    No alerts triggered for the current filters and thresholds.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {activeAlerts.map((al) => (
                      <li
                        key={al.alert_id}
                        className={`rounded-lg border p-4 ${
                          al.severity === 'critical'
                            ? 'border-rose-800/80 bg-rose-950/25'
                            : 'border-amber-800/70 bg-amber-950/20'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                al.severity === 'critical'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-500 text-slate-950'
                              }`}
                            >
                              {al.severity}
                            </span>
                            <h3 className="text-sm font-semibold text-white">{al.title}</h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEvent(null)
                              setFocusedFrameId(al.triggered_frame_id)
                            }}
                            className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-sky-300 hover:border-sky-500"
                          >
                            Frame: {al.triggered_frame_id}
                          </button>
                        </div>
                        <p className="mt-2 text-xs text-slate-200">{al.message}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          Triggered at{' '}
                          <span className="font-mono text-slate-300">
                            {formatIst(al.triggered_at)} IST
                          </span>{' '}
                          · Dwell {Math.round(al.dwell_seconds)}s / Threshold{' '}
                          {al.threshold_seconds}s
                        </p>
                        <p className="mt-2 rounded bg-slate-950/60 px-3 py-2 text-xs text-emerald-300">
                          <strong>Recommendation:</strong> {al.recommendation}
                        </p>
                        <p className="mt-1.5 text-[11px] italic text-slate-400">
                          {al.uncertainty_note}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                    Event Timeline (Visits)
                  </h2>
                  {selectedEvent && (
                    <button
                      type="button"
                      onClick={() => setSelectedEvent(null)}
                      className="text-xs text-sky-300 hover:underline"
                    >
                      Show all frames
                    </button>
                  )}
                </div>

                {results.events.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
                    No matching events found.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {results.events.map((ev) => {
                      const isSelected = selectedEvent?.event_id === ev.event_id
                      return (
                        <li
                          key={ev.event_id}
                          onClick={() => {
                            setSelectedEvent(isSelected ? null : ev)
                            setFocusedFrameId(ev.first_frame_id)
                          }}
                          className={`cursor-pointer rounded-lg border p-3.5 transition ${
                            isSelected
                              ? 'border-sky-500 bg-sky-950/30'
                              : 'border-slate-800 bg-slate-950/50 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-200">
                                {ev.object_type}
                              </span>
                              <span className="text-xs font-medium text-white">
                                {ev.color ? `${ev.color} ` : ''}
                                {ev.model || ev.zone.replaceAll('_', ' ')}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                @ {ev.zone.replaceAll('_', ' ')}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-amber-300">
                              dwell {Math.round(ev.observed_dwell_seconds)}s · {ev.frame_count}{' '}
                              frames
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-300">{ev.context_note}</p>
                          <p className="mt-1 font-mono text-[11px] text-slate-500">
                            {formatIst(ev.start_time)} → {formatIst(ev.last_seen_time)} IST (
                            {ev.first_frame_id} … {ev.last_frame_id})
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            </div>

            {/* Right Column: Frame-by-Frame Evidence */}
            <aside className="lg:col-span-5">
              <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 lg:sticky lg:top-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                      Frame Evidence ({visibleFrames.length})
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {selectedEvent
                        ? `Filtered to event ${selectedEvent.event_id}`
                        : 'Every frame indexed, including empty & missing-telemetry frames.'}
                    </p>
                  </div>
                </div>

                {visibleFrames.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
                    No frames match the current selection.
                  </p>
                ) : (
                  <ul className="mt-3 max-h-[640px] space-y-2 overflow-y-auto pr-1">
                    {visibleFrames.map((fr) => {
                      const isAlertFrame = alertFrameSet.has(`${fr.scenario_id}:${fr.frame_id}`)
                      const isFocused = focusedFrameId === fr.frame_id
                      const isEmpty = fr.observation_count === 0
                      return (
                        <li
                          key={`${fr.scenario_id}:${fr.frame_id}`}
                          className={`rounded-lg border p-3 text-xs ${
                            isAlertFrame
                              ? 'border-rose-600/80 bg-rose-950/30'
                              : isFocused
                                ? 'border-sky-500 bg-sky-950/30'
                                : isEmpty
                                  ? 'border-slate-800/80 bg-slate-950/30'
                                  : 'border-slate-800 bg-slate-950/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-semibold text-sky-300">
                              {fr.frame_id}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {isAlertFrame && (
                                <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                                  Alert Trigger
                                </span>
                              )}
                              {isEmpty && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] uppercase text-slate-400">
                                  Empty
                                </span>
                              )}
                              <span className="font-mono text-[10px] text-slate-400">
                                {formatIst(fr.timestamp)}
                              </span>
                            </div>
                          </div>
                          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-200">
                            {fr.description}
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            </aside>
          </div>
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
    </div>
  )
}
