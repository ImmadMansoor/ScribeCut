import type { ClipMask, ClipMaskShape } from '../types/editor'

export const DEFAULT_CLIP_MASK: ClipMask = {
  shape: 'none',
  centerX: 50,
  centerY: 50,
  width: 64,
  height: 64,
  rotation: 0,
  feather: 6,
  cornerRadius: 8,
  invert: false,
}

export function createDefaultMask(overrides?: Partial<ClipMask>): ClipMask {
  return { ...DEFAULT_CLIP_MASK, ...overrides }
}

export function isMaskActive(mask?: ClipMask | null): boolean {
  return Boolean(mask && mask.shape !== 'none')
}

export interface MaskShapePresetMeta {
  id: ClipMaskShape
  label: string
  description: string
}

export const MASK_SHAPE_PRESETS: MaskShapePresetMeta[] = [
  { id: 'none', label: 'None', description: 'No mask' },
  { id: 'linear', label: 'Split', description: 'Half-plane linear split' },
  { id: 'mirror', label: 'Mirror', description: 'Horizontal strip band' },
  { id: 'circle', label: 'Circle', description: 'Oval / circular spotlight' },
  { id: 'rectangle', label: 'Rect', description: 'Rounded rectangle frame' },
  { id: 'heart', label: 'Heart', description: 'Stylized heart cutout' },
  { id: 'star', label: 'Star', description: '5-point star mask' },
]

/**
 * Traces the mask shape path in local centered coordinates (origin at mask center,
 * already rotated by mask.rotation). `rx` and `ry` are half-width / half-height in px.
 */
export function traceMaskShapePath(
  ctx: CanvasRenderingContext2D,
  mask: ClipMask,
  cw: number,
  ch: number
): void {
  const rx = Math.max(4, ((mask.width / 100) * cw) / 2)
  const ry = Math.max(4, ((mask.height / 100) * ch) / 2)
  const diag = Math.hypot(cw, ch) * 1.5

  ctx.beginPath()

  switch (mask.shape) {
    case 'linear': {
      // Keeps top/left half-plane relative to rotated center line
      ctx.rect(-diag, -diag, diag * 2, diag)
      break
    }
    case 'mirror': {
      // Horizontal strip of height 2 * ry extending across the full canvas
      ctx.rect(-diag, -ry, diag * 2, ry * 2)
      break
    }
    case 'circle': {
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
      break
    }
    case 'rectangle': {
      const maxR = Math.min(rx, ry)
      const r = Math.min(maxR, (mask.cornerRadius / 50) * maxR)
      const x = -rx
      const y = -ry
      const w = rx * 2
      const h = ry * 2
      ctx.moveTo(x + r, y)
      ctx.arcTo(x + w, y, x + w, y + h, r)
      ctx.arcTo(x + w, y + h, x, y + h, r)
      ctx.arcTo(x, y + h, x, y, r)
      ctx.arcTo(x, y, x + w, y, r)
      ctx.closePath()
      break
    }
    case 'heart': {
      // Smooth parametric heart fitted cleanly inside [-rx, rx] x [-ry, ry]
      const steps = 72
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.PI * 2
        const hx = 16 * Math.pow(Math.sin(t), 3)
        const hy = -(
          13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t)
        )
        // Normalize raw bounds (approx x in [-16, 16], y in [-14, 17])
        const px = (hx / 16) * rx
        const py = ((hy - 1.5) / 15.5) * ry
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      break
    }
    case 'star': {
      const spikes = 5
      const innerRatio = 0.44
      for (let i = 0; i < spikes * 2; i++) {
        const angle = (i * Math.PI) / spikes - Math.PI / 2
        const radX = i % 2 === 0 ? rx : rx * innerRatio
        const radY = i % 2 === 0 ? ry : ry * innerRatio
        const px = Math.cos(angle) * radX
        const py = Math.sin(angle) * radY
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      break
    }
    case 'none':
    default:
      ctx.rect(-diag, -diag, diag * 2, diag * 2)
      break
  }
}

let cachedMaskAlphaCanvas: HTMLCanvasElement | null = null
let cachedMaskCompositeCanvas: HTMLCanvasElement | null = null

/**
 * Applies a feathered (and optionally inverted) shape mask onto `sourceCanvas`
 * and returns the masked canvas.
 */
export function applyMaskToCanvas(
  sourceCanvas: HTMLCanvasElement,
  mask: ClipMask
): HTMLCanvasElement {
  if (!isMaskActive(mask) || typeof document === 'undefined') {
    return sourceCanvas
  }

  const cw = sourceCanvas.width
  const ch = sourceCanvas.height
  if (cw <= 0 || ch <= 0) return sourceCanvas

  if (!cachedMaskAlphaCanvas) {
    cachedMaskAlphaCanvas = document.createElement('canvas')
  }
  if (cachedMaskAlphaCanvas.width !== cw || cachedMaskAlphaCanvas.height !== ch) {
    cachedMaskAlphaCanvas.width = cw
    cachedMaskAlphaCanvas.height = ch
  }

  if (!cachedMaskCompositeCanvas) {
    cachedMaskCompositeCanvas = document.createElement('canvas')
  }
  if (
    cachedMaskCompositeCanvas.width !== cw ||
    cachedMaskCompositeCanvas.height !== ch
  ) {
    cachedMaskCompositeCanvas.width = cw
    cachedMaskCompositeCanvas.height = ch
  }

  const maskCtx = cachedMaskAlphaCanvas.getContext('2d')
  const compCtx = cachedMaskCompositeCanvas.getContext('2d')
  if (!maskCtx || !compCtx) return sourceCanvas

  // 1. Render soft alpha matte on cachedMaskAlphaCanvas
  maskCtx.save()
  maskCtx.clearRect(0, 0, cw, ch)
  const featherPx = Math.max(0, (mask.feather / 100) * Math.min(cw, ch) * 0.14)
  if (featherPx > 0.4) {
    maskCtx.filter = `blur(${featherPx.toFixed(1)}px)`
  }
  maskCtx.translate((mask.centerX / 100) * cw, (mask.centerY / 100) * ch)
  if (Math.abs(mask.rotation) > 0.01) {
    maskCtx.rotate((mask.rotation * Math.PI) / 180)
  }
  maskCtx.fillStyle = '#FFFFFF'
  traceMaskShapePath(maskCtx, mask, cw, ch)
  maskCtx.fill()
  maskCtx.restore()

  // 2. Composite source video with mask alpha matte
  compCtx.save()
  compCtx.clearRect(0, 0, cw, ch)
  compCtx.globalCompositeOperation = 'source-over'
  compCtx.drawImage(sourceCanvas, 0, 0)
  compCtx.globalCompositeOperation = mask.invert
    ? 'destination-out'
    : 'destination-in'
  compCtx.drawImage(cachedMaskAlphaCanvas, 0, 0)
  compCtx.restore()

  return cachedMaskCompositeCanvas
}
