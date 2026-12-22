import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'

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

  useEffect(() => {
    if (!open) return
    function onKey(e) {
      if (e.key === 'Escape') onClose(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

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
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ingest-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose(null)
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-2xl rounded-lg border border-[#dbd0bd] bg-[#fafaf7] shadow-xl"
          >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="ingest-modal-title" className="text-base font-semibold text-slate-900">
                Add scenario
              </h2>
              <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                Observations only
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Paste timestamped frames with observations and optional telemetry. Prewritten alerts
              are rejected (`422`), and re-importing existing frames never creates duplicates.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose(null)}
            aria-label="Close add scenario dialog"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-5 py-4">
          <label htmlFor="scenario-json-input" className="sr-only">
            Scenario observations JSON
          </label>
          <textarea
            id="scenario-json-input"
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            rows={14}
            spellCheck={false}
            className="w-full rounded-md border border-slate-300 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-blue-700 focus:bg-white focus:outline-none"
          />
          {error && (
            <div
              role="alert"
              className="mt-3 max-h-28 overflow-y-auto rounded-md border border-red-200 bg-red-50 p-3 text-xs break-words text-red-900"
            >
              {error}
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setRawJson(SAMPLE_SCENARIO)
                setError(null)
              }}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline"
            >
              Restore sample JSON
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onClose(null)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-[#1b4d3e] px-4 py-2 text-xs font-medium text-[#fafaf7] hover:bg-[#143a2e] disabled:opacity-50"
              >
                {submitting ? 'Validating…' : 'Validate & ingest'}
              </button>
            </div>
          </div>
        </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
