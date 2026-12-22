import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Info, Search } from 'lucide-react'
import { fetchFramesPage, searchData } from '../api.js'
import { formatIst, formatSourceLabel, formatZone } from '../utils/format.js'

const PAGE_SIZE = 50
const EMPTY = {
  q: '',
  object_type: '',
  zone: '',
  source: '',
  start_time: '',
  end_time: '',
}

function toIstIso(datetimeLocalVal) {
  if (!datetimeLocalVal) return undefined
  // Input type=datetime-local yields YYYY-MM-DDTHH:mm (treat as IST +05:30)
  return datetimeLocalVal.length === 16 ? `${datetimeLocalVal}:00+05:30` : `${datetimeLocalVal}+05:30`
}

export default function InvestigationsView({
  scenarios,
  selectedScenario,
  onSelectScenario,
  onInspectFrame,
}) {
  const [tab, setTab] = useState('events')
  const [filters, setFilters] = useState(EMPTY)
  const [applied, setApplied] = useState(EMPTY)
  const [events, setEvents] = useState([])
  const [frames, setFrames] = useState([])
  const [totalFrames, setTotalFrames] = useState(0)
  const [frameOffset, setFrameOffset] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const runSearch = useCallback(
    async (scId, f, offset = 0) => {
      setLoading(true)
      setError(null)
      try {
        const common = {
          scenario_id: scId || undefined,
          source: f.source || undefined,
          object_type: f.object_type || undefined,
          zone: f.zone || undefined,
          start_time: toIstIso(f.start_time),
          end_time: toIstIso(f.end_time),
          q: f.q || undefined,
        }
        const [sRes, fRes] = await Promise.all([
          searchData({ ...common, limit: PAGE_SIZE, offset }),
          fetchFramesPage({
            scenario_id: common.scenario_id,
            source: common.source,
            object_type: common.object_type,
            zone: common.zone,
            start_time: common.start_time,
            end_time: common.end_time,
            query: common.q,
            limit: PAGE_SIZE,
            offset,
          }),
        ])
        setEvents(sRes.events || [])
        setFrames(fRes.frames || [])
        setTotalFrames(fRes.total_frames ?? fRes.frames?.length ?? 0)
        setFrameOffset(offset)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Investigation query failed')
      } finally {
        setLoading(false)
      }
    },
    [],
  )

  useEffect(() => {
    let active = true
    const common = {
      scenario_id: selectedScenario || undefined,
      source: applied.source || undefined,
      object_type: applied.object_type || undefined,
      zone: applied.zone || undefined,
      start_time: toIstIso(applied.start_time),
      end_time: toIstIso(applied.end_time),
      q: applied.q || undefined,
    }
    Promise.all([
      searchData({ ...common, limit: PAGE_SIZE, offset: 0 }),
      fetchFramesPage({
        scenario_id: common.scenario_id,
        source: common.source,
        object_type: common.object_type,
        zone: common.zone,
        start_time: common.start_time,
        end_time: common.end_time,
        query: common.q,
        limit: PAGE_SIZE,
        offset: 0,
      }),
    ])
      .then(([sRes, fRes]) => {
        if (!active) return
        setEvents(sRes.events || [])
        setFrames(fRes.frames || [])
        setTotalFrames(fRes.total_frames ?? fRes.frames?.length ?? 0)
        setFrameOffset(0)
        setError(null)
      })
      .catch((err) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Investigation query failed')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [selectedScenario, applied])

  function applyQuick(scId, nextFilters, nextTab = 'events') {
    setTab(nextTab)
    setFilters(nextFilters)
    setApplied(nextFilters)
    if (scId !== selectedScenario) onSelectScenario?.(scId)
  }

  const scSourceMap = new Map(scenarios.map((s) => [s.scenario_id, s.source]))
  const fromNum = totalFrames === 0 ? 0 : frameOffset + 1
  const toNum = Math.min(totalFrames, frameOffset + frames.length)
  const canPrev = frameOffset > 0
  const canNext = frameOffset + PAGE_SIZE < totalFrames

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-xl border border-[#dbd0bd] bg-[#fafaf7] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#1a1d1e]">Investigations &amp; Search</h2>
            <p className="text-xs text-[#6e685e]">
              Deterministic SQL search across all scenarios — works with or without AI.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[#6e685e]">Reviewer queries:</span>
            <button
              type="button"
              onClick={() =>
                applyQuick('sim-blue-f150-twice', { ...EMPTY, object_type: 'truck' }, 'events')
              }
              className="rounded-full border border-[#dbd0bd] bg-white px-2.5 py-1 font-medium text-[#1a1d1e] hover:bg-[#ebe3d3]"
            >
              Truck visits
            </button>
            <button
              type="button"
              onClick={() =>
                applyQuick(
                  'sim-midnight-loitering',
                  { ...EMPTY, object_type: 'person', zone: 'main_gate' },
                  'events',
                )
              }
              className="rounded-full border border-[#dbd0bd] bg-white px-2.5 py-1 font-medium text-[#1a1d1e] hover:bg-[#ebe3d3]"
            >
              Midnight gate
            </button>
            <button
              type="button"
              onClick={() =>
                applyQuick('sim-blocked-exit', { ...EMPTY, zone: 'emergency_exit' }, 'events')
              }
              className="rounded-full border border-[#dbd0bd] bg-white px-2.5 py-1 font-medium text-[#1a1d1e] hover:bg-[#ebe3d3]"
            >
              Emergency exit
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            setApplied({ ...filters })
          }}
          className="grid gap-2.5 md:grid-cols-6"
        >
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#6e685e]" />
            <input
              type="text"
              aria-label="Free text search"
              placeholder="Search frame ID, model, description…"
              value={filters.q}
              onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
              className="w-full rounded-md border border-[#dbd0bd] bg-white py-2 pl-8 pr-3 text-xs text-[#1a1d1e] placeholder-[#6e685e] focus:border-[#1b4d3e] focus:outline-none"
            />
          </div>

          <select
            aria-label="Object class"
            value={filters.object_type}
            onChange={(e) => setFilters((f) => ({ ...f, object_type: e.target.value }))}
            className="rounded-md border border-[#dbd0bd] bg-white px-2.5 py-2 text-xs text-[#1a1d1e] focus:border-[#1b4d3e] focus:outline-none"
          >
            <option value="">All objects</option>
            <option value="person">Person</option>
            <option value="truck">Truck</option>
            <option value="van">Van</option>
            <option value="car">Car</option>
            <option value="motorcycle">Motorcycle</option>
            <option value="bicycle">Bicycle</option>
          </select>

          <select
            aria-label="Zone"
            value={filters.zone}
            onChange={(e) => setFilters((f) => ({ ...f, zone: e.target.value }))}
            className="rounded-md border border-[#dbd0bd] bg-white px-2.5 py-2 text-xs text-[#1a1d1e] focus:border-[#1b4d3e] focus:outline-none"
          >
            <option value="">All zones</option>
            <option value="main_gate">Main gate</option>
            <option value="emergency_exit">Emergency exit</option>
            <option value="courtyard">Courtyard</option>
            <option value="parking_lot">Parking lot</option>
            <option value="clip_bicycle">Clip: bicycle</option>
            <option value="clip_highway">Clip: highway</option>
            <option value="clip_parking_lot">Clip: parking lot</option>
            <option value="clip_traffic">Clip: traffic</option>
            <option value="clip_warehouse">Clip: warehouse</option>
          </select>

          <select
            aria-label="Data source"
            value={filters.source}
            onChange={(e) => setFilters((f) => ({ ...f, source: e.target.value }))}
            className="rounded-md border border-[#dbd0bd] bg-white px-2.5 py-2 text-xs text-[#1a1d1e] focus:border-[#1b4d3e] focus:outline-none"
          >
            <option value="">All sources</option>
            <option value="simulated">Simulated</option>
            <option value="prerecorded">Prerecorded</option>
            <option value="reviewer_input">Reviewer input</option>
          </select>

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-md bg-[#1b4d3e] px-3 py-2 text-xs font-medium text-[#fafaf7] hover:bg-[#143a2e] disabled:opacity-50"
            >
              {loading ? '…' : 'Search'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFilters(EMPTY)
                setApplied(EMPTY)
              }}
              className="rounded-md border border-[#dbd0bd] bg-white px-2.5 py-2 text-xs font-medium text-[#3a3c3d] hover:bg-[#ebe3d3]"
            >
              Clear
            </button>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-[#6e685e] md:col-span-3">
            <span className="shrink-0">Start (IST):</span>
            <input
              type="datetime-local"
              value={filters.start_time}
              onChange={(e) => setFilters((f) => ({ ...f, start_time: e.target.value }))}
              className="w-full rounded-md border border-[#dbd0bd] bg-white px-2 py-1.5 text-xs text-[#1a1d1e] focus:border-[#1b4d3e] focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2 text-[11px] text-[#6e685e] md:col-span-3">
            <span className="shrink-0">End (IST):</span>
            <input
              type="datetime-local"
              value={filters.end_time}
              onChange={(e) => setFilters((f) => ({ ...f, end_time: e.target.value }))}
              className="w-full rounded-md border border-[#dbd0bd] bg-white px-2 py-1.5 text-xs text-[#1a1d1e] focus:border-[#1b4d3e] focus:outline-none"
            />
          </label>
        </form>
      </div>

      {/* Shared concise uncertainty note */}
      <div className="flex items-center gap-2 rounded-lg border border-[#ebe3d3] bg-[#f5f1e8] px-3.5 py-2 text-[11px] text-[#6e685e]">
        <Info className="h-3.5 w-3.5 shrink-0 text-[#1b4d3e]" />
        <span>
          Track IDs and visit events do not prove unique physical identity across separate visits.
          Color/model attributes from simulated scenarios are simulated labels; prerecorded labels
          come from local YOLO/ByteTrack inference.
        </span>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          {error}
        </div>
      )}

      {/* Results table with accurate pagination */}
      <div className="overflow-hidden rounded-xl border border-[#dbd0bd] bg-[#fafaf7]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ebe3d3] px-5 py-3">
          <div className="flex items-center gap-4" role="tablist" aria-label="Investigation results">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'events'}
              onClick={() => setTab('events')}
              className={`pb-0.5 text-sm font-semibold ${
                tab === 'events'
                  ? 'border-b-2 border-[#1b4d3e] text-[#1a1d1e]'
                  : 'text-[#6e685e] hover:text-[#1a1d1e]'
              }`}
            >
              Events ({events.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'frames'}
              onClick={() => setTab('frames')}
              className={`pb-0.5 text-sm font-semibold ${
                tab === 'frames'
                  ? 'border-b-2 border-[#1b4d3e] text-[#1a1d1e]'
                  : 'text-[#6e685e] hover:text-[#1a1d1e]'
              }`}
            >
              Frames ({totalFrames})
            </button>
          </div>

          {tab === 'frames' && totalFrames > 0 && (
            <div className="flex items-center gap-2 text-xs tabular-nums text-[#6e685e]">
              <span>
                Showing <strong className="text-[#1a1d1e]">{fromNum}–{toNum}</strong> of{' '}
                <strong className="text-[#1a1d1e]">{totalFrames}</strong>
              </span>
              <button
                type="button"
                disabled={!canPrev || loading}
                onClick={() => runSearch(selectedScenario, applied, Math.max(0, frameOffset - PAGE_SIZE))}
                aria-label="Previous page"
                className="rounded border border-[#dbd0bd] bg-white p-1 hover:bg-[#ebe3d3] disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!canNext || loading}
                onClick={() => runSearch(selectedScenario, applied, frameOffset + PAGE_SIZE)}
                aria-label="Next page"
                className="rounded border border-[#dbd0bd] bg-white p-1 hover:bg-[#ebe3d3] disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="max-h-[460px] overflow-auto">
          {tab === 'events' ? (
            events.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#6e685e]">
                No events match these filters.
              </p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-[#ebe3d3] bg-[#f5f1e8] text-[10px] font-semibold uppercase tracking-wider text-[#6e685e]">
                  <tr>
                    <th className="px-4 py-2.5">Object &amp; class</th>
                    <th className="px-4 py-2.5">Source</th>
                    <th className="px-4 py-2.5">Location</th>
                    <th className="px-4 py-2.5">Start (IST)</th>
                    <th className="px-4 py-2.5 text-right">Dwell</th>
                    <th className="px-4 py-2.5">Frames</th>
                    <th className="px-4 py-2.5 text-right">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ebe3d3]">
                  {events.map((ev) => (
                    <tr key={ev.event_id} className="hover:bg-[#f5f1e8]/70">
                      <td className="px-4 py-2.5">
                        <span className="font-semibold capitalize text-[#1a1d1e]">
                          {ev.color ? `${ev.color} ` : ''}
                          {ev.model || ev.object_type}
                        </span>
                        <span className="ml-1.5 text-[10px] uppercase text-[#6e685e]">
                          {ev.object_type}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-[#6e685e]">
                        {formatSourceLabel(scSourceMap.get(ev.scenario_id) || ev.label_source)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-[#3a3c3d]">
                        {formatZone(ev.zone)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-[#6e685e]">
                        {formatIst(ev.start_time)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-[#1a1d1e]">
                        {Math.round(ev.observed_dwell_seconds)}s
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[10px] text-[#6e685e]">
                        {ev.first_frame_id} → {ev.last_frame_id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectFrame?.(ev.scenario_id, ev.first_frame_id, null)}
                          className="font-semibold text-[#1b4d3e] hover:underline"
                        >
                          View evidence
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : frames.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#6e685e]">No indexed frames match.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-[#ebe3d3] bg-[#f5f1e8] text-[10px] font-semibold uppercase tracking-wider text-[#6e685e]">
                <tr>
                  <th className="px-4 py-2.5">Frame ID</th>
                  <th className="px-4 py-2.5">Time (IST)</th>
                  <th className="px-4 py-2.5">Location</th>
                  <th className="px-4 py-2.5">Source</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5 text-right">Open</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ebe3d3]">
                {frames.map((fr) => (
                  <tr key={`${fr.scenario_id}:${fr.frame_id}`} className="hover:bg-[#f5f1e8]/70">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] font-medium text-[#1a1d1e]">
                      {fr.frame_id}
                      {fr.observation_count === 0 && (
                        <span className="ml-1.5 font-sans text-[10px] text-[#6e685e]">empty</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-[#6e685e]">
                      {formatIst(fr.timestamp)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[#3a3c3d]">
                      {formatZone(fr.location)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[#6e685e]">
                      {formatSourceLabel(fr.source)}
                    </td>
                    <td className="max-w-md px-4 py-2.5 text-[#3a3c3d]">{fr.description}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectFrame?.(fr.scenario_id, fr.frame_id, null)}
                        className="font-semibold text-[#1b4d3e] hover:underline"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
