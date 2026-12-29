import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Ban,
  Bold,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FileText,
  Film,
  Italic,
  Loader2,
  Move,
  Music,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Subtitles,
  Trash2,
  Type,
  Underline,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  EXPORT_RESOLUTION_PRESETS,
  getExportDimensions,
  getSourceShortEdge,
  isExportResolutionAvailable,
  resolveEffectiveCaptionStyle,
} from '../engine/captionRenderer'
import { getBlendModeMeta } from '../engine/blendModes'
import { getAllFontOptions } from '../engine/fontManager'
import { BlendModePicker } from './BlendModePicker'
import { ClipSpeedTransitionsPanel } from './ClipSpeedTransitionsPanel'
import { ColorMaskPanel } from './ColorMaskPanel'
import { FontPickerDropdown } from './FontPickerDropdown'
import { TransformPanel } from './TransformPanel'
import {
  createDefaultTextMotion,
  IN_ANIMATION_PRESETS,
  LOOP_ANIMATION_PRESETS,
  OUT_ANIMATION_PRESETS,
} from '../engine/motionEngine'
import {
  createDefaultBubbleStyle,
  SPEECH_BUBBLE_PRESETS,
} from '../engine/speechBubbles'
import {
  CAPTION_ANIMATIONS,
  VISUAL_CAPTION_PRESETS,
} from '../engine/textPresets'
import { formatTime } from '../engine/timeline'
import type {
  AudioClip,
  CanvasInteractionMode,
  CaptionSettings,
  ClipColorGrade,
  ClipTransition,
  CustomFontEntry,
  ExportFps,
  ExportProgress,
  ExportSettings,
  FramingSettings,
  LutAsset,
  MediaAsset,
  SavedCaptionPreset,
  SilenceSettings,
  TextAlignMode,
  TextCaseMode,
  TextOverlayClip,
  TextStyleCore,
  VideoClip,
} from '../types/editor'

interface StyleSidebarProps {
  captions: CaptionSettings
  framing: FramingSettings
  silence: SilenceSettings
  exportProgress: ExportProgress
  exportSettings: ExportSettings
  sourceVideoDimensions: { width: number; height: number } | null
  selectedVideoClip: VideoClip | null
  activeVideoClip: VideoClip | null
  activeVideoClipIndex: number
  activeVideoAsset: MediaAsset | null
  activeClipEditedStart: number
  activeClipDuration: number
  currentEditedTime: number
  canvasMode: CanvasInteractionMode
  availableLuts: LutAsset[]
  colorCompareMode: 'graded' | 'original' | 'split'
  focusTabSignal?: { tab: 'captions' | 'transform' | 'color' | 'cuts' | 'export'; nonce: number } | null
  selectedAudioClip: AudioClip | null
  selectedTextOverlay: TextOverlayClip | null
  selectedCaptionGroupId: string | null
  customFonts: CustomFontEntry[]
  savedPresets: SavedCaptionPreset[]
  totalDuration: number
  videoClipCount: number
  audioClipCount: number
  onCanvasModeChange: (mode: CanvasInteractionMode) => void
  onColorCompareModeChange: (mode: 'graded' | 'original' | 'split') => void
  onApplyGradeToAllClips: (grade: ClipColorGrade) => void
  onApplyTransitionToAllCuts: (transition: ClipTransition | undefined) => void
  onUploadLutFile: (file: File) => void
  onSaveProject: () => void
  onLoadProjectFile: (file: File) => void
  onSeekEdited: (editedTime: number) => void
  onPushHistory: () => void
  onUpdateVideoClip: (clipId: string, patch: Partial<VideoClip>) => void
  onUpdateAudioClip: (clipId: string, patch: Partial<AudioClip>) => void
  onUpdateTextOverlay: (clipId: string, patch: Partial<TextOverlayClip>) => void
  onClearSelectedTextOverlay: () => void
  onCaptionsChange: (next: CaptionSettings) => void
  onHoverPreviewStyle: (style: TextStyleCore | null) => void
  onSaveCustomPreset: (name: string, style: TextStyleCore) => void
  onDeleteSavedPreset: (presetId: string) => void
  onOpenFontsTab: () => void
  onFramingChange: (next: FramingSettings) => void
  onSilenceChange: (next: SilenceSettings) => void
  onExportSettingsChange: (next: ExportSettings) => void
  onExportMp4: () => void
  exportScopeControl: React.ReactNode
  onExportSrt: () => void
  onExportVtt: () => void
  onExportFcpxml: () => void
  onExportTxt: () => void
}

const COLOR_SWATCHES = [
  '#C6FF34',
  '#FACC15',
  '#FFFFFF',
  '#34D399',
  '#FB923C',
  '#22D3EE',
  '#7F3AED',
  '#F43F5E',
]

function CollapsibleSection({
  title,
  enabled,
  onToggle,
  defaultOpen = false,
  badge,
  children,
}: {
  title: string
  enabled?: boolean
  onToggle?: (next: boolean) => void
  defaultOpen?: boolean
  badge?: string
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="rounded-lg border border-[#222229] bg-black overflow-hidden">
      <div className="px-2.5 py-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 text-left flex-1 min-w-0 cursor-pointer"
        >
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          )}
          <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-white truncate">
            {title}
          </span>
          {badge && (
            <span className="font-mono-tech text-[9px] text-zinc-400">{badge}</span>
          )}
        </button>

        {typeof enabled === 'boolean' && onToggle && (
          <button
            type="button"
            onClick={() => {
              const next = !enabled
              onToggle(next)
              if (next) setOpen(true)
            }}
            className={`w-8 h-4 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
              enabled ? 'bg-[#C6FF34]' : 'bg-[#27272E]'
            }`}
            title={enabled ? `Disable ${title}` : `Enable ${title}`}
          >
            <div
              className={`w-3 h-3 rounded-full transition-transform ${
                enabled ? 'translate-x-4 bg-black' : 'translate-x-0 bg-zinc-400'
              }`}
            />
          </button>
        )}
      </div>

      {open && (
        <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[#18181F] space-y-2.5">
          {children}
        </div>
      )}
    </div>
  )
}

