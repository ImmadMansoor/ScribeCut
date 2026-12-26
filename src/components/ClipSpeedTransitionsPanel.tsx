import {
  Ban,
  Gauge,
  Layers,
  Rewind,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import {
  clampSpeedRate,
  createDefaultSpeed,
  getSpeedAtNormalizedPos,
  isSpeedDefault,
  QUICK_SPEED_PRESETS,
  SPEED_MAX,
  SPEED_MIN,
  SPEED_RAMP_PRESETS,
} from '../engine/speedEngine'
import {
  createClipTransition,
  TRANSITION_CATEGORIES,
  TRANSITION_PRESETS,
  type TransitionCategory,
} from '../engine/transitionEngine'
import type {
  ClipSpeedConfig,
  ClipTransition,
  SpeedRampPoint,
  TransitionEasingId,
  TransitionId,
  VideoClip,
} from '../types/editor'
import { TransitionPreviewTile } from './TransitionPreviewTile'

interface ClipSpeedTransitionsPanelProps {
  activeVideoClip: VideoClip | null
  clipIndex: number
  videoClipCount: number
  onUpdateVideoClip: (clipId: string, patch: Partial<VideoClip>) => void
  onApplyTransitionToAllCuts: (transition: ClipTransition | undefined) => void
  onPushHistory: () => void
}

const SVG_W = 220
const SVG_H = 88
const PAD_X = 12
const PAD_Y = 12
const BOX_W = SVG_W - PAD_X * 2
const BOX_H = SVG_H - PAD_Y * 2

function speedToY(speed: number): number {
  // Log scale makes 0.2x..1x..8x feel balanced visually
  const minLog = Math.log2(SPEED_MIN)
  const maxLog = Math.log2(SPEED_MAX)
  const norm = (Math.log2(clampSpeedRate(speed)) - minLog) / (maxLog - minLog)
  return PAD_Y + (1 - Math.max(0, Math.min(1, norm))) * BOX_H
}

function yToSpeed(y: number): number {
  const minLog = Math.log2(SPEED_MIN)
  const maxLog = Math.log2(SPEED_MAX)
  const norm = Math.max(0, Math.min(1, 1 - (y - PAD_Y) / BOX_H))
  return clampSpeedRate(Math.pow(2, minLog + norm * (maxLog - minLog)))
}

export function ClipSpeedTransitionsPanel({
  activeVideoClip,
  clipIndex,
  videoClipCount,
  onUpdateVideoClip,
  onApplyTransitionToAllCuts,
  onPushHistory,
}: ClipSpeedTransitionsPanelProps) {
  const [transCategory, setTransCategory] = useState<TransitionCategory>('Basic')
  const [hoveredTransId, setHoveredTransId] = useState<TransitionId | null>(null)
  const rampSvgRef = useRef<SVGSVGElement>(null)

  const speedCfg: ClipSpeedConfig = useMemo(
    () => createDefaultSpeed(activeVideoClip?.speed),
    [activeVideoClip]
  )

  const currentTransition = activeVideoClip?.transitionIn
  const hasRamp = Boolean(speedCfg.rampPoints && speedCfg.rampPoints.length >= 2)

  const rampCurvePath = useMemo(() => {
    const pts = speedCfg.rampPoints
    if (!pts || pts.length < 2) return ''
    const parts: string[] = []
    for (let i = 0; i <= 48; i++) {
      const u = i / 48
      const s = getSpeedAtNormalizedPos(speedCfg.rate, pts, u)
      const x = PAD_X + u * BOX_W
      const y = speedToY(s)
      parts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
    }
    return parts.join(' ')
  }, [speedCfg.rate, speedCfg.rampPoints])

  if (!activeVideoClip) return null

  const updateSpeed = (patch: Partial<ClipSpeedConfig>) => {
    onUpdateVideoClip(activeVideoClip.id, {
      speed: { ...speedCfg, ...patch },
    })
  }

  const startRampPointDrag = (e: React.PointerEvent, idx: number) => {
    const pts = speedCfg.rampPoints
    if (!pts) return
    e.stopPropagation()
    e.preventDefault()

    const base = [...pts]
    const isFirst = idx === 0
    const isLast = idx === base.length - 1

    const onMove = (ev: PointerEvent) => {
      const svg = rampSvgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      const sx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * SVG_W
      const sy = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * SVG_H
      const nextSpeed = yToSpeed(sy)
      let nextT = Math.max(0, Math.min(1, (sx - PAD_X) / BOX_W))
      if (isFirst) nextT = 0
      else if (isLast) nextT = 1
      else {
        nextT = Math.max(
          base[idx - 1].t + 0.04,
          Math.min(base[idx + 1].t - 0.04, nextT)
        )
      }
      const next: SpeedRampPoint[] = base.map((p, i) =>
        i === idx
          ? { t: Math.round(nextT * 100) / 100, speed: nextSpeed }
          : p
      )
      updateSpeed({ rampPoints: next, rampPresetId: 'custom' })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const categoryTransitions = TRANSITION_PRESETS.filter(
    (t) => t.category === transCategory
  )
  const canHaveTransition = clipIndex > 0

  return (
    <div className="space-y-3">
      {/* SPEED & SPEED RAMPING */}
      <div className="border border-[#222229] bg-black p-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-[#C6FF34]" />
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
              Clip Speed
            </span>
          </div>
          <button
            type="button"
            disabled={isSpeedDefault(speedCfg)}
            onClick={() => {
              onPushHistory()
              onUpdateVideoClip(activeVideoClip.id, {
                speed: createDefaultSpeed(),
              })
            }}
            className="font-mono-tech text-[9px] uppercase text-zinc-400 hover:text-white disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            1.0x
          </button>
        </div>

        {/* Constant Speed Slider + Quick Chips */}
        <div className="space-y-1.5">
          <div className="flex justify-between font-mono-tech text-[10px]">
            <span className="text-zinc-300 uppercase">
              {hasRamp ? 'Curve Speed (Active)' : 'Playback Rate'}
            </span>
            <span className="text-[#C6FF34] font-bold">
              {hasRamp ? 'RAMP' : `${speedCfg.rate.toFixed(2)}x`}
            </span>
          </div>
          <input
            type="range"
            min={0.25}
            max={4.0}
            step={0.05}
            value={Math.min(4, speedCfg.rate)}
            onChange={(e) =>
              updateSpeed({
                rate: clampSpeedRate(Number(e.target.value)),
                rampPoints: undefined,
                rampPresetId: null,
              })
            }
            className="w-full"
          />

          <div className="grid grid-cols-4 gap-1">
            {QUICK_SPEED_PRESETS.map((rate) => {
              const active = !hasRamp && Math.abs(speedCfg.rate - rate) < 0.01
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => {
                    onPushHistory()
                    updateSpeed({
                      rate,
                      rampPoints: undefined,
                      rampPresetId: null,
                    })
                  }}
                  className={`py-1 border font-mono-tech text-[9px] font-bold cursor-pointer ${
                    active
                      ? 'border-[#C6FF34] bg-[#C6FF34] text-black'
                      : 'border-[#24242E] bg-[#0A0A0E] text-zinc-300 hover:border-white'
                  }`}
                >
                  {rate}x
                </button>
              )
            })}
          </div>
        </div>

        {/* Reverse & Preserve Pitch */}
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => {
              onPushHistory()
              updateSpeed({ reverse: !speedCfg.reverse })
            }}
            className={`py-1.5 px-2 border font-mono-tech text-[9px] font-bold uppercase inline-flex items-center justify-center gap-1 cursor-pointer ${
              speedCfg.reverse
                ? 'border-[#7F3AED] bg-[#7F3AED] text-white'
                : 'border-[#24242E] bg-[#0A0A0E] text-zinc-300 hover:border-white'
            }`}
          >
            <Rewind className="w-3 h-3" />
            Reverse {speedCfg.reverse ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() =>
              updateSpeed({ preservePitch: !speedCfg.preservePitch })
            }
            className={`py-1.5 px-2 border font-mono-tech text-[9px] font-bold uppercase cursor-pointer ${
              speedCfg.preservePitch
                ? 'border-[#C6FF34]/60 bg-[#C6FF34]/12 text-[#C6FF34]'
                : 'border-[#24242E] bg-[#0A0A0E] text-zinc-400 hover:text-white'
            }`}
          >
            Keep Pitch {speedCfg.preservePitch ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Speed Ramp Curve Presets (OpenReel-Video) */}
        <div className="pt-2 border-t border-[#18181F] space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-mono-tech text-[9px] font-bold uppercase text-zinc-400 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#7F3AED]" />
              Speed Ramp Curves
            </span>
            {hasRamp && (
              <button
                type="button"
                onClick={() =>
                  updateSpeed({ rampPoints: undefined, rampPresetId: null })
                }
                className="font-mono-tech text-[8px] uppercase text-zinc-400 hover:text-white cursor-pointer"
              >
                Clear Curve
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1">
            {SPEED_RAMP_PRESETS.map((preset) => {
              const active = speedCfg.rampPresetId === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onPushHistory()
                    updateSpeed({
                      rampPoints: structuredClone(preset.points),
                      rampPresetId: preset.id,
                    })
                  }}
                  title={preset.description}
                  className={`py-1 px-1 border font-mono-tech text-[9px] font-bold uppercase truncate cursor-pointer ${
                    active
                      ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                      : 'border-[#24242E] bg-[#0A0A0E] text-zinc-300 hover:border-zinc-500'
                  }`}
                >
                  {preset.name}
                </button>
              )
            })}
          </div>

          {/* Interactive Draggable Speed Ramp Curve Graph */}
          {hasRamp && speedCfg.rampPoints && (
            <div className="bg-[#08080C] border border-[#1E1E26] p-1">
              <svg
                ref={rampSvgRef}
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="w-full h-auto select-none touch-none"
              >
                {/* 1.0x reference line */}
                <line
                  x1={PAD_X}
                  y1={speedToY(1)}
                  x2={PAD_X + BOX_W}
                  y2={speedToY(1)}
                  stroke="#2B2B38"
                  strokeDasharray="3 3"
                />
                <text
                  x={PAD_X + 2}
                  y={speedToY(1) - 3}
                  fill="#71717A"
                  fontSize="7"
                  fontFamily="monospace"
                >
                  1.0x
                </text>

                <path
                  d={rampCurvePath}
                  fill="none"
                  stroke="#C6FF34"
                  strokeWidth={2}
                />

                {speedCfg.rampPoints.map((pt, idx) => (
                  <circle
                    key={idx}
                    cx={PAD_X + pt.t * BOX_W}
                    cy={speedToY(pt.speed)}
                    r={4.5}
                    fill="#C6FF34"
                    stroke="#000000"
                    strokeWidth={1.5}
                    onPointerDown={(e) => startRampPointDrag(e, idx)}
                    className="cursor-grab active:cursor-grabbing"
                  >
                    <title>{`${pt.speed.toFixed(2)}x @ ${Math.round(pt.t * 100)}%`}</title>
                  </circle>
                ))}
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* CLIP TRANSITION IN (WITH LIVE HOVER A->B PREVIEWS) */}
      <div className="border border-[#222229] bg-black p-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Wand2 className="w-3.5 h-3.5 text-[#7F3AED]" />
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-white">
              Cut Transition
            </span>
          </div>
          {videoClipCount > 1 && currentTransition && (
            <button
              type="button"
              onClick={() => {
                onPushHistory()
                onApplyTransitionToAllCuts(structuredClone(currentTransition))
              }}
              title="Apply this transition to every cut on Track V1"
              className="px-1.5 py-0.5 border border-[#7F3AED] bg-[#7F3AED]/20 hover:bg-[#7F3AED] text-white font-mono-tech text-[8px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
            >
              <Layers className="w-2.5 h-2.5" />
              All Cuts
            </button>
          )}
        </div>

        {!canHaveTransition ? (
          <div className="border border-dashed border-[#24242E] bg-[#08080C] p-2.5 font-mono-tech text-[9px] text-zinc-400 leading-relaxed">
            Transitions blend between two adjacent clips. Split this clip (press{' '}
            <span className="text-[#C6FF34] font-bold">S</span>) or add a second
            clip, then select the incoming clip or click the cut seam on Track V1.
          </div>
        ) : (
          <>
            {/* Category Tabs */}
            <div className="grid grid-cols-4 border border-[#222229] bg-[#08080C]">
              {TRANSITION_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTransCategory(cat)}
                  className={`py-1 font-mono-tech text-[9px] font-bold uppercase border-b-2 cursor-pointer ${
                    transCategory === cat
                      ? 'border-[#C6FF34] text-[#C6FF34]'
                      : 'border-transparent text-zinc-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Hover-Animated Transition Grid (None tile + Category tiles) */}
            <div className="grid grid-cols-3 gap-1.5">
              {/* Top-left None tile */}
              <button
                type="button"
                onClick={() => {
                  onPushHistory()
                  onUpdateVideoClip(activeVideoClip.id, {
                    transitionIn: undefined,
                  })
                }}
                className={`p-1 border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                  !currentTransition || currentTransition.id === 'none'
                    ? 'border-[#C6FF34] bg-[#C6FF34]/12'
                    : 'border-[#24242E] bg-[#0A0A0E] hover:border-zinc-500'
                }`}
              >
                <div className="w-full aspect-video bg-black border border-[#1E1E26] flex items-center justify-center">
                  <Ban className="w-4 h-4 text-zinc-500" />
                </div>
                <span className="font-mono-tech text-[8px] font-bold uppercase text-zinc-300 truncate w-full text-center">
                  None
                </span>
              </button>

              {categoryTransitions.map((preset) => {
                const selected = currentTransition?.id === preset.id
                const isHovered = hoveredTransId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onMouseEnter={() => setHoveredTransId(preset.id)}
                    onMouseLeave={() => setHoveredTransId(null)}
                    onClick={() => {
                      onPushHistory()
                      if (selected) {
                        onUpdateVideoClip(activeVideoClip.id, {
                          transitionIn: undefined,
                        })
                      } else {
                        onUpdateVideoClip(activeVideoClip.id, {
                          transitionIn: createClipTransition(
                            preset.id,
                            currentTransition?.duration ?? preset.defaultDuration,
                            currentTransition?.easing ?? 'ease-in-out'
                          ),
                        })
                      }
                    }}
                    title={`${preset.label}: ${preset.description}`}
                    className={`p-1 border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#C6FF34] bg-[#C6FF34]/15'
                        : 'border-[#24242E] bg-[#0A0A0E] hover:border-[#7F3AED]'
                    }`}
                  >
                    <TransitionPreviewTile
                      transitionId={preset.id}
                      posterProgress={preset.posterProgress}
                      active={isHovered}
                    />
                    <span
                      className={`font-mono-tech text-[8px] font-bold uppercase truncate w-full text-center ${
                        selected ? 'text-[#C6FF34]' : 'text-zinc-300'
                      }`}
                    >
                      {preset.label}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Duration & Easing controls when a transition is active */}
            {currentTransition && currentTransition.id !== 'none' && (
              <div className="pt-2 border-t border-[#18181F] space-y-2">
                <div className="space-y-0.5">
                  <div className="flex justify-between font-mono-tech text-[9px]">
                    <span className="text-zinc-300 uppercase">Duration</span>
                    <span className="text-[#C6FF34]">
                      {currentTransition.duration.toFixed(2)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={2.0}
                    step={0.05}
                    value={currentTransition.duration}
                    onChange={(e) =>
                      onUpdateVideoClip(activeVideoClip.id, {
                        transitionIn: {
                          ...currentTransition,
                          duration: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>

                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ['linear', 'Linear'],
                      ['ease-in', 'Ease In'],
                      ['ease-out', 'Ease Out'],
                      ['ease-in-out', 'Smooth'],
                    ] as [TransitionEasingId, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        onUpdateVideoClip(activeVideoClip.id, {
                          transitionIn: { ...currentTransition, easing: id },
                        })
                      }
                      className={`py-1 border font-mono-tech text-[8px] font-bold uppercase cursor-pointer ${
                        currentTransition.easing === id
                          ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                          : 'border-[#24242E] bg-[#0A0A0E] text-zinc-400 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
