import { useMemo, useState } from 'react'
import { formatIst, formatZone } from '../utils/format.js'

export default function InteractiveTimeline({
  events,
  alerts,
  selectedEventId,
  playbackFraction = null,
  isMixed = false,
  onSelectEvent,
}) {
  const [classFilter, setClassFilter] = useState('all')
  const [alertsOnly, setAlertsOnly] = useState(false)

  const alertsByEvent = useMemo(() => {
    const map = new Map()
    ;(alerts || []).forEach((a) => map.set(a.event_id, a))
    return map
  }, [alerts])

  const objectClasses = useMemo(() => {
    const set = new Set((events || []).map((e) => e.object_type))
    return ['all', ...Array.from(set).sort()]
  }, [events])

  const filtered = useMemo(() => {
    return (events || []).filter((ev) => {
      if (classFilter !== 'all' && ev.object_type !== classFilter) return false
      if (alertsOnly && !alertsByEvent.has(ev.event_id)) return false
      return true
    })
  }, [events, classFilter, alertsOnly, alertsByEvent])

  const span = useMemo(() => {
    if (filtered.length === 0) return { min: 0, max: 1, dur: 1 }
    const times = filtered.map((e) => new Date(e.start_time).getTime())
    const min = Math.min(...times)
    const max = Math.max(...filtered.map((e) => new Date(e.last_seen_time).getTime()))
    return { min, max, dur: Math.max(1000, max - min) }
  }, [filtered])

  // Cap plotted dots for very dense aerial clips while keeping list accurate
  const plotted = filtered.slice(0, 80)

  return (
    <div className="rounded-xl border border-[#dbd0bd] bg-[#fafaf7] px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-[#1a1d1e]">Interactive timeline</h3>
          <span className="tabular-nums text-[11px] text-[#6e685e]">
            {filtered.length} event{filtered.length === 1 ? '' : 's'}
            {isMixed ? ' · chronological across scenarios' : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {objectClasses.slice(0, 6).map((cls) => (
            <button
              key={cls}
              type="button"
              onClick={() => setClassFilter(cls)}
              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize transition ${
                classFilter === cls
                  ? 'border-[#1b4d3e] bg-[#1b4d3e] text-[#fafaf7]'
                  : 'border-[#dbd0bd] bg-white text-[#6e685e] hover:border-[#b8ab95] hover:text-[#1a1d1e]'
              }`}
            >
              {cls}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setAlertsOnly((v) => !v)}
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${
              alertsOnly
                ? 'border-red-700 bg-red-700 text-white'
                : 'border-[#dbd0bd] bg-white text-[#6e685e] hover:text-[#1a1d1e]'
            }`}
          >
            Alerts only
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="mt-3 text-xs text-[#6e685e]">No events match the selected timeline filters.</p>
      ) : (
        <>
          {/* Horizontal marker track */}
          <div className="relative mt-4 h-10 rounded-lg border border-[#ebe3d3] bg-[#f5f1e8] px-3">
            <div className="absolute left-3 right-3 top-1/2 h-px -translate-y-1/2 bg-[#c8bca6]" />

            {playbackFraction !== null && !isMixed && (
              <div
                className="pointer-events-none absolute top-1 bottom-1 w-0.5 bg-[#1b4d3e]"
                style={{ left: `calc(12px + (100% - 24px) * ${Math.max(0, Math.min(1, playbackFraction))})` }}
                title="Current playback position"
              />
            )}

            {plotted.map((ev) => {
              const t = new Date(ev.start_time).getTime()
              const pct = isMixed
                ? (plotted.indexOf(ev) + 0.5) / Math.max(1, plotted.length)
                : (t - span.min) / span.dur
              const al = alertsByEvent.get(ev.event_id)
              const isSelected = selectedEventId === ev.event_id
              const dotClass = al
                ? al.severity === 'critical'
                  ? 'bg-red-600'
                  : 'bg-amber-600'
                : 'bg-[#1b4d3e]/75'
              return (
                <button
                  key={ev.event_id}
                  type="button"
                  onClick={() => onSelectEvent?.(ev, al || null)}
                  title={`${ev.object_type} · ${formatZone(ev.zone)} · ${formatIst(ev.start_time, false)} IST (${Math.round(ev.observed_dwell_seconds)}s)`}
                  aria-label={`Inspect ${ev.object_type} event at ${formatIst(ev.start_time, false)} IST`}
                  style={{ left: `calc(12px + (100% - 24px) * ${Math.max(0, Math.min(1, pct))})` }}
                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition ${
                    isSelected
                      ? `h-4 w-4 ring-2 ring-[#1a1d1e] ring-offset-2 ring-offset-[#f5f1e8] ${dotClass}`
                      : al
                        ? `h-3 w-3 hover:scale-125 ${dotClass}`
                        : `h-2 w-2 opacity-80 hover:scale-150 hover:opacity-100 ${dotClass}`
                  }`}
                />
              )
            })}
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[10px] tabular-nums text-[#6e685e]">
            <span>{formatIst(new Date(span.min).toISOString(), isMixed)} IST</span>
            <span>
              {filtered.length > 80 ? `Showing first 80 of ${filtered.length} markers` : `${Math.round(span.dur / 1000)}s window`}
            </span>
            <span>{formatIst(new Date(span.max).toISOString(), isMixed)} IST</span>
          </div>

          {/* Compact clickable event pills below */}
          <div className="mt-3 max-h-32 overflow-y-auto pr-1">
            <ul className="divide-y divide-[#ebe3d3]">
              {filtered.slice(0, 18).map((ev) => {
                const al = alertsByEvent.get(ev.event_id)
                const isSelected = selectedEventId === ev.event_id
                return (
                  <li key={ev.event_id}>
                    <button
                      type="button"
                      onClick={() => onSelectEvent?.(ev, al || null)}
                      className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs transition ${
                        isSelected ? 'bg-[#e6f0ec] font-medium text-[#1a1d1e]' : 'hover:bg-[#f5f1e8]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            al?.severity === 'critical'
                              ? 'bg-red-600'
                              : al?.severity === 'high'
                                ? 'bg-amber-600'
                                : 'bg-[#1b4d3e]/70'
                          }`}
                        />
                        <span className="truncate capitalize text-[#1a1d1e]">
                          {ev.color ? `${ev.color} ` : ''}
                          {ev.model || ev.object_type}
                        </span>
                        <span className="hidden truncate text-[#6e685e] sm:inline">
                          · {formatZone(ev.zone)}
                        </span>
                      </span>
                      <span className="shrink-0 tabular-nums text-[11px] text-[#6e685e]">
                        {formatIst(ev.start_time, false)} · {Math.round(ev.observed_dwell_seconds)}s
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}
