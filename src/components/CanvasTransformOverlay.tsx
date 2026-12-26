import { Check, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import {
  applyCropAspectPreset,
  computeVideoDrawGeometry,
  CROP_ASPECT_PRESETS,
  createDefaultCrop,
  createDefaultTransform,
  hasKeyframesForProperty,
  normalizeCrop,
  resolveClipTransformAtTime,
  upsertKeyframe,
} from '../engine/transformEngine'
import type {
  CanvasInteractionMode,
  ClipCrop,
  ClipTransform,
  FramingSettings,
  KeptSegment,
  VideoClip,
} from '../types/editor'

interface CanvasRect {
  left: number
  top: number
  width: number
  height: number
}

interface CanvasTransformOverlayProps {
  mode: CanvasInteractionMode
  canvasRect: CanvasRect
  canvasWidth: number
  canvasHeight: number
  sourceWidth: number
  sourceHeight: number
  activeClip: VideoClip
  activeSegment: KeptSegment | null
  clipLocalTime: number
  framing: FramingSettings
  onUpdateVideoClip: (clipId: string, patch: Partial<VideoClip>) => void
  onExitMode: () => void
}

type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move'

export function CanvasTransformOverlay({
  mode,
  canvasRect,
  canvasWidth,
  canvasHeight,
  sourceWidth,
  sourceHeight,
  activeClip,
  activeSegment,
  clipLocalTime,
  framing,
  onUpdateVideoClip,
  onExitMode,
}: CanvasTransformOverlayProps) {
  const [snapGuide, setSnapGuide] = useState<{
    x: boolean
    y: boolean
    label: string
  }>({ x: false, y: false, label: '' })

  if (
    mode === 'select' ||
    canvasRect.width <= 4 ||
    canvasRect.height <= 4
  ) {
    return null
  }

  const vw = Math.max(2, sourceWidth || 1280)
  const vh = Math.max(2, sourceHeight || 720)
  const cw = Math.max(2, canvasWidth || 1280)
  const ch = Math.max(2, canvasHeight || 720)

  // -------------------------------------------------------------------------
  // MODE 1: INTERACTIVE CROP BOX OVERLAY
  // -------------------------------------------------------------------------
  if (mode === 'crop') {
    const crop = normalizeCrop(activeClip.crop)
    const srcRatio = vw / vh
    const canvasRatio = cw / ch

    let frameW = 1
    let frameH = 1
    let frameLeft = 0
    let frameTop = 0
    if (srcRatio > canvasRatio) {
      frameH = canvasRatio / srcRatio
      frameTop = (1 - frameH) / 2
    } else {
      frameW = srcRatio / canvasRatio
      frameLeft = (1 - frameW) / 2
    }

    const boxLeftPct = (frameLeft + crop.left * frameW) * 100
    const boxTopPct = (frameTop + crop.top * frameH) * 100
    const boxWPct = (1 - crop.left - crop.right) * frameW * 100
    const boxHPct = (1 - crop.top - crop.bottom) * frameH * 100

    const startCropDrag = (e: React.PointerEvent, handle: CropHandle) => {
      e.stopPropagation()
      e.preventDefault()

      const startX = e.clientX
      const startY = e.clientY
      const origCrop: ClipCrop = { ...crop }
      const framePxW = Math.max(10, canvasRect.width * frameW)
      const framePxH = Math.max(10, canvasRect.height * frameH)
      const lockMeta = CROP_ASPECT_PRESETS.find((p) => p.id === origCrop.aspectLock)
      const lockedRatio = lockMeta?.ratio ?? null

      const onMove = (ev: PointerEvent) => {
        const dx = (ev.clientX - startX) / framePxW
        const dy = (ev.clientY - startY) / framePxH
        const minSpan = 0.08

        let left = origCrop.left
        let right = origCrop.right
        let top = origCrop.top
        let bottom = origCrop.bottom

        if (handle === 'move') {
          const spanW = 1 - origCrop.left - origCrop.right
          const spanH = 1 - origCrop.top - origCrop.bottom
          left = Math.max(0, Math.min(1 - spanW, origCrop.left + dx))
          right = Math.max(0, 1 - spanW - left)
          top = Math.max(0, Math.min(1 - spanH, origCrop.top + dy))
          bottom = Math.max(0, 1 - spanH - top)
        } else {
          if (handle.includes('w')) {
            left = Math.max(0, Math.min(1 - origCrop.right - minSpan, origCrop.left + dx))
          }
          if (handle.includes('e')) {
            right = Math.max(0, Math.min(1 - origCrop.left - minSpan, origCrop.right - dx))
          }
          if (handle.includes('n')) {
            top = Math.max(0, Math.min(1 - origCrop.bottom - minSpan, origCrop.top + dy))
          }
          if (handle.includes('s')) {
            bottom = Math.max(0, Math.min(1 - origCrop.top - minSpan, origCrop.bottom - dy))
          }

          // Enforce locked aspect ratio on corner drags
          if (lockedRatio && handle.length === 2) {
            const keptW = Math.max(minSpan, 1 - left - right)
            const desiredKeptH = (keptW * vw) / (lockedRatio * vh)
            const clampedH = Math.max(minSpan, Math.min(1, desiredKeptH))
            if (handle.includes('n')) {
              top = Math.max(0, 1 - bottom - clampedH)
            } else {
              bottom = Math.max(0, 1 - top - clampedH)
            }
          }
        }

        const nextCrop = normalizeCrop({
          left,
          top,
          right,
          bottom,
          aspectLock: handle.length === 1 ? 'free' : origCrop.aspectLock,
        })
        onUpdateVideoClip(activeClip.id, { crop: nextCrop })
      }

      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    }

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          left: `${canvasRect.left}px`,
          top: `${canvasRect.top}px`,
          width: `${canvasRect.width}px`,
          height: `${canvasRect.height}px`,
        }}
        className="absolute z-20 select-none overflow-hidden"
      >
        {/* Darkened outer scrims */}
        <div
          className="absolute inset-x-0 top-0 bg-black/68 pointer-events-none"
          style={{ height: `${boxTopPct}%` }}
        />
        <div
          className="absolute inset-x-0 bottom-0 bg-black/68 pointer-events-none"
          style={{ height: `${Math.max(0, 100 - boxTopPct - boxHPct)}%` }}
        />
        <div
          className="absolute left-0 bg-black/68 pointer-events-none"
          style={{
            top: `${boxTopPct}%`,
            height: `${boxHPct}%`,
            width: `${boxLeftPct}%`,
          }}
        />
        <div
          className="absolute right-0 bg-black/68 pointer-events-none"
          style={{
            top: `${boxTopPct}%`,
            height: `${boxHPct}%`,
            width: `${Math.max(0, 100 - boxLeftPct - boxWPct)}%`,
          }}
        />

        {/* Draggable Crop Box */}
        <div
          onPointerDown={(e) => startCropDrag(e, 'move')}
          style={{
            left: `${boxLeftPct}%`,
            top: `${boxTopPct}%`,
            width: `${boxWPct}%`,
            height: `${boxHPct}%`,
          }}
          className="absolute border-2 border-[#C6FF34] cursor-move"
        >
          {/* Rule of Thirds Grid */}
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/30" />
            <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/30" />
            <div className="absolute top-1/3 left-0 right-0 h-px bg-white/30" />
            <div className="absolute top-2/3 left-0 right-0 h-px bg-white/30" />
          </div>

          {/* 4 Corner Handles */}
          <div
            onPointerDown={(e) => startCropDrag(e, 'nw')}
            className="absolute -left-2 -top-2 w-4 h-4 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nwse-resize shadow"
          />
          <div
            onPointerDown={(e) => startCropDrag(e, 'ne')}
            className="absolute -right-2 -top-2 w-4 h-4 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nesw-resize shadow"
          />
          <div
            onPointerDown={(e) => startCropDrag(e, 'sw')}
            className="absolute -left-2 -bottom-2 w-4 h-4 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nesw-resize shadow"
          />
          <div
            onPointerDown={(e) => startCropDrag(e, 'se')}
            className="absolute -right-2 -bottom-2 w-4 h-4 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nwse-resize shadow"
          />

          {/* 4 Edge Midpoint Handles */}
          <div
            onPointerDown={(e) => startCropDrag(e, 'n')}
            className="absolute left-1/2 -translate-x-1/2 -top-1.5 w-8 h-2.5 rounded-full bg-white border border-black cursor-ns-resize shadow"
          />
          <div
            onPointerDown={(e) => startCropDrag(e, 's')}
            className="absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-8 h-2.5 rounded-full bg-white border border-black cursor-ns-resize shadow"
          />
          <div
            onPointerDown={(e) => startCropDrag(e, 'w')}
            className="absolute top-1/2 -translate-y-1/2 -left-1.5 w-2.5 h-8 rounded-full bg-white border border-black cursor-ew-resize shadow"
          />
          <div
            onPointerDown={(e) => startCropDrag(e, 'e')}
            className="absolute top-1/2 -translate-y-1/2 -right-1.5 w-2.5 h-8 rounded-full bg-white border border-black cursor-ew-resize shadow"
          />
        </div>

        {/* Always-Visible Top-Right Crop Done + Reset Controls (never clipped on narrow 9:16 portrait videos) */}
        <div className="absolute top-2 right-2 flex items-center gap-1 z-30">
          <button
            type="button"
            onClick={() =>
              onUpdateVideoClip(activeClip.id, { crop: createDefaultCrop() })
            }
            className="px-2 py-1 rounded-md bg-black/90 border border-[#2F2F3D] hover:border-white text-zinc-200 font-mono-tech text-[9px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer shadow-lg transition-colors"
            title="Reset Crop"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={onExitMode}
            className="px-2.5 py-1 rounded-md bg-[#C6FF34] hover:bg-white text-black font-mono-tech text-[9px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer shadow-lg transition-colors"
            title="Finish cropping (Esc)"
          >
            <Check className="w-3 h-3 stroke-[2.5]" />
            Done
          </button>
        </div>

        {/* Floating Quick Crop Aspect Preset Bar (wraps cleanly on portrait videos) */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-1 px-2 py-1 rounded-lg bg-black/92 border border-[#C6FF34]/80 shadow-2xl max-w-[94%]">
          {CROP_ASPECT_PRESETS.slice(0, 5).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                onUpdateVideoClip(activeClip.id, {
                  crop: applyCropAspectPreset(crop, p.id, vw, vh),
                })
              }
              className={`px-1.5 py-0.5 rounded font-mono-tech text-[9px] font-bold uppercase cursor-pointer transition-colors ${
                crop.aspectLock === p.id
                  ? 'bg-[#7F3AED] text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
    )
  }

  // -------------------------------------------------------------------------
  // MODE 2: INTERACTIVE TRANSFORM BOUNDING BOX (MOVE / SCALE / ROTATE)
  // -------------------------------------------------------------------------
  const resolved = resolveClipTransformAtTime(activeClip, clipLocalTime)
  const geom = computeVideoDrawGeometry(
    vw,
    vh,
    cw,
    ch,
    framing,
    activeSegment,
    resolved,
    activeClip.crop
  )

  const scaleToDisplayX = canvasRect.width / cw
  const scaleToDisplayY = canvasRect.height / ch
  const boxCenterX = geom.centerX * scaleToDisplayX
  const boxCenterY = geom.centerY * scaleToDisplayY
  const boxW = Math.max(24, geom.dw * geom.scaleX * scaleToDisplayX)
  const boxH = Math.max(24, geom.dh * geom.scaleY * scaleToDisplayY)

  const commitTransformValues = (patch: Partial<ClipTransform>) => {
    const base = createDefaultTransform(activeClip.transform)
    const nextTransform: ClipTransform = { ...base, ...patch }
    let nextKfs = activeClip.keyframes

    const keys = [
      'positionX',
      'positionY',
      'scaleX',
      'scaleY',
      'rotation',
      'opacity',
    ] as const
    for (const k of keys) {
      const val = patch[k]
      if (val !== undefined && hasKeyframesForProperty(nextKfs, k)) {
        nextKfs = upsertKeyframe(nextKfs, k, clipLocalTime, val)
      }
    }

    onUpdateVideoClip(activeClip.id, {
      transform: nextTransform,
      keyframes: nextKfs,
    })
  }

  const startMoveDrag = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const origX = resolved.positionX
    const origY = resolved.positionY

    const onMove = (ev: PointerEvent) => {
      let nextX = origX + ((ev.clientX - startX) / canvasRect.width) * 100
      let nextY = origY + ((ev.clientY - startY) / canvasRect.height) * 100
      nextX = Math.max(-100, Math.min(100, nextX))
      nextY = Math.max(-100, Math.min(100, nextY))

      const snapX = Math.abs(nextX) < 1.8
      const snapY = Math.abs(nextY) < 1.8
      if (snapX) nextX = 0
      if (snapY) nextY = 0

      setSnapGuide({
        x: snapX,
        y: snapY,
        label: `Pos ${Math.round(nextX)}%, ${Math.round(nextY)}%`,
      })
      commitTransformValues({
        positionX: Math.round(nextX * 10) / 10,
        positionY: Math.round(nextY * 10) / 10,
      })
    }

    const onUp = () => {
      setSnapGuide({ x: false, y: false, label: '' })
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startScaleDrag = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const parentRect = (
      e.currentTarget.closest('[data-transform-stage]') as HTMLElement | null
    )?.getBoundingClientRect()
    if (!parentRect) return

    const absCenterX = parentRect.left + boxCenterX
    const absCenterY = parentRect.top + boxCenterY
    const startDist = Math.max(
      12,
      Math.hypot(e.clientX - absCenterX, e.clientY - absCenterY)
    )
    const origScaleX = resolved.scaleX
    const origScaleY = resolved.scaleY

    const onMove = (ev: PointerEvent) => {
      const curDist = Math.max(
        6,
        Math.hypot(ev.clientX - absCenterX, ev.clientY - absCenterY)
      )
      const ratio = curDist / startDist
      const nextScaleX = Math.max(10, Math.min(350, Math.round(origScaleX * ratio)))
      const nextScaleY = Math.max(10, Math.min(350, Math.round(origScaleY * ratio)))
      setSnapGuide({
        x: false,
        y: false,
        label: `Scale ${nextScaleX}%`,
      })
      commitTransformValues({
        scaleX: nextScaleX,
        scaleY: resolved.uniformScale ? nextScaleX : nextScaleY,
      })
    }

    const onUp = () => {
      setSnapGuide({ x: false, y: false, label: '' })
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startRotateDrag = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const parentRect = (
      e.currentTarget.closest('[data-transform-stage]') as HTMLElement | null
    )?.getBoundingClientRect()
    if (!parentRect) return

    const absCenterX = parentRect.left + boxCenterX
    const absCenterY = parentRect.top + boxCenterY

    const onMove = (ev: PointerEvent) => {
      const angleRad = Math.atan2(
        ev.clientY - absCenterY,
        ev.clientX - absCenterX
      )
      // Top handle is at -90 deg
      let deg = (angleRad * 180) / Math.PI + 90
      if (deg > 180) deg -= 360
      if (deg < -180) deg += 360

      // Magnetic snap to 0, ±90, ±180
      for (const target of [0, 90, -90, 180, -180]) {
        if (Math.abs(deg - target) < 4) {
          deg = target
          break
        }
      }
      const rounded = Math.round(deg)
      setSnapGuide({
        x: rounded === 0,
        y: false,
        label: `Rotate ${rounded}°`,
      })
      commitTransformValues({ rotation: rounded })
    }

    const onUp = () => {
      setSnapGuide({ x: false, y: false, label: '' })
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div
      data-transform-stage
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${canvasRect.left}px`,
        top: `${canvasRect.top}px`,
        width: `${canvasRect.width}px`,
        height: `${canvasRect.height}px`,
      }}
      className="absolute z-20 select-none overflow-hidden"
    >
      {/* Center Snap Crosshairs */}
      {snapGuide.x && (
        <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-[#C6FF34]/85" />
      )}
      {snapGuide.y && (
        <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-px bg-[#C6FF34]/85" />
      )}

      {/* Transformed Bounding Box */}
      <div
        onPointerDown={startMoveDrag}
        style={{
          left: `${boxCenterX}px`,
          top: `${boxCenterY}px`,
          width: `${boxW}px`,
          height: `${boxH}px`,
          transform: `translate(-50%, -50%) rotate(${geom.rotationDeg}deg)`,
        }}
        className="absolute border-2 border-[#C6FF34] bg-[#C6FF34]/5 cursor-move"
      >
        {/* Center Anchor Cross */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 border border-[#C6FF34] rounded-full bg-black/60" />

        {/* Rotation Handle Stem + Knob */}
        <div className="absolute left-1/2 -translate-x-1/2 -top-7 flex flex-col items-center">
          <div
            onPointerDown={startRotateDrag}
            title="Drag to rotate (snaps to 0° / 90°)"
            className="w-3.5 h-3.5 rounded-full bg-[#7F3AED] border-2 border-white cursor-grab active:cursor-grabbing shadow-md"
          />
          <div className="w-0.5 h-3.5 bg-[#C6FF34] pointer-events-none" />
        </div>

        {/* 4 Corner Scale Handles */}
        <div
          onPointerDown={startScaleDrag}
          title="Drag corner to scale"
          className="absolute -left-2 -top-2 w-3.5 h-3.5 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nwse-resize shadow"
        />
        <div
          onPointerDown={startScaleDrag}
          title="Drag corner to scale"
          className="absolute -right-2 -top-2 w-3.5 h-3.5 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nesw-resize shadow"
        />
        <div
          onPointerDown={startScaleDrag}
          title="Drag corner to scale"
          className="absolute -left-2 -bottom-2 w-3.5 h-3.5 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nesw-resize shadow"
        />
        <div
          onPointerDown={startScaleDrag}
          title="Drag corner to scale"
          className="absolute -right-2 -bottom-2 w-3.5 h-3.5 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nwse-resize shadow"
        />
      </div>

      {/* Live HUD Readout */}
      <div className="absolute top-2 left-2 max-w-[52%] truncate px-2 py-1 rounded-md bg-black/85 border border-[#C6FF34]/80 font-mono-tech text-[9px] uppercase text-[#C6FF34] pointer-events-none">
        {snapGuide.label ||
          `${Math.round(resolved.scaleX)}% • ${Math.round(resolved.rotation)}°`}
      </div>

      <div className="absolute top-2 right-2 flex items-center gap-1 z-30">
        <button
          type="button"
          onClick={() =>
            onUpdateVideoClip(activeClip.id, {
              transform: createDefaultTransform(),
            })
          }
          title="Reset Transform"
          className="p-1 rounded-md bg-black/90 border border-[#2F2F3D] hover:border-white text-zinc-200 cursor-pointer shadow-lg transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
        <button
          type="button"
          onClick={onExitMode}
          className="px-2.5 py-1 rounded-md bg-[#C6FF34] hover:bg-white text-black font-mono-tech text-[9px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer shadow-lg transition-colors"
        >
          <Check className="w-3 h-3 stroke-[2.5]" />
          Done
        </button>
      </div>
    </div>
  )
}
