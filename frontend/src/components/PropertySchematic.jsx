import { Car, User } from 'lucide-react'
import { SCHEMATIC_ZONES, formatZone } from '../utils/format.js'

const ZONE_RECTS = {
  parking_lot: { x: 52, y: 44, w: 162, h: 122, label: 'Parking lot', code: 'Z1', lx: 133, ly: 66 },
  main_gate: { x: 52, y: 206, w: 162, h: 70, label: 'Main gate', code: 'Z2', lx: 133, ly: 226 },
  courtyard: { x: 256, y: 120, w: 204, h: 112, label: 'Courtyard', code: 'Z3', lx: 358, ly: 142 },
  emergency_exit: { x: 502, y: 74, w: 166, h: 86, label: 'Emergency exit', code: 'Z4', lx: 585, ly: 96 },
}

const STRUCTURE_RECTS = {
  main_building: { x: 256, y: 44, w: 204, h: 60, label: 'MAIN BUILDING', lx: 358, ly: 75 },
  storage_annex: { x: 502, y: 212, w: 166, h: 64, label: 'STORAGE ANNEX', lx: 585, ly: 244 },
}

const TREES = [
  { cx: 36, cy: 52, r: 9 },
  { cx: 36, cy: 76, r: 7 },
  { cx: 36, cy: 258, r: 8 },
  { cx: 682, cy: 48, r: 9 },
  { cx: 682, cy: 190, r: 8 },
  { cx: 682, cy: 266, r: 7 },
  { cx: 294, cy: 260, r: 10 },
  { cx: 422, cy: 260, r: 9 },
]

