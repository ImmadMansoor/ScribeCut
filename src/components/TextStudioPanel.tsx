import {
  Check,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Subtitles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import type { CaptionGroup } from '../engine/captionRenderer'
import {
  FONT_PREVIEW_PANGRAM,
  getAllFontOptions,
} from '../engine/fontManager'
import {
  CAPTION_ANIMATIONS,
  TEXT_OVERLAY_TEMPLATES,
  type TextOverlayTemplate,
} from '../engine/textPresets'
import { formatTime } from '../engine/timeline'
import type {
  CustomFontEntry,
  TextOverlayClip,
  TextStyleCore,
} from '../types/editor'

interface TextStudioPanelProps {
  textOverlays: TextOverlayClip[]
  selectedTextOverlayId: string | null
  captionGroups: CaptionGroup[]
  selectedCaptionGroupId: string | null
  captionGroupOverrides: Record<string, Partial<TextStyleCore>>
  activeFontFamily: string
  customFonts: CustomFontEntry[]
  onAddTextOverlay: (template: TextOverlayTemplate) => void
  onSelectTextOverlay: (id: string) => void
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlayClip>) => void
  onDeleteTextOverlay: (id: string) => void
  onSelectFont: (fontFamily: string) => void
  onUploadFontFile: (file: File) => void
  onSelectCaptionGroup: (group: CaptionGroup) => void
  onEditCaptionWord: (tokenId: string, newText: string) => void
  onClearCaptionGroupOverride: (groupId: string) => void
}

