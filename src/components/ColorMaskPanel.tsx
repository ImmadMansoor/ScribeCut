import {
  Check,
  Columns2,
  Eye,
  EyeOff,
  Film,
  Heart,
  Layers,
  Palette,
  RotateCcw,
  Scan,
  Sparkles,
  Square,
  Star,
  Upload,
  Circle,
  SplitSquareVertical,
  SlidersHorizontal,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import {
  COLOR_GRADE_PRESETS,
  createDefaultColorGrade,
  createDefaultHsl,
  DEFAULT_COLOR_BASIC,
  HSL_CHANNELS,
  isColorGradeNeutral,
} from '../engine/colorGradingEngine'
import {
  createDefaultMask,
  MASK_SHAPE_PRESETS,
} from '../engine/maskEngine'
import type {
  CanvasInteractionMode,
  ClipColorGrade,
  ClipMask,
  ClipMaskShape,
  ColorBasicAdjustments,
  HslChannelId,
  LutAsset,
  VideoClip,
} from '../types/editor'
import { ColorWheelsControl } from './ColorWheelsControl'
import { RgbCurvesEditor } from './RgbCurvesEditor'

interface ColorMaskPanelProps {
  activeVideoClip: VideoClip | null
  videoClipCount: number
  availableLuts: LutAsset[]
  canvasMode: CanvasInteractionMode
  colorCompareMode: 'graded' | 'original' | 'split'
  onColorCompareModeChange: (mode: 'graded' | 'original' | 'split') => void
  onCanvasModeChange: (mode: CanvasInteractionMode) => void
  onUpdateVideoClip: (clipId: string, patch: Partial<VideoClip>) => void
  onApplyGradeToAllClips: (grade: ClipColorGrade) => void
  onUploadLutFile: (file: File) => void
  onPushHistory: () => void
}

type ColorSubTab = 'basic' | 'hsl' | 'curves' | 'wheels' | 'mask'

const BASIC_SLIDERS: {
  section: string
  items: {
    key: keyof ColorBasicAdjustments
    label: string
    min: number
    max: number
  }[]
}[] = [
  {
    section: 'Light & Tone',
    items: [
      { key: 'exposure', label: 'Exposure', min: -100, max: 100 },
      { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
      { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
      { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
      { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
      { key: 'whites', label: 'Whites', min: -100, max: 100 },
      { key: 'blacks', label: 'Blacks', min: -100, max: 100 },
    ],
  },
  {
    section: 'Color & Balance',
    items: [
      { key: 'temperature', label: 'Temp', min: -100, max: 100 },
      { key: 'tint', label: 'Tint', min: -100, max: 100 },
      { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
      { key: 'vibrance', label: 'Vibrance', min: -100, max: 100 },
    ],
  },
  {
    section: 'Optics & Film',
    items: [
      { key: 'sharpen', label: 'Sharpen', min: 0, max: 100 },
      { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
      { key: 'fade', label: 'Fade Matte', min: 0, max: 100 },
      { key: 'grain', label: 'Film Grain', min: 0, max: 100 },
    ],
  },
]

function renderMaskIcon(shape: ClipMaskShape) {
  switch (shape) {
    case 'linear':
      return <SplitSquareVertical className="w-3.5 h-3.5" />
    case 'mirror':
      return <SlidersHorizontal className="w-3.5 h-3.5" />
    case 'circle':
      return <Circle className="w-3.5 h-3.5" />
    case 'rectangle':
      return <Square className="w-3.5 h-3.5" />
    case 'heart':
      return <Heart className="w-3.5 h-3.5" />
    case 'star':
      return <Star className="w-3.5 h-3.5" />
    default:
      return <Scan className="w-3.5 h-3.5" />
  }
}

export function ColorMaskPanel({
  activeVideoClip,
  videoClipCount,
  availableLuts,
  canvasMode,
  colorCompareMode,
  onColorCompareModeChange,
  onCanvasModeChange,
  onUpdateVideoClip,
  onApplyGradeToAllClips,
  onUploadLutFile,
  onPushHistory,
}: ColorMaskPanelProps) {
  const [subTab, setSubTab] = useState<ColorSubTab>('basic')
  const [activeHslChannel, setActiveHslChannel] = useState<HslChannelId>('red')
  const lutFileInputRef = useRef<HTMLInputElement>(null)

  const grade: ClipColorGrade = useMemo(
    () =>
      activeVideoClip?.colorGrade
        ? activeVideoClip.colorGrade
        : createDefaultColorGrade(),
    [activeVideoClip]
  )

  const mask: ClipMask = useMemo(
    () => (activeVideoClip?.mask ? activeVideoClip.mask : createDefaultMask()),
    [activeVideoClip]
  )

  const isNeutral = useMemo(() => isColorGradeNeutral(grade), [grade])

  if (!activeVideoClip) {
    return (
      <div className="border border-[#1E1E26] bg-black p-4 text-center space-y-2">
        <Palette className="w-6 h-6 text-[#7F3AED] mx-auto" />
        <div className="font-mono-tech text-[11px] font-bold uppercase text-white">
          No Video Clip Selected
        </div>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Import a video clip to grade with .cube/.3dl LUTs, HSL, RGB Curves,
          Color Wheels, and Masks.
        </p>
      </div>
    )
  }

  const updateGrade = (next: ClipColorGrade) => {
    onUpdateVideoClip(activeVideoClip.id, { colorGrade: next })
  }

  const patchBasic = (patch: Partial<ColorBasicAdjustments>) => {
    updateGrade({
      ...grade,
      enabled: true,
      activePresetId: null,
      basic: { ...grade.basic, ...patch },
    })
  }

  const updateMask = (patch: Partial<ClipMask>) => {
    onUpdateVideoClip(activeVideoClip.id, {
      mask: { ...mask, ...patch },
    })
  }

  const hslAdj = grade.hsl[activeHslChannel]
  const activeHslMeta =
    HSL_CHANNELS.find((c) => c.id === activeHslChannel) ?? HSL_CHANNELS[0]

  return (
    <div className="space-y-3">
      {/* Clip Header + A/B Compare + Enable/Reset */}
      <div className="border border-[#262632] bg-black p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Film className="w-3.5 h-3.5 text-[#C6FF34] shrink-0" />
            <span className="font-mono-tech text-[10px] font-bold uppercase text-white truncate">
              {activeVideoClip.name}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => updateGrade({ ...grade, enabled: !grade.enabled })}
              title={grade.enabled ? 'Bypass color grade' : 'Enable color grade'}
              className={`p-1 border cursor-pointer ${
                grade.enabled
                  ? 'border-[#C6FF34]/60 text-[#C6FF34]'
                  : 'border-[#2A2A34] text-zinc-500 hover:text-white'
              }`}
            >
              {grade.enabled ? (
                <Eye className="w-3 h-3" />
              ) : (
                <EyeOff className="w-3 h-3" />
              )}
            </button>
            <button
              type="button"
              disabled={isNeutral}
              onClick={() => {
                onPushHistory()
                updateGrade(createDefaultColorGrade())
              }}
              title="Reset entire color grade"
              className="p-1 border border-[#2A2A34] text-zinc-400 hover:text-white disabled:opacity-30 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* A/B Split Compare Bar */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="grid grid-cols-3 gap-1 flex-1">
            {(
              [
                { id: 'graded' as const, label: 'Graded' },
                { id: 'split' as const, label: 'Split A|B' },
                { id: 'original' as const, label: 'Original' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onColorCompareModeChange(m.id)}
                className={`py-1 px-1.5 border font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  colorCompareMode === m.id
                    ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                    : 'border-[#222229] bg-[#0A0A0E] text-zinc-400 hover:text-white'
                }`}
              >
                {m.id === 'split' && <Columns2 className="w-2.5 h-2.5" />}
                {m.label}
              </button>
            ))}
          </div>

          {videoClipCount > 1 && (
            <button
              type="button"
              onClick={() => {
                onPushHistory()
                onApplyGradeToAllClips(structuredClone(grade))
              }}
              title="Copy this color grade to every video clip on Track V1"
              className="py-1 px-2 border border-[#7F3AED] bg-[#7F3AED]/20 hover:bg-[#7F3AED] text-white font-mono-tech text-[9px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Layers className="w-2.5 h-2.5" />
              All
            </button>
          )}
        </div>
      </div>

      {/* 5 Sub-Tabs: Basic / HSL / Curves / Wheels / Mask */}
      <div className="grid grid-cols-5 border border-[#222229] bg-black">
        {(
          [
            { id: 'basic' as const, label: 'Basic' },
            { id: 'hsl' as const, label: 'HSL' },
            { id: 'curves' as const, label: 'Curves' },
            { id: 'wheels' as const, label: 'Wheels' },
            { id: 'mask' as const, label: 'Mask' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`py-1.5 px-1 font-mono-tech text-[9px] font-bold uppercase border-b-2 transition-colors cursor-pointer ${
              subTab === t.id
                ? 'border-[#C6FF34] text-[#C6FF34] bg-[#101016]'
                : 'border-transparent text-zinc-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SUB-TAB 1: BASIC + LUTS + PRESETS */}
      {subTab === 'basic' && (
        <div className="space-y-3">
          {/* 3D LUT (.cube / .3dl) Loader & Selector */}
          <div className="border border-[#222229] bg-black p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                3D LUT (.cube / .3dl)
              </span>
              <button
                type="button"
                onClick={() => lutFileInputRef.current?.click()}
                className="px-2 py-1 border border-[#7F3AED] bg-[#7F3AED]/20 hover:bg-[#7F3AED] text-white font-mono-tech text-[9px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Upload className="w-3 h-3" />
                Import LUT
              </button>
              <input
                ref={lutFileInputRef}
                type="file"
                accept=".cube,.3dl"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) onUploadLutFile(file)
                  e.target.value = ''
                }}
              />
            </div>

            <select
              value={grade.lutId ?? ''}
              onChange={(e) => {
                const nextId = e.target.value || null
                updateGrade({
                  ...grade,
                  enabled: true,
                  lutId: nextId,
                  lutIntensity: nextId ? grade.lutIntensity || 85 : 100,
                })
              }}
              className="w-full bg-[#0A0A0E] border border-[#2A2A34] focus:border-[#C6FF34] px-2 py-1.5 font-mono-tech text-[10px] text-white focus:outline-none cursor-pointer"
            >
              <option value="">None (No LUT Applied)</option>
              {availableLuts.map((lut) => (
                <option key={lut.id} value={lut.id}>
                  {lut.builtIn ? `★ ${lut.name}` : `📁 ${lut.name}`} ({lut.size}³)
                </option>
              ))}
            </select>

            {grade.lutId && (
              <div className="space-y-1 pt-0.5">
                <div className="flex justify-between font-mono-tech text-[9px] uppercase">
                  <span className="text-zinc-400">LUT Strength</span>
                  <span className="text-[#C6FF34]">{grade.lutIntensity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={grade.lutIntensity}
                  onChange={(e) =>
                    updateGrade({
                      ...grade,
                      enabled: true,
                      lutIntensity: Number(e.target.value),
                    })
                  }
                  className="w-full"
                />
              </div>
            )}
          </div>

          {/* 1-Click Cinematic Looks */}
          <div className="border border-[#222229] bg-black p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-white inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-[#7F3AED]" />
                Quick Looks
              </span>
              {grade.activePresetId && (
                <button
                  type="button"
                  onClick={() => updateGrade(createDefaultColorGrade())}
                  className="font-mono-tech text-[9px] uppercase text-zinc-400 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {COLOR_GRADE_PRESETS.map((preset) => {
                const active = grade.activePresetId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onPushHistory()
                      updateGrade(preset.build())
                    }}
                    className={`p-1.5 border text-left transition-colors cursor-pointer flex items-center gap-2 ${
                      active
                        ? 'border-[#C6FF34] bg-[#C6FF34]/12'
                        : 'border-[#222229] bg-[#0A0A0E] hover:border-zinc-500'
                    }`}
                  >
                    <div
                      className="w-6 h-6 shrink-0 border border-black flex items-center justify-center"
                      style={{ background: preset.swatchGradient }}
                    >
                      {active && <Check className="w-3 h-3 text-white drop-shadow" />}
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono-tech text-[9px] font-bold uppercase text-white truncate">
                        {preset.name}
                      </div>
                      <div className="font-mono-tech text-[8px] text-zinc-500 truncate">
                        {preset.tagline}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Basic Adjustment Sliders */}
          {BASIC_SLIDERS.map((group) => (
            <div
              key={group.section}
              className="border border-[#222229] bg-black p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-300">
                  {group.section}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const resetPatch: Partial<ColorBasicAdjustments> = {}
                    for (const item of group.items) {
                      resetPatch[item.key] = DEFAULT_COLOR_BASIC[item.key]
                    }
                    patchBasic(resetPatch)
                  }}
                  className="font-mono-tech text-[8px] uppercase text-zinc-500 hover:text-white cursor-pointer"
                >
                  Reset
                </button>
              </div>

              <div className="space-y-2">
                {group.items.map((item) => {
                  const val = grade.basic[item.key]
                  return (
                    <div key={item.key} className="space-y-0.5">
                      <div className="flex justify-between font-mono-tech text-[9px]">
                        <span className="text-zinc-300 uppercase">
                          {item.label}
                        </span>
                        <span
                          onDoubleClick={() => patchBasic({ [item.key]: 0 })}
                          title="Double-click to reset to 0"
                          className={`cursor-pointer ${
                            val !== 0 ? 'text-[#C6FF34] font-bold' : 'text-zinc-500'
                          }`}
                        >
                          {val > 0 ? `+${val}` : val}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={item.min}
                        max={item.max}
                        step={1}
                        value={val}
                        onChange={(e) =>
                          patchBasic({ [item.key]: Number(e.target.value) })
                        }
                        className="w-full"
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-TAB 2: 8-CHANNEL HSL QUALIFIER */}
      {subTab === 'hsl' && (
        <div className="border border-[#222229] bg-black p-2.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-white">
              HSL Secondary ({activeHslMeta.label})
            </span>
            <button
              type="button"
              onClick={() =>
                updateGrade({ ...grade, hsl: createDefaultHsl() })
              }
              className="font-mono-tech text-[9px] uppercase text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset All
            </button>
          </div>

          {/* 8 Color Swatch Dots */}
          <div className="grid grid-cols-8 gap-1">
            {HSL_CHANNELS.map((ch) => {
              const adj = grade.hsl[ch.id]
              const modified =
                adj.hue !== 0 || adj.saturation !== 0 || adj.luminance !== 0
              const selected = activeHslChannel === ch.id
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setActiveHslChannel(ch.id)}
                  title={ch.label}
                  className={`py-1.5 flex flex-col items-center justify-center gap-1 border transition-all cursor-pointer ${
                    selected
                      ? 'border-[#C6FF34] bg-[#16161F]'
                      : 'border-[#20202A] bg-[#09090D] hover:border-zinc-500'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-black"
                    style={{ backgroundColor: ch.swatch }}
                  />
                  <span
                    className={`w-1 h-1 rounded-full ${
                      modified ? 'bg-[#C6FF34]' : 'bg-transparent'
                    }`}
                  />
                </button>
              )
            })}
          </div>

          {/* Hue / Saturation / Luminance Sliders for Selected Band */}
          <div className="space-y-2.5 pt-1">
            {(
              [
                { key: 'hue' as const, label: 'Hue Shift', min: -180, max: 180, unit: '°' },
                { key: 'saturation' as const, label: 'Saturation', min: -100, max: 100, unit: '' },
                { key: 'luminance' as const, label: 'Luminance', min: -100, max: 100, unit: '' },
              ] as const
            ).map((row) => {
              const val = hslAdj[row.key]
              return (
                <div key={row.key} className="space-y-1">
                  <div className="flex justify-between font-mono-tech text-[10px]">
                    <span className="text-zinc-300 uppercase">{row.label}</span>
                    <span
                      onDoubleClick={() =>
                        updateGrade({
                          ...grade,
                          enabled: true,
                          hsl: {
                            ...grade.hsl,
                            [activeHslChannel]: { ...hslAdj, [row.key]: 0 },
                          },
                        })
                      }
                      className={`cursor-pointer ${
                        val !== 0 ? 'text-[#C6FF34] font-bold' : 'text-zinc-500'
                      }`}
                    >
                      {val > 0 ? `+${val}` : val}
                      {row.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={row.min}
                    max={row.max}
                    step={1}
                    value={val}
                    onChange={(e) =>
                      updateGrade({
                        ...grade,
                        enabled: true,
                        hsl: {
                          ...grade.hsl,
                          [activeHslChannel]: {
                            ...hslAdj,
                            [row.key]: Number(e.target.value),
                          },
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
              )
            })}

            <button
              type="button"
              onClick={() =>
                updateGrade({
                  ...grade,
                  hsl: {
                    ...grade.hsl,
                    [activeHslChannel]: { hue: 0, saturation: 0, luminance: 0 },
                  },
                })
              }
              className="w-full py-1.5 border border-[#24242E] hover:border-white font-mono-tech text-[9px] uppercase text-zinc-300 cursor-pointer"
            >
              Reset {activeHslMeta.label} Band
            </button>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: RGB CURVES */}
      {subTab === 'curves' && (
        <div className="border border-[#222229] bg-black p-2.5">
          <RgbCurvesEditor
            curves={grade.curves}
            onChange={(nextCurves) =>
              updateGrade({ ...grade, enabled: true, curves: nextCurves })
            }
          />
        </div>
      )}

      {/* SUB-TAB 4: 4-WAY COLOR WHEELS */}
      {subTab === 'wheels' && (
        <div className="border border-[#222229] bg-black p-2.5">
          <ColorWheelsControl
            wheels={grade.wheels}
            onChange={(nextWheels) =>
              updateGrade({ ...grade, enabled: true, wheels: nextWheels })
            }
          />
        </div>
      )}

      {/* SUB-TAB 5: SHAPE MASKS */}
      {subTab === 'mask' && (
        <div className="border border-[#222229] bg-black p-2.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-white">
              Video Shape Mask
            </span>
            {mask.shape !== 'none' && (
              <button
                type="button"
                onClick={() => {
                  onCanvasModeChange('select')
                  onUpdateVideoClip(activeVideoClip.id, {
                    mask: createDefaultMask(),
                  })
                }}
                className="font-mono-tech text-[9px] uppercase text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Clear
              </button>
            )}
          </div>

          {/* Mask Shape Grid */}
          <div className="grid grid-cols-4 gap-1.5">
            {MASK_SHAPE_PRESETS.map((preset) => {
              const active = mask.shape === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onPushHistory()
                    updateMask({ shape: preset.id })
                    if (preset.id !== 'none') {
                      onCanvasModeChange('mask')
                    } else if (canvasMode === 'mask') {
                      onCanvasModeChange('select')
                    }
                  }}
                  title={preset.description}
                  className={`py-2 px-1 border flex flex-col items-center justify-center gap-1 font-mono-tech text-[9px] font-bold uppercase transition-colors cursor-pointer ${
                    active
                      ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                      : 'border-[#24242E] bg-[#0A0A0E] text-zinc-400 hover:border-zinc-500 hover:text-white'
                  }`}
                >
                  {renderMaskIcon(preset.id)}
                  <span>{preset.label}</span>
                </button>
              )
            })}
          </div>

          {mask.shape !== 'none' && (
            <>
              {/* Interactive Canvas Gizmo + Invert Toggle */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onCanvasModeChange(canvasMode === 'mask' ? 'select' : 'mask')
                  }
                  className={`py-1.5 px-2 border font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 cursor-pointer ${
                    canvasMode === 'mask'
                      ? 'border-[#C6FF34] bg-[#C6FF34] text-black'
                      : 'border-[#2A2A34] bg-[#0B0B10] text-zinc-200 hover:border-[#C6FF34]'
                  }`}
                >
                  <Scan className="w-3 h-3" />
                  {canvasMode === 'mask' ? 'Gizmo Active' : 'Edit on Canvas'}
                </button>

                <button
                  type="button"
                  onClick={() => updateMask({ invert: !mask.invert })}
                  className={`py-1.5 px-2 border font-mono-tech text-[9px] font-bold uppercase cursor-pointer ${
                    mask.invert
                      ? 'border-[#7F3AED] bg-[#7F3AED] text-white'
                      : 'border-[#2A2A34] bg-[#0B0B10] text-zinc-300 hover:border-white'
                  }`}
                >
                  {mask.invert ? 'Inverted: ON' : 'Invert Mask'}
                </button>
              </div>

              {/* Mask Geometry Sliders */}
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-0.5">
                    <div className="flex justify-between font-mono-tech text-[9px]">
                      <span className="text-zinc-400 uppercase">Pos X</span>
                      <span className="text-[#C6FF34]">{Math.round(mask.centerX)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(mask.centerX)}
                      onChange={(e) => updateMask({ centerX: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex justify-between font-mono-tech text-[9px]">
                      <span className="text-zinc-400 uppercase">Pos Y</span>
                      <span className="text-[#C6FF34]">{Math.round(mask.centerY)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(mask.centerY)}
                      onChange={(e) => updateMask({ centerY: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>

                {mask.shape !== 'linear' && (
                  <div className="grid grid-cols-2 gap-2">
                    {mask.shape !== 'mirror' && (
                      <div className="space-y-0.5">
                        <div className="flex justify-between font-mono-tech text-[9px]">
                          <span className="text-zinc-400 uppercase">Width</span>
                          <span className="text-[#C6FF34]">{Math.round(mask.width)}%</span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={150}
                          value={Math.round(mask.width)}
                          onChange={(e) => updateMask({ width: Number(e.target.value) })}
                          className="w-full"
                        />
                      </div>
                    )}
                    <div className="space-y-0.5">
                      <div className="flex justify-between font-mono-tech text-[9px]">
                        <span className="text-zinc-400 uppercase">Height</span>
                        <span className="text-[#C6FF34]">{Math.round(mask.height)}%</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={150}
                        value={Math.round(mask.height)}
                        onChange={(e) => updateMask({ height: Number(e.target.value) })}
                        className="w-full"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-0.5">
                  <div className="flex justify-between font-mono-tech text-[9px]">
                    <span className="text-zinc-400 uppercase">Rotation</span>
                    <span className="text-[#C6FF34]">{Math.round(mask.rotation)}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={Math.round(mask.rotation)}
                    onChange={(e) => updateMask({ rotation: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>

                <div className="space-y-0.5">
                  <div className="flex justify-between font-mono-tech text-[9px]">
                    <span className="text-zinc-400 uppercase">Feather Softness</span>
                    <span className="text-[#C6FF34]">{Math.round(mask.feather)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(mask.feather)}
                    onChange={(e) => updateMask({ feather: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>

                {mask.shape === 'rectangle' && (
                  <div className="space-y-0.5">
                    <div className="flex justify-between font-mono-tech text-[9px]">
                      <span className="text-zinc-400 uppercase">Corner Radius</span>
                      <span className="text-[#C6FF34]">{Math.round(mask.cornerRadius)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      value={Math.round(mask.cornerRadius)}
                      onChange={(e) =>
                        updateMask({ cornerRadius: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
