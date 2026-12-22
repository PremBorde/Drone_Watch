import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Copy, Film } from 'lucide-react'
import AnalystPanel from './AnalystPanel.jsx'
import { formatIst, formatSourceLabel, formatZone } from '../utils/format.js'

const BOX_COLORS = {
  person: '#f59e0b',
  car: '#22c55e',
  truck: '#38bdf8',
  van: '#fb7185',
  motorcycle: '#a3e635',
  bicycle: '#2dd4bf',
}

export default function AnalystWorkspace({
  selectedScenario,
  aiConfigured,
  messages,
  onPushMessage,
  onClear,
  question,
  setQuestion,
  busy,
  setBusy,
  onCiteFrame,
  evidenceFrame,
  evidenceFrames,
  evidenceIdx,
  evidenceLoading,
  evidenceError,
  evidenceAlert,
  onInspectFrame,
  onOpenVideoIntelligence,
}) {
  const [copiedFid, setCopiedFid] = useState(false)
  const [localUnavailable, setLocalUnavailable] = useState({})

  const evPrev = evidenceIdx > 0 ? evidenceFrames[evidenceIdx - 1] : null
  const evNext =
    evidenceIdx >= 0 && evidenceIdx < evidenceFrames.length - 1
      ? evidenceFrames[evidenceIdx + 1]
      : null

  const isPrerecorded = evidenceFrame?.source === 'prerecorded'
  const clipIdx =
    isPrerecorded && evidenceIdx >= 0 ? evidenceIdx : null
  const mediaKey = evidenceFrame ? `${evidenceFrame.scenario_id}:${evidenceFrame.frame_id}` : ''
  const tryLocalImg = Boolean(
    isPrerecorded && clipIdx !== null && !localUnavailable[mediaKey],
  )
  const obsList = evidenceFrame?.observations || []
  const hasBbox = obsList.some((o) => Array.isArray(o.bbox_norm) && o.bbox_norm.length === 4)

  return (
    <div className="grid gap-3 lg:h-[calc(100vh-76px)] lg:grid-cols-12">
      {/* Left column (~70%): Full-height Conversation */}
      <div className="min-h-[520px] min-w-0 lg:col-span-8 lg:min-h-0">
        <AnalystPanel
          variant="workspace"
          selectedScenario={selectedScenario}
          aiConfigured={aiConfigured}
          messages={messages}
          onPushMessage={onPushMessage}
          onClear={onClear}
          question={question}
          setQuestion={setQuestion}
          busy={busy}
          setBusy={setBusy}
          onCiteFrame={onCiteFrame}
        />
      </div>

      {/* Right column (~30%): Live Evidence Inspector */}
      <aside
        aria-label="Selected evidence"
        className="flex min-h-[360px] flex-col overflow-hidden rounded-lg border border-[#dbd0bd] bg-[#fafaf7] lg:col-span-4 lg:min-h-0"
      >
        <div className="flex items-center justify-between border-b border-[#ebe3d3] px-3.5 py-2.5">
          <div>
            <h3 className="text-[12.5px] font-semibold text-[#1a1d1e]">Evidence</h3>
            <p className="text-[10.5px] text-[#6e685e]">Click any frame citation to inspect</p>
          </div>
          {evidenceFrame && isPrerecorded && (
            <button
              type="button"
              onClick={() => onOpenVideoIntelligence?.(evidenceFrame.scenario_id)}
              className="inline-flex items-center gap-1 rounded-md border border-[#dbd0bd] bg-white px-2 py-1 text-[10.5px] font-medium text-[#1b4d3e] hover:bg-[#ebe3d3]"
            >
              <Film className="h-3 w-3" />
              Video
            </button>
          )}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
          {evidenceLoading ? (
            <p className="text-[#6e685e]">Loading indexed frame evidence…</p>
          ) : evidenceError ? (
            <p className="rounded border border-red-200 bg-red-50 p-2.5 text-red-900">
              {evidenceError}
            </p>
          ) : !evidenceFrame ? (
            <div className="rounded-lg border border-dashed border-[#c8bca6] bg-[#f5f1e8] p-4 text-[11px] leading-relaxed text-[#6e685e]">
              No frame selected yet. Ask the analyst a question and click any cited{' '}
              <code className="font-mono text-[#1b4d3e]">frame_id</code> chip to inspect its exact
              observations, bounding boxes, and telemetry here.
            </div>
          ) : (
            <>
              {/* Frame header */}
              <div className="flex items-center justify-between gap-2 rounded-md border border-[#dbd0bd] bg-white px-2.5 py-1.5">
                <code className="truncate font-mono text-[11px] font-semibold text-[#1a1d1e]">
                  {evidenceFrame.frame_id}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(evidenceFrame.frame_id)
                    setCopiedFid(true)
                    setTimeout(() => setCopiedFid(false), 1200)
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-[#dbd0bd] px-1.5 py-0.5 text-[10px] text-[#3a3c3d] hover:bg-[#ebe3d3]"
                >
                  {copiedFid ? (
                    <Check className="h-3 w-3 text-[#16a34a]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedFid ? 'Copied' : 'Copy'}
                </button>
              </div>

              {/* Frame visual (local annotated JPEG if available, else real bbox_norm SVG) */}
              {tryLocalImg ? (
                <div className="relative aspect-video overflow-hidden rounded-md border border-[#dbd0bd] bg-[#1a1d1e]">
                  <img
                    src={`/api/local-media/${evidenceFrame.scenario_id}/frame/${clipIdx}`}
                    alt={evidenceFrame.frame_id}
                    className="h-full w-full object-contain"
                    onError={() =>
                      setLocalUnavailable((prev) => ({ ...prev, [mediaKey]: true }))
                    }
                  />
                  <span className="absolute left-1.5 top-1.5 rounded bg-[#143a2e]/85 px-1.5 py-0.5 font-mono text-[9px] text-[#fafaf7]">
                    Local preview
                  </span>
                </div>
              ) : hasBbox ? (
                <div className="overflow-hidden rounded-md border border-[#dbd0bd] bg-[#1a1d1e]">
                  <svg viewBox="0 0 1000 562.5" className="block aspect-video w-full">
                    {obsList.map((obs, i) => {
                      const b = obs.bbox_norm
                      if (!b || b.length !== 4) return null
                      const color = BOX_COLORS[obs.object_type] || '#e2e8f0'
                      return (
                        <rect
                          key={`${obs.track_id || i}-${i}`}
                          x={b[0] * 1000}
                          y={b[1] * 562.5}
                          width={Math.max(4, (b[2] - b[0]) * 1000)}
                          height={Math.max(4, (b[3] - b[1]) * 562.5)}
                          fill={color}
                          fillOpacity="0.16"
                          stroke={color}
                          strokeWidth="2.5"
                        />
                      )
                    })}
                  </svg>
                  <p className="border-t border-[#2d3234] px-2 py-1 text-[9.5px] text-[#cbd5e1]">
                    Indexed bbox_norm detections (source video not publicly hosted)
                  </p>
                </div>
              ) : null}

              {evidenceAlert && (
                <div
                  className={`rounded-md border p-2 text-[11px] ${
                    evidenceAlert.severity === 'critical'
                      ? 'border-red-200 bg-red-50 text-red-900'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  <strong>Trigger frame:</strong> {evidenceAlert.recommendation}
                </div>
              )}

              <p className="rounded-md border border-[#ebe3d3] bg-[#f5f1e8] p-2.5 text-[11.5px] leading-relaxed text-[#1a1d1e]">
                {evidenceFrame.description}
              </p>

              <dl className="grid grid-cols-2 gap-1.5 text-[10.5px]">
                <div className="rounded border border-[#ebe3d3] bg-white p-1.5">
                  <dt className="text-[#6e685e]">Time (IST)</dt>
                  <dd className="mt-0.5 tabular-nums font-medium text-[#1a1d1e]">
                    {formatIst(evidenceFrame.timestamp)}
                  </dd>
                </div>
                <div className="rounded border border-[#ebe3d3] bg-white p-1.5">
                  <dt className="text-[#6e685e]">Location</dt>
                  <dd className="mt-0.5 font-medium text-[#1a1d1e]">
                    {formatZone(evidenceFrame.location)}
                  </dd>
                </div>
                <div className="rounded border border-[#ebe3d3] bg-white p-1.5">
                  <dt className="text-[#6e685e]">Source</dt>
                  <dd className="mt-0.5 font-medium text-[#1a1d1e]">
                    {formatSourceLabel(evidenceFrame.source)}
                  </dd>
                </div>
                <div className="rounded border border-[#ebe3d3] bg-white p-1.5">
                  <dt className="text-[#6e685e]">Detections</dt>
                  <dd className="mt-0.5 tabular-nums font-medium text-[#1a1d1e]">
                    {evidenceFrame.observation_count === 0
                      ? 'Empty frame'
                      : evidenceFrame.observation_count}
                  </dd>
                </div>
              </dl>

              {/* Observation details */}
              {obsList.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[10.5px] font-semibold text-[#575248]">Observations</p>
                  <ul className="max-h-36 space-y-1 overflow-y-auto pr-0.5 text-[10.5px]">
                    {obsList.slice(0, 12).map((o, i) => (
                      <li
                        key={`${o.track_id || i}-${i}`}
                        className="flex items-center justify-between gap-2 rounded border border-[#ebe3d3] bg-white px-2 py-1"
                      >
                        <span className="truncate font-medium capitalize text-[#1a1d1e]">
                          {o.object_type}
                          {o.track_id ? (
                            <span className="ml-1 font-mono text-[10px] font-normal text-[#6e685e]">
                              {o.track_id}
                            </span>
                          ) : null}
                        </span>
                        <span className="shrink-0 tabular-nums text-[#6e685e]">
                          {o.stationary ? 'stationary' : 'moving'}
                          {o.confidence ? ` · ${Math.round(o.confidence * 100)}%` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Telemetry */}
              <div className="rounded-md border border-[#ebe3d3] bg-white p-2 text-[10.5px]">
                <p className="font-semibold text-[#575248]">Telemetry</p>
                {evidenceFrame.telemetry ? (
                  <p className="mt-0.5 tabular-nums text-[#1a1d1e]">
                    Alt {evidenceFrame.telemetry.altitude_m ?? '—'}m · Battery{' '}
                    {evidenceFrame.telemetry.battery_pct ?? '—'}% · Heading{' '}
                    {evidenceFrame.telemetry.heading_deg ?? '—'}°
                  </p>
                ) : (
                  <p className="mt-0.5 text-[#6e685e]">Telemetry missing.</p>
                )}
              </div>

              {/* Prev / Next related frame nav */}
              <div className="flex items-center justify-between gap-2 border-t border-[#ebe3d3] pt-2">
                <button
                  type="button"
                  disabled={!evPrev}
                  onClick={() => evPrev && onInspectFrame(evPrev.scenario_id, evPrev.frame_id, null)}
                  className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] bg-white px-2 py-1 text-[11px] hover:bg-[#ebe3d3] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <span className="tabular-nums text-[10.5px] text-[#6e685e]">
                  {evidenceIdx >= 0 ? `${evidenceIdx + 1} / ${evidenceFrames.length}` : '—'}
                </span>
                <button
                  type="button"
                  disabled={!evNext}
                  onClick={() => evNext && onInspectFrame(evNext.scenario_id, evNext.frame_id, null)}
                  className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] bg-white px-2 py-1 text-[11px] hover:bg-[#ebe3d3] disabled:opacity-40"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
