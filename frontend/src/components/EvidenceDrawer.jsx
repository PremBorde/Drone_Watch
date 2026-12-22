import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, Copy, X } from 'lucide-react'
import { formatIst, formatZone } from '../utils/format.js'

export default function EvidenceDrawer({
  open,
  scenarioId,
  targetFrameId,
  frames,
  loading,
  error,
  alertMatch,
  onClose,
  onNavigateFrame,
  onBrowseAllFrames,
}) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!open) return
    function onKey(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const frameIdx = frames.findIndex(
    (f) => f.scenario_id === scenarioId && f.frame_id === targetFrameId,
  )
  const frame = frameIdx >= 0 ? frames[frameIdx] : null
  const prevFrame = frameIdx > 0 ? frames[frameIdx - 1] : null
  const nextFrame = frameIdx >= 0 && frameIdx < frames.length - 1 ? frames[frameIdx + 1] : null

  async function handleCopy() {
    if (!targetFrameId) return
    try {
      await navigator.clipboard.writeText(targetFrameId)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard unavailable in insecure context
    }
  }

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
          aria-labelledby="evidence-drawer-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose()
          }}
        >
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="flex h-full w-full max-w-lg flex-col border-l border-[#dbd0bd] bg-[#fafaf7] shadow-xl"
          >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">Frame evidence</p>
            <h2
              id="evidence-drawer-title"
              className="mt-0.5 truncate text-base font-semibold text-slate-900"
            >
              {alertMatch ? alertMatch.title : targetFrameId || 'Observation'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close evidence drawer"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading && (
            <p className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Loading exact frame evidence…
            </p>
          )}

          {!loading && error && (
            <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              Could not load evidence: {error}
            </div>
          )}

          {!loading && !error && !frame && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Evidence frame not found</p>
              <p className="mt-1 text-xs leading-relaxed">
                Expected frame <code className="font-mono">{targetFrameId}</code> in scenario{' '}
                <code className="font-mono">{scenarioId}</code>, but it is not indexed. We never
                substitute an unrelated frame.
              </p>
            </div>
          )}

          {!loading && !error && frame && (
            <div className="space-y-4">
              {/* Frame identity row */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
                <div className="min-w-0">
                  <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                    Frame ID
                  </span>
                  <div className="flex items-center gap-2">
                    <code className="font-mono text-sm font-medium text-slate-900">
                      {frame.frame_id}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {copied ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                <span className="tabular-nums text-xs text-slate-600">
                  {formatIst(frame.timestamp)} IST
                </span>
              </div>

              {alertMatch && (
                <div
                  className={`rounded-md border p-3 text-xs ${
                    alertMatch.severity === 'critical'
                      ? 'border-red-200 bg-red-50 text-red-900'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  <p className="font-semibold">Alert trigger frame · {alertMatch.rule_name.replaceAll('_', ' ')}</p>
                  <p className="mt-1 leading-relaxed">{alertMatch.recommendation}</p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Observation summary
                </h3>
                <p className="mt-1.5 rounded-md border border-slate-200 bg-white p-3 text-sm leading-relaxed text-slate-800">
                  {frame.description}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-slate-500">Scenario</dt>
                  <dd className="mt-0.5 font-mono text-slate-900">{frame.scenario_id}</dd>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-slate-500">Location</dt>
                  <dd className="mt-0.5 font-medium text-slate-900">
                    {formatZone(frame.location)}
                  </dd>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-slate-500">Objects in frame</dt>
                  <dd className="mt-0.5 tabular-nums font-medium text-slate-900">
                    {frame.observation_count === 0 ? 'None (empty frame)' : frame.observation_count}
                  </dd>
                </div>
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                  <dt className="text-slate-500">Source</dt>
                  <dd className="mt-0.5 font-medium capitalize text-slate-900">
                    {String(frame.source || 'simulated').replaceAll('_', ' ')}
                  </dd>
                </div>
              </dl>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Telemetry
                </h3>
                {frame.telemetry ? (
                  <dl className="mt-1.5 grid grid-cols-3 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs tabular-nums">
                    <div>
                      <dt className="text-slate-500">Altitude</dt>
                      <dd className="font-medium text-slate-900">
                        {frame.telemetry.altitude_m !== undefined
                          ? `${frame.telemetry.altitude_m} m`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Battery</dt>
                      <dd className="font-medium text-slate-900">
                        {frame.telemetry.battery_pct !== undefined
                          ? `${frame.telemetry.battery_pct}%`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Heading</dt>
                      <dd className="font-medium text-slate-900">
                        {frame.telemetry.heading_deg !== undefined
                          ? `${frame.telemetry.heading_deg}°`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mt-1.5 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                    Telemetry missing for this frame.
                  </p>
                )}
              </div>

              <p className="text-xs leading-relaxed text-slate-500">
                Attributes marked as simulated or detector labels are not verified identities. Track
                IDs do not prove identity across separate visits.
              </p>
            </div>
          )}
        </div>

        {/* Footer nav */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!prevFrame}
              onClick={() => prevFrame && onNavigateFrame(prevFrame.scenario_id, prevFrame.frame_id)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={!nextFrame}
              onClick={() => nextFrame && onNavigateFrame(nextFrame.scenario_id, nextFrame.frame_id)}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
            {frameIdx >= 0 && (
              <span className="tabular-nums text-[11px] text-slate-500">
                {frameIdx + 1} / {frames.length}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              onClose()
              onBrowseAllFrames(scenarioId)
            }}
            className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline"
          >
            Browse frames
          </button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
