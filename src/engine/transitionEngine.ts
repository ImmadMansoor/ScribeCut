/**
 * Clip Transition Engine
 *
 * Canvas2D renderers ported & adapted from freecut (MIT) and openreel-video (MIT),
 * enhanced with CapCut-style flash, zoom, blur-dissolve, spin, and glitch cuts.
 * Used identically for hover preview tiles, real-time player, and MP4 export.
 */

import type {
  ClipTransition,
  TransitionEasingId,
  TransitionId,
} from '../types/editor'

export type TransitionCategory = 'Basic' | 'Motion' | 'Wipe' | 'Iris'

export interface TransitionPresetMeta {
  id: TransitionId
  label: string
  category: TransitionCategory
  description: string
  defaultDuration: number
  /** Poster progress for resting thumbnails (dip/flip park at 0.14 so tiles stay bright) */
  posterProgress: number
}

export const TRANSITION_CATEGORIES: TransitionCategory[] = [
  'Basic',
  'Motion',
  'Wipe',
  'Iris',
]

export const TRANSITION_PRESETS: TransitionPresetMeta[] = [
  // Basic
  {
    id: 'crossfade',
    label: 'Cross Dissolve',
    category: 'Basic',
    description: 'Equal-power smooth dissolve between clips',
    defaultDuration: 0.6,
    posterProgress: 0.5,
  },
  {
    id: 'dip-black',
    label: 'Dip to Black',
    category: 'Basic',
    description: 'Fade through black between scenes',
    defaultDuration: 0.7,
    posterProgress: 0.18,
  },
  {
    id: 'dip-white',
    label: 'Flash White',
    category: 'Basic',
    description: 'Camera flash white dip transition',
    defaultDuration: 0.45,
    posterProgress: 0.22,
  },
  {
    id: 'zoom-in',
    label: 'Zoom In',
    category: 'Basic',
    description: 'Punch-in zoom dissolve into next clip',
    defaultDuration: 0.5,
    posterProgress: 0.5,
  },
  {
    id: 'zoom-out',
    label: 'Zoom Out',
    category: 'Basic',
    description: 'Pull-out zoom reveal into next clip',
    defaultDuration: 0.5,
    posterProgress: 0.5,
  },
  {
    id: 'blur-dissolve',
    label: 'Blur Dissolve',
    category: 'Basic',
    description: 'Dreamy Gaussian blur cross-dissolve',
    defaultDuration: 0.65,
    posterProgress: 0.5,
  },
  {
    id: 'glitch-cut',
    label: 'Glitch Cut',
    category: 'Basic',
    description: 'RGB slice jitter digital cut',
    defaultDuration: 0.4,
    posterProgress: 0.5,
  },

  // Motion
  {
    id: 'push-left',
    label: 'Push Left',
    category: 'Motion',
    description: 'Incoming clip pushes outgoing left',
    defaultDuration: 0.5,
    posterProgress: 0.5,
  },
  {
    id: 'push-right',
    label: 'Push Right',
    category: 'Motion',
    description: 'Incoming clip pushes outgoing right',
    defaultDuration: 0.5,
    posterProgress: 0.5,
  },
  {
    id: 'push-up',
    label: 'Push Up',
    category: 'Motion',
    description: 'Vertical push upward into next clip',
    defaultDuration: 0.5,
    posterProgress: 0.5,
  },
  {
    id: 'push-down',
    label: 'Push Down',
    category: 'Motion',
    description: 'Vertical push downward into next clip',
    defaultDuration: 0.5,
    posterProgress: 0.5,
  },
  {
    id: 'flip-h',
    label: '3D Flip H',
    category: 'Motion',
    description: 'Horizontal 3D card flip reveal',
    defaultDuration: 0.55,
    posterProgress: 0.24,
  },
  {
    id: 'flip-v',
    label: '3D Flip V',
    category: 'Motion',
    description: 'Vertical 3D card flip reveal',
    defaultDuration: 0.55,
    posterProgress: 0.24,
  },
  {
    id: 'barn-door',
    label: 'Barn Door',
    category: 'Motion',
    description: 'Center-opening two-panel reveal',
    defaultDuration: 0.55,
    posterProgress: 0.5,
  },
  {
    id: 'quad-split',
    label: 'Quad Split',
    category: 'Motion',
    description: 'Four-corner split reveal',
    defaultDuration: 0.55,
    posterProgress: 0.5,
  },
  {
    id: 'spin-zoom',
    label: 'Spin Whip',
    category: 'Motion',
    description: 'Dynamic rotational whip transition',
    defaultDuration: 0.5,
    posterProgress: 0.48,
  },

  // Wipe
  {
    id: 'wipe-left',
    label: 'Wipe Left',
    category: 'Wipe',
    description: 'Hard edge wipe from right to left',
    defaultDuration: 0.5,
    posterProgress: 0.5,
  },
  {
    id: 'wipe-right',
    label: 'Wipe Right',
    category: 'Wipe',
    description: 'Hard edge wipe from left to right',
    defaultDuration: 0.5,
    posterProgress: 0.5,
  },
  {
    id: 'clock-wipe',
    label: 'Clock Wipe',
    category: 'Wipe',
    description: '360° clockwise radial sweep',
    defaultDuration: 0.65,
    posterProgress: 0.45,
  },
  {
    id: 'radial-wipe',
    label: 'Radial Fan',
    category: 'Wipe',
    description: '4-blade rotating fan wipe',
    defaultDuration: 0.6,
    posterProgress: 0.45,
  },
  {
    id: 'band-wipe',
    label: 'Band Wipe',
    category: 'Wipe',
    description: 'Alternating staggered horizontal strips',
    defaultDuration: 0.6,
    posterProgress: 0.5,
  },
  {
    id: 'venetian-blind',
    label: 'Blinds',
    category: 'Wipe',
    description: 'Venetian horizontal blind slats',
    defaultDuration: 0.6,
    posterProgress: 0.5,
  },

  // Iris
  {
    id: 'circle-iris',
    label: 'Circle Iris',
    category: 'Iris',
    description: 'Expanding circular aperture reveal',
    defaultDuration: 0.55,
    posterProgress: 0.42,
  },
  {
    id: 'diamond-iris',
    label: 'Diamond Iris',
    category: 'Iris',
    description: 'Expanding diamond shape reveal',
    defaultDuration: 0.55,
    posterProgress: 0.42,
  },
  {
    id: 'eye-iris',
    label: 'Eye Reveal',
    category: 'Iris',
    description: 'Opening eye-shaped aperture',
    defaultDuration: 0.6,
    posterProgress: 0.45,
  },
]

