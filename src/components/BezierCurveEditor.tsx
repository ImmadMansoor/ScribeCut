import { useEffect, useRef, useState } from 'react'
import {
  EASING_PRESETS,
  evaluateEasing,
  getPresetBezier,
} from '../engine/transformEngine'
import type {
  CubicBezierControlPoints,
  KeyframeEasingId,
} from '../types/editor'

interface BezierCurveEditorProps {
  easing: KeyframeEasingId
  bezier?: CubicBezierControlPoints
  onChange: (
    easing: KeyframeEasingId,
    bezier?: CubicBezierControlPoints
  ) => void
  title?: string
}

const SVG_W = 180
const SVG_H = 128
const PAD_X = 18
const PAD_Y = 24
const BOX_W = SVG_W - PAD_X * 2
const BOX_H = SVG_H - PAD_Y * 2

function toSvgX(nx: number): number {
  return PAD_X + nx * BOX_W
}

function toSvgY(ny: number): number {
  // ny = 0 is bottom, ny = 1 is top; overshoot allowed in [-0.45, 1.45]
  return PAD_Y + (1 - ny) * BOX_H
}

function fromSvg(
  svgX: number,
  svgY: number
): { nx: number; ny: number } {
  const nx = Math.max(0, Math.min(1, (svgX - PAD_X) / BOX_W))
  const ny = Math.max(-0.45, Math.min(1.45, 1 - (svgY - PAD_Y) / BOX_H))
  return {
    nx: Math.round(nx * 100) / 100,
    ny: Math.round(ny * 100) / 100,
  }
}

