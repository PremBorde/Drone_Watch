import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { buildReplayExplanation, formatIncidentTitle, formatZone } from '../utils/format.js'

export default function ReplayDrawer({
  open,
  scenarioId,
  scenarioLabel,
  baselineThresholds,
  eventsById,
  replayResult,
  replaying,
  replayError,
  onClose,
  onReplay,
  onReset,
}) {
  const defaultLoitering = baselineThresholds?.loitering_seconds ?? 60
  const defaultBlocked = baselineThresholds?.blocked_exit_seconds ?? 30
  const defaultGap = baselineThresholds?.presence_gap_seconds ?? 3

  const [loitering, setLoitering] = useState(defaultLoitering)
  const [blockedExit, setBlockedExit] = useState(defaultBlocked)
  const [gapSeconds, setGapSeconds] = useState(defaultGap)
  const [showAdvanced, setShowAdvanced] = useState(false)

  useEffect(() => {
    if (!open) return
    function onKey(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  function run(overrideLoitering) {
    const target = typeof overrideLoitering === 'number' ? overrideLoitering : loitering
    setLoitering(target)
    onReplay({
      scenario_id: scenarioId || null,
      loitering_threshold_seconds: Number(target),
      blocked_exit_threshold_seconds: Number(blockedExit),
      presence_gap_seconds: Number(gapSeconds),
    })
  }

  function handleReset() {
    setLoitering(defaultLoitering)
    setBlockedExit(defaultBlocked)
    setGapSeconds(defaultGap)
    onReset()
  }

  const diff = replayResult?.diff
  const noChange =
    replayResult &&
    !replayError &&
    diff.added.length === 0 &&
    diff.removed.length === 0

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
          role="dialog"
          aria-modal="true"
          aria-labelledby="replay-drawer-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose()
          }}
        >
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="flex h-full w-full max-w-md flex-col border-l border-[#dbd0bd] bg-[#fafaf7] shadow-xl"
          >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Deterministic rule replay</p>
            <h2 id="replay-drawer-title" className="mt-0.5 text-base font-semibold text-slate-900">
              Test rules
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Scope: <span className="font-medium text-slate-900">{scenarioLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close test rules panel"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <p className="text-xs leading-relaxed text-slate-600">
            Replays the exact same stored observations with temporary thresholds. Original baseline
            data is never modified.
          </p>

          {/* Primary control: Loitering */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="loitering-slider" className="text-sm font-medium text-slate-900">
                Loitering threshold
              </label>
              <span className="tabular-nums font-mono text-sm font-semibold text-[#1b4d3e]">
                {loitering} s
              </span>
            </div>
            <input
              id="loitering-slider"
              type="range"
              min="15"
              max="120"
              step="5"
              value={loitering}
              onChange={(e) => setLoitering(Number(e.target.value))}
              className="mt-3 w-full accent-[#1b4d3e]"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {[45, 60, 90].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => run(preset)}
                  disabled={replaying}
                  className={`rounded-md border px-3 py-1 text-xs font-medium tabular-nums transition ${
                    Number(loitering) === preset
                      ? 'border-[#1b4d3e] bg-[#1b4d3e] text-[#fafaf7]'
                      : 'border-[#dbd0bd] bg-[#fafaf7] text-[#3a3c3d] hover:bg-[#ebe3d3]'
                  }`}
                >
                  {preset} s
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Baseline default: {defaultLoitering} s (inclusive)
            </p>
          </div>

          {/* Collapsible Advanced Controls */}
          <div className="rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <span>Advanced controls</span>
              <span className="text-slate-500">{showAdvanced ? 'Hide' : 'Show'}</span>
            </button>
            {showAdvanced && (
              <div className="space-y-4 border-t border-slate-200 px-4 py-4">
                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="blocked-slider" className="font-medium text-slate-800">
                      Blocked exit threshold
                    </label>
                    <span className="tabular-nums font-mono text-slate-900">{blockedExit} s</span>
                  </div>
                  <input
                    id="blocked-slider"
                    type="range"
                    min="10"
                    max="90"
                    step="5"
                    value={blockedExit}
                    onChange={(e) => setBlockedExit(Number(e.target.value))}
                    className="mt-2 w-full accent-blue-700"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Baseline default: {defaultBlocked} s stationary
                  </p>
                </div>

                <div>
                  <div className="flex justify-between text-xs">
                    <label htmlFor="gap-slider" className="font-medium text-slate-800">
                      Presence gap cutoff
                    </label>
                    <span className="tabular-nums font-mono text-slate-900">{gapSeconds} s</span>
                  </div>
                  <input
                    id="gap-slider"
                    type="range"
                    min="1"
                    max="10"
                    step="1"
                    value={gapSeconds}
                    onChange={(e) => setGapSeconds(Number(e.target.value))}
                    className="mt-2 w-full accent-blue-700"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Baseline default: {defaultGap} s (gap &gt; cutoff splits visits)
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Replay error vs result */}
          {replayError && (
            <div className="rounded-md border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
              <p className="font-semibold">Replay failed</p>
              <p className="mt-1">{replayError}</p>
            </div>
          )}

          {replayResult && !replayError && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">Baseline</p>
                  <p className="mt-0.5 tabular-nums text-lg font-semibold text-slate-900">
                    {diff.summary.baseline_alert_count}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      alert{diff.summary.baseline_alert_count === 1 ? '' : 's'}
                    </span>
                  </p>
                </div>
                <div className="rounded-md border border-blue-200 bg-blue-50/50 p-3">
                  <p className="text-[11px] font-medium text-blue-700">
                    Replay ({replayResult.thresholds.loitering_threshold_seconds}s)
                  </p>
                  <p className="mt-0.5 tabular-nums text-lg font-semibold text-slate-900">
                    {replayResult.alerts_count}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      alert{replayResult.alerts_count === 1 ? '' : 's'}
                    </span>
                  </p>
                </div>
              </div>

              {noChange ? (
                <p className="text-xs text-slate-600">
                  No change — replaying {replayResult.frames_replayed} frames produced the exact
                  same alerts as baseline.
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
                      <p className="mt-1 leading-relaxed">
                        Triggered at frame <code className="font-mono">{al.triggered_frame_id}</code>{' '}
                        once dwell reached {Math.round(al.dwell_seconds)}s (threshold{' '}
                        {al.threshold_seconds}s).
                      </p>
                    </div>
                  ))}
                  {diff.removed.map((al) => (
                    <div
                      key={`rem-${al.alert_id}`}
                      className="rounded-md border border-slate-300 bg-white p-3 text-xs text-slate-800"
                    >
                      <p className="font-semibold text-slate-900">
                        Removed · {formatIncidentTitle(al)} ({formatZone(al.zone)})
                      </p>
                      <p className="mt-1 leading-relaxed text-slate-600">
                        {buildReplayExplanation(al, eventsById, replayResult.thresholds)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={() => run()}
            disabled={replaying}
            className="flex-1 rounded-md bg-[#1b4d3e] px-4 py-2 text-xs font-medium text-[#fafaf7] hover:bg-[#143a2e] disabled:opacity-50"
          >
            {replaying ? 'Replaying…' : 'Replay frames'}
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Reset
          </button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
