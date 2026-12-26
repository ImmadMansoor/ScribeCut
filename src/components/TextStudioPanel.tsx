import {
  Check,
  Clock,
  Download,
  Edit3,
  MessageSquare,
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
import { IN_ANIMATION_PRESETS } from '../engine/motionEngine'
import {
  SPEECH_BUBBLE_PRESETS,
  type SpeechBubblePreset,
} from '../engine/speechBubbles'
import {
  CAPTION_ANIMATIONS,
  TEXT_OVERLAY_TEMPLATES,
  TEXT_TEMPLATE_CATEGORIES,
  type TextOverlayTemplate,
  type TextTemplateCategory,
} from '../engine/textPresets'
import { formatTime } from '../engine/timeline'
import type {
  CustomFontEntry,
  SpeechBubbleId,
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
  activeBubbleId: SpeechBubbleId
  activeStyleForPreview: TextStyleCore
  customFonts: CustomFontEntry[]
  hasActiveVideo: boolean
  onAddTextOverlay: (template: TextOverlayTemplate) => void
  onSelectTextOverlay: (id: string) => void
  onUpdateTextOverlay: (id: string, patch: Partial<TextOverlayClip>) => void
  onDeleteTextOverlay: (id: string) => void
  onApplySpeechBubble: (preset: SpeechBubblePreset, asNewOverlay: boolean) => void
  onHoverPreviewStyle: (style: TextStyleCore | null) => void
  onSelectFont: (fontFamily: string) => void
  onUploadFontFile: (file: File) => void
  onSelectCaptionGroup: (group: CaptionGroup) => void
  onEditCaptionWord: (tokenId: string, newText: string) => void
  onClearCaptionGroupOverride: (groupId: string) => void
  onImportSubtitleFile: (file: File) => void
  onExportSrt: () => void
  onExportVtt: () => void
  onShiftCaptionTiming: (offsetSec: number) => void
}

export function TextStudioPanel({
  textOverlays,
  selectedTextOverlayId,
  captionGroups,
  selectedCaptionGroupId,
  captionGroupOverrides,
  activeFontFamily,
  activeBubbleId,
  activeStyleForPreview,
  customFonts,
  hasActiveVideo,
  onAddTextOverlay,
  onSelectTextOverlay,
  onUpdateTextOverlay,
  onDeleteTextOverlay,
  onApplySpeechBubble,
  onHoverPreviewStyle,
  onSelectFont,
  onUploadFontFile,
  onSelectCaptionGroup,
  onEditCaptionWord,
  onClearCaptionGroupOverride,
  onImportSubtitleFile,
  onExportSrt,
  onExportVtt,
  onShiftCaptionTiming,
}: TextStudioPanelProps) {
  const [subTab, setSubTab] = useState<'overlays' | 'bubbles' | 'fonts' | 'captions'>('overlays')
  const [templateCat, setTemplateCat] = useState<'All' | TextTemplateCategory>('All')
  const [fontQuery, setFontQuery] = useState('')
  const [editingWordId, setEditingWordId] = useState<string | null>(null)
  const [wordDraft, setWordDraft] = useState('')
  const fontInputRef = useRef<HTMLInputElement>(null)
  const subInputRef = useRef<HTMLInputElement>(null)

  const filteredTemplates = useMemo(() => {
    if (templateCat === 'All') return TEXT_OVERLAY_TEMPLATES
    return TEXT_OVERLAY_TEMPLATES.filter((t) => t.category === templateCat)
  }, [templateCat])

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
      {/* Sub-navigation: Templates | Bubbles | Fonts | Captions */}
      <div className="px-2.5 py-2 border-b border-[#222229] bg-black grid grid-cols-4 gap-1 shrink-0">
        {[
          { id: 'overlays' as const, label: 'Templates', icon: Type, count: textOverlays.length },
          { id: 'bubbles' as const, label: 'Bubbles', icon: MessageSquare, count: 0 },
          { id: 'fonts' as const, label: 'Fonts', icon: Upload, count: customFonts.length },
          { id: 'captions' as const, label: 'Subtitles', icon: Subtitles, count: captionGroups.length },
        ].map((item) => {
          const active = subTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`py-1.5 px-1.5 font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 border transition-colors cursor-pointer ${
                active
                  ? 'border-[#C6FF34] bg-[#C6FF34]/12 text-[#C6FF34]'
                  : 'border-[#222229] bg-[#0A0A0E] text-zinc-400 hover:text-white'
              }`}
            >
              <item.icon className="w-3 h-3 shrink-0" />
              <span className="truncate">{item.label}</span>
              {item.count > 0 && (
                <span className="text-[8px] px-1 bg-black/70 text-zinc-300 hidden xl:inline">
                  {item.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Sub-tab 1: Categorized Text Templates + Active Track T1 Layers */}
      {subTab === 'overlays' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
          <button
            type="button"
            onClick={() => onAddTextOverlay(TEXT_OVERLAY_TEMPLATES[0])}
            className="w-full py-2.5 px-3 bg-[#C6FF34] hover:bg-white text-black font-display font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            Add Text Overlay at Playhead
          </button>

          {/* Category Filter Chips */}
          <div className="flex flex-wrap gap-1">
            {(['All', ...TEXT_TEMPLATE_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTemplateCat(cat)}
                className={`px-2 py-0.5 font-mono-tech text-[9px] font-bold uppercase border transition-colors cursor-pointer ${
                  templateCat === cat
                    ? 'border-[#C6FF34] bg-[#C6FF34] text-black'
                    : 'border-[#262630] bg-black text-zinc-400 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                Templates ({filteredTemplates.length})
              </span>
              <span className="font-mono-tech text-[9px] text-zinc-500">
                Hover to animate
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {filteredTemplates.map((tpl) => {
                const wordAnim = CAPTION_ANIMATIONS.find(
                  (a) => a.id === tpl.style.animation
                )
                const inAnim = IN_ANIMATION_PRESETS.find(
                  (a) => a.id === tpl.style.motion?.inPreset
                )
                const hoverClass = inAnim?.hoverClass || wordAnim?.hoverClass || 'sc-anim-pop'
                const bubbleFill =
                  tpl.style.bubble && tpl.style.bubble.id !== 'none'
                    ? tpl.style.bubble.fillColor
                    : null

                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onAddTextOverlay(tpl)}
                    className="group sc-hover-card p-2 border border-[#222229] hover:border-[#C6FF34] bg-[#0A0A0E] text-left transition-colors cursor-pointer flex flex-col justify-between min-h-[78px] overflow-hidden"
                  >
                    <div className="flex-1 flex items-center justify-center py-1 overflow-hidden">
                      <span
                        className={`sc-hover-anim ${hoverClass} text-center leading-tight px-2 py-0.5 max-w-full truncate`}
                        style={{
                          ...(inAnim?.slideAngleDeg !== undefined
                            ? ({ '--sc-angle': `${inAnim.slideAngleDeg}deg` } as React.CSSProperties)
                            : {}),
                          fontFamily: tpl.style.fontFamily,
                          fontWeight:
                            tpl.style.fontWeight === 'black'
                              ? 900
                              : tpl.style.fontWeight === 'bold'
                              ? 700
                              : 400,
                          fontStyle: tpl.style.italic ? 'italic' : 'normal',
                          fontSize: '12px',
                          color: tpl.style.color,
                          letterSpacing: `${Math.min(2, tpl.style.letterSpacing * 0.5)}px`,
                          backgroundColor: bubbleFill
                            ? bubbleFill
                            : tpl.style.background.enabled
                            ? tpl.style.background.color
                            : 'transparent',
                          border:
                            bubbleFill && tpl.style.bubble
                              ? `1.5px solid ${tpl.style.bubble.strokeColor}`
                              : undefined,
                          borderRadius: bubbleFill
                            ? '8px'
                            : tpl.style.background.enabled
                            ? `${Math.min(12, tpl.style.background.radius / 2)}px`
                            : undefined,
                          textShadow: tpl.style.glow.enabled
                            ? `0 0 10px ${tpl.style.glow.color}`
                            : tpl.style.stroke.enabled
                            ? `1px 1px 0 ${tpl.style.stroke.color}, -1px -1px 0 ${tpl.style.stroke.color}`
                            : bubbleFill
                            ? 'none'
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
                Click any styled template above to place a draggable title, speech
                bubble, or callout on Track <strong className="text-[#C6FF34]">T1</strong>.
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

      {/* Sub-tab 2: Vector SVG Speech Bubbles & Callout Shapes */}
      {subTab === 'bubbles' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          <div className="border border-[#222229] bg-black p-2.5 text-[11px] text-zinc-300 leading-relaxed">
            Applying to:{' '}
            <strong className="text-[#C6FF34]">
              {selectedTextOverlayId ? 'Selected Text Layer (T1)' : 'Auto Captions'}
            </strong>
            . Hover any bubble to live-preview on the video canvas, or click{' '}
            <strong className="text-white">+ Layer</strong> to drop a new callout on T1.
          </div>

          <div className="grid grid-cols-2 gap-2">
            {SPEECH_BUBBLE_PRESETS.map((preset) => {
              const active = activeBubbleId === preset.id
              return (
                <div
                  key={preset.id}
                  onMouseEnter={() =>
                    onHoverPreviewStyle({
                      ...activeStyleForPreview,
                      bubble: preset.defaultStyle,
                      color:
                        preset.id === 'none'
                          ? activeStyleForPreview.color
                          : preset.suggestedTextColor,
                      activeColor:
                        preset.id === 'none'
                          ? activeStyleForPreview.activeColor
                          : preset.suggestedActiveColor,
                    })
                  }
                  onMouseLeave={() => onHoverPreviewStyle(null)}
                  className={`group sc-hover-card border bg-[#0A0A0E] flex flex-col justify-between overflow-hidden transition-colors ${
                    active
                      ? 'border-[#C6FF34] ring-1 ring-[#C6FF34]'
                      : 'border-[#222229] hover:border-[#C6FF34]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onHoverPreviewStyle(null)
                      onApplySpeechBubble(preset, false)
                    }}
                    className="p-2.5 flex flex-col items-center justify-center gap-1 cursor-pointer flex-1"
                  >
                    <div className="h-12 w-full flex items-center justify-center">
                      {preset.id === 'none' ? (
                        <span className="font-mono-tech text-[10px] uppercase text-zinc-500 border border-dashed border-zinc-700 px-3 py-1.5">
                          No Bubble
                        </span>
                      ) : (
                        <svg
                          viewBox="0 0 120 70"
                          className="w-24 h-12 sc-hover-anim sc-anim-pop overflow-visible"
                        >
                          <path
                            d={preset.previewSvgPath}
                            fill={
                              preset.id === 'quote-bracket'
                                ? 'rgba(9,10,15,0.8)'
                                : preset.defaultStyle.fillColor
                            }
                            stroke={preset.defaultStyle.strokeColor}
                            strokeWidth={Math.max(2.5, preset.defaultStyle.strokeWidth * 0.7)}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                          <text
                            x="60"
                            y="37"
                            textAnchor="middle"
                            fontSize="13"
                            fontWeight="800"
                            fill={preset.suggestedTextColor}
                            fontFamily="Montserrat, Inter, sans-serif"
                          >
                            Aa
                          </text>
                        </svg>
                      )}
                    </div>
                  </button>

                  <div className="px-2 py-1.5 border-t border-[#18181F] bg-black/70 flex items-center justify-between gap-1">
                    <span className="font-mono-tech text-[9px] font-bold uppercase text-zinc-200 truncate">
                      {preset.name}
                    </span>
                    {preset.id !== 'none' && (
                      <button
                        type="button"
                        title="Add as new Text Overlay on Track T1"
                        onClick={() => {
                          onHoverPreviewStyle(null)
                          onApplySpeechBubble(preset, true)
                        }}
                        className="px-1.5 py-0.5 bg-[#181820] hover:bg-[#C6FF34] text-zinc-300 hover:text-black font-mono-tech text-[8px] font-bold uppercase cursor-pointer shrink-0"
                      >
                        + T1
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Sub-tab 3: Font Library + Custom Offline Font Upload with Pangram Preview */}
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
                  onMouseEnter={() =>
                    onHoverPreviewStyle({
                      ...activeStyleForPreview,
                      fontFamily: font.family,
                    })
                  }
                  onMouseLeave={() => onHoverPreviewStyle(null)}
                  onClick={() => {
                    onHoverPreviewStyle(null)
                    onSelectFont(font.family)
                  }}
                  className={`w-full text-left p-2.5 border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#C6FF34] bg-[#C6FF34]/10'
                      : 'border-[#222229] bg-black hover:border-[#7F3AED]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className="text-base text-white flex items-center gap-1.5 leading-tight"
                      style={{ fontFamily: font.family }}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-[#C6FF34] shrink-0" />}
                      {font.name}
                    </span>
                    <span
                      className={`font-mono-tech text-[9px] uppercase px-1.5 py-0.5 shrink-0 ${
                        font.category === 'Custom'
                          ? 'bg-[#7F3AED]/30 text-[#d8b4fe]'
                          : 'bg-[#18181F] text-zinc-400'
                      }`}
                    >
                      {font.category}
                    </span>
                  </div>
                  <div
                    className="text-xs text-zinc-300 leading-snug truncate"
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

      {/* Sub-tab 4: Subtitles (.SRT / .VTT / .SBV Import & Export + Inline Block Editor) */}
      {subTab === 'captions' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[#222229] bg-black space-y-2 shrink-0">
            <input
              ref={subInputRef}
              type="file"
              accept=".srt,.vtt,.sbv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) onImportSubtitleFile(file)
                e.target.value = ''
              }}
            />

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={!hasActiveVideo}
                onClick={() => subInputRef.current?.click()}
                className="py-1.5 px-2 bg-[#7F3AED] hover:bg-[#9354FF] disabled:opacity-40 text-white font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
                title="Import .SRT, .VTT (WebVTT), or .SBV subtitle file"
              >
                <Upload className="w-3 h-3" />
                Import
              </button>
              <button
                type="button"
                disabled={captionGroups.length === 0}
                onClick={onExportSrt}
                className="py-1.5 px-2 border border-[#2A2A34] hover:border-[#C6FF34] disabled:opacity-40 bg-[#0A0A0E] text-white font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3 text-[#C6FF34]" />
                .SRT
              </button>
              <button
                type="button"
                disabled={captionGroups.length === 0}
                onClick={onExportVtt}
                className="py-1.5 px-2 border border-[#2A2A34] hover:border-[#C6FF34] disabled:opacity-40 bg-[#0A0A0E] text-white font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Download className="w-3 h-3 text-[#22D3EE]" />
                .VTT
              </button>
            </div>

            {captionGroups.length > 0 && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#18181F]">
                <span className="font-mono-tech text-[9px] uppercase text-zinc-400 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#C6FF34]" />
                  Sync Offset
                </span>
                <div className="flex items-center gap-1">
                  {[-0.25, -0.1, 0.1, 0.25].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => onShiftCaptionTiming(delta)}
                      className="px-1.5 py-0.5 border border-[#262630] hover:border-[#C6FF34] bg-[#0A0A0E] font-mono-tech text-[9px] text-zinc-200 cursor-pointer"
                    >
                      {delta > 0 ? `+${delta}s` : `${delta}s`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="text-[10px] text-zinc-400 leading-snug">
              Import <strong className="text-white">.SRT / .VTT / .SBV</strong> or click any
              word to fix typos inline.
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {captionGroups.length === 0 ? (
              <div className="border border-dashed border-[#262630] bg-black/60 p-4 text-center space-y-1.5">
                <Subtitles className="w-6 h-6 text-[#7F3AED] mx-auto" />
                <div className="font-display text-xs font-bold uppercase text-white">
                  No Subtitles Loaded Yet
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Import an <strong className="text-[#C6FF34]">.SRT / .VTT / .SBV</strong>{' '}
                  file above, or run <strong>Transcribe AI</strong> in the{' '}
                  <strong>Script</strong> tab.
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
