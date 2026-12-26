import {
  ChevronLeft,
  ChevronRight,
  Crop,
  Diamond,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Link2,
  Move,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Type,
  Unlink2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  applyCropAspectPreset,
  buildMotionPresetKeyframes,
  CROP_ASPECT_PRESETS,
  createDefaultCrop,
  createDefaultTransform,
  findKeyframeAtTime,
  findPrevNextKeyframeTime,
  groupKeyframesByTime,
  hasKeyframesForProperty,
  isCropDefault,
  isTransformDefault,
  KEYFRAME_MOTION_PRESETS,
  KEYFRAME_PROPERTY_LABELS,
  moveKeyframesAtTime,
  normalizeCrop,
  removeKeyframeAtTime,
  resolveClipTransformAtTime,
  resolveTextOverlayTransformAtTime,
  updateKeyframesAtTimeEasing,
  upsertKeyframe,
  type KeyframeMotionPresetId,
} from '../engine/transformEngine'
import { formatTime } from '../engine/timeline'
import type {
  CanvasInteractionMode,
  ClipCrop,
  ClipTransform,
  CubicBezierControlPoints,
  Keyframe,
  KeyframeEasingId,
  KeyframeProperty,
  MediaAsset,
  TextOverlayClip,
  VideoClip,
  VideoFitMode,
} from '../types/editor'
import { BezierCurveEditor } from './BezierCurveEditor'

interface TransformPanelProps {
  activeVideoClip: VideoClip | null
  activeVideoAsset: MediaAsset | null
  activeClipEditedStart: number
  activeClipDuration: number
  selectedTextOverlay: TextOverlayClip | null
  currentEditedTime: number
  canvasMode: CanvasInteractionMode
  onCanvasModeChange: (mode: CanvasInteractionMode) => void
  onUpdateVideoClip: (clipId: string, patch: Partial<VideoClip>) => void
  onUpdateTextOverlay: (clipId: string, patch: Partial<TextOverlayClip>) => void
  onSeekEdited: (editedTime: number) => void
  onPushHistory: () => void
}

function KeyframeDiamondButton({
  atPlayhead,
  hasAny,
  onClick,
  label,
}: {
  atPlayhead: boolean
  hasAny: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={
        atPlayhead
          ? `Remove ${label} keyframe at playhead`
          : `Add ${label} keyframe at playhead`
      }
      className={`p-1 transition-colors cursor-pointer ${
        atPlayhead
          ? 'text-[#C6FF34]'
          : hasAny
            ? 'text-[#A78BFA] hover:text-[#C6FF34]'
            : 'text-zinc-600 hover:text-white'
      }`}
    >
      <Diamond
        className={`w-3 h-3 ${atPlayhead || hasAny ? 'fill-current' : ''}`}
      />
    </button>
  )
}