export function createClipTransition(
  id: TransitionId,
  duration?: number,
  easing: TransitionEasingId = 'ease-in-out'
): ClipTransition {
  const meta = TRANSITION_PRESETS.find((t) => t.id === id)
  return {
    id,
    duration: Math.max(0.15, Math.min(2.0, duration ?? meta?.defaultDuration ?? 0.55)),
    easing,
  }
}

export function applyTransitionEasing(
  t: number,
  easing: TransitionEasingId
): number {
  const p = Math.max(0, Math.min(1, t))
  switch (easing) {
    case 'ease-in':
      return p * p * p
    case 'ease-out':
      return 1 - Math.pow(1 - p, 3)
    case 'ease-in-out':
      return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
    case 'linear':
    default:
      return p
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/**
 * Composites outgoing (`fromFrame`) and incoming (`toFrame`) onto `ctx` at normalized
 * transition progress `p` in [0, 1]. Pure Canvas2D — works identically in preview tiles,
 * real-time playback, and Mediabunny MP4 export.
 */
export function renderTransitionCanvas(
  ctx: CanvasRenderingContext2D,
  fromFrame: CanvasImageSource,
  toFrame: CanvasImageSource,
  transitionId: TransitionId,
  rawProgress: number,
  width: number,
  height: number
): void {
  const p = clamp01(rawProgress)
  const w = width
  const h = height

  if (transitionId === 'none' || p >= 0.999) {
    ctx.drawImage(toFrame, 0, 0, w, h)
    return
  }
  if (p <= 0.001) {
    ctx.drawImage(fromFrame, 0, 0, w, h)
    return
  }

  ctx.save()

  switch (transitionId) {
    case 'crossfade': {
      // Equal-power cos²/sin² dissolve with subtle breathe scale (freecut/basic.ts)
      const outAlpha = Math.pow(Math.cos((p * Math.PI) / 2), 2)
      const inAlpha = 1 - outAlpha
      ctx.drawImage(fromFrame, 0, 0, w, h)
      ctx.globalAlpha = inAlpha
      ctx.drawImage(toFrame, 0, 0, w, h)
      // Subtle brightness compensation
      if (outAlpha > 0.01 && inAlpha > 0.01) {
        ctx.globalAlpha = outAlpha * 0.25
        ctx.drawImage(fromFrame, 0, 0, w, h)
      }
      break
    }

    case 'dip-black':
    case 'dip-white': {
      const dipColor = transitionId === 'dip-white' ? '#FFFFFF' : '#000000'
      ctx.fillStyle = dipColor
      ctx.fillRect(0, 0, w, h)
      if (p < 0.5) {
        ctx.globalAlpha = clamp01(1 - p * 2)
        ctx.drawImage(fromFrame, 0, 0, w, h)
      } else {
        ctx.globalAlpha = clamp01((p - 0.5) * 2)
        ctx.drawImage(toFrame, 0, 0, w, h)
      }
      break
    }

    case 'zoom-in': {
      // Outgoing zooms aggressively forward while incoming scales up into frame
      const outScale = 1 + p * 0.85
      const inScale = 0.65 + p * 0.35
      ctx.save()
      ctx.globalAlpha = 1 - p
      ctx.translate(w / 2, h / 2)
      ctx.scale(outScale, outScale)
      ctx.drawImage(fromFrame, -w / 2, -h / 2, w, h)
      ctx.restore()

      ctx.save()
      ctx.globalAlpha = p
      ctx.translate(w / 2, h / 2)
      ctx.scale(inScale, inScale)
      ctx.drawImage(toFrame, -w / 2, -h / 2, w, h)
      ctx.restore()
      break
    }

    case 'zoom-out': {
      const outScale = Math.max(0.25, 1 - p * 0.45)
      const inScale = 1.65 - p * 0.65
      ctx.save()
      ctx.globalAlpha = 1 - p
      ctx.translate(w / 2, h / 2)
      ctx.scale(outScale, outScale)
      ctx.drawImage(fromFrame, -w / 2, -h / 2, w, h)
      ctx.restore()

      ctx.save()
      ctx.globalAlpha = p
      ctx.translate(w / 2, h / 2)
      ctx.scale(inScale, inScale)
      ctx.drawImage(toFrame, -w / 2, -h / 2, w, h)
      ctx.restore()
      break
    }

    case 'blur-dissolve': {
      const peak = Math.sin(p * Math.PI)
      const blurPx = Math.max(0, peak * Math.min(w, h) * 0.032)
      ctx.filter = blurPx > 0.4 ? `blur(${blurPx.toFixed(1)}px)` : 'none'
      ctx.globalAlpha = 1
      ctx.drawImage(fromFrame, 0, 0, w, h)
      ctx.globalAlpha = p
      ctx.drawImage(toFrame, 0, 0, w, h)
      ctx.filter = 'none'
      break
    }

    case 'glitch-cut': {
      const slices = 9
      const sliceH = h / slices
      const peak = Math.sin(p * Math.PI)
      ctx.drawImage(p < 0.5 ? fromFrame : toFrame, 0, 0, w, h)
      for (let i = 0; i < slices; i++) {
        const seed = Math.sin((i + 1) * 41.3 + Math.floor(p * 18) * 19.7) * 43758.5453
        const frac = seed - Math.floor(seed)
        const useIncoming = frac < p
        const jitterX = Math.round((frac - 0.5) * w * 0.16 * peak)
        const sy = i * sliceH
        ctx.save()
        ctx.beginPath()
        ctx.rect(0, sy, w, sliceH + 1)
        ctx.clip()
        ctx.drawImage(useIncoming ? toFrame : fromFrame, jitterX, 0, w, h)
        if (peak > 0.25 && i % 3 === 0) {
          ctx.globalCompositeOperation = 'screen'
          ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 240, 255, 0.22)' : 'rgba(255, 40, 140, 0.22)'
          ctx.fillRect(0, sy, w, sliceH)
        }
        ctx.restore()
      }
      break
    }

    case 'push-left': {
      const dx = Math.round(p * w)
      ctx.drawImage(fromFrame, -dx, 0, w, h)
      ctx.drawImage(toFrame, w - dx, 0, w, h)
      break
    }
    case 'push-right': {
      const dx = Math.round(p * w)
      ctx.drawImage(fromFrame, dx, 0, w, h)
      ctx.drawImage(toFrame, dx - w, 0, w, h)
      break
    }
    case 'push-up': {
      const dy = Math.round(p * h)
      ctx.drawImage(fromFrame, 0, -dy, w, h)
      ctx.drawImage(toFrame, 0, h - dy, w, h)
      break
    }
    case 'push-down': {
      const dy = Math.round(p * h)
      ctx.drawImage(fromFrame, 0, dy, w, h)
      ctx.drawImage(toFrame, 0, dy - h, w, h)
      break
    }

    case 'flip-h':
    case 'flip-v': {
      const isH = transitionId === 'flip-h'
      ctx.fillStyle = '#050608'
      ctx.fillRect(0, 0, w, h)
      ctx.translate(w / 2, h / 2)
      if (p < 0.5) {
        const sc = Math.max(0.001, Math.cos(((p / 0.5) * Math.PI) / 2))
        ctx.scale(isH ? sc : 1, isH ? 1 : sc)
        ctx.drawImage(fromFrame, -w / 2, -h / 2, w, h)
      } else {
        const sc = Math.max(0.001, Math.sin((((p - 0.5) / 0.5) * Math.PI) / 2))
        ctx.scale(isH ? sc : 1, isH ? 1 : sc)
        ctx.drawImage(toFrame, -w / 2, -h / 2, w, h)
      }
      break
    }

    case 'spin-zoom': {
      const peak = Math.sin(p * Math.PI)
      const angle = (p < 0.5 ? p : p - 1) * Math.PI * 0.9
      const sc = 1 + peak * 0.45
      ctx.translate(w / 2, h / 2)
      ctx.rotate(angle)
      ctx.scale(sc, sc)
      ctx.drawImage(p < 0.5 ? fromFrame : toFrame, -w / 2, -h / 2, w, h)
      break
    }

    case 'barn-door': {
      ctx.drawImage(toFrame, 0, 0, w, h)
      const panelW = Math.max(0, (w / 2) * (1 - p))
      ctx.beginPath()
      ctx.rect(0, 0, panelW, h)
      ctx.rect(w - panelW, 0, panelW, h)
      ctx.clip()
      ctx.drawImage(fromFrame, 0, 0, w, h)
      break
    }

    case 'quad-split': {
      ctx.drawImage(toFrame, 0, 0, w, h)
      const pw = Math.max(0, (w / 2) * (1 - p))
      const ph = Math.max(0, (h / 2) * (1 - p))
      ctx.beginPath()
      ctx.rect(0, 0, pw, ph)
      ctx.rect(w - pw, 0, pw, ph)
      ctx.rect(0, h - ph, pw, ph)
      ctx.rect(w - pw, h - ph, pw, ph)
      ctx.clip()
      ctx.drawImage(fromFrame, 0, 0, w, h)
      break
    }

    case 'wipe-left': {
      const splitX = Math.round((1 - p) * w)
      ctx.drawImage(toFrame, 0, 0, w, h)
      ctx.beginPath()
      ctx.rect(0, 0, splitX, h)
      ctx.clip()
      ctx.drawImage(fromFrame, 0, 0, w, h)
      break
    }

    case 'wipe-right': {
      const splitX = Math.round(p * w)
      ctx.drawImage(toFrame, 0, 0, w, h)
      ctx.beginPath()
      ctx.rect(splitX, 0, w - splitX, h)
      ctx.clip()
      ctx.drawImage(fromFrame, 0, 0, w, h)
      break
    }

    case 'clock-wipe': {
      ctx.drawImage(toFrame, 0, 0, w, h)
      const cx = w / 2
      const cy = h / 2
      const r = Math.hypot(w, h)
      const startAngle = -Math.PI / 2 + p * Math.PI * 2
      const endAngle = -Math.PI / 2 + Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.arc(cx, cy, r, startAngle, endAngle)
      ctx.closePath()
      ctx.clip()
      ctx.drawImage(fromFrame, 0, 0, w, h)
      break
    }

    case 'radial-wipe': {
      ctx.drawImage(toFrame, 0, 0, w, h)
      const cx = w / 2
      const cy = h / 2
      const r = Math.hypot(w, h)
      const blades = 4
      const bladeAngle = (Math.PI * 2) / blades
      ctx.beginPath()
      for (let i = 0; i < blades; i++) {
        const base = -Math.PI / 2 + i * bladeAngle
        const a0 = base + p * bladeAngle
        const a1 = base + bladeAngle
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, r, a0, a1)
        ctx.closePath()
      }
      ctx.clip()
      ctx.drawImage(fromFrame, 0, 0, w, h)
      break
    }

    case 'band-wipe': {
      ctx.drawImage(toFrame, 0, 0, w, h)
      const bands = 10
      const bh = h / bands
      ctx.beginPath()
      for (let i = 0; i < bands; i++) {
        const stagger = (i % 2) * 0.18
        const local = clamp01((p - stagger) / Math.max(0.2, 1 - stagger))
        const revW = w * local
        if (i % 2 === 0) {
          ctx.rect(revW, i * bh, w - revW, bh + 0.5)
        } else {
          ctx.rect(0, i * bh, w - revW, bh + 0.5)
        }
      }
      ctx.clip()
      ctx.drawImage(fromFrame, 0, 0, w, h)
      break
    }

    case 'venetian-blind': {
      ctx.drawImage(toFrame, 0, 0, w, h)
      const slats = 10
      const sh = h / slats
      ctx.beginPath()
      for (let i = 0; i < slats; i++) {
        ctx.rect(0, i * sh, w, sh * (1 - p))
      }
      ctx.clip()
      ctx.drawImage(fromFrame, 0, 0, w, h)
      break
    }

    case 'circle-iris':
    case 'diamond-iris':
    case 'eye-iris': {
      ctx.drawImage(fromFrame, 0, 0, w, h)
      const cx = w / 2
      const cy = h / 2
      const scale = p * Math.hypot(w, h) * 0.78
      ctx.beginPath()
      if (transitionId === 'circle-iris') {
        ctx.arc(cx, cy, scale, 0, Math.PI * 2)
      } else if (transitionId === 'diamond-iris') {
        ctx.moveTo(cx, cy - scale)
        ctx.lineTo(cx + scale, cy)
        ctx.lineTo(cx, cy + scale)
        ctx.lineTo(cx - scale, cy)
        ctx.closePath()
      } else {
        const rx = scale * 1.15
        const ry = scale * 0.55
        ctx.moveTo(cx - rx, cy)
        ctx.bezierCurveTo(cx - rx * 0.5, cy - ry, cx + rx * 0.5, cy - ry, cx + rx, cy)
        ctx.bezierCurveTo(cx + rx * 0.5, cy + ry, cx - rx * 0.5, cy + ry, cx - rx, cy)
        ctx.closePath()
      }
      ctx.clip()
      ctx.drawImage(toFrame, 0, 0, w, h)
      break
    }
  }

  ctx.restore()
}