export function StyleSidebar({
  captions,
  framing,
  silence,
  exportProgress,
  exportSettings,
  sourceVideoDimensions,
  selectedVideoClip,
  activeVideoClip,
  activeVideoClipIndex,
  activeVideoAsset,
  activeClipEditedStart,
  activeClipDuration,
  currentEditedTime,
  canvasMode,
  availableLuts,
  colorCompareMode,
  focusTabSignal,
  selectedAudioClip,
  selectedTextOverlay,
  selectedCaptionGroupId,
  customFonts,
  savedPresets,
  totalDuration,
  videoClipCount,
  audioClipCount,
  onCanvasModeChange,
  onColorCompareModeChange,
  onApplyGradeToAllClips,
  onApplyTransitionToAllCuts,
  onUploadLutFile,
  onSaveProject,
  onLoadProjectFile,
  onSeekEdited,
  onPushHistory,
  onUpdateVideoClip,
  onUpdateAudioClip,
  onUpdateTextOverlay,
  onClearSelectedTextOverlay,
  onCaptionsChange,
  onHoverPreviewStyle,
  onSaveCustomPreset,
  onDeleteSavedPreset,
  onOpenFontsTab,
  onFramingChange,
  onSilenceChange,
  onExportSettingsChange,
  onExportMp4,
  exportScopeControl,
  onExportSrt,
  onExportVtt,
  onExportFcpxml,
  onExportTxt,
}: StyleSidebarProps) {
  const bodyScrollRef = useRef<HTMLDivElement>(null)
  const [userTab, setUserTab] = useState<{
    tab: 'captions' | 'transform' | 'color' | 'cuts' | 'export'
    nonce: number
  }>({ tab: 'captions', nonce: 0 })

  const tab =
    focusTabSignal && focusTabSignal.nonce > userTab.nonce
      ? focusTabSignal.tab
      : userTab.tab

  const setTab = (
    next: 'captions' | 'transform' | 'color' | 'cuts' | 'export'
  ) => setUserTab({ tab: next, nonce: Date.now() })

  // Always reset Inspector scroll to top when switching tabs
  useEffect(() => {
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0
    }
  }, [tab])
  const [animTab, setAnimTab] = useState<'word' | 'in' | 'out' | 'loop'>('word')
  const [presetNameDraft, setPresetNameDraft] = useState('')
  const [showSavePreset, setShowSavePreset] = useState(false)

  const fontOptions = useMemo(() => getAllFontOptions(customFonts), [customFonts])

  const editingTextOverlay = Boolean(selectedTextOverlay)
  const targetingSingleCaptionBlock =
    !editingTextOverlay && !captions.applyToAll && Boolean(selectedCaptionGroupId)

  // Active style object being edited right now (either selected Text Overlay, single caption block, or global captions)
  const activeStyle: TextStyleCore = useMemo(() => {
    if (selectedTextOverlay) return selectedTextOverlay.style
    if (targetingSingleCaptionBlock && selectedCaptionGroupId) {
      return resolveEffectiveCaptionStyle(captions, selectedCaptionGroupId)
    }
    return captions
  }, [selectedTextOverlay, targetingSingleCaptionBlock, selectedCaptionGroupId, captions])

  const activeMotion = useMemo(
    () => createDefaultTextMotion(activeStyle.motion),
    [activeStyle.motion]
  )
  const activeBubble = useMemo(
    () => createDefaultBubbleStyle(activeStyle.bubble),
    [activeStyle.bubble]
  )

  // Unified updater for any TextStyleCore patch
  const patchActiveStyle = (
    patch: Partial<TextStyleCore>,
    presetId?: CaptionSettings['preset']
  ) => {
    if (selectedTextOverlay) {
      const merged: TextStyleCore = {
        ...selectedTextOverlay.style,
        ...patch,
        motion: patch.motion
          ? createDefaultTextMotion({ ...selectedTextOverlay.style.motion, ...patch.motion })
          : selectedTextOverlay.style.motion,
        bubble: patch.bubble
          ? createDefaultBubbleStyle({ ...selectedTextOverlay.style.bubble, ...patch.bubble })
          : selectedTextOverlay.style.bubble,
        stroke: patch.stroke
          ? { ...selectedTextOverlay.style.stroke, ...patch.stroke }
          : selectedTextOverlay.style.stroke,
        background: patch.background
          ? { ...selectedTextOverlay.style.background, ...patch.background }
          : selectedTextOverlay.style.background,
        glow: patch.glow
          ? { ...selectedTextOverlay.style.glow, ...patch.glow }
          : selectedTextOverlay.style.glow,
        shadow: patch.shadow
          ? { ...selectedTextOverlay.style.shadow, ...patch.shadow }
          : selectedTextOverlay.style.shadow,
        curve: patch.curve
          ? { ...selectedTextOverlay.style.curve, ...patch.curve }
          : selectedTextOverlay.style.curve,
      }
      // Enforce CapCut rule: background/bubble & curve are mutually exclusive
      if (patch.background?.enabled || (patch.bubble && patch.bubble.id !== 'none')) {
        merged.curve = { ...merged.curve, enabled: false }
      }
      onUpdateTextOverlay(selectedTextOverlay.id, { style: merged })
      return
    }

    if (targetingSingleCaptionBlock && selectedCaptionGroupId) {
      const prevOv = captions.groupOverrides[selectedCaptionGroupId] ?? {}
      const nextOv: Partial<TextStyleCore> = {
        ...prevOv,
        ...patch,
        motion: patch.motion
          ? createDefaultTextMotion({ ...activeMotion, ...patch.motion })
          : prevOv.motion,
        bubble: patch.bubble
          ? createDefaultBubbleStyle({ ...activeBubble, ...patch.bubble })
          : prevOv.bubble,
        stroke: patch.stroke
          ? { ...activeStyle.stroke, ...patch.stroke }
          : prevOv.stroke,
        background: patch.background
          ? { ...activeStyle.background, ...patch.background }
          : prevOv.background,
        glow: patch.glow ? { ...activeStyle.glow, ...patch.glow } : prevOv.glow,
        shadow: patch.shadow
          ? { ...activeStyle.shadow, ...patch.shadow }
          : prevOv.shadow,
        curve: patch.curve
          ? { ...activeStyle.curve, ...patch.curve }
          : prevOv.curve,
      }
      if (patch.background?.enabled || (patch.bubble && patch.bubble.id !== 'none')) {
        nextOv.curve = { ...activeStyle.curve, enabled: false }
      }
      onCaptionsChange({
        ...captions,
        enabled: true,
        groupOverrides: {
          ...captions.groupOverrides,
          [selectedCaptionGroupId]: nextOv,
        },
      })
      return
    }

    const nextCaptions: CaptionSettings = {
      ...captions,
      ...patch,
      enabled: true,
      preset: presetId ?? captions.preset,
      uppercase:
        patch.textCase !== undefined
          ? patch.textCase === 'upper'
          : captions.textCase === 'upper',
      motion: patch.motion
        ? createDefaultTextMotion({ ...captions.motion, ...patch.motion })
        : captions.motion,
      bubble: patch.bubble
        ? createDefaultBubbleStyle({ ...captions.bubble, ...patch.bubble })
        : captions.bubble,
      stroke: patch.stroke
        ? { ...captions.stroke, ...patch.stroke }
        : captions.stroke,
      background: patch.background
        ? { ...captions.background, ...patch.background }
        : captions.background,
      glow: patch.glow ? { ...captions.glow, ...patch.glow } : captions.glow,
      shadow: patch.shadow
        ? { ...captions.shadow, ...patch.shadow }
        : captions.shadow,
      curve: patch.curve
        ? { ...captions.curve, ...patch.curve }
        : captions.curve,
    }
    if (patch.background?.enabled || (patch.bubble && patch.bubble.id !== 'none')) {
      nextCaptions.curve = { ...nextCaptions.curve, enabled: false }
    }
    onCaptionsChange(nextCaptions)
  }

  const handleSavePresetSubmit = () => {
    const clean = presetNameDraft.trim()
    if (!clean) return
    onSaveCustomPreset(clean, structuredClone(activeStyle))
    setPresetNameDraft('')
    setShowSavePreset(false)
  }

  return (
    <div className="flex flex-col h-full bg-[#060608] overflow-hidden">
      {/* Sharp Module Header + Tabs */}
      <div className="border-b border-[#222229] bg-black shrink-0">
        <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-[#18181F]">
          <div className="flex items-center gap-2.5">
            <span className="font-mono-tech text-[11px] font-bold text-[#7F3AED]">
              03
            </span>
            <h2 className="font-display font-bold text-sm uppercase tracking-wider text-white">
              Inspector
            </h2>
          </div>
          <span className="font-mono-tech text-[10px] text-zinc-500">
            {videoClipCount}V / {audioClipCount}A
          </span>
        </div>

        <div className="grid grid-cols-5">
          {[
            {
              id: 'captions' as const,
              label: editingTextOverlay ? 'Text' : 'Style',
              icon: editingTextOverlay ? Type : Sparkles,
            },
            { id: 'transform' as const, label: 'Motion', icon: Move },
            { id: 'color' as const, label: 'Color', icon: Palette },
            { id: 'cuts' as const, label: 'Cuts', icon: Sliders },
            { id: 'export' as const, label: 'Export', icon: Download },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-2 px-1 font-mono-tech text-[9px] font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'border-[#C6FF34] text-[#C6FF34] bg-[#0D0D12]'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <item.icon className="w-3 h-3 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      <div ref={bodyScrollRef} className="flex-1 overflow-y-auto p-3 space-y-3 select-none">
        {tab === 'captions' && (
          <>
            {/* Context Banner: Text Overlay vs Auto Captions */}
            {selectedTextOverlay ? (
              <div className="border border-[#C6FF34] bg-[#C6FF34]/10 p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[10px] font-bold uppercase text-[#C6FF34] inline-flex items-center gap-1">
                    <Type className="w-3 h-3" />
                    Editing Text Layer
                  </span>
                  <button
                    type="button"
                    onClick={onClearSelectedTextOverlay}
                    className="font-mono-tech text-[9px] uppercase text-zinc-300 hover:text-white underline cursor-pointer"
                  >
                    Edit Captions
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={selectedTextOverlay.text}
                  onChange={(e) =>
                    onUpdateTextOverlay(selectedTextOverlay.id, {
                      text: e.target.value,
                    })
                  }
                  className="w-full rounded-md bg-black border border-[#2A2A34] focus:border-[#C6FF34] px-2 py-1.5 text-xs text-white focus:outline-none resize-none"
                  placeholder="Enter overlay text..."
                />
              </div>
            ) : (
              <div className="rounded-lg border border-[#222229] bg-black px-2.5 py-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[11px] uppercase font-bold text-white">
                    Burned-In Captions
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onCaptionsChange({ ...captions, enabled: !captions.enabled })
                    }
                    className={`w-9 h-4.5 rounded-full transition-colors p-0.5 cursor-pointer ${
                      captions.enabled ? 'bg-[#C6FF34]' : 'bg-[#27272e]'
                    }`}
                  >
                    <div
                      className={`w-3.5 h-3.5 rounded-full transition-transform ${
                        captions.enabled
                          ? 'translate-x-4.5 bg-black'
                          : 'translate-x-0 bg-zinc-400'
                      }`}
                    />
                  </button>
                </div>

                {/* CapCut-style Apply To All Toggle */}
                <div className="flex items-center justify-between pt-1.5 border-t border-[#18181F]">
                  <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={captions.applyToAll}
                      onChange={(e) =>
                        onCaptionsChange({
                          ...captions,
                          applyToAll: e.target.checked,
                        })
                      }
                      className="accent-[#C6FF34] w-3.5 h-3.5"
                    />
                    <span>Apply to all captions</span>
                  </label>
                  {!captions.applyToAll && (
                    <span className="font-mono-tech text-[9px] uppercase px-1.5 py-0.5 bg-[#7F3AED]/30 text-[#e9d5ff]">
                      {selectedCaptionGroupId ? 'Selected Block' : 'Pick Block'}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Visual "Aa" Hover-Animated Style Swatches */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                  Preset Styles (Aa)
                </label>
                <span className="font-mono-tech text-[9px] text-zinc-500">
                  Hover for live preview
                </span>
              </div>

              <div className="sc-preserve-dark grid grid-cols-4 gap-1.5">
                {VISUAL_CAPTION_PRESETS.map((p) => {
                  const active = !editingTextOverlay && captions.preset === p.id
                  const animMeta = CAPTION_ANIMATIONS.find(
                    (a) => a.id === p.style.animation
                  )
                  const bgPill = p.style.background.enabled
                  return (
                    <button
                      key={p.id}
                      type="button"
                      title={`${p.name} — ${p.tagline}`}
                      onMouseEnter={() => onHoverPreviewStyle(p.style)}
                      onMouseLeave={() => onHoverPreviewStyle(null)}
                      onClick={() => {
                        onHoverPreviewStyle(null)
                        patchActiveStyle(
                          {
                            ...p.style,
                            positionX: activeStyle.positionX,
                            positionY: activeStyle.positionY,
                          },
                          p.id
                        )
                      }}
                      className={`group sc-hover-card h-12 rounded-lg border flex flex-col items-center justify-center relative overflow-hidden transition-colors cursor-pointer ${
                        active
                          ? 'border-[#C6FF34] ring-1 ring-[#C6FF34]'
                          : 'border-[#262630] hover:border-[#C6FF34]'
                      }`}
                      style={{ background: p.swatchBg }}
                    >
                      <span
                        className={`sc-hover-anim ${animMeta?.hoverClass ?? ''} text-base leading-none px-1.5 py-0.5`}
                        style={{
                          fontFamily: p.style.fontFamily,
                          fontWeight:
                            p.style.fontWeight === 'black'
                              ? 900
                              : p.style.fontWeight === 'bold'
                              ? 700
                              : 400,
                          fontStyle: p.style.italic ? 'italic' : 'normal',
                          color:
                            p.style.animation === 'karaoke-pill'
                              ? '#090A0F'
                              : p.style.activeColor,
                          backgroundColor:
                            p.style.animation === 'karaoke-pill'
                              ? p.style.activeColor
                              : bgPill
                              ? p.style.background.color
                              : 'transparent',
                          borderRadius:
                            p.style.animation === 'karaoke-pill' || bgPill
                              ? '4px'
                              : undefined,
                          textShadow: p.style.glow.enabled
                            ? `0 0 8px ${p.style.glow.color}`
                            : p.style.stroke.enabled
                            ? `1px 1px 0 ${p.style.stroke.color}, -1px -1px 0 ${p.style.stroke.color}, 1px -1px 0 ${p.style.stroke.color}, -1px 1px 0 ${p.style.stroke.color}`
                            : '0 2px 4px rgba(0,0,0,0.85)',
                        }}
                      >
                        Aa
                      </span>
                      <span className="font-mono-tech text-[7px] uppercase text-zinc-400 mt-0.5 truncate max-w-[92%]">
                        {p.name.split(' ')[0]}
                      </span>
                    </button>
                  )
                })}
              </div>

              {/* Saved User Presets */}
              {savedPresets.length > 0 && (
                <div className="pt-1.5 space-y-1">
                  <div className="font-mono-tech text-[9px] uppercase tracking-wider text-[#C6FF34]">
                    Saved Presets ({savedPresets.length})
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {savedPresets.map((sp) => (
                      <div
                        key={sp.id}
                        className="inline-flex items-center border border-[#2A2A34] bg-black hover:border-[#C6FF34]"
                      >
                        <button
                          type="button"
                          onMouseEnter={() => onHoverPreviewStyle(sp.style)}
                          onMouseLeave={() => onHoverPreviewStyle(null)}
                          onClick={() => {
                            onHoverPreviewStyle(null)
                            patchActiveStyle(sp.style)
                          }}
                          className="px-2 py-1 font-mono-tech text-[10px] text-white cursor-pointer"
                        >
                          {sp.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSavedPreset(sp.id)}
                          title="Remove saved preset"
                          className="pr-1.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Phase 3: 4-Tab Hover-Animated Motion Studio (Word | In | Out | Loop) */}
            <CollapsibleSection
              title="Animations"
              badge={
                [
                  activeStyle.animation !== 'none' ? activeStyle.animation : null,
                  activeMotion.inPreset !== 'none' ? activeMotion.inPreset : null,
                  activeMotion.outPreset !== 'none' ? activeMotion.outPreset : null,
                  activeMotion.loopPreset !== 'none' ? activeMotion.loopPreset : null,
                ]
                  .filter(Boolean)
                  .slice(0, 2)
                  .join(' • ') || 'none'
              }
              defaultOpen
            >
              {/* Sub-tabs: Word | In | Out | Loop + Clear All */}
              <div className="flex items-center gap-1.5">
                <div className="flex-1 grid grid-cols-4 rounded-md overflow-hidden border border-[#262630] bg-[#0A0A0E] p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'word', label: 'Word', activeDot: activeStyle.animation !== 'none' },
                      { id: 'in', label: 'In', activeDot: activeMotion.inPreset !== 'none' },
                      { id: 'out', label: 'Out', activeDot: activeMotion.outPreset !== 'none' },
                      { id: 'loop', label: 'Loop', activeDot: activeMotion.loopPreset !== 'none' },
                    ] as const
                  ).map((at) => (
                    <button
                      key={at.id}
                      type="button"
                      onClick={() => setAnimTab(at.id)}
                      className={`py-1.5 rounded font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                        animTab === at.id
                          ? 'bg-[#C6FF34] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <span>{at.label}</span>
                      {at.activeDot && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            animTab === at.id ? 'bg-black' : 'bg-[#C6FF34]'
                          }`}
                        />
                      )}
                    </button>
                  ))}
                </div>

                {(activeStyle.animation !== 'none' ||
                  activeMotion.inPreset !== 'none' ||
                  activeMotion.outPreset !== 'none' ||
                  activeMotion.loopPreset !== 'none') && (
                  <button
                    type="button"
                    title="Remove all Word, In, Out, and Loop animations"
                    onClick={() => {
                      onHoverPreviewStyle(null)
                      patchActiveStyle({
                        animation: 'none',
                        motion: {
                          ...activeMotion,
                          inPreset: 'none',
                          outPreset: 'none',
                          loopPreset: 'none',
                        },
                      })
                    }}
                    className="px-2 py-1.5 rounded-md border border-[#262630] hover:border-rose-400 bg-[#0A0A0E] text-zinc-400 hover:text-rose-300 font-mono-tech text-[9px] uppercase cursor-pointer shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>

              {animTab === 'word' && (
                <div className="grid grid-cols-3 gap-1.5">
                  {CAPTION_ANIMATIONS.map((anim) => {
                    const active = activeStyle.animation === anim.id
                    return (
                      <button
                        key={anim.id}
                        type="button"
                        title={
                          active && anim.id !== 'none'
                            ? `${anim.tagline} (click again to remove)`
                            : anim.tagline
                        }
                        onMouseEnter={() =>
                          onHoverPreviewStyle({ ...activeStyle, animation: anim.id })
                        }
                        onMouseLeave={() => onHoverPreviewStyle(null)}
                        onClick={() => {
                          onHoverPreviewStyle(null)
                          patchActiveStyle({
                            animation:
                              active && anim.id !== 'none' ? 'none' : anim.id,
                          })
                        }}
                        className={`group sc-hover-card p-1.5 rounded-md border bg-[#0A0A0E] text-center transition-colors cursor-pointer overflow-hidden ${
                          active
                            ? 'border-[#C6FF34] bg-[#C6FF34]/12'
                            : 'border-[#222229] hover:border-[#7F3AED]'
                        }`}
                      >
                        <div className="h-5 flex items-center justify-center">
                          {anim.id === 'none' ? (
                            <Ban className="w-3.5 h-3.5 text-zinc-400" />
                          ) : (
                            <span
                              className={`sc-hover-anim ${anim.hoverClass} font-display text-[11px] font-bold uppercase ${
                                anim.id === 'karaoke-pill'
                                  ? 'px-1.5 py-0.2 bg-[#C6FF34] text-black rounded-sm'
                                  : anim.id === 'glow-pulse'
                                  ? 'text-[#22D3EE]'
                                  : 'text-white'
                              }`}
                            >
                              Aa
                            </span>
                          )}
                        </div>
                        <div className="font-mono-tech text-[8px] uppercase text-zinc-400 truncate mt-0.5">
                          {anim.name}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {animTab === 'in' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {IN_ANIMATION_PRESETS.map((anim) => {
                      const active = activeMotion.inPreset === anim.id
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          title={
                            active && anim.id !== 'none'
                              ? `${anim.tagline} (click again to remove)`
                              : anim.tagline
                          }
                          onMouseEnter={() =>
                            onHoverPreviewStyle({
                              ...activeStyle,
                              motion: { ...activeMotion, inPreset: anim.id },
                            })
                          }
                          onMouseLeave={() => onHoverPreviewStyle(null)}
                          onClick={() => {
                            onHoverPreviewStyle(null)
                            patchActiveStyle({
                              motion: {
                                ...activeMotion,
                                inPreset:
                                  active && anim.id !== 'none' ? 'none' : anim.id,
                              },
                            })
                          }}
                          className={`group sc-hover-card p-1.5 rounded-md border bg-[#0A0A0E] text-center transition-colors cursor-pointer overflow-hidden ${
                            active
                              ? 'border-[#C6FF34] bg-[#C6FF34]/12'
                              : 'border-[#222229] hover:border-[#7F3AED]'
                          }`}
                        >
                          <div className="h-5 flex items-center justify-center">
                            {anim.id === 'none' ? (
                              <Ban className="w-3.5 h-3.5 text-zinc-400" />
                            ) : (
                              <span
                                className={`sc-hover-anim ${anim.hoverClass} font-display text-[11px] font-bold uppercase text-[#C6FF34]`}
                                style={
                                  anim.slideAngleDeg !== undefined
                                    ? ({ '--sc-angle': `${anim.slideAngleDeg}deg` } as React.CSSProperties)
                                    : undefined
                                }
                              >
                                Aa
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-[8px] uppercase text-zinc-400 truncate mt-0.5">
                            {anim.name}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                  <div>
                    <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                      <span className="text-zinc-400 uppercase">In Duration</span>
                      <span className="text-[#C6FF34]">
                        {activeMotion.inDuration.toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={activeMotion.inDuration}
                      onChange={(e) =>
                        patchActiveStyle({
                          motion: {
                            ...activeMotion,
                            inDuration: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {animTab === 'out' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {OUT_ANIMATION_PRESETS.map((anim) => {
                      const active = activeMotion.outPreset === anim.id
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          title={
                            active && anim.id !== 'none'
                              ? `${anim.tagline} (click again to remove)`
                              : anim.tagline
                          }
                          onMouseEnter={() =>
                            onHoverPreviewStyle({
                              ...activeStyle,
                              motion: { ...activeMotion, outPreset: anim.id },
                            })
                          }
                          onMouseLeave={() => onHoverPreviewStyle(null)}
                          onClick={() => {
                            onHoverPreviewStyle(null)
                            patchActiveStyle({
                              motion: {
                                ...activeMotion,
                                outPreset:
                                  active && anim.id !== 'none' ? 'none' : anim.id,
                              },
                            })
                          }}
                          className={`group sc-hover-card p-1.5 rounded-md border bg-[#0A0A0E] text-center transition-colors cursor-pointer overflow-hidden ${
                            active
                              ? 'border-[#C6FF34] bg-[#C6FF34]/12'
                              : 'border-[#222229] hover:border-[#7F3AED]'
                          }`}
                        >
                          <div className="h-5 flex items-center justify-center">
                            {anim.id === 'none' ? (
                              <Ban className="w-3.5 h-3.5 text-zinc-400" />
                            ) : (
                              <span
                                className={`sc-hover-anim ${anim.hoverClass} font-display text-[11px] font-bold uppercase text-[#22D3EE]`}
                                style={
                                  anim.slideAngleDeg !== undefined
                                    ? ({ '--sc-angle': `${anim.slideAngleDeg}deg` } as React.CSSProperties)
                                    : undefined
                                }
                              >
                                Aa
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-[8px] uppercase text-zinc-400 truncate mt-0.5">
                            {anim.name}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                  <div>
                    <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                      <span className="text-zinc-400 uppercase">Out Duration</span>
                      <span className="text-[#C6FF34]">
                        {activeMotion.outDuration.toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1.5}
                      step={0.05}
                      value={activeMotion.outDuration}
                      onChange={(e) =>
                        patchActiveStyle({
                          motion: {
                            ...activeMotion,
                            outDuration: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              {animTab === 'loop' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {LOOP_ANIMATION_PRESETS.map((anim) => {
                      const active = activeMotion.loopPreset === anim.id
                      return (
                        <button
                          key={anim.id}
                          type="button"
                          title={
                            active && anim.id !== 'none'
                              ? `${anim.tagline} (click again to remove)`
                              : anim.tagline
                          }
                          onMouseEnter={() =>
                            onHoverPreviewStyle({
                              ...activeStyle,
                              motion: { ...activeMotion, loopPreset: anim.id },
                            })
                          }
                          onMouseLeave={() => onHoverPreviewStyle(null)}
                          onClick={() => {
                            onHoverPreviewStyle(null)
                            patchActiveStyle({
                              motion: {
                                ...activeMotion,
                                loopPreset:
                                  active && anim.id !== 'none' ? 'none' : anim.id,
                              },
                            })
                          }}
                          className={`group sc-hover-card p-1.5 rounded-md border bg-[#0A0A0E] text-center transition-colors cursor-pointer overflow-hidden ${
                            active
                              ? 'border-[#C6FF34] bg-[#C6FF34]/12'
                              : 'border-[#222229] hover:border-[#7F3AED]'
                          }`}
                        >
                          <div className="h-5 flex items-center justify-center">
                            {anim.id === 'none' ? (
                              <Ban className="w-3.5 h-3.5 text-zinc-400" />
                            ) : (
                              <span
                                className={`sc-hover-anim ${anim.hoverClass} font-display text-[11px] font-bold uppercase text-[#d8b4fe]`}
                              >
                                Aa
                              </span>
                            )}
                          </div>
                          <div className="font-mono-tech text-[8px] uppercase text-zinc-400 truncate mt-0.5">
                            {anim.name}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                  <div>
                    <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                      <span className="text-zinc-400 uppercase">Loop Speed</span>
                      <span className="text-[#C6FF34]">
                        {activeMotion.loopSpeed.toFixed(1)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={3.0}
                      step={0.1}
                      value={activeMotion.loopSpeed}
                      onChange={(e) =>
                        patchActiveStyle({
                          motion: {
                            ...activeMotion,
                            loopSpeed: Number(e.target.value),
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              )}
            </CollapsibleSection>

            {/* Basic Typography */}
            <CollapsibleSection title="Basic Typography" defaultOpen>
              {/* Font selector + Upload Font shortcut */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                    Font
                  </span>
                  <button
                    type="button"
                    onClick={onOpenFontsTab}
                    className="font-mono-tech text-[9px] uppercase text-[#C6FF34] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-2.5 h-2.5" />
                    Preview / Upload
                  </button>
                </div>
                <FontPickerDropdown
                  fonts={fontOptions}
                  value={activeStyle.fontFamily}
                  onChange={(fontFamily) => patchActiveStyle({ fontFamily })}
                  onHoverFont={(fontFamily) =>
                    onHoverPreviewStyle(
                      fontFamily ? { ...activeStyle, fontFamily } : null
                    )
                  }
                  onOpenFontsTab={onOpenFontsTab}
                />
              </div>

              {/* Font Size */}
              <div>
                <div className="flex justify-between font-mono-tech text-[10px] mb-1">
                  <span className="text-zinc-400 uppercase">Font Size</span>
                  <span className="text-[#C6FF34]">{activeStyle.fontSize}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={175}
                  value={activeStyle.fontSize}
                  onChange={(e) =>
                    patchActiveStyle({ fontSize: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              {/* Pattern (B / I / U) + Case (Aa / TT / tt / Tt) */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="font-mono-tech text-[9px] uppercase text-zinc-400 block">
                    Style
                  </span>
                  <div className="grid grid-cols-3 border border-[#262630] bg-[#0A0A0E]">
                    <button
                      type="button"
                      title="Toggle Bold / Black"
                      onClick={() =>
                        patchActiveStyle({
                          fontWeight:
                            activeStyle.fontWeight === 'normal'
                              ? 'black'
                              : 'normal',
                        })
                      }
                      className={`py-1.5 flex items-center justify-center cursor-pointer ${
                        activeStyle.fontWeight !== 'normal'
                          ? 'bg-[#C6FF34] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Italic"
                      onClick={() =>
                        patchActiveStyle({ italic: !activeStyle.italic })
                      }
                      className={`py-1.5 flex items-center justify-center cursor-pointer border-x border-[#222229] ${
                        activeStyle.italic
                          ? 'bg-[#C6FF34] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Underline"
                      onClick={() =>
                        patchActiveStyle({ underline: !activeStyle.underline })
                      }
                      className={`py-1.5 flex items-center justify-center cursor-pointer ${
                        activeStyle.underline
                          ? 'bg-[#C6FF34] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Underline className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="font-mono-tech text-[9px] uppercase text-zinc-400 block">
                    Case
                  </span>
                  <div className="grid grid-cols-4 border border-[#262630] bg-[#0A0A0E]">
                    {(
                      [
                        { id: 'none', label: 'Aa', title: 'As typed' },
                        { id: 'upper', label: 'TT', title: 'ALL CAPS' },
                        { id: 'lower', label: 'tt', title: 'lowercase' },
                        { id: 'title', label: 'Tt', title: 'Title Case' },
                      ] as { id: TextCaseMode; label: string; title: string }[]
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        title={c.title}
                        onClick={() => patchActiveStyle({ textCase: c.id })}
                        className={`py-1.5 font-mono-tech text-[10px] font-bold cursor-pointer ${
                          activeStyle.textCase === c.id
                            ? 'bg-[#C6FF34] text-black'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Character & Line Spacing */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Char Space</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.letterSpacing}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-4}
                    max={18}
                    step={0.5}
                    value={activeStyle.letterSpacing}
                    onChange={(e) =>
                      patchActiveStyle({ letterSpacing: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Line Space</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.lineHeight.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.9}
                    max={2.0}
                    step={0.05}
                    value={activeStyle.lineHeight}
                    onChange={(e) =>
                      patchActiveStyle({ lineHeight: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>

              {/* Alignment */}
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                  Alignment
                </span>
                <div className="grid grid-cols-3 border border-[#262630] bg-[#0A0A0E] w-28">
                  {(
                    [
                      { id: 'left', icon: AlignLeft },
                      { id: 'center', icon: AlignCenter },
                      { id: 'right', icon: AlignRight },
                    ] as { id: TextAlignMode; icon: typeof AlignLeft }[]
                  ).map((al) => (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => patchActiveStyle({ textAlign: al.id })}
                      className={`py-1 flex items-center justify-center cursor-pointer ${
                        activeStyle.textAlign === al.id
                          ? 'bg-[#C6FF34] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <al.icon className="w-3.5 h-3.5" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Colors: Base Text + Active Word Highlight */}
              <div className="space-y-1.5 pt-1 border-t border-[#18181F]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                    Text Color
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={activeStyle.color}
                      onChange={(e) =>
                        patchActiveStyle({ color: e.target.value })
                      }
                      className="w-6 h-6 bg-transparent border border-[#333340] cursor-pointer"
                    />
                    <span className="font-mono-tech text-[10px] text-zinc-300 uppercase">
                      {activeStyle.color}
                    </span>
                  </div>
                </div>

                {!editingTextOverlay && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                        Active Word
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={activeStyle.activeColor}
                          onChange={(e) =>
                            patchActiveStyle({ activeColor: e.target.value })
                          }
                          className="w-6 h-6 bg-transparent border border-[#333340] cursor-pointer"
                        />
                        <span className="font-mono-tech text-[10px] text-[#C6FF34] uppercase">
                          {activeStyle.activeColor}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {COLOR_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => patchActiveStyle({ activeColor: hex })}
                          className={`w-5 h-5 border transition-transform cursor-pointer ${
                            activeStyle.activeColor.toUpperCase() === hex
                              ? 'scale-110 border-white ring-1 ring-[#7F3AED]'
                              : 'border-[#2E2E38] hover:scale-105'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {!editingTextOverlay && (
                <div className="space-y-2 pt-1.5 border-t border-[#18181F]">
                  <div>
                    <div className="flex justify-between font-mono-tech text-[10px] mb-1">
                      <span className="text-zinc-400 uppercase">Words / Line</span>
                      <span className="text-[#C6FF34]">
                        {captions.wordsPerLine}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={6}
                      value={captions.wordsPerLine}
                      onChange={(e) =>
                        onCaptionsChange({
                          ...captions,
                          wordsPerLine: Number(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </div>
                  <label className="flex items-center justify-between text-[11px] text-zinc-200 cursor-pointer">
                    <span>Auto Keyword Emojis</span>
                    <input
                      type="checkbox"
                      checked={captions.showEmojis}
                      onChange={(e) =>
                        onCaptionsChange({
                          ...captions,
                          showEmojis: e.target.checked,
                        })
                      }
                      className="accent-[#C6FF34] w-3.5 h-3.5"
                    />
                  </label>
                </div>
              )}
            </CollapsibleSection>

            {/* Position, Rotation, Opacity & Blend Modes */}
            <CollapsibleSection
              title="Transform & Blend"
              badge={
                activeStyle.blendMode && activeStyle.blendMode !== 'normal'
                  ? getBlendModeMeta(activeStyle.blendMode).shortName
                  : `${Math.round(activeStyle.positionX)}%, ${Math.round(activeStyle.positionY)}%`
              }
            >
              <div className="text-[10px] text-zinc-400">
                Tip: Drag directly on the video preview to reposition.
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Pos X</span>
                    <span className="text-[#C6FF34]">
                      {Math.round(activeStyle.positionX)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={activeStyle.positionX}
                    onChange={(e) =>
                      patchActiveStyle({ positionX: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Pos Y</span>
                    <span className="text-[#C6FF34]">
                      {Math.round(activeStyle.positionY)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={activeStyle.positionY}
                    onChange={(e) =>
                      patchActiveStyle({ positionY: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {[
                  { label: 'Top', patch: { positionX: 50, positionY: 18 } },
                  { label: 'Center', patch: { positionX: 50, positionY: 50 } },
                  { label: 'Bottom', patch: { positionX: 50, positionY: 80 } },
                  { label: 'Reset°', patch: { rotation: 0 } },
                ].map((snap) => (
                  <button
                    key={snap.label}
                    type="button"
                    onClick={() => patchActiveStyle(snap.patch)}
                    className="py-1 border border-[#262630] bg-[#0A0A0E] hover:border-[#C6FF34] font-mono-tech text-[9px] uppercase text-zinc-300 cursor-pointer"
                  >
                    {snap.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Rotation</span>
                    <span className="text-[#C6FF34]">{activeStyle.rotation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={activeStyle.rotation}
                    onChange={(e) =>
                      patchActiveStyle({ rotation: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Opacity</span>
                    <span className="text-[#C6FF34]">{activeStyle.opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={activeStyle.opacity}
                    onChange={(e) =>
                      patchActiveStyle({ opacity: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>

              <BlendModePicker
                value={activeStyle.blendMode}
                onChange={(blendMode) => patchActiveStyle({ blendMode })}
                onHoverMode={(blendMode) =>
                  onHoverPreviewStyle(
                    blendMode ? { ...activeStyle, blendMode } : null
                  )
                }
              />
            </CollapsibleSection>

            {/* Stroke */}
            <CollapsibleSection
              title="Stroke"
              enabled={activeStyle.stroke.enabled}
              onToggle={(enabled) =>
                patchActiveStyle({
                  stroke: { ...activeStyle.stroke, enabled },
                })
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                  Color
                </span>
                <input
                  type="color"
                  value={activeStyle.stroke.color}
                  onChange={(e) =>
                    patchActiveStyle({
                      stroke: {
                        ...activeStyle.stroke,
                        enabled: true,
                        color: e.target.value,
                      },
                    })
                  }
                  className="w-6 h-6 bg-transparent border border-[#333340] cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between font-mono-tech text-[10px] mb-1">
                  <span className="text-zinc-400 uppercase">Thickness</span>
                  <span className="text-[#C6FF34]">
                    {activeStyle.stroke.width}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  value={activeStyle.stroke.width}
                  onChange={(e) =>
                    patchActiveStyle({
                      stroke: {
                        ...activeStyle.stroke,
                        enabled: true,
                        width: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full"
                />
              </div>
            </CollapsibleSection>

            {/* Speech Bubble (Phase 3 Vector SVG Shapes) */}
            <CollapsibleSection
              title="Speech Bubble"
              enabled={activeBubble.id !== 'none'}
              badge={activeBubble.id !== 'none' ? activeBubble.id : undefined}
              onToggle={(enabled) =>
                patchActiveStyle({
                  bubble: {
                    ...activeBubble,
                    id: enabled ? 'classic-speech' : 'none',
                  },
                })
              }
            >
              <div className="grid grid-cols-4 gap-1">
                {SPEECH_BUBBLE_PRESETS.map((bp) => {
                  const isSel = activeBubble.id === bp.id
                  return (
                    <button
                      key={bp.id}
                      type="button"
                      title={bp.name}
                      onMouseEnter={() =>
                        onHoverPreviewStyle({
                          ...activeStyle,
                          bubble: bp.defaultStyle,
                        })
                      }
                      onMouseLeave={() => onHoverPreviewStyle(null)}
                      onClick={() => {
                        onHoverPreviewStyle(null)
                        patchActiveStyle({
                          bubble: bp.defaultStyle,
                        })
                      }}
                      className={`h-9 border bg-[#0A0A0E] flex items-center justify-center p-1 cursor-pointer transition-colors ${
                        isSel
                          ? 'border-[#C6FF34] bg-[#C6FF34]/12'
                          : 'border-[#222229] hover:border-[#7F3AED]'
                      }`}
                    >
                      {bp.id === 'none' ? (
                        <span className="font-mono-tech text-[8px] uppercase text-zinc-500">
                          Off
                        </span>
                      ) : (
                        <svg viewBox="0 0 120 70" className="w-full h-full">
                          <path
                            d={bp.previewSvgPath}
                            fill={
                              bp.id === 'quote-bracket'
                                ? 'none'
                                : bp.defaultStyle.fillColor
                            }
                            stroke={bp.defaultStyle.strokeColor}
                            strokeWidth="4"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </button>
                  )
                })}
              </div>

              {activeBubble.id !== 'none' && (
                <div className="space-y-2 pt-1.5 border-t border-[#18181F]">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono-tech text-[9px] uppercase text-zinc-400">
                        Fill
                      </span>
                      <input
                        type="color"
                        value={activeBubble.fillColor}
                        onChange={(e) =>
                          patchActiveStyle({
                            bubble: { ...activeBubble, fillColor: e.target.value },
                          })
                        }
                        className="w-6 h-5 bg-transparent border border-[#333340] cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono-tech text-[9px] uppercase text-zinc-400">
                        Stroke
                      </span>
                      <input
                        type="color"
                        value={activeBubble.strokeColor}
                        onChange={(e) =>
                          patchActiveStyle({
                            bubble: { ...activeBubble, strokeColor: e.target.value },
                          })
                        }
                        className="w-6 h-5 bg-transparent border border-[#333340] cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                        <span className="text-zinc-400 uppercase">Opacity</span>
                        <span className="text-[#C6FF34]">{activeBubble.opacity}%</span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={activeBubble.opacity}
                        onChange={(e) =>
                          patchActiveStyle({
                            bubble: { ...activeBubble, opacity: Number(e.target.value) },
                          })
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                        <span className="text-zinc-400 uppercase">Border</span>
                        <span className="text-[#C6FF34]">{activeBubble.strokeWidth}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={10}
                        step={0.5}
                        value={activeBubble.strokeWidth}
                        onChange={(e) =>
                          patchActiveStyle({
                            bubble: { ...activeBubble, strokeWidth: Number(e.target.value) },
                          })
                        }
                        className="w-full"
                      />
                    </div>
                  </div>

                  <label className="flex items-center justify-between text-[11px] text-zinc-300 cursor-pointer">
                    <span>Flip Bubble Horizontally</span>
                    <input
                      type="checkbox"
                      checked={activeBubble.flipX}
                      onChange={(e) =>
                        patchActiveStyle({
                          bubble: { ...activeBubble, flipX: e.target.checked },
                        })
                      }
                      className="accent-[#C6FF34] w-3.5 h-3.5"
                    />
                  </label>
                </div>
              )}
            </CollapsibleSection>

            {/* Background (Box / Pill + Radius + Padding + Offset) */}
            <CollapsibleSection
              title="Background"
              enabled={activeStyle.background.enabled}
              onToggle={(enabled) =>
                patchActiveStyle({
                  background: { ...activeStyle.background, enabled },
                })
              }
            >
              <div className="grid grid-cols-2 gap-1.5">
                {(['pill', 'box'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      patchActiveStyle({
                        background: {
                          ...activeStyle.background,
                          enabled: true,
                          mode,
                        },
                      })
                    }
                    className={`py-1 border font-mono-tech text-[10px] uppercase cursor-pointer ${
                      activeStyle.background.mode === mode
                        ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                        : 'border-[#262630] bg-[#0A0A0E] text-zinc-400'
                    }`}
                  >
                    {mode === 'pill' ? 'Per-Line Pill' : 'Full Box'}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                  Color
                </span>
                <input
                  type="color"
                  value={activeStyle.background.color}
                  onChange={(e) =>
                    patchActiveStyle({
                      background: {
                        ...activeStyle.background,
                        enabled: true,
                        color: e.target.value,
                      },
                    })
                  }
                  className="w-6 h-6 bg-transparent border border-[#333340] cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Opacity</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.background.opacity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    value={activeStyle.background.opacity}
                    onChange={(e) =>
                      patchActiveStyle({
                        background: {
                          ...activeStyle.background,
                          enabled: true,
                          opacity: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Radius</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.background.radius}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={44}
                    value={activeStyle.background.radius}
                    onChange={(e) =>
                      patchActiveStyle({
                        background: {
                          ...activeStyle.background,
                          enabled: true,
                          radius: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Width Pad</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.background.padX}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={48}
                    value={activeStyle.background.padX}
                    onChange={(e) =>
                      patchActiveStyle({
                        background: {
                          ...activeStyle.background,
                          enabled: true,
                          padX: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Height Pad</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.background.padY}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={32}
                    value={activeStyle.background.padY}
                    onChange={(e) =>
                      patchActiveStyle({
                        background: {
                          ...activeStyle.background,
                          enabled: true,
                          padY: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            </CollapsibleSection>

            {/* Glow */}
            <CollapsibleSection
              title="Glow"
              enabled={activeStyle.glow.enabled}
              onToggle={(enabled) =>
                patchActiveStyle({
                  glow: { ...activeStyle.glow, enabled },
                })
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                  Color
                </span>
                <input
                  type="color"
                  value={activeStyle.glow.color}
                  onChange={(e) =>
                    patchActiveStyle({
                      glow: {
                        ...activeStyle.glow,
                        enabled: true,
                        color: e.target.value,
                      },
                    })
                  }
                  className="w-6 h-6 bg-transparent border border-[#333340] cursor-pointer"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Intensity</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.glow.intensity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeStyle.glow.intensity}
                    onChange={(e) =>
                      patchActiveStyle({
                        glow: {
                          ...activeStyle.glow,
                          enabled: true,
                          intensity: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Range</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.glow.range}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={60}
                    value={activeStyle.glow.range}
                    onChange={(e) =>
                      patchActiveStyle({
                        glow: {
                          ...activeStyle.glow,
                          enabled: true,
                          range: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            </CollapsibleSection>

            {/* Drop Shadow */}
            <CollapsibleSection
              title="Shadow"
              enabled={activeStyle.shadow.enabled}
              onToggle={(enabled) =>
                patchActiveStyle({
                  shadow: { ...activeStyle.shadow, enabled },
                })
              }
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                  Color
                </span>
                <input
                  type="color"
                  value={activeStyle.shadow.color}
                  onChange={(e) =>
                    patchActiveStyle({
                      shadow: {
                        ...activeStyle.shadow,
                        enabled: true,
                        color: e.target.value,
                      },
                    })
                  }
                  className="w-6 h-6 bg-transparent border border-[#333340] cursor-pointer"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Opacity</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.shadow.opacity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={activeStyle.shadow.opacity}
                    onChange={(e) =>
                      patchActiveStyle({
                        shadow: {
                          ...activeStyle.shadow,
                          enabled: true,
                          opacity: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Blur</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.shadow.blur}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={activeStyle.shadow.blur}
                    onChange={(e) =>
                      patchActiveStyle({
                        shadow: {
                          ...activeStyle.shadow,
                          enabled: true,
                          blur: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Distance</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.shadow.distance}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={30}
                    value={activeStyle.shadow.distance}
                    onChange={(e) =>
                      patchActiveStyle({
                        shadow: {
                          ...activeStyle.shadow,
                          enabled: true,
                          distance: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[9px] mb-1">
                    <span className="text-zinc-400 uppercase">Angle</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.shadow.angle}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={activeStyle.shadow.angle}
                    onChange={(e) =>
                      patchActiveStyle({
                        shadow: {
                          ...activeStyle.shadow,
                          enabled: true,
                          angle: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            </CollapsibleSection>

            {/* Curved / Arc Text */}
            <CollapsibleSection
              title="Curve (Arc Text)"
              enabled={activeStyle.curve.enabled && !activeStyle.background.enabled}
              onToggle={(enabled) => {
                if (activeStyle.background.enabled && enabled) {
                  patchActiveStyle({
                    background: { ...activeStyle.background, enabled: false },
                    curve: {
                      enabled: true,
                      strength:
                        Math.abs(activeStyle.curve.strength) < 5
                          ? 35
                          : activeStyle.curve.strength,
                    },
                  })
                } else {
                  patchActiveStyle({
                    curve: {
                      enabled,
                      strength:
                        enabled && Math.abs(activeStyle.curve.strength) < 5
                          ? 35
                          : activeStyle.curve.strength,
                    },
                  })
                }
              }}
            >
              {activeStyle.background.enabled ? (
                <div className="text-[11px] text-amber-300 leading-snug">
                  Text with Background cannot be curved. Toggle Curve on to
                  auto-disable Background.
                </div>
              ) : (
                <div>
                  <div className="flex justify-between font-mono-tech text-[10px] mb-1">
                    <span className="text-zinc-400 uppercase">Arc Strength</span>
                    <span className="text-[#C6FF34]">
                      {activeStyle.curve.strength > 0 ? '+' : ''}
                      {activeStyle.curve.strength}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={activeStyle.curve.strength}
                    onChange={(e) =>
                      patchActiveStyle({
                        curve: {
                          enabled: true,
                          strength: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
              )}
            </CollapsibleSection>

            {/* Save Custom Preset Footer */}
            <div className="pt-1">
              {showSavePreset ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={presetNameDraft}
                    onChange={(e) => setPresetNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSavePresetSubmit()
                      if (e.key === 'Escape') setShowSavePreset(false)
                    }}
                    placeholder="Preset name..."
                    className="flex-1 bg-black border border-[#C6FF34] px-2 py-1.5 text-xs text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSavePresetSubmit}
                    className="px-2.5 py-1.5 bg-[#C6FF34] text-black font-mono-tech text-[10px] font-bold uppercase cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowSavePreset(true)}
                    className="flex-1 py-2 px-3 border border-[#2A2A34] hover:border-[#C6FF34] bg-black font-mono-tech text-[10px] font-bold uppercase text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5 text-[#C6FF34]" />
                    Save as Preset
                  </button>
                  {!editingTextOverlay &&
                    Object.keys(captions.groupOverrides).length > 0 && (
                      <button
                        type="button"
                        title="Clear all per-block overrides"
                        onClick={() =>
                          onCaptionsChange({ ...captions, groupOverrides: {} })
                        }
                        className="p-2 border border-[#2A2A34] hover:border-white text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'transform' && (
          <TransformPanel
            activeVideoClip={activeVideoClip}
            activeVideoAsset={activeVideoAsset}
            activeClipEditedStart={activeClipEditedStart}
            activeClipDuration={activeClipDuration}
            selectedTextOverlay={selectedTextOverlay}
            currentEditedTime={currentEditedTime}
            canvasMode={canvasMode}
            onCanvasModeChange={onCanvasModeChange}
            onUpdateVideoClip={onUpdateVideoClip}
            onUpdateTextOverlay={onUpdateTextOverlay}
            onSeekEdited={onSeekEdited}
            onPushHistory={onPushHistory}
          />
        )}

        {tab === 'color' && (
          <ColorMaskPanel
            activeVideoClip={activeVideoClip}
            videoClipCount={videoClipCount}
            availableLuts={availableLuts}
            canvasMode={canvasMode}
            colorCompareMode={colorCompareMode}
            onColorCompareModeChange={onColorCompareModeChange}
            onCanvasModeChange={onCanvasModeChange}
            onUpdateVideoClip={onUpdateVideoClip}
            onApplyGradeToAllClips={onApplyGradeToAllClips}
            onUploadLutFile={onUploadLutFile}
            onPushHistory={onPushHistory}
          />
        )}

        {tab === 'cuts' && (
          <>
            {/* Selected Clip Inspector */}
            {selectedVideoClip ? (
              <div className="border border-[#2A2A34] bg-black p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Film className="w-3.5 h-3.5 text-[#C6FF34] shrink-0" />
                    <span className="font-mono-tech text-[10px] font-bold uppercase text-white truncate">
                      {selectedVideoClip.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateVideoClip(selectedVideoClip.id, {
                        muted: !selectedVideoClip.muted,
                      })
                    }
                    className="p-1 border border-[#2A2A34] hover:border-white text-zinc-300 cursor-pointer"
                    title={selectedVideoClip.muted ? 'Unmute clip' : 'Mute clip'}
                  >
                    {selectedVideoClip.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#C6FF34]" />
                    )}
                  </button>
                </div>

                <div className="font-mono-tech text-[10px] text-zinc-400">
                  IN {formatTime(selectedVideoClip.sourceStart)} → OUT{' '}
                  {formatTime(selectedVideoClip.sourceEnd)}
                </div>

                <div>
                  <div className="flex justify-between font-mono-tech text-[10px] mb-1">
                    <span className="text-zinc-300 uppercase">Clip Volume</span>
                    <span className="text-[#C6FF34]">
                      {Math.round(selectedVideoClip.volume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={selectedVideoClip.volume}
                    onChange={(e) =>
                      onUpdateVideoClip(selectedVideoClip.id, {
                        volume: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            ) : selectedAudioClip ? (
              <div className="border border-[#7F3AED] bg-black p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Music className="w-3.5 h-3.5 text-[#7F3AED] shrink-0" />
                    <span className="font-mono-tech text-[10px] font-bold uppercase text-white truncate">
                      {selectedAudioClip.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAudioClip(selectedAudioClip.id, {
                        muted: !selectedAudioClip.muted,
                      })
                    }
                    className="p-1 border border-[#2A2A34] hover:border-white text-zinc-300 cursor-pointer"
                  >
                    {selectedAudioClip.muted ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#C6FF34]" />
                    )}
                  </button>
                </div>
                <div>
                  <div className="flex justify-between font-mono-tech text-[10px] mb-1">
                    <span className="text-zinc-300 uppercase">Audio Volume</span>
                    <span className="text-[#C6FF34]">
                      {Math.round(selectedAudioClip.volume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={selectedAudioClip.volume}
                    onChange={(e) =>
                      onUpdateAudioClip(selectedAudioClip.id, {
                        volume: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            ) : (
              <div className="border border-[#1E1E26] bg-black p-3 font-mono-tech text-[10px] text-zinc-400 space-y-1">
                <div className="text-white font-bold uppercase">
                  Timeline Details
                </div>
                <div>DURATION: {formatTime(totalDuration)}</div>
                <div>ASPECT: {framing.aspectRatio.toUpperCase()}</div>
                <div>FPS: 30.00</div>
              </div>
            )}

            {/* Clip Speed, Speed Ramp & Transitions */}
            <ClipSpeedTransitionsPanel
              activeVideoClip={activeVideoClip}
              clipIndex={activeVideoClipIndex}
              videoClipCount={videoClipCount}
              onUpdateVideoClip={onUpdateVideoClip}
              onApplyTransitionToAllCuts={onApplyTransitionToAllCuts}
              onPushHistory={onPushHistory}
            />

            <div className="space-y-3.5 pt-2 border-t border-[#222229]">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                Silence Detector
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Noise Floor</span>
                  <span className="text-[#C6FF34]">{silence.thresholdDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={-18}
                  value={silence.thresholdDb}
                  onChange={(e) =>
                    onSilenceChange({
                      ...silence,
                      thresholdDb: Number(e.target.value),
                    })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Min Pause</span>
                  <span className="text-[#C6FF34]">
                    {silence.minSilenceSec.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1.5}
                  step={0.05}
                  value={silence.minSilenceSec}
                  onChange={(e) =>
                    onSilenceChange({
                      ...silence,
                      minSilenceSec: Number(e.target.value),
                    })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Edge Padding</span>
                  <span className="text-[#C6FF34]">{silence.paddingMs} ms</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={200}
                  step={10}
                  value={silence.paddingMs}
                  onChange={(e) =>
                    onSilenceChange({
                      ...silence,
                      paddingMs: Number(e.target.value),
                    })
                  }
                  className="w-full"
                />
              </div>

              <label className="flex items-start justify-between gap-2 text-xs text-zinc-200 cursor-pointer pt-1">
                <div>
                  <div className="font-semibold text-white">
                    Snap cuts to silence edges (experimental)
                  </div>
                  <div className="text-[10px] text-zinc-400 leading-snug">
                    Uses padded silence edges when deleting phrase-leading words or pauses.
                    Raw timestamps stay unchanged. Preview cuts before exporting. Snapping
                    can remove speech missed by the transcript.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(silence.refineCutBoundaries)}
                  onChange={(e) =>
                    onSilenceChange({
                      ...silence,
                      refineCutBoundaries: e.target.checked,
                    })
                  }
                  className="mt-0.5 accent-[#C6FF34]"
                />
              </label>
            </div>

            <div className="space-y-3.5 pt-3 border-t border-[#222229]">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                Framing &amp; Jump Cuts
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Horizontal Pan</span>
                  <span className="text-[#C6FF34]">{framing.panX}%</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={framing.panX}
                  onChange={(e) =>
                    onFramingChange({ ...framing, panX: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                <div>
                  <div className="font-semibold text-white">
                    Auto Punch-In Zoom
                  </div>
                  <div className="text-[10px] text-zinc-400">
                    Alternating subtle zoom on cuts
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={framing.autoPunchZoom}
                  onChange={(e) =>
                    onFramingChange({
                      ...framing,
                      autoPunchZoom: e.target.checked,
                    })
                  }
                  className="accent-[#C6FF34] w-4 h-4"
                />
              </label>

              {framing.autoPunchZoom && (
                <div>
                  <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                    <span className="text-zinc-300 uppercase">Zoom Scale</span>
                    <span className="text-[#C6FF34]">
                      {Math.round(framing.zoomAmount * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.04}
                    max={1.18}
                    step={0.01}
                    value={framing.zoomAmount}
                    onChange={(e) =>
                      onFramingChange({
                        ...framing,
                        zoomAmount: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'export' && (() => {
          const srcW = sourceVideoDimensions?.width ?? 1920
          const srcH = sourceVideoDimensions?.height ?? 1080
          const hasSource = sourceVideoDimensions !== null
          const srcShort = getSourceShortEdge(srcW, srcH)
          const resolvedDims = getExportDimensions(
            srcW,
            srcH,
            framing.aspectRatio,
            exportSettings.resolution
          )
          const activeResId = resolvedDims.effectiveResolution

          return (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#7F3AED] bg-[#7F3AED]/12 p-3.5">
              <div className="font-display text-xs font-bold uppercase text-white mb-1">
                Local Render • Zero Watermarks
              </div>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                Encoded locally via Mediabunny (H.264 + AAC) with styled
                captions, text overlays, color grading, transitions, and layered
                audio mixing.
              </p>
            </div>

            {/* Resolution & Frame Rate Controls */}
            <div className="rounded-lg border border-[#222229] bg-[#07070A] p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                  Resolution
                </span>
                <span className="font-mono-tech text-[9px] uppercase text-zinc-400">
                  {hasSource
                    ? `Source max: ${srcW}×${srcH}`
                    : 'Import video to detect max'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {EXPORT_RESOLUTION_PRESETS.map((preset) => {
                  const unlocked =
                    !hasSource ||
                    isExportResolutionAvailable(preset.id, srcW, srcH)
                  const isSelected = activeResId === preset.id

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={!unlocked || exportProgress.active}
                      onClick={() =>
                        onExportSettingsChange({
                          ...exportSettings,
                          resolution: preset.id,
                        })
                      }
                      title={
                        unlocked
                          ? `Export at ${preset.label} (${preset.badge})`
                          : `${preset.label} requires a ${preset.shortEdge}p+ source video (current max: ${srcShort}p)`
                      }
                      className={`px-2 py-1.5 rounded-md border text-left transition-colors ${
                        isSelected
                          ? 'bg-[#C6FF34] text-black border-[#C6FF34] cursor-pointer'
                          : unlocked
                            ? 'bg-black text-white border-[#252530] hover:border-[#C6FF34]/70 cursor-pointer'
                            : 'bg-[#09090D] text-zinc-600 border-[#1A1A22] opacity-40 cursor-not-allowed'
                      }`}
                    >
                      <div className="font-mono-tech text-[11px] font-bold leading-tight">
                        {preset.label}
                      </div>
                      <div
                        className={`font-mono-tech text-[8px] uppercase leading-tight mt-0.5 ${
                          isSelected ? 'text-black/75 font-bold' : 'text-zinc-500'
                        }`}
                      >
                        {preset.badge}
                      </div>
                    </button>
                  )
                })}
              </div>

              {/* Frame Rate */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#181822]">
                <span className="font-mono-tech text-[10px] uppercase tracking-wider text-zinc-400">
                  Frame Rate
                </span>
                <div className="grid grid-cols-3 rounded-md overflow-hidden border border-[#252530] bg-black p-0.5 gap-0.5">
                  {([24, 30, 60] as ExportFps[]).map((fpsOpt) => (
                    <button
                      key={fpsOpt}
                      type="button"
                      disabled={exportProgress.active}
                      onClick={() =>
                        onExportSettingsChange({
                          ...exportSettings,
                          fps: fpsOpt,
                        })
                      }
                      className={`px-2.5 py-1 rounded font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
                        exportSettings.fps === fpsOpt
                          ? 'bg-[#C6FF34] text-black'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {fpsOpt} fps
                    </button>
                  ))}
                </div>
              </div>

              {/* Exact Output Readout */}
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-black border border-[#1E1E28] font-mono-tech text-[10px]">
                <span className="text-zinc-400 uppercase">Output</span>
                <span className="text-white font-bold">
                  {resolvedDims.width} × {resolvedDims.height}
                  <span className="text-[#C6FF34]">
                    {' '}
                    · {exportSettings.fps} FPS
                  </span>
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={exportProgress.active || videoClipCount === 0}
              onClick={onExportMp4}
              className="w-full py-3 px-4 rounded-lg bg-[#C6FF34] hover:bg-white disabled:opacity-50 text-black font-display font-bold text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {exportProgress.active ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Film className="w-4 h-4 stroke-[2.5]" />
              )}
              {exportProgress.active
                ? 'Rendering MP4...'
                : `Export MP4 (${
                    activeResId === 'source'
                      ? `${resolvedDims.shortEdge}p`
                      : activeResId === '1440p'
                        ? '2K'
                        : activeResId.toUpperCase()
                  })`}
            </button>

            {exportProgress.active && (
              <div className="space-y-1.5 rounded-lg bg-black p-3 border border-[#222229]">
                <div className="flex justify-between font-mono-tech text-[11px] text-[#C6FF34]">
                  <span>{exportProgress.stage}</span>
                  <span>{exportProgress.percent}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#1C1C22] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#C6FF34] transition-all duration-200"
                    style={{ width: `${Math.max(4, exportProgress.percent)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="pt-2 space-y-2">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                Subtitles &amp; Pro Timelines
              </div>

              {exportScopeControl}
              <button
                type="button"
                onClick={onExportSrt}
                className="w-full py-2.5 px-3 rounded-lg bg-black hover:border-[#C6FF34] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-between border border-[#222229] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Subtitles className="w-4 h-4 text-[#C6FF34]" />
                  Re-Timed Subtitles (.SRT)
                </span>
                <Download className="w-3.5 h-3.5 text-zinc-400" />
              </button>

              <button
                type="button"
                onClick={onExportVtt}
                className="w-full py-2.5 px-3 rounded-lg bg-black hover:border-[#22D3EE] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-between border border-[#222229] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Subtitles className="w-4 h-4 text-[#22D3EE]" />
                  WebVTT Subtitles (.VTT)
                </span>
                <Download className="w-3.5 h-3.5 text-zinc-400" />
              </button>

              <p className="text-[11px] text-zinc-400">
                FCPXML includes video cuts and speed changes. Relink media after import.
                Effects, transitions, captions and the audio mix are omitted.
              </p>
              <button
                type="button"
                onClick={onExportFcpxml}
                className="w-full py-2.5 px-3 rounded-lg bg-black hover:border-[#7F3AED] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-between border border-[#222229] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-[#7F3AED]" />
                  DaVinci / Premiere (.FCPXML)
                </span>
                <Download className="w-3.5 h-3.5 text-zinc-400" />
              </button>

              <button
                type="button"
                disabled={videoClipCount === 0}
                onClick={onExportTxt}
                className="w-full py-2.5 px-3 rounded-lg bg-black hover:border-white disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-between border border-[#222229] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <FileText className="w-4 h-4 text-white" />
                  Current Source Transcript (.TXT)
                </span>
                <Download className="w-3.5 h-3.5 text-zinc-400" />
              </button>
            </div>

            <div className="pt-3 border-t border-[#222229] space-y-2">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                Project File (.scribecut)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={videoClipCount === 0}
                  onClick={onSaveProject}
                  className="py-2 px-2.5 rounded-lg bg-black hover:border-[#C6FF34] disabled:opacity-40 text-white font-mono-tech text-[10px] font-bold uppercase inline-flex items-center justify-center gap-1.5 border border-[#222229] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#C6FF34]" />
                  Save Project
                </button>
                <label className="py-2 px-2.5 rounded-lg bg-black hover:border-[#7F3AED] text-white font-mono-tech text-[10px] font-bold uppercase inline-flex items-center justify-center gap-1.5 border border-[#222229] transition-colors cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#7F3AED]" />
                  Load Project
                  <input
                    type="file"
                    accept=".scribecut,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) onLoadProjectFile(f)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
          )
        })()}
      </div>
    </div>
  )
}
