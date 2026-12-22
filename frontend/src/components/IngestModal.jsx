import { useState } from 'react'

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

export default function IngestModal({ open, onClose, onIngest }) {
  const [rawJson, setRawJson] = useState(SAMPLE_SCENARIO)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)

  if (!open) return null

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const result = await onIngest(rawJson)
      setSubmitting(false)
      onClose(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to ingest scenario')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              Ingest New Scenario (Observations Only)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Submit frames with observations and telemetry. Prewritten alerts are rejected by the
              backend (`422`), and re-importing existing frames will not duplicate rows.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose(null)}
            className="rounded px-2 py-1 text-sm text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4">
          <textarea
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            rows={14}
            spellCheck={false}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
          />
          {error && (
            <div className="mt-3 rounded-lg border border-rose-800 bg-rose-950/50 p-3 text-xs text-rose-300">
              {error}
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => onClose(null)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {submitting ? 'Ingesting…' : 'Validate & Replay'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