export function BezierCurveEditor({
  easing,
  bezier,
  onChange,
  title = 'Easing Curve',
}: BezierCurveEditorProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null)
  const [animProgress, setAnimProgress] = useState(0)

  const [x1, y1, x2, y2] = getPresetBezier(easing, bezier)

  // Subtle looping motion preview dot along the easing curve
  useEffect(() => {
    let rafId = 0
    const start = performance.now()
    const loop = (now: number) => {
      const cycle = ((now - start) / 1000) % 1.8
      const t = cycle <= 1.2 ? cycle / 1.2 : 1
      setAnimProgress(t)
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(rafId)
  }, [])

  const startHandleDrag = (
    e: React.PointerEvent,
    handle: 'p1' | 'p2'
  ) => {
    e.stopPropagation()
    e.preventDefault()
    setDraggingHandle(handle)

    const updateFromClient = (clientX: number, clientY: number) => {
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const sx = ((clientX - rect.left) / rect.width) * SVG_W
      const sy = ((clientY - rect.top) / rect.height) * SVG_H
      const { nx, ny } = fromSvg(sx, sy)
      const next: CubicBezierControlPoints =
        handle === 'p1' ? [nx, ny, x2, y2] : [x1, y1, nx, ny]
      onChange('cubic-bezier', next)
    }

    const onMove = (ev: PointerEvent) => updateFromClient(ev.clientX, ev.clientY)
    const onUp = () => {
      setDraggingHandle(null)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // Build SVG path
  const p0x = toSvgX(0)
  const p0y = toSvgY(0)
  const p3x = toSvgX(1)
  const p3y = toSvgY(1)
  const c1x = toSvgX(x1)
  const c1y = toSvgY(y1)
  const c2x = toSvgX(x2)
  const c2y = toSvgY(y2)

  const curvePath =
    easing === 'hold'
      ? `M ${p0x} ${p0y} L ${p3x} ${p0y} L ${p3x} ${p3y}`
      : `M ${p0x} ${p0y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p3x} ${p3y}`

  const easedY = evaluateEasing(easing, animProgress, [x1, y1, x2, y2])
  const dotX = toSvgX(animProgress)
  const dotY = toSvgY(easedY)

  return (
    <div className="border border-[#222229] bg-[#08080C] p-2.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-zinc-300">
          {title}
        </span>
        <span className="font-mono-tech text-[9px] text-[#C6FF34]">
          {easing === 'hold'
            ? 'step-end'
            : `bezier(${x1.toFixed(2)}, ${y1.toFixed(2)}, ${x2.toFixed(2)}, ${y2.toFixed(2)})`}
        </span>
      </div>

      {/* Preset Chips */}
      <div className="grid grid-cols-4 gap-1">
        {EASING_PRESETS.filter((p) => p.id !== 'cubic-bezier').map((preset) => {
          const active = easing === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset.id, preset.bezier)}
              title={preset.label}
              className={`py-1 px-1 border font-mono-tech text-[9px] font-bold uppercase transition-colors cursor-pointer ${
                active
                  ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                  : 'border-[#24242E] bg-black text-zinc-400 hover:border-zinc-500 hover:text-white'
              }`}
            >
              {preset.shortLabel}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => onChange('cubic-bezier', [x1, y1, x2, y2])}
          title="Drag handles below for Custom Bezier"
          className={`py-1 px-1 border font-mono-tech text-[9px] font-bold uppercase transition-colors cursor-pointer ${
            easing === 'cubic-bezier'
              ? 'border-[#7F3AED] bg-[#7F3AED]/25 text-white'
              : 'border-[#24242E] bg-black text-zinc-400 hover:border-zinc-500 hover:text-white'
          }`}
        >
          BEZ
        </button>
      </div>

      {/* Interactive SVG Curve Graph */}
      <div className="bg-black border border-[#1E1E26] p-1 flex flex-col items-center">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full max-w-[220px] h-auto select-none touch-none overflow-visible"
        >
          {/* Unit square reference box */}
          <rect
            x={PAD_X}
            y={PAD_Y}
            width={BOX_W}
            height={BOX_H}
            fill="#0A0A10"
            stroke="#23232E"
            strokeWidth={1}
          />
          {/* Midpoint gridlines */}
          <line
            x1={PAD_X + BOX_W / 2}
            y1={PAD_Y}
            x2={PAD_X + BOX_W / 2}
            y2={PAD_Y + BOX_H}
            stroke="#1A1A22"
            strokeDasharray="2 2"
          />
          <line
            x1={PAD_X}
            y1={PAD_Y + BOX_H / 2}
            x2={PAD_X + BOX_W}
            y2={PAD_Y + BOX_H / 2}
            stroke="#1A1A22"
            strokeDasharray="2 2"
          />
          {/* Linear diagonal guide */}
          <line
            x1={p0x}
            y1={p0y}
            x2={p3x}
            y2={p3y}
            stroke="#262632"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Control point tangent arms */}
          {easing !== 'hold' && (
            <>
              <line
                x1={p0x}
                y1={p0y}
                x2={c1x}
                y2={c1y}
                stroke="#C6FF34"
                strokeOpacity={0.55}
                strokeWidth={1.2}
              />
              <line
                x1={p3x}
                y1={p3y}
                x2={c2x}
                y2={c2y}
                stroke="#A78BFA"
                strokeOpacity={0.65}
                strokeWidth={1.2}
              />
            </>
          )}

          {/* Main Easing Curve */}
          <path
            d={curvePath}
            fill="none"
            stroke="#C6FF34"
            strokeWidth={2.2}
            strokeLinecap="round"
          />

          {/* Endpoints */}
          <circle cx={p0x} cy={p0y} r={3} fill="#FFFFFF" />
          <circle cx={p3x} cy={p3y} r={3} fill="#FFFFFF" />

          {/* Live animated speed preview dot */}
          <circle
            cx={dotX}
            cy={dotY}
            r={3.2}
            fill="#FFFFFF"
            stroke="#000000"
            strokeWidth={1}
          />

          {/* Draggable P1 & P2 Bezier Handles */}
          {easing !== 'hold' && (
            <>
              <circle
                cx={c1x}
                cy={c1y}
                r={draggingHandle === 'p1' ? 6.5 : 5.2}
                fill="#C6FF34"
                stroke="#000000"
                strokeWidth={1.5}
                onPointerDown={(e) => startHandleDrag(e, 'p1')}
                className="cursor-grab active:cursor-grabbing"
              />
              <circle
                cx={c2x}
                cy={c2y}
                r={draggingHandle === 'p2' ? 6.5 : 5.2}
                fill="#7F3AED"
                stroke="#FFFFFF"
                strokeWidth={1.3}
                onPointerDown={(e) => startHandleDrag(e, 'p2')}
                className="cursor-grab active:cursor-grabbing"
              />
            </>
          )}
        </svg>

        {/* Visual speed bar underneath */}
        <div className="w-full max-w-[200px] h-1.5 bg-[#15151D] relative mt-1 mb-0.5 overflow-hidden">
          <div
            className="absolute top-0 bottom-0 w-2.5 bg-[#C6FF34]"
            style={{
              left: `calc(${Math.max(0, Math.min(100, easedY * 100))}% - 5px)`,
            }}
          />
        </div>
      </div>
    </div>
  )
}
