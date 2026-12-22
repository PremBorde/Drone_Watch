import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  Maximize2,
  Pause,
  Play,
} from 'lucide-react'
import { fetchFramesForScenario } from '../api.js'
import { formatIst } from '../utils/format.js'
import InteractiveTimeline from './InteractiveTimeline.jsx'

// Verified original clip FPS measured in Milestone 4 inspection (vs 5.0 FPS sampled observations)
const ORIGINAL_CLIP_FPS = {
  'clip-bicycle': '23.98 FPS',
  'clip-highway': '25.00 FPS',
  'clip-parking-lot': '59.94 FPS',
  'clip-traffic': '60.00 FPS',
  'clip-warehouse': '25.00 FPS',
}

const BOX_COLORS = {
  person: '#16a34a',
  car: '#1d4ed8',
  truck: '#b45309',
  van: '#ea580c',
  motorcycle: '#0f766e',
  bicycle: '#4f46e5',
}

export default function VideoIntelligence({
  scenarios,
  selectedScenario,
  onSelectScenario,
  events,
  alerts,
  onInspectFrame,
}) {
  const prerecorded = useMemo(
    () => scenarios.filter((s) => s.source === 'prerecorded'),
    [scenarios],
  )
  const activeClipId = prerecorded.some((s) => s.scenario_id === selectedScenario)
    ? selectedScenario
    : prerecorded[0]?.scenario_id || ''

  const activeScenario = prerecorded.find((s) => s.scenario_id === activeClipId) || null

  const [frames, setFrames] = useState([])
  const [loadedClipId, setLoadedClipId] = useState('')
  const [error, setError] = useState(null)
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [showBoxes, setShowBoxes] = useState(true)
  const [classFilter, setClassFilter] = useState('all')
  const [localMediaUnavailableFor, setLocalMediaUnavailableFor] = useState({})
  const stageRef = useRef(null)

  const useLocalMedia = Boolean(activeClipId && !localMediaUnavailableFor[activeClipId])
  const localFrameUrl = useLocalMedia ? `/api/local-media/${activeClipId}/frame/${idx}` : null

  const loading = Boolean(activeClipId && loadedClipId !== activeClipId)

  useEffect(() => {
    if (!activeClipId) return
    let active = true
    fetchFramesForScenario(activeClipId, 200, true)
      .then((res) => {
        if (!active) return
        setFrames(res.frames || [])
        setError(null)
        setPlaying(false)
        setIdx(0)
      })
      .catch((err) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Failed to load indexed clip frames')
      })
      .finally(() => {
        if (active) setLoadedClipId(activeClipId)
      })
    return () => {
      active = false
    }
  }, [activeClipId])

  useEffect(() => {
    if (!playing || frames.length <= 1) return
    const intervalMs = Math.max(80, Math.round(200 / speed)) // 5 FPS base = 200ms/frame
    const id = setInterval(() => {
      setIdx((prev) => {
        if (prev >= frames.length - 1) {
          setPlaying(false)
          return prev
        }
        return prev + 1
      })
    }, intervalMs)
    return () => clearInterval(id)
  }, [playing, speed, frames.length])

  const currentFrame = frames[idx] || null
  const currentObs = useMemo(() => {
    const raw = currentFrame?.observations || []
    if (classFilter === 'all') return raw
    return raw.filter((o) => o.object_type === classFilter)
  }, [currentFrame, classFilter])

  const allClasses = useMemo(() => {
    const set = new Set()
    frames.forEach((fr) => (fr.observations || []).forEach((o) => set.add(o.object_type)))
    return ['all', ...Array.from(set).sort()]
  }, [frames])

  const clipEvents = useMemo(
    () => events.filter((e) => e.scenario_id === activeClipId),
    [events, activeClipId],
  )
  const clipAlerts = useMemo(
    () => alerts.filter((a) => a.scenario_id === activeClipId),
    [alerts, activeClipId],
  )

  // Parse actual processing config honestly from scenario.description
  const metaConfig = useMemo(() => {
    const desc = activeScenario?.description || ''
    const modelMatch = desc.match(/with\s+([a-zA-Z0-9_-]+)\s+@/)
    const imgszMatch = desc.match(/imgsz=(\d+)/)
    const confMatch = desc.match(/conf=([0-9.]+)/)
    const fpsMatch = desc.match(/([0-9.]+)\s+fps/)
    const trackerMatch = desc.match(/\(([^)]*bytetrack[^)]*)\)/i)
    return {
      model: modelMatch ? modelMatch[1] : 'unknown',
      imgsz: imgszMatch ? imgszMatch[1] : '—',
      conf: confMatch ? confMatch[1] : '—',
      sampleFps: fpsMatch ? `${fpsMatch[1]} FPS` : '—',
      tracker: trackerMatch ? trackerMatch[1] : 'bytetrack',
      originalFps: ORIGINAL_CLIP_FPS[activeClipId] || '—',
    }
  }, [activeScenario, activeClipId])

  const playbackFraction = frames.length > 1 ? idx / (frames.length - 1) : 0

  function handleFullscreen() {
    const el = stageRef.current
    if (!el) return
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      el.requestFullscreen?.().catch(() => {})
    }
  }

  function handleTimelineSelect(ev, al) {
    setPlaying(false)
    const targetFid = al?.triggered_frame_id || ev.first_frame_id
    const found = frames.findIndex((f) => f.frame_id === targetFid)
    if (found >= 0) setIdx(found)
    onInspectFrame?.(ev.scenario_id, targetFid, al || null)
  }

  if (prerecorded.length === 0) {
    return (
      <div className="rounded-xl border border-[#dbd0bd] bg-[#fafaf7] p-8 text-center text-sm text-[#6e685e]">
        No prerecorded video scenarios loaded.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Clip selector + verified pipeline metadata strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dbd0bd] bg-[#fafaf7] px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {prerecorded.map((sc) => {
            const label = sc.scenario_id.replace('clip-', '').replace('-', ' ')
            const isSel = sc.scenario_id === activeClipId
            return (
              <button
                key={sc.scenario_id}
                type="button"
                onClick={() => onSelectScenario?.(sc.scenario_id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium capitalize transition ${
                  isSel
                    ? 'border-[#1b4d3e] bg-[#1b4d3e] text-[#fafaf7]'
                    : 'border-[#dbd0bd] bg-white text-[#3a3c3d] hover:bg-[#ebe3d3]'
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums text-[#6e685e]">
          <span>
            Model: <strong className="font-mono text-[#1a1d1e]">{metaConfig.model}</strong>
          </span>
          <span>
            Res: <strong className="font-mono text-[#1a1d1e]">{metaConfig.imgsz}</strong>
          </span>
          <span>
            Conf: <strong className="font-mono text-[#1a1d1e]">{metaConfig.conf}</strong>
          </span>
          <span>
            Sampled: <strong className="text-[#1a1d1e]">{metaConfig.sampleFps}</strong>{' '}
            (orig {metaConfig.originalFps})
          </span>
          <span>
            Tracker: <strong className="font-mono text-[#1a1d1e]">{metaConfig.tracker}</strong>
          </span>
        </div>
      </div>

      {/* Honest licensing / fallback notice */}
      <div className="flex items-start gap-2.5 rounded-lg border border-[#dbd0bd] bg-[#f5f1e8] px-4 py-2.5 text-xs text-[#3a3c3d]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1b4d3e]" />
        <p className="leading-relaxed">
          <strong className="text-[#1a1d1e]">Indexed-observation replay mode:</strong> Raw MP4
          footage is excluded from public Render deployment pending redistribution licensing
          confirmation. Bounding boxes, confidence scores, and ByteTrack IDs below are the{' '}
          <strong>actual preprocessed detections</strong> stored from local inference (actual run
          used <code className="font-mono text-[#1b4d3e]">{metaConfig.tracker}</code>; default{' '}
          <code className="font-mono text-[#1b4d3e]">bytetrack.yaml</code> performed better in our
          continuity benchmark and is recommended for future runs).
        </p>
      </div>

      {/* Main Replay Stage + Current Frame Detections */}
      <div className="grid gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <div
            ref={stageRef}
            className="overflow-hidden rounded-xl border border-[#dbd0bd] bg-[#fafaf7]"
          >
            {/* Stage header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ebe3d3] bg-[#fafaf7] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold text-[#1a1d1e]">
                  {currentFrame?.frame_id || '—'}
                </span>
                <span className="text-[#6e685e]">
                  {currentFrame ? `${formatIst(currentFrame.timestamp)} IST` : ''}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowBoxes((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] bg-white px-2 py-1 text-[11px] font-medium text-[#3a3c3d] hover:bg-[#ebe3d3]"
                >
                  {showBoxes ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  Boxes
                </button>
                <button
                  type="button"
                  onClick={handleFullscreen}
                  aria-label="Toggle fullscreen"
                  className="inline-flex items-center gap-1 rounded border border-[#dbd0bd] bg-white px-2 py-1 text-[11px] font-medium text-[#3a3c3d] hover:bg-[#ebe3d3]"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
              </div>
            </div>

            {/* Normalized Detection Canvas (with local-only real annotated frame when available) */}
            <div className="relative aspect-video w-full bg-[#1a1d1e]">
              {loading ? (
                <div className="flex h-full items-center justify-center text-xs text-[#dbd0bd]">
                  Loading indexed frame observations…
                </div>
              ) : error ? (
                <div className="flex h-full items-center justify-center px-6 text-center text-xs text-red-300">
                  {error}
                </div>
              ) : localFrameUrl ? (
                <>
                  <img
                    src={localFrameUrl}
                    alt={`${activeClipId} frame ${idx}`}
                    className="block h-full w-full object-contain"
                    onError={() =>
                      setLocalMediaUnavailableFor((prev) => ({ ...prev, [activeClipId]: true }))
                    }
                  />
                  <span className="pointer-events-none absolute left-2.5 top-2.5 rounded bg-[#143a2e]/85 px-2 py-0.5 font-mono text-[10px] text-[#fafaf7]">
                    Local preview · not hosted publicly
                  </span>
                </>
              ) : (
                <svg viewBox="0 0 1000 562.5" className="block h-full w-full">
                  <defs>
                    <pattern id="vid-grid" width="50" height="50" patternUnits="userSpaceOnUse">
                      <path
                        d="M 50 0 L 0 0 0 50"
                        fill="none"
                        stroke="#2d3234"
                        strokeWidth="0.8"
                      />
                    </pattern>
                  </defs>
                  <rect width="1000" height="562.5" fill="url(#vid-grid)" />
                  <text
                    x="18"
                    y="24"
                    fill="#94a3b8"
                    fontSize="12"
                    fontFamily="Geist Mono, monospace"
                  >
                    {activeClipId} · {currentObs.length} detection(s) shown · source image unavailable publicly
                  </text>

                  {showBoxes &&
                    currentObs.map((obs, i) => {
                      const b = obs.bbox_norm
                      if (!b || b.length !== 4) return null
                      const x = b[0] * 1000
                      const y = b[1] * 562.5
                      const w = Math.max(4, (b[2] - b[0]) * 1000)
                      const h = Math.max(4, (b[3] - b[1]) * 562.5)
                      const color = BOX_COLORS[obs.object_type] || '#e2e8f0'
                      return (
                        <g key={`${obs.track_id || i}-${i}`}>
                          <rect
                            x={x}
                            y={y}
                            width={w}
                            height={h}
                            fill={color}
                            fillOpacity="0.16"
                            stroke={color}
                            strokeWidth="2"
                          />
                          {currentObs.length <= 28 && (
                            <text
                              x={x + 2}
                              y={Math.max(14, y - 4)}
                              fill="#fafaf7"
                              fontSize="11"
                              fontFamily="Geist Mono, monospace"
                            >
                              {obs.object_type} {obs.track_id || ''} {obs.confidence ? `${Math.round(obs.confidence * 100)}%` : ''}
                            </text>
                          )}
                        </g>
                      )
                    })}

                  {currentObs.length === 0 && (
                    <text
                      x="500"
                      y="285"
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize="14"
                    >
                      Empty frame — no objects detected matching active filter
                    </text>
                  )}
                </svg>
              )}
            </div>

            {/* Playback controls */}
            <div className="space-y-2 border-t border-[#ebe3d3] bg-[#fafaf7] px-4 py-3">
              <input
                type="range"
                aria-label="Seek frame"
                min={0}
                max={Math.max(0, frames.length - 1)}
                value={idx}
                onChange={(e) => {
                  setPlaying(false)
                  setIdx(Number(e.target.value))
                }}
                className="w-full accent-[#1b4d3e]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={idx <= 0}
                    onClick={() => {
                      setPlaying(false)
                      setIdx((v) => Math.max(0, v - 1))
                    }}
                    aria-label="Previous frame"
                    className="rounded border border-[#dbd0bd] bg-white p-1.5 hover:bg-[#ebe3d3] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlaying((v) => !v)}
                    disabled={frames.length <= 1}
                    className="inline-flex items-center gap-1 rounded-md bg-[#1b4d3e] px-3 py-1.5 text-xs font-medium text-[#fafaf7] hover:bg-[#143a2e] disabled:opacity-40"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {playing ? 'Pause' : 'Play'}
                  </button>
                  <button
                    type="button"
                    disabled={idx >= frames.length - 1}
                    onClick={() => {
                      setPlaying(false)
                      setIdx((v) => Math.min(frames.length - 1, v + 1))
                    }}
                    aria-label="Next frame"
                    className="rounded border border-[#dbd0bd] bg-white p-1.5 hover:bg-[#ebe3d3] disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <span className="ml-2 tabular-nums text-[#6e685e]">
                    Frame {frames.length > 0 ? idx + 1 : 0} / {frames.length}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {[0.5, 1, 2, 4].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSpeed(s)}
                      className={`rounded border px-2 py-0.5 tabular-nums text-[11px] font-medium ${
                        speed === s
                          ? 'border-[#1b4d3e] bg-[#1b4d3e] text-[#fafaf7]'
                          : 'border-[#dbd0bd] bg-white text-[#6e685e] hover:text-[#1a1d1e]'
                      }`}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Frame-level observation list */}
        <div className="flex max-h-[470px] flex-col overflow-hidden rounded-xl border border-[#dbd0bd] bg-[#fafaf7] xl:col-span-4">
          <div className="flex items-center justify-between gap-2 border-b border-[#ebe3d3] px-4 py-3">
            <h3 className="text-sm font-semibold text-[#1a1d1e]">
              Frame detections ({currentObs.length})
            </h3>
            <button
              type="button"
              disabled={!currentFrame}
              onClick={() => currentFrame && onInspectFrame?.(activeClipId, currentFrame.frame_id, null)}
              className="text-xs font-medium text-[#1b4d3e] hover:underline disabled:opacity-40"
            >
              Evidence drawer
            </button>
          </div>
          <div className="flex flex-wrap gap-1 border-b border-[#ebe3d3] px-3 py-2">
            {allClasses.map((cls) => (
              <button
                key={cls}
                type="button"
                onClick={() => setClassFilter(cls)}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${
                  classFilter === cls
                    ? 'border-[#1b4d3e] bg-[#1b4d3e] text-[#fafaf7]'
                    : 'border-[#dbd0bd] bg-white text-[#6e685e]'
                }`}
              >
                {cls}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-2">
            {currentObs.length === 0 ? (
              <p className="p-4 text-center text-xs text-[#6e685e]">No detections on this frame.</p>
            ) : (
              <ul className="divide-y divide-[#ebe3d3] text-xs">
                {currentObs.map((obs, i) => (
                  <li key={`${obs.track_id || i}-${i}`} className="flex items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 font-medium capitalize text-[#1a1d1e]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: BOX_COLORS[obs.object_type] || '#64748b' }}
                        />
                        {obs.object_type}
                      </span>
                      <p className="font-mono text-[10px] text-[#6e685e]">
                        {obs.track_id || 'no track'} · {obs.stationary ? 'stationary' : 'moving'}
                      </p>
                    </div>
                    <span className="tabular-nums font-mono text-[11px] font-semibold text-[#1b4d3e]">
                      {obs.confidence ? `${(obs.confidence * 100).toFixed(1)}%` : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Synchronized Timeline */}
      <InteractiveTimeline
        events={clipEvents}
        alerts={clipAlerts}
        playbackFraction={playbackFraction}
        onSelectEvent={handleTimelineSelect}
      />
    </div>
  )
}