export default function PropertySchematic({
  selectedZone,
  severity,
  selectedFrame,
  observedObjectType,
  zoneHasObservations,
  onSelectZone,
  onBackToSitePlan,
  onOpenVideoIntelligence,
}) {
  const normalizedZone = selectedZone ? String(selectedZone).trim().toLowerCase() : ''
  const isStructure = Object.hasOwn(STRUCTURE_RECTS, normalizedZone)
  const isKnownZone = SCHEMATIC_ZONES.includes(normalizedZone) || isStructure

  const accentColor =
    severity === 'critical' ? '#b91c1c' : severity === 'high' ? '#c26d1f' : '#1b4d3e'
  const accentFill =
    severity === 'critical' ? '#fef2f2' : severity === 'high' ? '#fef5ea' : '#e6f0ec'

  const displayObj = observedObjectType || null

  return (
    <div className="rounded-lg border border-[#dbd0bd] bg-[#fafaf7]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ebe3d3] px-3.5 py-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-[12.5px] font-semibold text-[#1a1d1e]">Site plan</h2>
          <span className="text-[10.5px] text-[#6e685e]">
            Illustrative · click any zone or building
          </span>
        </div>
        {isKnownZone && (
          <span className="inline-flex items-center gap-1.5 rounded border border-[#dbd0bd] bg-[#f5f1e8] px-2 py-0.5 text-[11px] font-medium text-[#1a1d1e]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accentColor }} />
            {formatZone(normalizedZone)}
            {selectedFrame && (
              <span className="font-mono text-[10px] text-[#6e685e]">
                {selectedFrame.frame_id}
              </span>
            )}
          </span>
        )}
      </div>

      <div className="p-2.5">
        {!isKnownZone ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center rounded-md border border-dashed border-[#c8bca6] bg-[#f5f1e8]/70 px-6 py-8 text-center">
            <p className="text-[13px] font-semibold text-[#1a1d1e]">
              Location outside site plan
            </p>
            <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-[#6e685e]">
              {normalizedZone
                ? `“${formatZone(normalizedZone)}” comes from a prerecorded clip or custom input.`
                : 'Select an incident or click any zone to inspect.'}
            </p>
            {selectedFrame && (
              <div className="mt-3 max-w-md rounded-md border border-[#dbd0bd] bg-[#fafaf7] px-3 py-2 text-left text-[11px] text-[#3a3c3d]">
                <p className="font-mono text-[10px] font-medium text-[#1b4d3e]">
                  {selectedFrame.frame_id}
                </p>
                <p className="mt-0.5 leading-relaxed">{selectedFrame.description}</p>
              </div>
            )}
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              {onOpenVideoIntelligence && (
                <button
                  type="button"
                  onClick={onOpenVideoIntelligence}
                  className="rounded-md bg-[#1b4d3e] px-3 py-1.5 text-[11.5px] font-medium text-[#fafaf7] hover:bg-[#143a2e]"
                >
                  Open in Video Intelligence
                </button>
              )}
              {onBackToSitePlan && (
                <button
                  type="button"
                  onClick={onBackToSitePlan}
                  className="rounded-md border border-[#dbd0bd] bg-white px-3 py-1.5 text-[11.5px] font-medium text-[#1a1d1e] hover:bg-[#ebe3d3]"
                >
                  Back to site plan
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-[#dbd0bd] bg-[#f2ede2]">
            <svg
              viewBox="0 0 720 312"
              className="mx-auto block max-h-[340px] w-full"
              role="img"
              aria-label={`Illustrative property site plan highlighting ${formatZone(normalizedZone)}`}
            >
              <defs>
                <pattern id="arch-dots" width="16" height="16" patternUnits="userSpaceOnUse">
                  <circle cx="1.5" cy="1.5" r="0.8" fill="#d9cfc0" />
                </pattern>
                <pattern id="roof-lines" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="6" stroke="#d9cfc0" strokeWidth="0.9" />
                </pattern>
                <pattern id="safety-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
                  <line x1="0" y1="0" x2="0" y2="8" stroke="#e8c8b5" strokeWidth="2.2" />
                </pattern>
              </defs>

              {/* Subtle architectural dot grid */}
              <rect width="720" height="312" fill="url(#arch-dots)" />

              {/* Property perimeter pad */}
              <rect
                x="24"
                y="24"
                width="672"
                height="264"
                rx="10"
                fill="#fafaf7"
                stroke="#b8ab95"
                strokeWidth="1.2"
                strokeDasharray="5 4"
              />
              <text x="36" y="17" fontSize="8.5" fill="#6e685e" fontWeight="600" letterSpacing="0.1em">
                PROPERTY PERIMETER
              </text>

              {/* Subtle compass rose */}
              <g transform="translate(684, 15)" aria-hidden="true">
                <text x="-8" y="3" fontSize="8.5" fill="#6e685e" fontWeight="700">
                  N
                </text>
                <path d="M2 5V-4M2 -4L-1 -1M2 -4L5 -1" stroke="#6e685e" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </g>

              {/* Driveways / Access roads */}
              <rect x="220" y="24" width="28" height="264" fill="#e8e0d0" />
              <line x1="234" y1="30" x2="234" y2="282" stroke="#fafaf7" strokeWidth="1.2" strokeDasharray="5 5" />
              <rect x="468" y="24" width="28" height="264" fill="#e8e0d0" />
              <line x1="482" y1="30" x2="482" y2="282" stroke="#fafaf7" strokeWidth="1.2" strokeDasharray="5 5" />
              <rect x="24" y="174" width="672" height="24" fill="#e8e0d0" />
              <line x1="30" y1="186" x2="690" y2="186" stroke="#fafaf7" strokeWidth="1.1" strokeDasharray="7 7" />

              {/* Courtyard lawn bed subtle trees */}
              {TREES.map((t, i) => (
                <g key={i} aria-hidden="true">
                  <circle cx={t.cx} cy={t.cy} r={t.r} fill="#dce5da" stroke="#b9cbb5" strokeWidth="0.9" />
                  <circle cx={t.cx - 1.5} cy={t.cy - 1.5} r={t.r * 0.42} fill="#edf2eb" />
                </g>
              ))}

              {/* Subtle footpath between Main Building and Courtyard */}
              <rect x="336" y="104" width="44" height="16" fill="#e8e0d0" />

              {/* Clickable architectural building footprints with subtle offset shadow */}
              {Object.entries(STRUCTURE_RECTS).map(([structId, b]) => {
                const isSel = normalizedZone === structId
                return (
                  <g
                    key={structId}
                    onClick={() => onSelectZone?.(structId)}
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${b.label}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSelectZone?.(structId)
                      }
                    }}
                    className="group cursor-pointer outline-none"
                  >
                    {/* Architectural roof shadow */}
                    <rect x={b.x + 2.5} y={b.y + 2.5} width={b.w} height={b.h} rx="5" fill="#e3dace" />
                    <rect
                      x={b.x}
                      y={b.y}
                      width={b.w}
                      height={b.h}
                      rx="5"
                      fill={isSel ? '#1b4d3e' : '#fafaf7'}
                      stroke={isSel ? '#1b4d3e' : '#8c806d'}
                      strokeWidth={isSel ? 2 : 1.2}
                    />
                    {/* Roof parapet & subtle skylight detail */}
                    <rect
                      x={b.x + 5}
                      y={b.y + 5}
                      width={b.w - 10}
                      height={b.h - 10}
                      rx="3"
                      fill={isSel ? '#163f33' : 'url(#roof-lines)'}
                      stroke={isSel ? '#2d6a56' : '#d5c9b6'}
                      strokeWidth="0.9"
                    />
                    <text
                      x={b.lx}
                      y={isSel ? b.ly - 3 : b.ly + 4}
                      textAnchor="middle"
                      fontSize="10"
                      fill={isSel ? '#fafaf7' : '#2f3233'}
                      fontWeight="700"
                      letterSpacing="0.08em"
                    >
                      {b.label}
                    </text>
                    {isSel && (
                      <text
                        x={b.lx}
                        y={b.ly + 11}
                        textAnchor="middle"
                        fontSize="8.8"
                        fill="#cbe0d7"
                      >
                        Indoor structure
                      </text>
                    )}
                  </g>
                )
              })}

              {/* Clickable monitored zones */}
              {Object.entries(ZONE_RECTS).map(([zoneId, z]) => {
                const isSelected = normalizedZone === zoneId
                return (
                  <g
                    key={zoneId}
                    onClick={() => onSelectZone?.(zoneId)}
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect ${z.label}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSelectZone?.(zoneId)
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    <rect
                      x={z.x}
                      y={z.y}
                      width={z.w}
                      height={z.h}
                      rx="7"
                      fill={isSelected ? accentFill : '#fafaf7'}
                      stroke={isSelected ? accentColor : '#c5b8a2'}
                      strokeWidth={isSelected ? 2 : 1.1}
                    />

                    {/* Real visible parking stall ticks inside Parking lot */}
                    {zoneId === 'parking_lot' && (
                      <g opacity={isSelected ? 0.55 : 0.85} aria-hidden="true">
                        {[78, 106, 134, 162, 190].map((px) => (
                          <line
                            key={px}
                            x1={px}
                            y1={z.y + z.h - 24}
                            x2={px}
                            y2={z.y + z.h - 3}
                            stroke={isSelected ? accentColor : '#d0c4b0'}
                            strokeWidth="1"
                          />
                        ))}
                      </g>
                    )}

                    {/* Subtle safety chevron strip along right edge of Emergency exit */}
                    {zoneId === 'emergency_exit' && (
                      <rect
                        x={z.x + z.w - 11}
                        y={z.y + 8}
                        width="6"
                        height={z.h - 16}
                        rx="2"
                        fill="url(#safety-hatch)"
                        aria-hidden="true"
                      />
                    )}

                    {/* Subtle corner zone code badge */}
                    <text
                      x={z.x + 10}
                      y={z.y + 15}
                      fontSize="8.5"
                      fontFamily="Geist Mono, monospace"
                      fontWeight="600"
                      fill={isSelected ? accentColor : '#a39782'}
                    >
                      {z.code}
                    </text>

                    <text
                      x={z.lx}
                      y={z.ly}
                      textAnchor="middle"
                      fontSize="11.5"
                      fontWeight={isSelected ? '700' : '600'}
                      fill={isSelected ? '#1a1d1e' : '#3a3c3d'}
                    >
                      {z.label}
                    </text>

                    {isSelected && displayObj && (
                      <>
                        <foreignObject x={z.x + z.w / 2 - 13} y={z.y + z.h / 2 - 4} width="26" height="26">
                          <div
                            className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-[#dbd0bd] bg-white shadow-xs"
                            style={{ color: accentColor }}
                          >
                            {displayObj === 'person' ? (
                              <User className="h-3.5 w-3.5" />
                            ) : (
                              <Car className="h-3.5 w-3.5" />
                            )}
                          </div>
                        </foreignObject>
                        <text
                          x={z.x + z.w / 2}
                          y={z.y + z.h - 7}
                          textAnchor="middle"
                          fontSize="9.5"
                          fontWeight="600"
                          fill={accentColor}
                        >
                          {displayObj}
                        </text>
                      </>
                    )}
                    {isSelected && !displayObj && (
                      <text
                        x={z.x + z.w / 2}
                        y={z.y + z.h / 2 + 12}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill="#6e685e"
                      >
                        {zoneHasObservations ? 'Selected' : 'No events'}
                      </text>
                    )}
                  </g>
                )
              })}

              {/* Main entry gate bar */}
              <rect x="108" y="284" width="50" height="7" rx="2" fill="#1b4d3e" />
              <text x="133" y="303" textAnchor="middle" fontSize="8.5" fill="#6e685e" fontWeight="600" letterSpacing="0.08em">
                ACCESS ROAD
              </text>
            </svg>
          </div>
        )}
      </div>
    </div>
  )
}