export function TransformPanel({
  activeVideoClip,
  activeVideoAsset,
  activeClipEditedStart,
  activeClipDuration,
  selectedTextOverlay,
  currentEditedTime,
  canvasMode,
  onCanvasModeChange,
  onUpdateVideoClip,
  onUpdateTextOverlay,
  onSeekEdited,
  onPushHistory,
}: TransformPanelProps) {
  const [defaultEasing, setDefaultEasing] =
    useState<KeyframeEasingId>('ease-in-out')
  const [defaultBezier, setDefaultBezier] = useState<CubicBezierControlPoints>([
    0.42, 0, 0.58, 1,
  ])
  const [targetKind, setTargetKind] = useState<'video' | 'text'>('video')

  // Automatically prefer Text target when user explicitly selected a Text Overlay, unless switched back
  const effectiveTarget: 'video' | 'text' =
    selectedTextOverlay && targetKind === 'text'
      ? 'text'
      : activeVideoClip
        ? 'video'
        : selectedTextOverlay
          ? 'text'
          : 'video'

  const clipLocalTime = useMemo(() => {
    if (effectiveTarget === 'text' && selectedTextOverlay) {
      return Math.max(
        0,
        Math.min(
          Math.max(0.2, selectedTextOverlay.timelineEnd - selectedTextOverlay.timelineStart),
          currentEditedTime - selectedTextOverlay.timelineStart
        )
      )
    }
    return Math.max(
      0,
      Math.min(
        Math.max(0.1, activeClipDuration),
        currentEditedTime - activeClipEditedStart
      )
    )
  }, [
    effectiveTarget,
    selectedTextOverlay,
    currentEditedTime,
    activeClipEditedStart,
    activeClipDuration,
  ])

  const targetDuration =
    effectiveTarget === 'text' && selectedTextOverlay
      ? Math.max(0.25, selectedTextOverlay.timelineEnd - selectedTextOverlay.timelineStart)
      : Math.max(0.25, activeClipDuration)

  const targetEditedStart =
    effectiveTarget === 'text' && selectedTextOverlay
      ? selectedTextOverlay.timelineStart
      : activeClipEditedStart

  const activeKeyframes: Keyframe[] = useMemo(() => {
    if (effectiveTarget === 'text' && selectedTextOverlay) {
      return selectedTextOverlay.keyframes ?? []
    }
    return activeVideoClip?.keyframes ?? []
  }, [effectiveTarget, selectedTextOverlay, activeVideoClip])

  const keyframeGroups = useMemo(
    () => groupKeyframesByTime(activeKeyframes),
    [activeKeyframes]
  )

  const activeGroupAtPlayhead = useMemo(
    () =>
      keyframeGroups.find((g) => Math.abs(g.time - clipLocalTime) <= 0.045) ??
      null,
    [keyframeGroups, clipLocalTime]
  )

  const prevNext = useMemo(
    () => findPrevNextKeyframeTime(activeKeyframes, clipLocalTime),
    [activeKeyframes, clipLocalTime]
  )

  const resolvedVideoTransform: ClipTransform = useMemo(
    () => resolveClipTransformAtTime(activeVideoClip, clipLocalTime),
    [activeVideoClip, clipLocalTime]
  )

  const resolvedTextTransform = useMemo(
    () =>
      selectedTextOverlay
        ? resolveTextOverlayTransformAtTime(selectedTextOverlay, clipLocalTime)
        : null,
    [selectedTextOverlay, clipLocalTime]
  )

  const currentCrop: ClipCrop = useMemo(
    () => normalizeCrop(activeVideoClip?.crop),
    [activeVideoClip]
  )

  const commitKeyframes = (nextKfs: Keyframe[]) => {
    if (effectiveTarget === 'text' && selectedTextOverlay) {
      onUpdateTextOverlay(selectedTextOverlay.id, {
        keyframes: nextKfs.length > 0 ? nextKfs : undefined,
      })
    } else if (activeVideoClip) {
      onUpdateVideoClip(activeVideoClip.id, {
        keyframes: nextKfs.length > 0 ? nextKfs : undefined,
      })
    }
  }

  const updateVideoTransformProp = (
    prop: KeyframeProperty,
    value: number
  ) => {
    if (!activeVideoClip) return
    const base = createDefaultTransform(activeVideoClip.transform)
    const nextTransform: ClipTransform = { ...base, [prop]: value }
    let nextKfs = activeVideoClip.keyframes

    // Auto-keyframe if this property already has keyframes on the clip
    if (hasKeyframesForProperty(nextKfs, prop)) {
      nextKfs = upsertKeyframe(
        nextKfs,
        prop,
        clipLocalTime,
        value,
        defaultEasing,
        defaultBezier
      )
    }

    if (base.uniformScale && (prop === 'scaleX' || prop === 'scaleY')) {
      const otherProp: KeyframeProperty = prop === 'scaleX' ? 'scaleY' : 'scaleX'
      nextTransform[otherProp] = value
      if (hasKeyframesForProperty(nextKfs, otherProp)) {
        nextKfs = upsertKeyframe(
          nextKfs,
          otherProp,
          clipLocalTime,
          value,
          defaultEasing,
          defaultBezier
        )
      }
    }

    onUpdateVideoClip(activeVideoClip.id, {
      transform: nextTransform,
      keyframes: nextKfs,
    })
  }

  const updateTextTransformProp = (
    prop: KeyframeProperty,
    value: number
  ) => {
    if (!selectedTextOverlay) return
    let nextKfs = selectedTextOverlay.keyframes
    const stylePatch: Partial<TextOverlayClip['style']> = {}

    if (prop === 'positionX') stylePatch.positionX = value
    if (prop === 'positionY') stylePatch.positionY = value
    if (prop === 'rotation') stylePatch.rotation = value
    if (prop === 'opacity') stylePatch.opacity = value

    if (
      hasKeyframesForProperty(nextKfs, prop) ||
      prop === 'scaleX' ||
      prop === 'scaleY'
    ) {
      nextKfs = upsertKeyframe(
        nextKfs,
        prop,
        clipLocalTime,
        value,
        defaultEasing,
        defaultBezier
      )
      if (prop === 'scaleX') {
        nextKfs = upsertKeyframe(
          nextKfs,
          'scaleY',
          clipLocalTime,
          value,
          defaultEasing,
          defaultBezier
        )
      }
    }

    onUpdateTextOverlay(selectedTextOverlay.id, {
      style: { ...selectedTextOverlay.style, ...stylePatch },
      keyframes: nextKfs,
    })
  }

  const togglePropertyKeyframe = (prop: KeyframeProperty, currentVal: number) => {
    onPushHistory()
    const existing = findKeyframeAtTime(activeKeyframes, prop, clipLocalTime)
    if (existing) {
      let next = removeKeyframeAtTime(activeKeyframes, prop, clipLocalTime)
      if (
        effectiveTarget === 'video' &&
        resolvedVideoTransform.uniformScale &&
        (prop === 'scaleX' || prop === 'scaleY')
      ) {
        const other: KeyframeProperty = prop === 'scaleX' ? 'scaleY' : 'scaleX'
        next = removeKeyframeAtTime(next, other, clipLocalTime)
      }
      commitKeyframes(next)
    } else {
      let next = upsertKeyframe(
        activeKeyframes,
        prop,
        clipLocalTime,
        currentVal,
        defaultEasing,
        defaultBezier
      )
      if (
        effectiveTarget === 'video' &&
        resolvedVideoTransform.uniformScale &&
        (prop === 'scaleX' || prop === 'scaleY')
      ) {
        const other: KeyframeProperty = prop === 'scaleX' ? 'scaleY' : 'scaleX'
        next = upsertKeyframe(
          next,
          other,
          clipLocalTime,
          currentVal,
          defaultEasing,
          defaultBezier
        )
      }
      commitKeyframes(next)
    }
  }

  const addAllTransformKeyframesAtPlayhead = () => {
    onPushHistory()
    let next = [...activeKeyframes]
    const entries: [KeyframeProperty, number][] =
      effectiveTarget === 'text' && resolvedTextTransform
        ? [
            ['positionX', resolvedTextTransform.positionX],
            ['positionY', resolvedTextTransform.positionY],
            ['scaleX', resolvedTextTransform.scaleX],
            ['scaleY', resolvedTextTransform.scaleY],
            ['rotation', resolvedTextTransform.rotation],
            ['opacity', resolvedTextTransform.opacity],
          ]
        : [
            ['positionX', resolvedVideoTransform.positionX],
            ['positionY', resolvedVideoTransform.positionY],
            ['scaleX', resolvedVideoTransform.scaleX],
            ['scaleY', resolvedVideoTransform.scaleY],
            ['rotation', resolvedVideoTransform.rotation],
            ['opacity', resolvedVideoTransform.opacity],
          ]

    for (const [prop, val] of entries) {
      next = upsertKeyframe(
        next,
        prop,
        clipLocalTime,
        val,
        defaultEasing,
        defaultBezier
      )
    }
    commitKeyframes(next)
  }

  const handleApplyMotionPreset = (presetId: KeyframeMotionPresetId) => {
    if (!activeVideoClip && !selectedTextOverlay) return
    onPushHistory()
    const presetKfs = buildMotionPresetKeyframes(presetId, targetDuration)
    commitKeyframes(presetKfs)
    onSeekEdited(targetEditedStart)
  }

  const handleEasingChange = (
    easing: KeyframeEasingId,
    bezier?: CubicBezierControlPoints
  ) => {
    setDefaultEasing(easing)
    if (bezier) setDefaultBezier(bezier)

    if (activeGroupAtPlayhead) {
      const next = updateKeyframesAtTimeEasing(
        activeKeyframes,
        activeGroupAtPlayhead.time,
        easing,
        bezier
      )
      commitKeyframes(next)
    } else if (keyframeGroups.length > 0) {
      // Update the closest preceding keyframe's outgoing easing curve
      const prevGroup = [...keyframeGroups]
        .reverse()
        .find((g) => g.time <= clipLocalTime + 0.045)
      if (prevGroup) {
        const next = updateKeyframesAtTimeEasing(
          activeKeyframes,
          prevGroup.time,
          easing,
          bezier
        )
        commitKeyframes(next)
      }
    }
  }

  const activeCurveEasing: KeyframeEasingId =
    activeGroupAtPlayhead?.easing ??
    [...keyframeGroups]
      .reverse()
      .find((g) => g.time <= clipLocalTime + 0.045)?.easing ??
    defaultEasing

  const activeCurveBezier: CubicBezierControlPoints | undefined =
    activeGroupAtPlayhead?.bezier ??
    [...keyframeGroups]
      .reverse()
      .find((g) => g.time <= clipLocalTime + 0.045)?.bezier ??
    defaultBezier

  if (!activeVideoClip && !selectedTextOverlay) {
    return (
      <div className="border border-[#1E1E26] bg-black p-4 text-center space-y-2">
        <Film className="w-6 h-6 text-[#7F3AED] mx-auto" />
        <div className="font-mono-tech text-[11px] font-bold uppercase text-white">
          No Clip On Timeline
        </div>
        <p className="text-[11px] text-zinc-400 leading-relaxed">
          Import a video clip in the Media tab to edit Transform, Crop, and
          Keyframes.
        </p>
      </div>
    )
  }

  const keptW = Math.round((1 - currentCrop.left - currentCrop.right) * 100)
  const keptH = Math.round((1 - currentCrop.top - currentCrop.bottom) * 100)

  return (
    <div className="space-y-3">
      {/* Target Layer Selector & Canvas Gizmo Quick Bar */}
      <div className="border border-[#262632] bg-black p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {effectiveTarget === 'text' ? (
              <Type className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            ) : (
              <Film className="w-3.5 h-3.5 text-[#C6FF34] shrink-0" />
            )}
            <span className="font-mono-tech text-[10px] font-bold uppercase text-white truncate">
              {effectiveTarget === 'text' && selectedTextOverlay
                ? selectedTextOverlay.text || 'Text Overlay'
                : activeVideoClip?.name ?? 'Video Clip'}
            </span>
          </div>
          <span className="font-mono-tech text-[9px] text-zinc-400 shrink-0">
            @{formatTime(clipLocalTime)}
          </span>
        </div>

        {/* Toggle between Video Clip and Selected Text Overlay if both exist */}
        {activeVideoClip && selectedTextOverlay && (
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setTargetKind('video')}
              className={`py-1 px-2 border font-mono-tech text-[9px] font-bold uppercase cursor-pointer ${
                effectiveTarget === 'video'
                  ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                  : 'border-[#24242E] bg-[#09090D] text-zinc-400 hover:text-white'
              }`}
            >
              Video Clip
            </button>
            <button
              type="button"
              onClick={() => setTargetKind('text')}
              className={`py-1 px-2 border font-mono-tech text-[9px] font-bold uppercase cursor-pointer ${
                effectiveTarget === 'text'
                  ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                  : 'border-[#24242E] bg-[#09090D] text-zinc-400 hover:text-white'
              }`}
            >
              Text Layer
            </button>
          </div>
        )}

        {/* Interactive Canvas Mode Buttons */}
        {effectiveTarget === 'video' && (
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() =>
                onCanvasModeChange(
                  canvasMode === 'transform' ? 'select' : 'transform'
                )
              }
              className={`py-1.5 px-2 border font-mono-tech text-[10px] font-bold uppercase inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                canvasMode === 'transform'
                  ? 'border-[#C6FF34] bg-[#C6FF34] text-black'
                  : 'border-[#2A2A34] bg-[#0B0B10] text-zinc-200 hover:border-[#C6FF34]'
              }`}
            >
              <Move className="w-3 h-3" />
              {canvasMode === 'transform' ? 'Transform Active' : 'Transform Box'}
            </button>
            <button
              type="button"
              onClick={() =>
                onCanvasModeChange(canvasMode === 'crop' ? 'select' : 'crop')
              }
              className={`py-1.5 px-2 border font-mono-tech text-[10px] font-bold uppercase inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                canvasMode === 'crop'
                  ? 'border-[#7F3AED] bg-[#7F3AED] text-white'
                  : 'border-[#2A2A34] bg-[#0B0B10] text-zinc-200 hover:border-[#7F3AED]'
              }`}
            >
              <Crop className="w-3 h-3" />
              {canvasMode === 'crop' ? 'Cropping Canvas' : 'Crop Canvas'}
            </button>
          </div>
        )}
      </div>

      {/* TRANSFORM SECTION */}
      <div className="border border-[#222229] bg-black p-2.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
            Transform
          </span>
          {effectiveTarget === 'video' && activeVideoClip && (
            <button
              type="button"
              disabled={isTransformDefault(activeVideoClip.transform)}
              onClick={() => {
                onPushHistory()
                onUpdateVideoClip(activeVideoClip.id, {
                  transform: createDefaultTransform(),
                })
              }}
              className="font-mono-tech text-[9px] uppercase text-zinc-400 hover:text-white disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
              title="Reset transform to defaults"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          )}
        </div>

        {/* Scale Controls */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              <KeyframeDiamondButton
                label="Scale"
                atPlayhead={Boolean(
                  findKeyframeAtTime(activeKeyframes, 'scaleX', clipLocalTime)
                )}
                hasAny={hasKeyframesForProperty(activeKeyframes, 'scaleX')}
                onClick={() =>
                  togglePropertyKeyframe(
                    'scaleX',
                    effectiveTarget === 'text' && resolvedTextTransform
                      ? resolvedTextTransform.scaleX
                      : resolvedVideoTransform.scaleX
                  )
                }
              />
              <span className="font-mono-tech text-[10px] uppercase text-zinc-300">
                {effectiveTarget === 'video' && !resolvedVideoTransform.uniformScale
                  ? 'Scale X'
                  : 'Scale'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {effectiveTarget === 'video' && activeVideoClip && (
                <button
                  type="button"
                  onClick={() => {
                    const base = createDefaultTransform(activeVideoClip.transform)
                    const nextUniform = !base.uniformScale
                    onUpdateVideoClip(activeVideoClip.id, {
                      transform: {
                        ...base,
                        uniformScale: nextUniform,
                        scaleY: nextUniform ? base.scaleX : base.scaleY,
                      },
                    })
                  }}
                  title={
                    resolvedVideoTransform.uniformScale
                      ? 'Uniform scale locked (click to unlock X/Y)'
                      : 'Non-uniform scale (click to lock X/Y)'
                  }
                  className={`p-0.5 border cursor-pointer ${
                    resolvedVideoTransform.uniformScale
                      ? 'border-[#C6FF34]/60 text-[#C6FF34]'
                      : 'border-[#2A2A34] text-zinc-500 hover:text-white'
                  }`}
                >
                  {resolvedVideoTransform.uniformScale ? (
                    <Link2 className="w-3 h-3" />
                  ) : (
                    <Unlink2 className="w-3 h-3" />
                  )}
                </button>
              )}
              <span
                onDoubleClick={() =>
                  effectiveTarget === 'text'
                    ? updateTextTransformProp('scaleX', 100)
                    : updateVideoTransformProp('scaleX', 100)
                }
                title="Double-click to reset to 100%"
                className="font-mono-tech text-[10px] text-[#C6FF34] cursor-pointer"
              >
                {Math.round(
                  effectiveTarget === 'text' && resolvedTextTransform
                    ? resolvedTextTransform.scaleX
                    : resolvedVideoTransform.scaleX
                )}
                %
              </span>
            </div>
          </div>
          <input
            type="range"
            min={10}
            max={300}
            step={1}
            value={Math.round(
              effectiveTarget === 'text' && resolvedTextTransform
                ? resolvedTextTransform.scaleX
                : resolvedVideoTransform.scaleX
            )}
            onChange={(e) => {
              const v = Number(e.target.value)
              if (effectiveTarget === 'text') updateTextTransformProp('scaleX', v)
              else updateVideoTransformProp('scaleX', v)
            }}
            className="w-full"
          />
        </div>

        {/* Separate Scale Y when non-uniform */}
        {effectiveTarget === 'video' && !resolvedVideoTransform.uniformScale && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                <KeyframeDiamondButton
                  label="Scale Y"
                  atPlayhead={Boolean(
                    findKeyframeAtTime(activeKeyframes, 'scaleY', clipLocalTime)
                  )}
                  hasAny={hasKeyframesForProperty(activeKeyframes, 'scaleY')}
                  onClick={() =>
                    togglePropertyKeyframe('scaleY', resolvedVideoTransform.scaleY)
                  }
                />
                <span className="font-mono-tech text-[10px] uppercase text-zinc-300">
                  Scale Y
                </span>
              </div>
              <span
                onDoubleClick={() => updateVideoTransformProp('scaleY', 100)}
                className="font-mono-tech text-[10px] text-[#C6FF34] cursor-pointer"
              >
                {Math.round(resolvedVideoTransform.scaleY)}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={300}
              step={1}
              value={Math.round(resolvedVideoTransform.scaleY)}
              onChange={(e) =>
                updateVideoTransformProp('scaleY', Number(e.target.value))
              }
              className="w-full"
            />
          </div>
        )}

        {/* Position X & Y */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-0.5">
                <KeyframeDiamondButton
                  label="Position X"
                  atPlayhead={Boolean(
                    findKeyframeAtTime(activeKeyframes, 'positionX', clipLocalTime)
                  )}
                  hasAny={hasKeyframesForProperty(activeKeyframes, 'positionX')}
                  onClick={() =>
                    togglePropertyKeyframe(
                      'positionX',
                      effectiveTarget === 'text' && resolvedTextTransform
                        ? resolvedTextTransform.positionX
                        : resolvedVideoTransform.positionX
                    )
                  }
                />
                <span className="font-mono-tech text-[10px] uppercase text-zinc-300">
                  Pos X
                </span>
              </div>
              <span
                onDoubleClick={() =>
                  effectiveTarget === 'text'
                    ? updateTextTransformProp('positionX', 50)
                    : updateVideoTransformProp('positionX', 0)
                }
                title="Double-click to center"
                className="font-mono-tech text-[10px] text-[#C6FF34] cursor-pointer"
              >
                {Math.round(
                  effectiveTarget === 'text' && resolvedTextTransform
                    ? resolvedTextTransform.positionX
                    : resolvedVideoTransform.positionX
                )}
                %
              </span>
            </div>
            <input
              type="range"
              min={effectiveTarget === 'text' ? 5 : -100}
              max={effectiveTarget === 'text' ? 95 : 100}
              step={1}
              value={Math.round(
                effectiveTarget === 'text' && resolvedTextTransform
                  ? resolvedTextTransform.positionX
                  : resolvedVideoTransform.positionX
              )}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (effectiveTarget === 'text')
                  updateTextTransformProp('positionX', v)
                else updateVideoTransformProp('positionX', v)
              }}
              className="w-full"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-0.5">
                <KeyframeDiamondButton
                  label="Position Y"
                  atPlayhead={Boolean(
                    findKeyframeAtTime(activeKeyframes, 'positionY', clipLocalTime)
                  )}
                  hasAny={hasKeyframesForProperty(activeKeyframes, 'positionY')}
                  onClick={() =>
                    togglePropertyKeyframe(
                      'positionY',
                      effectiveTarget === 'text' && resolvedTextTransform
                        ? resolvedTextTransform.positionY
                        : resolvedVideoTransform.positionY
                    )
                  }
                />
                <span className="font-mono-tech text-[10px] uppercase text-zinc-300">
                  Pos Y
                </span>
              </div>
              <span
                onDoubleClick={() =>
                  effectiveTarget === 'text'
                    ? updateTextTransformProp('positionY', 50)
                    : updateVideoTransformProp('positionY', 0)
                }
                title="Double-click to center"
                className="font-mono-tech text-[10px] text-[#C6FF34] cursor-pointer"
              >
                {Math.round(
                  effectiveTarget === 'text' && resolvedTextTransform
                    ? resolvedTextTransform.positionY
                    : resolvedVideoTransform.positionY
                )}
                %
              </span>
            </div>
            <input
              type="range"
              min={effectiveTarget === 'text' ? 5 : -100}
              max={effectiveTarget === 'text' ? 95 : 100}
              step={1}
              value={Math.round(
                effectiveTarget === 'text' && resolvedTextTransform
                  ? resolvedTextTransform.positionY
                  : resolvedVideoTransform.positionY
              )}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (effectiveTarget === 'text')
                  updateTextTransformProp('positionY', v)
                else updateVideoTransformProp('positionY', v)
              }}
              className="w-full"
            />
          </div>
        </div>

        {/* Rotation */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <KeyframeDiamondButton
                label="Rotation"
                atPlayhead={Boolean(
                  findKeyframeAtTime(activeKeyframes, 'rotation', clipLocalTime)
                )}
                hasAny={hasKeyframesForProperty(activeKeyframes, 'rotation')}
                onClick={() =>
                  togglePropertyKeyframe(
                    'rotation',
                    effectiveTarget === 'text' && resolvedTextTransform
                      ? resolvedTextTransform.rotation
                      : resolvedVideoTransform.rotation
                  )
                }
              />
              <span className="font-mono-tech text-[10px] uppercase text-zinc-300">
                Rotation
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const cur =
                    effectiveTarget === 'text' && resolvedTextTransform
                      ? resolvedTextTransform.rotation
                      : resolvedVideoTransform.rotation
                  const next = Math.max(-360, cur - 90)
                  if (effectiveTarget === 'text')
                    updateTextTransformProp('rotation', next)
                  else updateVideoTransformProp('rotation', next)
                }}
                title="Rotate -90°"
                className="px-1 py-0.5 border border-[#24242E] hover:border-white text-zinc-400 hover:text-white font-mono-tech text-[9px] cursor-pointer"
              >
                -90°
              </button>
              <button
                type="button"
                onClick={() => {
                  const cur =
                    effectiveTarget === 'text' && resolvedTextTransform
                      ? resolvedTextTransform.rotation
                      : resolvedVideoTransform.rotation
                  const next = Math.min(360, cur + 90)
                  if (effectiveTarget === 'text')
                    updateTextTransformProp('rotation', next)
                  else updateVideoTransformProp('rotation', next)
                }}
                title="Rotate +90°"
                className="px-1 py-0.5 border border-[#24242E] hover:border-white text-zinc-400 hover:text-white font-mono-tech text-[9px] inline-flex items-center cursor-pointer"
              >
                <RotateCw className="w-2.5 h-2.5 mr-0.5" />
                90°
              </button>
              <span
                onDoubleClick={() =>
                  effectiveTarget === 'text'
                    ? updateTextTransformProp('rotation', 0)
                    : updateVideoTransformProp('rotation', 0)
                }
                title="Double-click to reset to 0°"
                className="font-mono-tech text-[10px] text-[#C6FF34] ml-1 cursor-pointer"
              >
                {Math.round(
                  effectiveTarget === 'text' && resolvedTextTransform
                    ? resolvedTextTransform.rotation
                    : resolvedVideoTransform.rotation
                )}
                °
              </span>
            </div>
          </div>
          <input
            type="range"
            min={-180}
            max={180}
            step={1}
            value={Math.max(
              -180,
              Math.min(
                180,
                Math.round(
                  effectiveTarget === 'text' && resolvedTextTransform
                    ? resolvedTextTransform.rotation
                    : resolvedVideoTransform.rotation
                )
              )
            )}
            onChange={(e) => {
              const v = Number(e.target.value)
              if (effectiveTarget === 'text')
                updateTextTransformProp('rotation', v)
              else updateVideoTransformProp('rotation', v)
            }}
            className="w-full"
          />
        </div>

        {/* Opacity */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1">
              <KeyframeDiamondButton
                label="Opacity"
                atPlayhead={Boolean(
                  findKeyframeAtTime(activeKeyframes, 'opacity', clipLocalTime)
                )}
                hasAny={hasKeyframesForProperty(activeKeyframes, 'opacity')}
                onClick={() =>
                  togglePropertyKeyframe(
                    'opacity',
                    effectiveTarget === 'text' && resolvedTextTransform
                      ? resolvedTextTransform.opacity
                      : resolvedVideoTransform.opacity
                  )
                }
              />
              <span className="font-mono-tech text-[10px] uppercase text-zinc-300">
                Opacity
              </span>
            </div>
            <span
              onDoubleClick={() =>
                effectiveTarget === 'text'
                  ? updateTextTransformProp('opacity', 100)
                  : updateVideoTransformProp('opacity', 100)
              }
              className="font-mono-tech text-[10px] text-[#C6FF34] cursor-pointer"
            >
              {Math.round(
                effectiveTarget === 'text' && resolvedTextTransform
                  ? resolvedTextTransform.opacity
                  : resolvedVideoTransform.opacity
              )}
              %
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Math.round(
              effectiveTarget === 'text' && resolvedTextTransform
                ? resolvedTextTransform.opacity
                : resolvedVideoTransform.opacity
            )}
            onChange={(e) => {
              const v = Number(e.target.value)
              if (effectiveTarget === 'text')
                updateTextTransformProp('opacity', v)
              else updateVideoTransformProp('opacity', v)
            }}
            className="w-full"
          />
        </div>

        {/* Flip & Fit Mode (Video Clip only) */}
        {effectiveTarget === 'video' && activeVideoClip && (
          <div className="pt-1.5 border-t border-[#18181F] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                Mirror
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const base = createDefaultTransform(activeVideoClip.transform)
                    onUpdateVideoClip(activeVideoClip.id, {
                      transform: { ...base, flipH: !base.flipH },
                    })
                  }}
                  className={`px-2 py-1 border font-mono-tech text-[9px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer ${
                    resolvedVideoTransform.flipH
                      ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                      : 'border-[#24242E] bg-[#0A0A0E] text-zinc-400 hover:text-white'
                  }`}
                >
                  <FlipHorizontal2 className="w-3 h-3" />
                  Flip H
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const base = createDefaultTransform(activeVideoClip.transform)
                    onUpdateVideoClip(activeVideoClip.id, {
                      transform: { ...base, flipV: !base.flipV },
                    })
                  }}
                  className={`px-2 py-1 border font-mono-tech text-[9px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer ${
                    resolvedVideoTransform.flipV
                      ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                      : 'border-[#24242E] bg-[#0A0A0E] text-zinc-400 hover:text-white'
                  }`}
                >
                  <FlipVertical2 className="w-3 h-3" />
                  Flip V
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="font-mono-tech text-[10px] uppercase text-zinc-400">
                Fit Mode
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(['cover', 'contain', 'fill'] as VideoFitMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      const base = createDefaultTransform(activeVideoClip.transform)
                      onUpdateVideoClip(activeVideoClip.id, {
                        transform: { ...base, fitMode: mode },
                      })
                    }}
                    className={`px-2 py-1 border font-mono-tech text-[9px] font-bold uppercase cursor-pointer ${
                      resolvedVideoTransform.fitMode === mode
                        ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                        : 'border-[#24242E] bg-[#0A0A0E] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* CROP SECTION (Video Clip only) */}
      {effectiveTarget === 'video' && activeVideoClip && (
        <div className="border border-[#222229] bg-black p-2.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Crop className="w-3.5 h-3.5 text-[#7F3AED]" />
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-white">
                Crop Frame
              </span>
              <span className="font-mono-tech text-[9px] text-zinc-500">
                {keptW}%×{keptH}%
              </span>
            </div>
            <button
              type="button"
              disabled={isCropDefault(currentCrop)}
              onClick={() => {
                onPushHistory()
                onUpdateVideoClip(activeVideoClip.id, {
                  crop: createDefaultCrop(),
                })
              }}
              className="font-mono-tech text-[9px] uppercase text-zinc-400 hover:text-white disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          {/* Crop Aspect Presets */}
          <div className="flex flex-wrap gap-1">
            {CROP_ASPECT_PRESETS.map((preset) => {
              const active = currentCrop.aspectLock === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    const sw = activeVideoAsset?.width || 1920
                    const sh = activeVideoAsset?.height || 1080
                    const nextCrop = applyCropAspectPreset(
                      currentCrop,
                      preset.id,
                      sw,
                      sh
                    )
                    onUpdateVideoClip(activeVideoClip.id, { crop: nextCrop })
                  }}
                  className={`px-2 py-0.5 border font-mono-tech text-[9px] font-bold uppercase cursor-pointer ${
                    active
                      ? 'border-[#7F3AED] bg-[#7F3AED]/25 text-white'
                      : 'border-[#24242E] bg-[#0A0A0E] text-zinc-400 hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>

          {/* 4 Edge Sliders */}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['left', 'Left'],
                ['right', 'Right'],
                ['top', 'Top'],
                ['bottom', 'Bottom'],
              ] as const
            ).map(([edge, label]) => (
              <div key={edge} className="space-y-1">
                <div className="flex justify-between font-mono-tech text-[9px]">
                  <span className="text-zinc-400 uppercase">{label}</span>
                  <span className="text-[#C6FF34]">
                    {Math.round(currentCrop[edge] * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={85}
                  step={1}
                  value={Math.round(currentCrop[edge] * 100)}
                  onChange={(e) => {
                    const frac = Number(e.target.value) / 100
                    onUpdateVideoClip(activeVideoClip.id, {
                      crop: normalizeCrop({
                        ...currentCrop,
                        [edge]: frac,
                        aspectLock: 'free',
                      }),
                    })
                  }}
                  className="w-full"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KEYFRAMES & BEZIER EASING SECTION */}
      <div className="border border-[#222229] bg-black p-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Diamond className="w-3.5 h-3.5 text-[#C6FF34] fill-[#C6FF34]" />
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-white">
              Keyframes
            </span>
            <span className="font-mono-tech text-[9px] text-zinc-400">
              ({keyframeGroups.length})
            </span>
          </div>

          {activeKeyframes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onPushHistory()
                commitKeyframes([])
              }}
              className="font-mono-tech text-[9px] uppercase text-rose-400 hover:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          )}
        </div>

        {/* Prev / Add All / Next Navigator */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={prevNext.prev === null}
            onClick={() => {
              if (prevNext.prev !== null) {
                onSeekEdited(targetEditedStart + prevNext.prev)
              }
            }}
            title="Jump to previous keyframe"
            className="p-1.5 border border-[#24242E] bg-[#0A0A0E] hover:border-white text-zinc-300 disabled:opacity-30 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={addAllTransformKeyframesAtPlayhead}
            className={`flex-1 py-1.5 px-2 border font-mono-tech text-[10px] font-bold uppercase inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              activeGroupAtPlayhead
                ? 'border-[#C6FF34] bg-[#C6FF34]/15 text-[#C6FF34]'
                : 'border-[#2A2A34] bg-[#0B0B10] text-white hover:border-[#C6FF34]'
            }`}
          >
            <Diamond className="w-3 h-3 fill-current" />
            {activeGroupAtPlayhead
              ? 'Update Keyframe'
              : `Add Keyframe @ ${formatTime(clipLocalTime)}`}
          </button>

          <button
            type="button"
            disabled={prevNext.next === null}
            onClick={() => {
              if (prevNext.next !== null) {
                onSeekEdited(targetEditedStart + prevNext.next)
              }
            }}
            title="Jump to next keyframe"
            className="p-1.5 border border-[#24242E] bg-[#0A0A0E] hover:border-white text-zinc-300 disabled:opacity-30 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* One-Click Motion Keyframe Presets */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1 font-mono-tech text-[9px] uppercase text-zinc-400">
            <Sparkles className="w-3 h-3 text-[#7F3AED]" />
            Quick Motion Curves
          </div>
          <div className="flex flex-wrap gap-1">
            {KEYFRAME_MOTION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyMotionPreset(preset.id)}
                title={preset.description}
                className="px-2 py-1 border border-[#24242E] bg-[#0A0A0E] hover:border-[#C6FF34] hover:text-[#C6FF34] font-mono-tech text-[9px] uppercase text-zinc-300 transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Cubic-Bezier Curve Editor */}
        <BezierCurveEditor
          easing={activeCurveEasing}
          bezier={activeCurveBezier}
          onChange={handleEasingChange}
          title={
            activeGroupAtPlayhead
              ? `Easing @ ${formatTime(activeGroupAtPlayhead.time)}`
              : 'Keyframe Easing Curve'
          }
        />

        {/* Keyframe List */}
        {keyframeGroups.length > 0 && (
          <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
            {keyframeGroups.map((group) => {
              const isAtHead = Math.abs(group.time - clipLocalTime) <= 0.045
              return (
                <div
                  key={group.time}
                  onClick={() => onSeekEdited(targetEditedStart + group.time)}
                  className={`px-2 py-1.5 border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isAtHead
                      ? 'border-[#C6FF34] bg-[#C6FF34]/12'
                      : 'border-[#1E1E26] bg-[#08080C] hover:border-[#7F3AED]'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    <Diamond
                      className={`w-2.5 h-2.5 shrink-0 fill-current ${
                        isAtHead ? 'text-[#C6FF34]' : 'text-[#A78BFA]'
                      }`}
                    />
                    <span className="font-mono-tech text-[10px] font-bold text-white shrink-0">
                      {formatTime(group.time)}
                    </span>
                    <span className="font-mono-tech text-[9px] text-zinc-400 truncate">
                      {group.properties
                        .map((p) => KEYFRAME_PROPERTY_LABELS[p])
                        .join(', ')}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <span className="font-mono-tech text-[8px] uppercase px-1 py-0.5 border border-[#2A2A34] text-zinc-300">
                      {group.easing}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onPushHistory()
                        const next = moveKeyframesAtTime(
                          activeKeyframes,
                          group.time,
                          Math.max(0, group.time - 0.1),
                          targetDuration
                        )
                        commitKeyframes(next)
                      }}
                      title="Nudge keyframe -0.1s"
                      className="text-zinc-500 hover:text-white px-0.5 font-mono-tech text-[9px] cursor-pointer"
                    >
                      −
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onPushHistory()
                        const next = moveKeyframesAtTime(
                          activeKeyframes,
                          group.time,
                          Math.min(targetDuration, group.time + 0.1),
                          targetDuration
                        )
                        commitKeyframes(next)
                      }}
                      title="Nudge keyframe +0.1s"
                      className="text-zinc-500 hover:text-white px-0.5 font-mono-tech text-[9px] cursor-pointer"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onPushHistory()
                        const next = activeKeyframes.filter(
                          (k) => Math.abs(k.time - group.time) > 0.045
                        )
                        commitKeyframes(next)
                      }}
                      title="Delete keyframes at this time"
                      className="p-0.5 text-zinc-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
