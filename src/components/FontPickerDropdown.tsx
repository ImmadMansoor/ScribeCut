import { Check, ChevronDown, Search, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FontOption } from '../engine/fontManager'

interface FontPickerDropdownProps {
  fonts: FontOption[]
  value: string
  onChange: (fontFamily: string) => void
  onHoverFont?: (fontFamily: string | null) => void
  onOpenFontsTab?: () => void
}

/**
 * Custom CapCut-style Font Picker dropdown.
 * Unlike native <select>/<option> (where Windows ignores per-option font-family),
 * every font row renders its own name in its actual typeface + live-previews on hover.
 */
export function FontPickerDropdown({
  fonts,
  value,
  onChange,
  onHoverFont,
  onOpenFontsTab,
}: FontPickerDropdownProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const activeFont = useMemo(() => {
    const exact = fonts.find((f) => f.family === value)
    if (exact) return exact
    const fallbackName =
      value.split(',')[0]?.replace(/['"]/g, '').trim() || 'Montserrat'
    return {
      id: 'active',
      name: fallbackName,
      family: value,
      category: 'Custom' as const,
    }
  }, [fonts, value])

  const filteredFonts = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return fonts
    return fonts.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
    )
  }, [fonts, query])

  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus()
    }, 10)

    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false)
        onHoverFont?.(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        onHoverFont?.(null)
      }
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onHoverFont])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => {
            if (v) onHoverFont?.(null)
            return !v
          })
          setQuery('')
        }}
        className={`w-full rounded-md bg-[#0A0A0E] border px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
          open
            ? 'border-[#C6FF34]'
            : 'border-[#2A2A34] hover:border-[#7F3AED]'
        }`}
      >
        <span
          className="text-sm text-white truncate leading-snug"
          style={{ fontFamily: activeFont.family }}
        >
          {activeFont.name}
        </span>
        <span className="inline-flex items-center gap-1.5 shrink-0">
          <span className="rounded font-mono-tech text-[8px] uppercase px-1.5 py-0.5 bg-[#181820] text-zinc-400">
            {activeFont.category}
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
              open ? 'rotate-180 text-[#C6FF34]' : ''
            }`}
          />
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          onMouseLeave={() => onHoverFont?.(null)}
          className="absolute left-0 right-0 top-full mt-1 z-50 rounded-lg bg-[#08080C] border border-[#C6FF34] shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Search bar */}
          <div className="p-2 border-b border-[#222229] bg-black flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search fonts..."
              className="flex-1 bg-transparent text-xs text-white placeholder:text-zinc-500 focus:outline-none min-w-0"
            />
            {onOpenFontsTab && (
              <button
                type="button"
                title="Upload custom .ttf / .otf / .woff2 font"
                onClick={() => {
                  setOpen(false)
                  onHoverFont?.(null)
                  onOpenFontsTab()
                }}
                className="px-1.5 py-0.5 border border-[#2A2A34] hover:border-[#C6FF34] font-mono-tech text-[9px] uppercase text-[#C6FF34] inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Upload className="w-2.5 h-2.5" />
                Add
              </button>
            )}
          </div>

          {/* Font rows — each font name rendered in its OWN actual fontFamily */}
          <div className="max-h-64 overflow-y-auto divide-y divide-[#14141B]">
            {filteredFonts.length === 0 ? (
              <div className="px-3 py-4 text-center font-mono-tech text-[10px] text-zinc-500">
                No matching fonts
              </div>
            ) : (
              filteredFonts.map((font) => {
                const isSelected = font.family === value
                return (
                  <button
                    key={font.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => onHoverFont?.(font.family)}
                    onClick={() => {
                      onHoverFont?.(null)
                      onChange(font.family)
                      setOpen(false)
                    }}
                    className={`w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#C6FF34]/15 text-[#C6FF34]'
                        : 'text-white hover:bg-[#171722]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-3.5 shrink-0 flex items-center justify-center">
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-[#C6FF34]" />
                        )}
                      </span>
                      <span
                        className="text-[15px] leading-tight truncate"
                        style={{ fontFamily: font.family }}
                      >
                        {font.name}
                      </span>
                    </div>
                    <span
                      className={`font-mono-tech text-[8px] uppercase px-1.5 py-0.5 shrink-0 ${
                        font.category === 'Custom'
                          ? 'bg-[#7F3AED]/30 text-[#e9d5ff]'
                          : 'bg-[#181820] text-zinc-400'
                      }`}
                    >
                      {font.category}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
