import { useState } from 'react'

export default function ReplayPanel({
  selectedScenario,
  baselineThresholds,
  replayResult,
  replaying,
  onReplay,
  onResetReplay,
}) {
  const [loitering, setLoitering] = useState(baselineThresholds?.loitering_seconds ?? 60)
  const [blockedExit, setBlockedExit] = useState(baselineThresholds?.blocked_exit_seconds ?? 30)
  const [gapSeconds, setGapSeconds] = useState(baselineThresholds?.presence_gap_seconds ?? 3)

  function handleRun(overrideLoitering) {
    const targetLoitering = typeof overrideLoitering === 'number' ? overrideLoitering : loitering
    setLoitering(targetLoitering)
    onReplay({
      scenario_id: selectedScenario || null,
      loitering_threshold_seconds: Number(targetLoitering),
      blocked_exit_threshold_seconds: Number(blockedExit),
      presence_gap_seconds: Number(gapSeconds),
    })
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-sky-300">
            Threshold Replay (Deterministic Rules)
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Change a rule threshold and replay the exact same stored frames to see why alerts
            appear or disappear.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[45, 60, 90].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handleRun(preset)}
              disabled={replaying}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                Number(loitering) === preset
                  ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500'
              }`}
            >
              {preset}s
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-4">
        <label className="block">
          <span className="flex justify-between text-xs text-slate-300">
            <span>Loitering threshold</span>
            <span className="font-mono text-amber-300">{loitering}s</span>
          </span>
          <input
            type="range"
            min="15"
            max="120"
            step="5"
            value={loitering}
            onChange={(e) => setLoitering(Number(e.target.value))}
            className="mt-2 w-full accent-sky-400"
          />
        </label>

        <label className="block">
          <span className="flex justify-between text-xs text-slate-300">
            <span>Blocked exit threshold</span>
            <span className="font-mono text-amber-300">{blockedExit}s</span>
          </span>
          <input
            type="range"
            min="10"
            max="90"
            step="5"
            value={blockedExit}
            onChange={(e) => setBlockedExit(Number(e.target.value))}
            className="mt-2 w-full accent-sky-400"
          />
        </label>

        <label className="block">
          <span className="flex justify-between text-xs text-slate-300">
            <span>Presence gap cutoff</span>
            <span className="font-mono text-slate-200">{gapSeconds}s</span>
          </span>
          <input
            type="range"
            min="1"
            max="10"
            step="1"
            value={gapSeconds}
            onChange={(e) => setGapSeconds(Number(e.target.value))}
            className="mt-2 w-full accent-sky-400"
          />
        </label>

        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => handleRun()}
            disabled={replaying}
            className="flex-1 rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            {replaying ? 'Replaying…' : 'Replay Frames'}
          </button>
          {replayResult && (
            <button
              type="button"
              onClick={() => {
                setLoitering(baselineThresholds?.loitering_seconds ?? 60)
                setBlockedExit(baselineThresholds?.blocked_exit_seconds ?? 30)
                setGapSeconds(baselineThresholds?.presence_gap_seconds ?? 3)
                onResetReplay()
              }}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {replayResult && (
        <div className="mt-4 rounded-lg border border-slate-700/80 bg-slate-950/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-white">
              Replay Result: {replayResult.frames_replayed} frames →{' '}
              <span className="text-sky-300">{replayResult.alerts_count} alert(s)</span>{' '}
              <span className="text-slate-400">
                (baseline: {replayResult.diff.summary.baseline_alert_count})
              </span>
            </span>
            <div className="flex gap-2">
              <span className="rounded bg-emerald-950/80 px-2 py-0.5 text-emerald-300">
                +{replayResult.diff.summary.added_count} added
              </span>
              <span className="rounded bg-rose-950/80 px-2 py-0.5 text-rose-300">
                -{replayResult.diff.summary.removed_count} removed
              </span>
            </div>
          </div>
          <ul className="mt-2.5 space-y-1 text-xs text-slate-300">
            {replayResult.diff.summary.explanations.map((line, i) => (
              <li
                key={i}
                className={
                  line.startsWith('REMOVED:')
                    ? 'text-rose-300'
                    : line.startsWith('ADDED:')
                      ? 'text-emerald-300'
                      : 'text-slate-400'
                }
              >
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
