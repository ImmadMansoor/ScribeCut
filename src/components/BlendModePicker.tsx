import { Check, ChevronDown, Layers } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  BLEND_MODE_GROUPS,
  getBlendModeMeta,
  QUICK_BLEND_PRESET_IDS,
} from '../engine/blendModes'
import type { BlendModeId } from '../types/editor'

interface BlendModePickerProps {
  value: BlendModeId | undefined
  onChange: (mode: BlendModeId) => void
  onHoverMode?: (mode: BlendModeId | null) => void
}

/**
 * CapCut-style Blend Mode selector with:
 *  - Quick-pick chips for the most popular viral blend modes (Overlay, Screen, Multiply, Burn, Difference...)
 *  - Grouped dropdown with all 17 Canvas2D blend modes (Normal, Darken, Lighten, Contrast, Invert, Color)
 *  - Instant live hover preview right on the video canvas
 */
export function BlendModePicker({
  value,
  onChange,
  onHoverMode,
}: BlendModePickerProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const activeMode = getBlendModeMeta(value)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false)
        onHoverMode?.(null)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        onHoverMode?.(null)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onHoverMode])

  return (
    <div ref={containerRef} className="space-y-2 pt-2 border-t border-[#18181F]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tech text-[9px] font-bold uppercase tracking-wider text-zinc-400 inline-flex items-center gap-1">
          <Layers className="w-3 h-3 text-[#C6FF34]" />
          Blend Mode
        </span>
        <span className="font-mono-tech text-[9px] text-zinc-500">
          Hover to preview
        </span>
      </div>

      {/* Dropdown Trigger (All 17 Categorized Modes) */}
      <div className="relative">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => {
            setOpen((v) => {
              if (v) onHoverMode?.(null)
              return !v
            })
          }}
          className={`w-full rounded-md bg-[#0A0A0E] border px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
            open ? 'border-[#C6FF34]' : 'border-[#2A2A34] hover:border-[#7F3AED]'
          }`}
        >
          <div className="min-w-0">
            <div className="font-mono-tech text-[11px] font-bold text-white truncate">
              {activeMode.name}
            </div>
            <div className="text-[9px] text-zinc-400 truncate">
              {activeMode.description}
            </div>
          </div>
          <ChevronDown
            className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
              open ? 'rotate-180 text-[#C6FF34]' : ''
            }`}
          />
        </button>

        {open && (
          <div
            role="listbox"
            onMouseLeave={() => onHoverMode?.(null)}
            className="absolute left-0 right-0 top-full mt-1 z-50 rounded-lg bg-[#08080C] border border-[#C6FF34] shadow-2xl max-h-64 overflow-y-auto"
          >
            {BLEND_MODE_GROUPS.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 py-1 bg-black border-y border-[#1A1A22] font-mono-tech text-[8px] font-bold uppercase tracking-widest text-[#7F3AED]">
                  {group.label}
                </div>
                {group.modes.map((m) => {
                  const selected = activeMode.id === m.id
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => onHoverMode?.(m.id)}
                      onClick={() => {
                        onHoverMode?.(null)
                        onChange(m.id)
                        setOpen(false)
                      }}
                      className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#C6FF34]/15 text-[#C6FF34]'
                          : 'text-white hover:bg-[#171722]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono-tech text-[10px] font-bold flex items-center gap-1.5">
                          {selected && <Check className="w-3 h-3 text-[#C6FF34]" />}
                          <span>{m.name}</span>
                        </div>
                        <div className="text-[9px] text-zinc-400 truncate">
                          {m.description}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick CapCut Blend Preset Chips */}
      <div
        className="grid grid-cols-4 gap-1"
        onMouseLeave={() => onHoverMode?.(null)}
      >
        {QUICK_BLEND_PRESET_IDS.map((id) => {
          const meta = getBlendModeMeta(id)
          const selected = activeMode.id === id
          return (
            <button
              key={id}
              type="button"
              title={`${meta.name} — ${meta.description}`}
              onMouseEnter={() => onHoverMode?.(id)}
              onClick={() => {
                onHoverMode?.(null)
                onChange(id)
              }}
              className={`py-1 px-1 rounded-md border font-mono-tech text-[9px] uppercase truncate transition-colors cursor-pointer ${
                selected
                  ? 'border-[#C6FF34] bg-[#C6FF34] text-black font-bold'
                  : 'border-[#262630] bg-[#0A0A0E] text-zinc-300 hover:border-[#C6FF34] hover:text-white'
              }`}
            >
              {meta.shortName}
            </button>
          )
        })}
      </div>
    </div>
  )
}
