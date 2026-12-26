import { Check, FlipHorizontal2 } from 'lucide-react'
import { createDefaultMask } from '../engine/maskEngine'
import type { ClipMask, VideoClip } from '../types/editor'

interface CanvasMaskOverlayProps {
  canvasRect: { left: number; top: number; width: number; height: number }
  activeClip: VideoClip
  onUpdateVideoClip: (clipId: string, patch: Partial<VideoClip>) => void
  onExitMode: () => void
}

export function CanvasMaskOverlay({
  canvasRect,
  activeClip,
  onUpdateVideoClip,
  onExitMode,
}: CanvasMaskOverlayProps) {
  const mask = activeClip.mask ?? createDefaultMask({ shape: 'circle' })
  if (
    mask.shape === 'none' ||
    canvasRect.width <= 4 ||
    canvasRect.height <= 4
  ) {
    return null
  }

  const updateMask = (patch: Partial<ClipMask>) => {
    onUpdateVideoClip(activeClip.id, {
      mask: { ...mask, ...patch },
    })
  }

  const cxPx = (mask.centerX / 100) * canvasRect.width
  const cyPx = (mask.centerY / 100) * canvasRect.height
  const wPx = Math.max(24, (mask.width / 100) * canvasRect.width)
  const hPx = Math.max(24, (mask.height / 100) * canvasRect.height)

  const startCenterDrag = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const origX = mask.centerX
    const origY = mask.centerY

    const onMove = (ev: PointerEvent) => {
      let nx = origX + ((ev.clientX - startX) / canvasRect.width) * 100
      let ny = origY + ((ev.clientY - startY) / canvasRect.height) * 100
      nx = Math.max(0, Math.min(100, nx))
      ny = Math.max(0, Math.min(100, ny))
      if (Math.abs(nx - 50) < 1.8) nx = 50
      if (Math.abs(ny - 50) < 1.8) ny = 50
      updateMask({
        centerX: Math.round(nx * 10) / 10,
        centerY: Math.round(ny * 10) / 10,
      })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startSizeDrag = (e: React.PointerEvent, axis: 'x' | 'y' | 'both') => {
    e.stopPropagation()
    e.preventDefault()
    const stageRect = (
      e.currentTarget.closest('[data-mask-stage]') as HTMLElement | null
    )?.getBoundingClientRect()
    if (!stageRect) return

    const absCx = stageRect.left + cxPx
    const absCy = stageRect.top + cyPx
    const rad = (-mask.rotation * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - absCx
      const dy = ev.clientY - absCy
      const localX = Math.abs(dx * cos - dy * sin)
      const localY = Math.abs(dx * sin + dy * cos)

      const patch: Partial<ClipMask> = {}
      if (axis === 'x' || axis === 'both') {
        patch.width = Math.max(
          5,
          Math.min(150, Math.round(((localX * 2) / canvasRect.width) * 100))
        )
      }
      if (axis === 'y' || axis === 'both') {
        patch.height = Math.max(
          5,
          Math.min(150, Math.round(((localY * 2) / canvasRect.height) * 100))
        )
      }
      updateMask(patch)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startRotateDrag = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const stageRect = (
      e.currentTarget.closest('[data-mask-stage]') as HTMLElement | null
    )?.getBoundingClientRect()
    if (!stageRect) return

    const absCx = stageRect.left + cxPx
    const absCy = stageRect.top + cyPx

    const onMove = (ev: PointerEvent) => {
      let deg =
        (Math.atan2(ev.clientY - absCy, ev.clientX - absCx) * 180) / Math.PI +
        90
      if (deg > 180) deg -= 360
      if (deg < -180) deg += 360
      for (const snap of [0, 45, -45, 90, -90, 180, -180]) {
        if (Math.abs(deg - snap) < 4) {
          deg = snap
          break
        }
      }
      updateMask({ rotation: Math.round(deg) })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const isLinear = mask.shape === 'linear'
  const isMirror = mask.shape === 'mirror'

  return (
    <div
      data-mask-stage
      onClick={(e) => e.stopPropagation()}
      style={{
        left: `${canvasRect.left}px`,
        top: `${canvasRect.top}px`,
        width: `${canvasRect.width}px`,
        height: `${canvasRect.height}px`,
      }}
      className="absolute z-20 select-none overflow-hidden"
    >
      {/* Rotated & Centered Mask Gizmo */}
      <div
        onPointerDown={startCenterDrag}
        style={{
          left: `${cxPx}px`,
          top: `${cyPx}px`,
          width: isLinear || isMirror ? `${canvasRect.width * 1.4}px` : `${wPx}px`,
          height: isLinear ? '2px' : `${hPx}px`,
          transform: `translate(-50%, -50%) rotate(${mask.rotation}deg)`,
          borderRadius:
            mask.shape === 'circle'
              ? '9999px'
              : mask.shape === 'rectangle'
                ? `${Math.min(wPx, hPx) * (mask.cornerRadius / 100)}px`
                : '0px',
        }}
        className={`absolute cursor-move ${
          isLinear
            ? 'bg-[#C6FF34]'
            : isMirror
              ? 'border-y-2 border-[#C6FF34] bg-[#C6FF34]/5'
              : 'border-2 border-dashed border-[#C6FF34] bg-[#C6FF34]/5'
        }`}
      >
        {/* Center Anchor Handle */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-[#C6FF34] border-2 border-black shadow" />

        {/* Rotation Stem & Knob */}
        <div className="absolute left-1/2 -translate-x-1/2 -top-8 flex flex-col items-center">
          <div
            onPointerDown={startRotateDrag}
            title="Drag to rotate mask"
            className="w-3.5 h-3.5 rounded-full bg-[#7F3AED] border-2 border-white cursor-grab active:cursor-grabbing shadow-md"
          />
          <div className="w-0.5 h-4 bg-[#C6FF34] pointer-events-none" />
        </div>

        {/* Size Handles */}
        {!isLinear && (
          <>
            <div
              onPointerDown={(e) => startSizeDrag(e, 'y')}
              title="Drag to adjust mask height"
              className="absolute left-1/2 -translate-x-1/2 -bottom-2 w-6 h-2.5 rounded-full bg-white border border-black cursor-ns-resize shadow"
            />
            {!isMirror && (
              <>
                <div
                  onPointerDown={(e) => startSizeDrag(e, 'x')}
                  title="Drag to adjust mask width"
                  className="absolute top-1/2 -translate-y-1/2 -right-2 w-2.5 h-6 rounded-full bg-white border border-black cursor-ew-resize shadow"
                />
                <div
                  onPointerDown={(e) => startSizeDrag(e, 'both')}
                  title="Drag corner to resize mask"
                  className="absolute -right-2 -bottom-2 w-3.5 h-3.5 rounded-sm bg-[#C6FF34] border-2 border-black cursor-nwse-resize shadow"
                />
              </>
            )}
          </>
        )}
      </div>

      {/* Top HUD */}
      <div className="absolute top-2 left-2 max-w-[46%] truncate px-2 py-1 rounded-md bg-black/85 border border-[#C6FF34]/80 font-mono-tech text-[9px] uppercase text-[#C6FF34] pointer-events-none">
        {mask.shape} • {mask.rotation}° • {mask.feather}%
      </div>

      {/* Top-Right Quick Actions */}
      <div className="absolute top-2 right-2 flex items-center gap-1 z-30">
        <button
          type="button"
          onClick={() => updateMask({ invert: !mask.invert })}
          className={`px-2 py-1 rounded-md border font-mono-tech text-[9px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer transition-colors ${
            mask.invert
              ? 'border-[#7F3AED] bg-[#7F3AED] text-white'
              : 'border-[#2A2A34] bg-black/90 text-zinc-200 hover:border-white'
          }`}
        >
          <FlipHorizontal2 className="w-3 h-3" />
          Invert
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
