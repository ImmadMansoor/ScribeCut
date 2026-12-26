import { RotateCcw } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import {
  buildCurveLut256,
  createDefaultCurves,
} from '../engine/colorGradingEngine'
import type {
  CurveChannelId,
  CurvePoint,
  RgbCurvesAdjustments,
} from '../types/editor'

interface RgbCurvesEditorProps {
  curves: RgbCurvesAdjustments
  onChange: (next: RgbCurvesAdjustments) => void
}

const CHANNEL_META: {
  id: CurveChannelId
  label: string
  stroke: string
  dotFill: string
}[] = [
  { id: 'master', label: 'Master', stroke: '#FFFFFF', dotFill: '#C6FF34' },
  { id: 'red', label: 'Red', stroke: '#EF4444', dotFill: '#EF4444' },
  { id: 'green', label: 'Green', stroke: '#22C55E', dotFill: '#22C55E' },
  { id: 'blue', label: 'Blue', stroke: '#3B82F6', dotFill: '#3B82F6' },
]

const CURVE_PRESETS: { id: string; label: string; points: CurvePoint[] }[] = [
  {
    id: 'linear',
    label: 'Reset',
    points: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'soft-s',
    label: 'Soft S',
    points: [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.2 },
      { x: 0.75, y: 0.8 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'punch-s',
    label: 'Hard S',
    points: [
      { x: 0, y: 0 },
      { x: 0.22, y: 0.14 },
      { x: 0.78, y: 0.87 },
      { x: 1, y: 1 },
    ],
  },
  {
    id: 'matte',
    label: 'Matte',
    points: [
      { x: 0, y: 0.1 },
      { x: 0.28, y: 0.25 },
      { x: 0.75, y: 0.78 },
      { x: 1, y: 0.94 },
    ],
  },
  {
    id: 'lift',
    label: 'Airy',
    points: [
      { x: 0, y: 0.06 },
      { x: 0.5, y: 0.58 },
      { x: 1, y: 1 },
    ],
  },
]

const SIZE = 200
const PAD = 12
const INNER = SIZE - PAD * 2

function toSvgX(x: number): number {
  return PAD + x * INNER
}

function toSvgY(y: number): number {
  return PAD + (1 - y) * INNER
}

function fromClientToNorm(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number
): CurvePoint {
  const rect = svg.getBoundingClientRect()
  const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * SIZE
  const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * SIZE
  const x = Math.max(0, Math.min(1, (sx - PAD) / INNER))
  const y = Math.max(0, Math.min(1, 1 - (sy - PAD) / INNER))
  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
  }
}