// ---------------------------------------------------------------------------
// High-Contrast Procedural Sample Frames (A -> B) for Hover Preview Tiles
// ---------------------------------------------------------------------------

let cachedSampleFrames: { a: HTMLCanvasElement; b: HTMLCanvasElement } | null =
  null

export function getTransitionSampleFrames(): {
  a: HTMLCanvasElement
  b: HTMLCanvasElement
} | null {
  if (typeof document === 'undefined') return null
  if (cachedSampleFrames) return cachedSampleFrames

  const W = 128
  const H = 72

  const makeFrame = (
    bg0: string,
    bg1: string,
    accent: string,
    label: string,
    shape: 'circle' | 'diag'
  ) => {
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const ctx = c.getContext('2d')!
    const grad = ctx.createLinearGradient(0, 0, W, H)
    grad.addColorStop(0, bg0)
    grad.addColorStop(1, bg1)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)

    ctx.fillStyle = accent
    ctx.globalAlpha = 0.28
    if (shape === 'circle') {
      ctx.beginPath()
      ctx.arc(W * 0.25, H * 0.3, 30, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.beginPath()
      ctx.moveTo(W * 0.55, 0)
      ctx.lineTo(W, 0)
      ctx.lineTo(W, H)
      ctx.lineTo(W * 0.28, H)
      ctx.closePath()
      ctx.fill()
    }

    ctx.globalAlpha = 1
    ctx.fillStyle = '#FFFFFF'
    ctx.font = '900 22px Inter, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, W / 2, H / 2)
    return c
  }

  cachedSampleFrames = {
    a: makeFrame('#2E1065', '#7F3AED', '#F43F5E', 'A', 'circle'),
    b: makeFrame('#064E3B', '#0F766E', '#C6FF34', 'B', 'diag'),
  }
  return cachedSampleFrames
}
