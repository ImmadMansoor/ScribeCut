import { RotateCcw } from 'lucide-react'
import { useRef } from 'react'
import { createDefaultColorWheels } from '../engine/colorGradingEngine'
import type {
  ColorWheelsAdjustments,
  ColorWheelValue,
} from '../types/editor'

interface ColorWheelsControlProps {
  wheels: ColorWheelsAdjustments
  onChange: (next: ColorWheelsAdjustments) => void
}

const WHEEL_META: {
  id: keyof ColorWheelsAdjustments
  label: string
  subtitle: string
}[] = [
  { id: 'lift', label: 'Lift', subtitle: 'Shadows' },
  { id: 'gamma', label: 'Gamma', subtitle: 'Midtones' },
  { id: 'gain', label: 'Gain', subtitle: 'Highlights' },
  { id: 'offset', label: 'Offset', subtitle: 'Global' },
]

function SingleColorWheel({
  label,
  subtitle,
  value,
  onChange,
}: {
  label: string
  subtitle: string
  value: ColorWheelValue
  onChange: (next: ColorWheelValue) => void
}) {
  const wheelRef = useRef<HTMLDivElement>(null)
  const isModified =
    Math.abs(value.x) > 0.005 ||
    Math.abs(value.y) > 0.005 ||
    Math.abs(value.luma) > 0.005

  const startDrag = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()

    const update = (clientX: number, clientY: number) => {
      const el = wheelRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      const r = rect.width / 2
      let nx = (clientX - cx) / Math.max(1, r)
      let ny = (clientY - cy) / Math.max(1, r)
      const mag = Math.hypot(nx, ny)
      if (mag > 1) {
        nx /= mag
        ny /= mag
      }
      // Subtle center snap
      if (mag < 0.05) {
        nx = 0
        ny = 0
      }
      onChange({
        ...value,
        x: Math.round(nx * 1000) / 1000,
        y: Math.round(ny * 1000) / 1000,
      })
    }

    update(e.clientX, e.clientY)
    const onMove = (ev: PointerEvent) => update(ev.clientX, ev.clientY)
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div className="border border-[#222229] bg-black p-2 space-y-2">
      <div className="flex items-center justify-between gap-1">
        <div className="min-w-0">
          <div className="font-mono-tech text-[10px] font-bold uppercase text-white leading-tight">
            {label}
          </div>
          <div className="font-mono-tech text-[8px] uppercase text-zinc-500">
            {subtitle}
          </div>
        </div>
        <button
          type="button"
          disabled={!isModified}
          onClick={() => onChange({ x: 0, y: 0, luma: 0 })}
          title={`Reset ${label}`}
          className="p-1 text-zinc-500 hover:text-white disabled:opacity-25 cursor-pointer"
        >
          <RotateCcw className="w-2.5 h-2.5" />
        </button>
      </div>

      {/* Interactive Hue/Chroma Color Wheel */}
      <div className="flex justify-center">
        <div
          ref={wheelRef}
          onPointerDown={startDrag}
          onDoubleClick={() => onChange({ ...value, x: 0, y: 0 })}
          title="Drag to shift color balance • Double-click to center"
          className="relative w-24 h-24 rounded-full border border-[#32323E] cursor-crosshair select-none touch-none overflow-hidden shadow-inner"
          style={{
            background:
              'radial-gradient(circle, rgba(16,16,22,0.92) 0%, rgba(16,16,22,0.35) 56%, rgba(16,16,22,0.05) 100%), conic-gradient(from 90deg, #ff3b3b, #ffea3b, #3bff6b, #3beeff, #3b6bff, #e23bff, #ff3b3b)',
          }}
        >
          {/* Crosshairs */}
          <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/20" />
          <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/20" />

          {/* Vector Line from Center to Puck */}
          {Math.hypot(value.x, value.y) > 0.02 && (
            <svg
              viewBox="-1 -1 2 2"
              className="pointer-events-none absolute inset-0 w-full h-full"
            >
              <line
                x1={0}
                y1={0}
                x2={value.x}
                y2={value.y}
                stroke="#C6FF34"
                strokeWidth={0.04}
                strokeOpacity={0.85}
              />
            </svg>
          )}

          {/* Draggable Puck */}
          <div
            className={`pointer-events-none absolute w-3.5 h-3.5 rounded-full border-2 -translate-x-1/2 -translate-y-1/2 shadow-md ${
              isModified
                ? 'bg-[#C6FF34] border-black'
                : 'bg-white/90 border-black'
            }`}
            style={{
              left: `${50 + value.x * 46}%`,
              top: `${50 + value.y * 46}%`,
            }}
          />
        </div>
      </div>

      {/* Master Luma Slider for this Wheel */}
      <div className="space-y-0.5">
        <div className="flex justify-between font-mono-tech text-[8px] uppercase">
          <span className="text-zinc-500">Luma</span>
          <span
            onDoubleClick={() => onChange({ ...value, luma: 0 })}
            className="text-[#C6FF34] cursor-pointer"
          >
            {value.luma > 0 ? '+' : ''}
            {Math.round(value.luma * 100)}
          </span>
        </div>
        <input
          type="range"
          min={-100}
          max={100}
          step={1}
          value={Math.round(value.luma * 100)}
          onChange={(e) =>
            onChange({ ...value, luma: Number(e.target.value) / 100 })
          }
          className="w-full"
        />
      </div>
    </div>
  )
}

export function ColorWheelsControl({
  wheels,
  onChange,
}: ColorWheelsControlProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-zinc-300">
          4-Way Color Wheels
        </span>
        <button
          type="button"
          onClick={() => onChange(createDefaultColorWheels())}
          className="font-mono-tech text-[9px] uppercase text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset All
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {WHEEL_META.map((meta) => (
          <SingleColorWheel
            key={meta.id}
            label={meta.label}
            subtitle={meta.subtitle}
            value={wheels[meta.id]}
            onChange={(nextVal) =>
              onChange({ ...wheels, [meta.id]: nextVal })
            }
          />
        ))}
      </div>
    </div>
  )
}