export function TextStudioPanel({
  textOverlays,
  selectedTextOverlayId,
  captionGroups,
  selectedCaptionGroupId,
  captionGroupOverrides,
  activeFontFamily,
  customFonts,
  onAddTextOverlay,
  onSelectTextOverlay,
  onUpdateTextOverlay,
  onDeleteTextOverlay,
  onSelectFont,
  onUploadFontFile,
  onSelectCaptionGroup,
  onEditCaptionWord,
  onClearCaptionGroupOverride,
}: TextStudioPanelProps) {
  const [subTab, setSubTab] = useState<'overlays' | 'fonts' | 'captions'>('overlays')
  const [fontQuery, setFontQuery] = useState('')
  const [editingWordId, setEditingWordId] = useState<string | null>(null)
  const [wordDraft, setWordDraft] = useState('')
  const fontInputRef = useRef<HTMLInputElement>(null)

  const allFonts = useMemo(() => getAllFontOptions(customFonts), [customFonts])
  const filteredFonts = useMemo(() => {
    const q = fontQuery.trim().toLowerCase()
    if (!q) return allFonts
    return allFonts.filter(
      (f) =>
        f.name.toLowerCase().includes(q) || f.category.toLowerCase().includes(q)
    )
  }, [allFonts, fontQuery])

  const commitWordEdit = () => {
    if (editingWordId && wordDraft.trim()) {
      onEditCaptionWord(editingWordId, wordDraft.trim())
    }
    setEditingWordId(null)
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#060608] overflow-hidden">
      {/* Sub-navigation: Add Text | Fonts | Captions */}
      <div className="px-3 py-2 border-b border-[#222229] bg-black flex items-center gap-1 shrink-0">
        {[
          { id: 'overlays' as const, label: 'Add Text', icon: Type, count: textOverlays.length },
          { id: 'fonts' as const, label: 'Fonts', icon: Upload, count: customFonts.length },
          { id: 'captions' as const, label: 'Captions', icon: Subtitles, count: captionGroups.length },
        ].map((item) => {
          const active = subTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`flex-1 py-1.5 px-2 font-mono-tech text-[10px] font-bold uppercase inline-flex items-center justify-center gap-1 border transition-colors cursor-pointer ${
                active
                  ? 'border-[#C6FF34] bg-[#C6FF34]/12 text-[#C6FF34]'
                  : 'border-[#222229] bg-[#0A0A0E] text-zinc-400 hover:text-white'
              }`}
            >
              <item.icon className="w-3 h-3 shrink-0" />
              <span className="truncate">{item.label}</span>
              {item.count > 0 && (
                <span className="text-[9px] px-1 bg-black/70 text-zinc-300">
                  {item.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Sub-tab 1: Text Overlay Templates + Active Track T1 Overlays */}
      {subTab === 'overlays' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          <button
            type="button"
            onClick={() => onAddTextOverlay(TEXT_OVERLAY_TEMPLATES[0])}
            className="w-full py-2.5 px-3 bg-[#C6FF34] hover:bg-white text-black font-display font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Text Overlay at Playhead
          </button>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                Styled Text Templates
              </span>
              <span className="font-mono-tech text-[9px] text-zinc-500">
                Hover to preview
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {TEXT_OVERLAY_TEMPLATES.map((tpl) => {
                const animMeta = CAPTION_ANIMATIONS.find(
                  (a) => a.id === tpl.style.animation
                )
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onAddTextOverlay(tpl)}
                    className="group sc-hover-card p-2.5 border border-[#222229] hover:border-[#C6FF34] bg-[#0A0A0E] text-left transition-colors cursor-pointer flex flex-col justify-between min-h-[78px] overflow-hidden"
                  >
                    <div className="flex-1 flex items-center justify-center py-1 overflow-hidden">
                      <span
                        className={`sc-hover-anim ${animMeta?.hoverClass ?? ''} text-center leading-tight px-2 py-0.5 max-w-full truncate`}
                        style={{
                          fontFamily: tpl.style.fontFamily,
                          fontWeight:
                            tpl.style.fontWeight === 'black'
                              ? 900
                              : tpl.style.fontWeight === 'bold'
                              ? 700
                              : 400,
                          fontStyle: tpl.style.italic ? 'italic' : 'normal',
                          fontSize: '13px',
                          color: tpl.style.color,
                          letterSpacing: `${Math.min(2, tpl.style.letterSpacing * 0.5)}px`,
                          backgroundColor: tpl.style.background.enabled
                            ? tpl.style.background.color
                            : 'transparent',
                          borderRadius: tpl.style.background.enabled
                            ? `${Math.min(12, tpl.style.background.radius / 2)}px`
                            : undefined,
                          textShadow: tpl.style.glow.enabled
                            ? `0 0 10px ${tpl.style.glow.color}`
                            : tpl.style.stroke.enabled
                            ? `1px 1px 0 ${tpl.style.stroke.color}, -1px -1px 0 ${tpl.style.stroke.color}`
                            : '0 2px 6px rgba(0,0,0,0.8)',
                        }}
                      >
                        {tpl.sampleText}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-[#18181F] mt-1">
                      <span className="font-mono-tech text-[9px] font-bold uppercase text-zinc-300 truncate">
                        {tpl.name}
                      </span>
                      <span className="font-mono-tech text-[8px] uppercase text-[#7F3AED]">
                        {tpl.category}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Active Text Overlays on Track T1 */}
          <div className="space-y-2 pt-2 border-t border-[#222229]">
            <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-400">
              Text Layers on Timeline ({textOverlays.length})
            </div>

            {textOverlays.length === 0 ? (
              <div className="border border-dashed border-[#262630] bg-black/60 p-3 text-[11px] text-zinc-400 leading-relaxed">
                Click any styled template above to place a draggable title, badge, or
                callout on Track <strong className="text-[#C6FF34]">T1</strong>.
              </div>
            ) : (
              <div className="space-y-1.5">
                {textOverlays.map((clip) => {
                  const selected = clip.id === selectedTextOverlayId
                  return (
                    <div
                      key={clip.id}
                      onClick={() => onSelectTextOverlay(clip.id)}
                      className={`p-2 border bg-black transition-colors cursor-pointer space-y-1.5 ${
                        selected
                          ? 'border-[#C6FF34] bg-[#C6FF34]/8'
                          : 'border-[#222229] hover:border-[#7F3AED]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tech text-[10px] text-[#C6FF34]">
                          {formatTime(clip.timelineStart)} → {formatTime(clip.timelineEnd)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onDeleteTextOverlay(clip.id)
                          }}
                          title="Delete text overlay"
                          className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={clip.text}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          onUpdateTextOverlay(clip.id, { text: e.target.value })
                        }
                        className="w-full bg-[#0A0A0E] border border-[#262630] focus:border-[#C6FF34] px-2 py-1 text-xs text-white focus:outline-none"
                        placeholder="Type overlay text..."
                      />
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Font Library + Custom Offline Font Upload with Pangram Preview */}
      {subTab === 'fonts' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[#222229] bg-black space-y-2 shrink-0">
            <input
              ref={fontInputRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                files.forEach((f) => onUploadFontFile(f))
                e.target.value = ''
              }}
            />

            <button
              type="button"
              onClick={() => fontInputRef.current?.click()}
              className="w-full py-2 px-3 bg-[#7F3AED] hover:bg-[#9354FF] text-white font-display font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Custom Font (.TTF / .OTF / .WOFF2)
            </button>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fontQuery}
                onChange={(e) => setFontQuery(e.target.value)}
                placeholder="Search fonts or category..."
                className="w-full bg-[#0A0A0E] border border-[#262630] focus:border-[#C6FF34] pl-8 pr-2.5 py-1.5 text-xs text-white focus:outline-none"
              />
            </div>

            <div className="font-mono-tech text-[9px] text-zinc-400">
              Applying to:{' '}
              <strong className="text-[#C6FF34]">
                {selectedTextOverlayId ? 'Selected Text Overlay' : 'Auto Captions'}
              </strong>{' '}
              • 100% local FontFace API
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {filteredFonts.map((font) => {
              const active = activeFontFamily === font.family
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => onSelectFont(font.family)}
                  className={`w-full text-left p-2.5 border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#C6FF34] bg-[#C6FF34]/10'
                      : 'border-[#222229] bg-black hover:border-[#7F3AED]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono-tech text-[10px] font-bold uppercase text-white flex items-center gap-1.5">
                      {active && <Check className="w-3 h-3 text-[#C6FF34]" />}
                      {font.name}
                    </span>
                    <span
                      className={`font-mono-tech text-[9px] uppercase px-1.5 py-0.5 ${
                        font.category === 'Custom'
                          ? 'bg-[#7F3AED]/30 text-[#d8b4fe]'
                          : 'bg-[#18181F] text-zinc-400'
                      }`}
                    >
                      {font.category}
                    </span>
                  </div>
                  <div
                    className="text-sm text-zinc-100 leading-snug truncate"
                    style={{ fontFamily: font.family }}
                    title={FONT_PREVIEW_PANGRAM}
                  >
                    {FONT_PREVIEW_PANGRAM}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Caption Blocks & Inline Word Editor */}
      {subTab === 'captions' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-[#222229] bg-black text-[11px] text-zinc-400 shrink-0">
            Click a block to jump &amp; style individually (when{' '}
            <strong className="text-white">Apply to all</strong> is off), or click any
            word&apos;s pencil to fix typos inline.
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {captionGroups.length === 0 ? (
              <div className="border border-dashed border-[#262630] bg-black/60 p-4 text-center space-y-1.5">
                <Subtitles className="w-6 h-6 text-[#7F3AED] mx-auto" />
                <div className="font-display text-xs font-bold uppercase text-white">
                  No Captions Generated Yet
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Open the <strong className="text-[#C6FF34]">Script</strong> tab
                  and click <strong>Transcribe AI</strong> (or import an .SRT) to edit
                  caption blocks here.
                </p>
              </div>
            ) : (
              captionGroups.map((group, idx) => {
                const isSelected = group.id === selectedCaptionGroupId
                const hasOverride = Boolean(captionGroupOverrides[group.id])
                return (
                  <div
                    key={group.id}
                    onClick={() => onSelectCaptionGroup(group)}
                    className={`p-2.5 border bg-black transition-colors cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'border-[#C6FF34] bg-[#C6FF34]/8'
                        : 'border-[#222229] hover:border-[#7F3AED]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-[10px] text-zinc-400">
                        #{idx + 1} • {formatTime(group.start)} – {formatTime(group.end)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {hasOverride && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onClearCaptionGroupOverride(group.id)
                            }}
                            title="Reset custom block style to global"
                            className="font-mono-tech text-[9px] uppercase px-1.5 py-0.5 bg-[#7F3AED]/30 text-[#e9d5ff] hover:bg-[#7F3AED] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            Custom
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {group.words.map((word) => {
                        if (editingWordId === word.id) {
                          return (
                            <input
                              key={word.id}
                              autoFocus
                              value={wordDraft}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) => setWordDraft(e.target.value)}
                              onBlur={commitWordEdit}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitWordEdit()
                                if (e.key === 'Escape') setEditingWordId(null)
                              }}
                              className="bg-[#0F0F15] border border-[#C6FF34] px-1.5 py-0.5 text-xs text-white w-24 focus:outline-none"
                            />
                          )
                        }
                        return (
                          <button
                            key={word.id}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              onSelectCaptionGroup(group)
                              setEditingWordId(word.id)
                              setWordDraft(word.text)
                            }}
                            title="Click to edit word text"
                            className="group/w inline-flex items-center gap-1 px-1.5 py-0.5 bg-[#121218] hover:bg-[#1E1E2A] border border-[#262630] hover:border-[#C6FF34] text-xs text-zinc-100 cursor-pointer"
                          >
                            <span>{word.text}</span>
                            <Edit3 className="w-2.5 h-2.5 text-zinc-500 group-hover/w:text-[#C6FF34]" />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}