export function RgbCurvesEditor({ curves, onChange }: RgbCurvesEditorProps) {
  const [channel, setChannel] = useState<CurveChannelId>('master')
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  const activePoints = curves[channel]
  const activeMeta =
    CHANNEL_META.find((c) => c.id === channel) ?? CHANNEL_META[0]

  const lut = useMemo(() => buildCurveLut256(activePoints), [activePoints])

  const pathD = useMemo(() => {
    const parts: string[] = []
    for (let i = 0; i < 256; i += 2) {
      const x = toSvgX(i / 255)
      const y = toSvgY(lut[i])
      parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    parts.push(`L ${toSvgX(1).toFixed(1)} ${toSvgY(lut[255]).toFixed(1)}`)
    return parts.join(' ')
  }, [lut])

  // Ghost paths for inactive channels so the user sees overall RGB balance
  const ghostPaths = useMemo(() => {
    return CHANNEL_META.filter((c) => c.id !== channel).map((meta) => {
      const chLut = buildCurveLut256(curves[meta.id])
      const parts: string[] = []
      for (let i = 0; i < 256; i += 8) {
        parts.push(
          `${i === 0 ? 'M' : 'L'} ${toSvgX(i / 255).toFixed(1)} ${toSvgY(
            chLut[i]
          ).toFixed(1)}`
        )
      }
      parts.push(`L ${toSvgX(1).toFixed(1)} ${toSvgY(chLut[255]).toFixed(1)}`)
      return { id: meta.id, stroke: meta.stroke, d: parts.join(' ') }
    })
  }, [curves, channel])

  const updateChannelPoints = (pts: CurvePoint[]) => {
    const sorted = [...pts].sort((a, b) => a.x - b.x)
    onChange({ ...curves, [channel]: sorted })
  }

  const startPointDrag = (e: React.PointerEvent, idx: number) => {
    e.stopPropagation()
    e.preventDefault()
    setDraggingIdx(idx)

    const isFirst = idx === 0
    const isLast = idx === activePoints.length - 1
    const basePoints = [...activePoints]

    const onMove = (ev: PointerEvent) => {
      const svg = svgRef.current
      if (!svg) return
      const norm = fromClientToNorm(svg, ev.clientX, ev.clientY)
      const next = [...basePoints]
      if (isFirst) {
        next[0] = { x: Math.min(0.45, norm.x), y: norm.y }
      } else if (isLast) {
        next[next.length - 1] = { x: Math.max(0.55, norm.x), y: norm.y }
      } else {
        const minX = basePoints[idx - 1].x + 0.02
        const maxX = basePoints[idx + 1].x - 0.02
        next[idx] = {
          x: Math.max(minX, Math.min(maxX, norm.x)),
          y: norm.y,
        }
      }
      updateChannelPoints(next)
    }

    const onUp = () => {
      setDraggingIdx(null)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || !svgRef.current) return
    const pt = fromClientToNorm(svgRef.current, e.clientX, e.clientY)
    // Check if clicking very close to an existing point
    const nearIdx = activePoints.findIndex(
      (p) => Math.hypot(p.x - pt.x, p.y - pt.y) < 0.06
    )
    if (nearIdx !== -1) {
      startPointDrag(e, nearIdx)
      return
    }
    if (activePoints.length >= 10) return
    const next = [...activePoints, pt].sort((a, b) => a.x - b.x)
    const insertedIdx = next.findIndex((p) => p === pt)
    updateChannelPoints(next)

    // Immediately drag the newly added point
    setDraggingIdx(insertedIdx)
    const onMove = (ev: PointerEvent) => {
      const svg = svgRef.current
      if (!svg) return
      const cur = fromClientToNorm(svg, ev.clientX, ev.clientY)
      const updated = [...next]
      const minX = insertedIdx > 0 ? next[insertedIdx - 1].x + 0.02 : 0
      const maxX =
        insertedIdx < next.length - 1 ? next[insertedIdx + 1].x - 0.02 : 1
      updated[insertedIdx] = {
        x: Math.max(minX, Math.min(maxX, cur.x)),
        y: cur.y,
      }
      updateChannelPoints(updated)
    }
    const onUp = () => {
      setDraggingIdx(null)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const removePoint = (idx: number) => {
    if (idx <= 0 || idx >= activePoints.length - 1) return
    updateChannelPoints(activePoints.filter((_, i) => i !== idx))
  }

  return (
    <div className="space-y-2.5">
      {/* Channel Selector + Reset All */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="grid grid-cols-4 gap-1 flex-1">
          {CHANNEL_META.map((ch) => {
            const active = channel === ch.id
            const modified =
              curves[ch.id].length !== 2 ||
              curves[ch.id][0].y !== 0 ||
              curves[ch.id][1].y !== 1
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChannel(ch.id)}
                className={`py-1 px-1.5 border font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  active
                    ? 'border-[#C6FF34] bg-[#C6FF34]/12 text-white'
                    : 'border-[#24242E] bg-black text-zinc-400 hover:text-white'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ch.stroke }}
                />
                <span>{ch.label}</span>
                {modified && (
                  <span className="w-1 h-1 rounded-full bg-[#C6FF34]" />
                )}
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={() => onChange(createDefaultCurves())}
          title="Reset all RGB curves"
          className="p-1.5 border border-[#24242E] hover:border-white text-zinc-400 hover:text-white cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>

      {/* Interactive SVG Curve Canvas */}
      <div className="bg-black border border-[#222229] p-1.5 flex flex-col items-center">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          onPointerDown={handleSvgPointerDown}
          className="w-full max-w-[236px] h-auto select-none touch-none cursor-crosshair"
        >
          {/* 4x4 Tonal Quadrant Grid */}
          <rect
            x={PAD}
            y={PAD}
            width={INNER}
            height={INNER}
            fill="#09090D"
            stroke="#262632"
            strokeWidth={1}
          />
          {[0.25, 0.5, 0.75].map((q) => (
            <g key={q}>
              <line
                x1={toSvgX(q)}
                y1={PAD}
                x2={toSvgX(q)}
                y2={PAD + INNER}
                stroke="#1B1B24"
                strokeWidth={1}
              />
              <line
                x1={PAD}
                y1={toSvgY(q)}
                x2={PAD + INNER}
                y2={toSvgY(q)}
                stroke="#1B1B24"
                strokeWidth={1}
              />
            </g>
          ))}

          {/* Identity diagonal */}
          <line
            x1={toSvgX(0)}
            y1={toSvgY(0)}
            x2={toSvgX(1)}
            y2={toSvgY(1)}
            stroke="#2B2B38"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Ghost Curves */}
          {ghostPaths.map((g) => (
            <path
              key={g.id}
              d={g.d}
              fill="none"
              stroke={g.stroke}
              strokeOpacity={0.25}
              strokeWidth={1.25}
            />
          ))}

          {/* Active Channel Spline */}
          <path
            d={pathD}
            fill="none"
            stroke={activeMeta.stroke}
            strokeWidth={2.2}
            strokeLinecap="round"
          />

          {/* Draggable Control Points */}
          {activePoints.map((pt, idx) => (
            <circle
              key={idx}
              cx={toSvgX(pt.x)}
              cy={toSvgY(pt.y)}
              r={draggingIdx === idx ? 6 : 4.6}
              fill={activeMeta.dotFill}
              stroke="#000000"
              strokeWidth={1.5}
              onPointerDown={(e) => startPointDrag(e, idx)}
              onDoubleClick={(e) => {
                e.stopPropagation()
                removePoint(idx)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                removePoint(idx)
              }}
              className="cursor-grab active:cursor-grabbing"
            />
          ))}
        </svg>

        <div className="w-full flex items-center justify-between gap-1 px-1 pt-1 font-mono-tech text-[8px] uppercase text-zinc-500">
          <span className="shrink-0">Shadows</span>
          <span className="truncate text-center text-zinc-600">
            Click add • Dbl-click del
          </span>
          <span className="shrink-0">Highlights</span>
        </div>
      </div>

      {/* Quick Curve Presets */}
      <div className="grid grid-cols-5 gap-1">
        {CURVE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => updateChannelPoints(p.points)}
            className="py-1 px-1 border border-[#24242E] bg-black hover:border-[#C6FF34] hover:text-[#C6FF34] font-mono-tech text-[9px] uppercase text-zinc-300 cursor-pointer"
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  )
}
