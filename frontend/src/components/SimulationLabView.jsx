import { useState } from 'react'
import { Loader2, Play, RotateCcw, ShieldAlert, Upload } from 'lucide-react'
import {
  buildReplayExplanation,
  formatIncidentTitle,
  formatIst,
  formatZone,
} from '../utils/format.js'

function isoWithIst(dateMs) {
  // Format epoch ms as timezone-aware +05:30 ISO timestamp
  const istMs = dateMs + 330 * 60 * 1000
  const d = new Date(istMs)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+05:30`
}

function buildLivePresetScenario(presetId) {
  const stamp = Math.floor(Date.now() / 1000) % 100000
  const baseMs = Date.now() - 90 * 1000
  const frames = []

  if (presetId === 'two_people_loiter') {
    // 2s step * 37 = 74s continuous dwell for TWO distinct people => 2 real HIGH alerts
    for (let i = 0; i <= 37; i += 1) {
      const ts = isoWithIst(baseMs + i * 2000)
      frames.push({
        frame_id: `demo2p-${stamp}-${String(i).padStart(3, '0')}`,
        timestamp: ts,
        location: 'main_gate',
        telemetry: { altitude_m: 19, battery_pct: Number((88 - i * 0.05).toFixed(1)), heading_deg: 175 },
        observations: [
          {
            object_type: 'person',
            zone: 'main_gate',
            track_id: `p-demo-a-${stamp}`,
            stationary: true,
            confidence: 0.91,
            label_source: 'simulated',
          },
          {
            object_type: 'person',
            zone: 'main_gate',
            track_id: `p-demo-b-${stamp}`,
            stationary: true,
            confidence: 0.88,
            label_source: 'simulated',
          },
        ],
      })
    }
    return {
      scenario_id: `demo-two-people-${stamp}`,
      name: `Live Demo — Two People Loitering (${stamp})`,
      description: 'Simulated observation stream: two people remain at main_gate for 74s (no prewritten alerts).',
      source: 'simulated',
      timezone: 'Asia/Kolkata',
      frames,
    }
  }

  if (presetId === 'truck_block_exit') {
    // 2s step * 20 = 40s stationary truck in emergency_exit => 1 real CRITICAL alert
    for (let i = 0; i <= 20; i += 1) {
      const ts = isoWithIst(baseMs + i * 2000)
      frames.push({
        frame_id: `demoex-${stamp}-${String(i).padStart(3, '0')}`,
        timestamp: ts,
        location: 'emergency_exit',
        telemetry: { altitude_m: 20, battery_pct: Number((84 - i * 0.05).toFixed(1)), heading_deg: 90 },
        observations: [
          {
            object_type: 'truck',
            zone: 'emergency_exit',
            track_id: `trk-demo-${stamp}`,
            color: 'white',
            model: 'delivery truck',
            stationary: true,
            confidence: 0.94,
            label_source: 'simulated',
          },
        ],
      })
    }
    return {
      scenario_id: `demo-blocked-exit-${stamp}`,
      name: `Live Demo — Truck Blocking Exit (${stamp})`,
      description: 'Simulated observation stream: stationary truck blocks emergency_exit for 40s (no prewritten alerts).',
      source: 'simulated',
      timezone: 'Asia/Kolkata',
      frames,
    }
  }

  // dual_incident: person at main_gate (70s) + stationary van at emergency_exit (36s)
  for (let i = 0; i <= 35; i += 1) {
    const ts = isoWithIst(baseMs + i * 2000)
    const obs = [
      {
        object_type: 'person',
        zone: 'main_gate',
        track_id: `p-dual-${stamp}`,
        stationary: true,
        confidence: 0.9,
        label_source: 'simulated',
      },
    ]
    if (i >= 17) {
      obs.push({
        object_type: 'van',
        zone: 'emergency_exit',
        track_id: `van-dual-${stamp}`,
        color: 'silver',
        model: 'cargo van',
        stationary: true,
        confidence: 0.93,
        label_source: 'simulated',
      })
    }
    frames.push({
      frame_id: `demodual-${stamp}-${String(i).padStart(3, '0')}`,
      timestamp: ts,
      location: 'main_gate',
      telemetry: { altitude_m: 22, battery_pct: Number((80 - i * 0.04).toFixed(1)), heading_deg: 180 },
      observations: obs,
    })
  }
  return {
    scenario_id: `demo-dual-incident-${stamp}`,
    name: `Live Demo — Dual Gate & Exit (${stamp})`,
    description: 'Simulated observation stream: person loitering 70s at main_gate + van blocking emergency_exit 36s.',
    source: 'simulated',
    timezone: 'Asia/Kolkata',
    frames,
  }
}

const LIVE_DEMO_PRESETS = [
  {
    id: 'two_people_loiter',
    label: '2 people loitering (74s)',
    detail: 'Main gate · triggers 2 real HIGH alerts via RuleEngine',
    tone: 'high',
  },
  {
    id: 'truck_block_exit',
    label: 'Truck blocking exit (40s)',
    detail: 'Emergency exit · triggers 1 real CRITICAL pinned alert',
    tone: 'critical',
  },
  {
    id: 'dual_incident',
    label: 'Dual gate + exit incident',
    detail: 'Triggers both HIGH and CRITICAL alerts simultaneously',
    tone: 'critical',
  },
]

const SAMPLE_SCENARIO = JSON.stringify(
  {
    scenario_id: 'reviewer-demo-01',
    name: 'Reviewer Demo — Delivery Truck',
    description: 'Observation-only input entered by reviewer (no prewritten alerts).',
    source: 'reviewer_input',
    timezone: 'Asia/Kolkata',
    frames: [
      {
        frame_id: 'rev-001',
        timestamp: '2026-12-22T17:15:00+05:30',
        location: 'main_gate',
        telemetry: { altitude_m: 20, battery_pct: 84, heading_deg: 180 },
        observations: [
          {
            object_type: 'truck',
            zone: 'main_gate',
            track_id: 'trk-rev-1',
            color: 'green',
            model: 'delivery truck',
            stationary: false,
            label_source: 'manual',
          },
        ],
      },
      {
        frame_id: 'rev-002',
        timestamp: '2026-12-22T17:15:02+05:30',
        location: 'main_gate',
        telemetry: { altitude_m: 20, battery_pct: 83.9, heading_deg: 180 },
        observations: [
          {
            object_type: 'truck',
            zone: 'main_gate',
            track_id: 'trk-rev-1',
            color: 'green',
            model: 'delivery truck',
            stationary: true,
            label_source: 'manual',
          },
        ],
      },
    ],
  },
  null,
  2,
)

export default function SimulationLabView({
  scenarios,
  selectedScenario,
  baselineThresholds,
  eventsById,
  replayResult,
  replaying,
  replayError,
  onSelectScenario,
  onReplay,
  onResetReplay,
  onIngest,
  onInspectFrame,
}) {
  const defaultLoitering = baselineThresholds?.loitering_seconds ?? 60
  const defaultBlocked = baselineThresholds?.blocked_exit_seconds ?? 30
  const defaultGap = baselineThresholds?.presence_gap_seconds ?? 3

  const [loitering, setLoitering] = useState(defaultLoitering)
  const [blockedExit, setBlockedExit] = useState(defaultBlocked)
  const [gapSeconds, setGapSeconds] = useState(defaultGap)

  const [rawJson, setRawJson] = useState(SAMPLE_SCENARIO)
  const [ingesting, setIngesting] = useState(false)
  const [ingestErr, setIngestErr] = useState(null)
  const [ingestOk, setIngestOk] = useState(null)
  const [activePresetId, setActivePresetId] = useState(null)

  async function handleTriggerPreset(presetId) {
    if (ingesting || activePresetId) return
    setActivePresetId(presetId)
    setIngestErr(null)
    setIngestOk(null)
    try {
      const scenarioObj = buildLivePresetScenario(presetId)
      const jsonText = JSON.stringify(scenarioObj, null, 2)
      setRawJson(jsonText)
      // 2-second processing loader so the operator clearly sees sequential rule evaluation
      await new Promise((resolve) => setTimeout(resolve, 2000))
      const res = await onIngest(jsonText)
      setIngestOk(res)
    } catch (err) {
      setIngestErr(err instanceof Error ? err.message : 'Live trigger ingestion failed')
    } finally {
      setActivePresetId(null)
    }
  }

  function handleRun(overrideLoitering) {
    const target = typeof overrideLoitering === 'number' ? overrideLoitering : loitering
    setLoitering(target)
    onReplay({
      scenario_id: selectedScenario || null,
      loitering_threshold_seconds: Number(target),
      blocked_exit_threshold_seconds: Number(blockedExit),
      presence_gap_seconds: Number(gapSeconds),
    })
  }

  function handleReset() {
    setLoitering(defaultLoitering)
    setBlockedExit(defaultBlocked)
    setGapSeconds(defaultGap)
    onResetReplay()
  }

  async function handleIngestSubmit(e) {
    e.preventDefault()
    setIngesting(true)
    setIngestErr(null)
    setIngestOk(null)
    try {
      const res = await onIngest(rawJson)
      setIngestOk(res)
    } catch (err) {
      setIngestErr(err instanceof Error ? err.message : 'Ingestion failed')
    } finally {
      setIngesting(false)
    }
  }

  const diff = replayResult?.diff
  const noChange =
    replayResult && !replayError && diff.added.length === 0 && diff.removed.length === 0

  return (
    <div className="grid gap-4 xl:grid-cols-12">
      {/* Left: Deterministic Rule Replay */}
      <section className="space-y-4 rounded-xl border border-[#dbd0bd] bg-[#fafaf7] p-5 xl:col-span-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#1a1d1e]">Rule Experimentation &amp; Replay</h2>
            <p className="mt-0.5 text-xs text-[#6e685e]">
              Replay stored frames with experimental thresholds. Original baseline data is untouched.
            </p>
          </div>
          <select
            aria-label="Replay scenario"
            value={selectedScenario}
            onChange={(e) => onSelectScenario?.(e.target.value)}
            className="max-w-[210px] rounded-md border border-[#dbd0bd] bg-white px-2.5 py-1.5 text-xs text-[#1a1d1e]"
          >
            <option value="">All scenarios ({scenarios.length})</option>
            {scenarios.map((s) => (
              <option key={s.scenario_id} value={s.scenario_id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-4 rounded-lg border border-[#ebe3d3] bg-[#f5f1e8]/70 p-4">
          <div>
            <div className="flex justify-between text-xs">
              <label htmlFor="lab-loiter" className="font-semibold text-[#1a1d1e]">
                Loitering threshold
              </label>
              <span className="tabular-nums font-mono font-semibold text-[#1b4d3e]">{loitering} s</span>
            </div>
            <input
              id="lab-loiter"
              type="range"
              min="15"
              max="120"
              step="5"
              value={loitering}
              onChange={(e) => setLoitering(Number(e.target.value))}
              className="mt-2 w-full accent-[#1b4d3e]"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[45, 60, 90].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleRun(p)}
                  disabled={replaying}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${
                    Number(loitering) === p
                      ? 'border-[#1b4d3e] bg-[#1b4d3e] text-[#fafaf7]'
                      : 'border-[#dbd0bd] bg-white text-[#3a3c3d] hover:bg-[#ebe3d3]'
                  }`}
                >
                  {p} s
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="lab-exit" className="font-medium text-[#1a1d1e]">
                  Blocked exit threshold
                </label>
                <span className="tabular-nums font-mono text-[#1a1d1e]">{blockedExit} s</span>
              </div>
              <input
                id="lab-exit"
                type="range"
                min="10"
                max="90"
                step="5"
                value={blockedExit}
                onChange={(e) => setBlockedExit(Number(e.target.value))}
                className="mt-2 w-full accent-[#1b4d3e]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="lab-gap" className="font-medium text-[#1a1d1e]">
                  Presence gap cutoff
                </label>
                <span className="tabular-nums font-mono text-[#1a1d1e]">{gapSeconds} s</span>
              </div>
              <input
                id="lab-gap"
                type="range"
                min="1"
                max="10"
                step="1"
                value={gapSeconds}
                onChange={(e) => setGapSeconds(Number(e.target.value))}
                className="mt-2 w-full accent-[#1b4d3e]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleRun()}
              disabled={replaying}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#1b4d3e] px-4 py-2 text-xs font-semibold text-[#fafaf7] hover:bg-[#143a2e] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {replaying ? 'Replaying…' : 'Run experimental replay'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-md border border-[#dbd0bd] bg-white px-3 py-2 text-xs font-medium text-[#3a3c3d] hover:bg-[#ebe3d3]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>

        {replayError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            Replay failed: {replayError}
          </div>
        )}

        {replayResult && !replayError && (
          <div className="space-y-3 rounded-lg border border-[#dbd0bd] bg-white p-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border border-[#ebe3d3] bg-[#f5f1e8] p-3">
                <p className="text-[11px] font-medium text-[#6e685e]">Baseline alerts</p>
                <p className="mt-0.5 tabular-nums text-xl font-semibold text-[#1a1d1e]">
                  {diff.summary.baseline_alert_count}
                </p>
              </div>
              <div className="rounded-md border border-[#1b4d3e]/30 bg-[#e6f0ec] p-3">
                <p className="text-[11px] font-medium text-[#1b4d3e]">
                  Experimental ({replayResult.thresholds.loitering_threshold_seconds}s)
                </p>
                <p className="mt-0.5 tabular-nums text-xl font-semibold text-[#1b4d3e]">
                  {replayResult.alerts_count}
                </p>
              </div>
            </div>

            {noChange ? (
              <p className="text-xs text-[#6e685e]">
                No change — replaying {replayResult.frames_replayed} frames produced the same alerts
                as baseline.
              </p>
            ) : (
              <div className="space-y-2">
                {diff.added.map((al) => (
                  <div
                    key={`add-${al.alert_id}`}
                    className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"
                  >
                    <p className="font-semibold">
                      Added · {formatIncidentTitle(al)} ({formatZone(al.zone)})
                    </p>
                    <p className="mt-0.5 tabular-nums">
                      {formatIst(al.triggered_at)} IST · Dwell {Math.round(al.dwell_seconds)}s ≥{' '}
                      {al.threshold_seconds}s
                    </p>
                    <button
                      type="button"
                      onClick={() => onInspectFrame?.(al.scenario_id, al.triggered_frame_id, al)}
                      className="mt-1 font-mono text-[11px] font-medium underline"
                    >
                      Inspect {al.triggered_frame_id}
                    </button>
                  </div>
                ))}
                {diff.removed.map((al) => (
                  <div
                    key={`rem-${al.alert_id}`}
                    className="rounded-md border border-[#dbd0bd] bg-[#f5f1e8] p-3 text-xs text-[#1a1d1e]"
                  >
                    <p className="font-semibold">
                      Removed · {formatIncidentTitle(al)} ({formatZone(al.zone)})
                    </p>
                    <p className="mt-0.5 text-[#3a3c3d]">
                      {buildReplayExplanation(al, eventsById, replayResult.thresholds)}
                    </p>
                    <button
                      type="button"
                      onClick={() => onInspectFrame?.(al.scenario_id, al.triggered_frame_id, null)}
                      className="mt-1 font-mono text-[11px] font-medium text-[#1b4d3e] underline"
                    >
                      Previous trigger: {al.triggered_frame_id}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Right: Live Trigger Presets + Custom Scenario JSON Ingestion */}
      <section className="space-y-3 rounded-xl border border-[#dbd0bd] bg-[#fafaf7] p-5 xl:col-span-6">
        <div className="rounded-lg border border-[#dbd0bd] bg-[#f5f1e8] p-3">
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-[#1b4d3e]" />
            <h3 className="text-xs font-semibold text-[#1a1d1e]">
              Trigger Live Demo Alerts (Simulated Observations)
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-[#575248]">
            Runs a 2s loader and sends real observation frames (no prewritten alerts) to{' '}
            <code className="font-mono text-[#1b4d3e]">POST /api/scenarios/ingest</code> so the
            deterministic RuleEngine fires genuine alerts, toasts, and bell badges.
          </p>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
            {LIVE_DEMO_PRESETS.map((preset) => {
              const isRunning = activePresetId === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={Boolean(activePresetId) || ingesting}
                  onClick={() => handleTriggerPreset(preset.id)}
                  className={`rounded-md border px-2.5 py-2 text-left transition disabled:opacity-50 ${
                    preset.tone === 'critical'
                      ? 'border-red-300 bg-white hover:bg-red-50'
                      : 'border-amber-300 bg-white hover:bg-amber-50'
                  }`}
                >
                  <p
                    className={`flex items-center gap-1 text-[11px] font-semibold ${
                      preset.tone === 'critical' ? 'text-red-800' : 'text-amber-800'
                    }`}
                  >
                    {isRunning && <Loader2 className="h-3 w-3 animate-spin" />}
                    {isRunning ? 'Evaluating…' : preset.label}
                  </p>
                  <p className="mt-0.5 text-[10px] leading-snug text-[#6e685e]">{preset.detail}</p>
                </button>
              )
            })}
          </div>
          {activePresetId && (
            <div
              role="status"
              className="mt-2.5 flex items-center gap-2 rounded-md border border-[#cbe0d7] bg-[#e6f0ec] px-3 py-2 text-[11px] font-medium text-[#143a2e]"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1b4d3e]" />
              Streaming simulated frames sequentially through SessionTracker &amp; RuleEngine…
            </div>
          )}
        </div>

        <div className="flex items-start justify-between gap-2 pt-1">
          <div>
            <h2 className="text-sm font-semibold text-[#1a1d1e]">Custom Scenario Ingestion</h2>
            <p className="mt-0.5 text-xs text-[#6e685e]">
              Observations only — payloads containing prewritten alerts are rejected (HTTP 422).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setRawJson(SAMPLE_SCENARIO)
              setIngestErr(null)
              setIngestOk(null)
            }}
            className="text-xs font-medium text-[#1b4d3e] hover:underline"
          >
            Restore sample
          </button>
        </div>

        <form onSubmit={handleIngestSubmit} className="space-y-3">
          <textarea
            aria-label="Custom scenario JSON"
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            rows={16}
            spellCheck={false}
            className="w-full rounded-lg border border-[#dbd0bd] bg-white p-3 font-mono text-[11px] text-[#1a1d1e] focus:border-[#1b4d3e] focus:outline-none"
          />

          {ingestErr && (
            <div
              role="alert"
              className="max-h-28 overflow-y-auto rounded-md border border-red-200 bg-red-50 p-3 text-xs break-words text-red-900"
            >
              {ingestErr}
            </div>
          )}

          {ingestOk && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              Ingested <strong>{ingestOk.scenario_id}</strong>: {ingestOk.frames_inserted} new
              frame(s), {ingestOk.frames_skipped_duplicate} duplicate(s) skipped,{' '}
              {ingestOk.events_count} event(s), {ingestOk.alerts_count} alert(s).
            </div>
          )}

          <button
            type="submit"
            disabled={ingesting}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#1b4d3e] px-4 py-2 text-xs font-semibold text-[#fafaf7] hover:bg-[#143a2e] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {ingesting ? 'Validating & ingesting…' : 'Validate & ingest scenario'}
          </button>
        </form>
      </section>
    </div>
  )
}
