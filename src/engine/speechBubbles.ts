/**
 * ScribeCut Vector Speech Bubbles & Callout Shapes
 *
 * Pure vector geometry rendered identically in:
 *  - SVG preview cards (for instant crisp UI tiles)
 *  - Canvas2D compositor (live preview + Mediabunny H.264 MP4 export)
 *
 * Zero external image dependencies, 100% sharp at any aspect ratio or 4K scale.
 */

import type { SpeechBubbleId, TextBubbleStyle } from '../types/editor'

export interface SpeechBubblePreset {
  id: SpeechBubbleId
  name: string
  category: 'Comic' | 'Chat' | 'Creator' | 'Neon' | 'Editorial'
  defaultStyle: TextBubbleStyle
  /** Recommended text fill color when applying this bubble */
  suggestedTextColor: string
  /** Optional suggested active word highlight color */
  suggestedActiveColor: string
  /** SVG viewBox 0 0 120 70 path(s) for crisp UI preview tiles */
  previewSvgPath: string
}

export function createDefaultBubbleStyle(
  overrides: Partial<TextBubbleStyle> = {}
): TextBubbleStyle {
  return {
    id: 'none',
    fillColor: '#FFFFFF',
    strokeColor: '#090A0F',
    strokeWidth: 4,
    opacity: 96,
    padX: 28,
    padY: 18,
    flipX: false,
    ...overrides,
  }
}

export const SPEECH_BUBBLE_PRESETS: SpeechBubblePreset[] = [
  {
    id: 'none',
    name: 'None',
    category: 'Editorial',
    defaultStyle: createDefaultBubbleStyle({ id: 'none' }),
    suggestedTextColor: '#FFFFFF',
    suggestedActiveColor: '#C6FF34',
    previewSvgPath: '',
  },
  {
    id: 'classic-speech',
    name: 'Comic Speech',
    category: 'Comic',
    defaultStyle: createDefaultBubbleStyle({
      id: 'classic-speech',
      fillColor: '#FFFFFF',
      strokeColor: '#090A0F',
      strokeWidth: 5,
      opacity: 98,
      padX: 30,
      padY: 20,
    }),
    suggestedTextColor: '#090A0F',
    suggestedActiveColor: '#7F3AED',
    previewSvgPath:
      'M16,10 H104 A10,10 0 0 1 114,20 V42 A10,10 0 0 1 104,52 H42 L24,64 L29,52 H16 A10,10 0 0 1 6,42 V20 A10,10 0 0 1 16,10 Z',
  },
  {
    id: 'speech-right',
    name: 'Reply Right',
    category: 'Comic',
    defaultStyle: createDefaultBubbleStyle({
      id: 'speech-right',
      fillColor: '#FEF08A',
      strokeColor: '#090A0F',
      strokeWidth: 5,
      opacity: 98,
      padX: 30,
      padY: 20,
    }),
    suggestedTextColor: '#090A0F',
    suggestedActiveColor: '#DC2626',
    previewSvgPath:
      'M16,10 H104 A10,10 0 0 1 114,20 V42 A10,10 0 0 1 104,52 H91 L96,64 L78,52 H16 A10,10 0 0 1 6,42 V20 A10,10 0 0 1 16,10 Z',
  },
  {
    id: 'thought-cloud',
    name: 'Thought Cloud',
    category: 'Comic',
    defaultStyle: createDefaultBubbleStyle({
      id: 'thought-cloud',
      fillColor: '#F8FAFC',
      strokeColor: '#0F172A',
      strokeWidth: 4,
      opacity: 96,
      padX: 34,
      padY: 22,
    }),
    suggestedTextColor: '#0F172A',
    suggestedActiveColor: '#7F3AED',
    previewSvgPath:
      'M26,48 C14,48 8,40 12,31 C8,22 18,12 31,15 C38,6 56,5 65,13 C78,6 96,11 98,22 C112,24 114,39 102,46 C96,52 82,53 74,49 C64,54 46,54 38,49 C34,50 30,49 26,48 Z',
  },
  {
    id: 'shout-burst',
    name: 'Manga Shout',
    category: 'Comic',
    defaultStyle: createDefaultBubbleStyle({
      id: 'shout-burst',
      fillColor: '#FACC15',
      strokeColor: '#090A0F',
      strokeWidth: 5,
      opacity: 100,
      padX: 38,
      padY: 26,
    }),
    suggestedTextColor: '#090A0F',
    suggestedActiveColor: '#DC2626',
    previewSvgPath:
      'M60,4 L72,14 L92,7 L95,21 L115,20 L105,34 L116,47 L97,50 L96,64 L76,56 L60,66 L44,56 L24,64 L23,50 L4,47 L15,34 L5,20 L25,21 L28,7 L48,14 Z',
  },
  {
    id: 'chat-pill',
    name: 'Chat Bubble',
    category: 'Chat',
    defaultStyle: createDefaultBubbleStyle({
      id: 'chat-pill',
      fillColor: '#2563EB',
      strokeColor: '#93C5FD',
      strokeWidth: 2,
      opacity: 96,
      padX: 28,
      padY: 16,
    }),
    suggestedTextColor: '#FFFFFF',
    suggestedActiveColor: '#C6FF34',
    previewSvgPath:
      'M24,12 H96 A18,18 0 0 1 114,30 V32 A18,18 0 0 1 96,50 H18 L8,58 L12,45 A18,18 0 0 1 6,32 V30 A18,18 0 0 1 24,12 Z',
  },
  {
    id: 'tape-strip',
    name: 'Masking Tape',
    category: 'Creator',
    defaultStyle: createDefaultBubbleStyle({
      id: 'tape-strip',
      fillColor: '#C6FF34',
      strokeColor: '#090A0F',
      strokeWidth: 2,
      opacity: 95,
      padX: 30,
      padY: 14,
    }),
    suggestedTextColor: '#090A0F',
    suggestedActiveColor: '#7F3AED',
    previewSvgPath:
      'M10,16 L112,13 L108,24 L114,34 L109,46 L113,54 L8,56 L12,44 L6,35 L11,25 Z',
  },
  {
    id: 'cyber-hud',
    name: 'Cyber HUD',
    category: 'Neon',
    defaultStyle: createDefaultBubbleStyle({
      id: 'cyber-hud',
      fillColor: '#090D18',
      strokeColor: '#22D3EE',
      strokeWidth: 4,
      opacity: 90,
      padX: 32,
      padY: 18,
    }),
    suggestedTextColor: '#E0F2FE',
    suggestedActiveColor: '#22D3EE',
    previewSvgPath:
      'M18,10 H112 V44 L100,58 H8 V24 Z',
  },
  {
    id: 'ribbon-banner',
    name: 'Title Ribbon',
    category: 'Creator',
    defaultStyle: createDefaultBubbleStyle({
      id: 'ribbon-banner',
      fillColor: '#7F3AED',
      strokeColor: '#FFFFFF',
      strokeWidth: 3,
      opacity: 96,
      padX: 40,
      padY: 16,
    }),
    suggestedTextColor: '#FFFFFF',
    suggestedActiveColor: '#C6FF34',
    previewSvgPath:
      'M4,18 H18 L18,12 H102 V18 H116 L108,35 L116,52 H102 V58 H18 V52 H4 L12,35 Z',
  },
  {
    id: 'sticky-note',
    name: 'Sticky Note',
    category: 'Creator',
    defaultStyle: createDefaultBubbleStyle({
      id: 'sticky-note',
      fillColor: '#FDE047',
      strokeColor: '#CA8A04',
      strokeWidth: 3,
      opacity: 98,
      padX: 28,
      padY: 20,
    }),
    suggestedTextColor: '#18181B',
    suggestedActiveColor: '#7F3AED',
    previewSvgPath:
      'M10,10 H110 V44 L94,60 H10 Z',
  },
  {
    id: 'quote-bracket',
    name: 'Quote Frame',
    category: 'Editorial',
    defaultStyle: createDefaultBubbleStyle({
      id: 'quote-bracket',
      fillColor: '#090A0F',
      strokeColor: '#C6FF34',
      strokeWidth: 5,
      opacity: 72,
      padX: 30,
      padY: 16,
    }),
    suggestedTextColor: '#FFFFFF',
    suggestedActiveColor: '#C6FF34',
    previewSvgPath:
      'M24,12 H10 V58 H24 M96,12 H110 V58 H96',
  },
  {
    id: 'pixel-dialog',
    name: '8-Bit RPG Box',
    category: 'Neon',
    defaultStyle: createDefaultBubbleStyle({
      id: 'pixel-dialog',
      fillColor: '#0B1026',
      strokeColor: '#FFFFFF',
      strokeWidth: 5,
      opacity: 96,
      padX: 30,
      padY: 18,
    }),
    suggestedTextColor: '#FFFFFF',
    suggestedActiveColor: '#FACC15',
    previewSvgPath:
      'M16,10 H104 V16 H110 V54 H104 V60 H16 V54 H10 V16 H16 Z',
  },
]

export function getSpeechBubblePreset(id: SpeechBubbleId): SpeechBubblePreset {
  return (
    SPEECH_BUBBLE_PRESETS.find((b) => b.id === id) ?? SPEECH_BUBBLE_PRESETS[0]
  )
}

function hexToRgba(hex: string, opacityPercent: number): string {
  const clean = hex.replace('#', '').trim()
  const alpha = Math.max(0, Math.min(1, opacityPercent / 100))
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16)
    const g = parseInt(clean[1] + clean[1], 16)
    const b = parseInt(clean[2] + clean[2], 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16)
    const g = parseInt(clean.slice(2, 4), 16)
    const b = parseInt(clean.slice(4, 6), 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  return hex
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

/**
 * Draws a crisp vector speech bubble centered at (0, 0) around a text bounding
 * box of `(contentW, contentH)`. Works identically in live preview & MP4 export.
 */
export function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  bubble: TextBubbleStyle,
  contentW: number,
  contentH: number,
  scaleFactor: number
): void {
  if (!bubble || bubble.id === 'none') return

  const padX = bubble.padX * scaleFactor
  const padY = bubble.padY * scaleFactor
  const w = Math.max(80 * scaleFactor, contentW + padX * 2)
  const h = Math.max(44 * scaleFactor, contentH + padY * 1.6)
  const hw = w / 2
  const hh = h / 2
  const strokeW = bubble.strokeWidth * scaleFactor

  ctx.save()
  if (bubble.flipX) {
    ctx.scale(-1, 1)
  }

  ctx.fillStyle = hexToRgba(bubble.fillColor, bubble.opacity)
  ctx.strokeStyle = bubble.strokeColor
  ctx.lineWidth = strokeW
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  const finishFillStroke = () => {
    ctx.fill()
    if (strokeW > 0.25) ctx.stroke()
  }

  switch (bubble.id) {
    case 'classic-speech':
    case 'speech-right': {
      const r = Math.min(22 * scaleFactor, hh * 0.65)
      const tailH = Math.max(16 * scaleFactor, h * 0.28)
      const rightSide = bubble.id === 'speech-right'
      ctx.beginPath()
      ctx.moveTo(-hw + r, -hh)
      ctx.arcTo(hw, -hh, hw, hh, r)
      ctx.arcTo(hw, hh, -hw, hh, r)
      if (rightSide) {
        ctx.lineTo(hw * 0.52, hh)
        ctx.lineTo(hw * 0.66, hh + tailH)
        ctx.lineTo(hw * 0.2, hh)
      } else {
        ctx.lineTo(-hw * 0.2, hh)
        ctx.lineTo(-hw * 0.66, hh + tailH)
        ctx.lineTo(-hw * 0.52, hh)
      }
      ctx.arcTo(-hw, hh, -hw, -hh, r)
      ctx.arcTo(-hw, -hh, hw, -hh, r)
      ctx.closePath()
      finishFillStroke()
      break
    }

    case 'thought-cloud': {
      const bumps = 12
      const rx = hw * 1.06
      const ry = hh * 1.12
      ctx.beginPath()
      for (let i = 0; i < bumps; i++) {
        const a0 = (i / bumps) * Math.PI * 2
        const a1 = ((i + 1) / bumps) * Math.PI * 2
        const aMid = (a0 + a1) / 2
        const x0 = Math.cos(a0) * rx
        const y0 = Math.sin(a0) * ry
        const x1 = Math.cos(a1) * rx
        const y1 = Math.sin(a1) * ry
        const cx = Math.cos(aMid) * rx * 1.24
        const cy = Math.sin(aMid) * ry * 1.28
        if (i === 0) ctx.moveTo(x0, y0)
        ctx.quadraticCurveTo(cx, cy, x1, y1)
      }
      ctx.closePath()
      finishFillStroke()

      // Trailing thought dots
      const dot1R = Math.max(6 * scaleFactor, h * 0.1)
      const dot2R = dot1R * 0.6
      ctx.beginPath()
      ctx.arc(-hw * 0.45, hh + dot1R * 1.5, dot1R, 0, Math.PI * 2)
      finishFillStroke()
      ctx.beginPath()
      ctx.arc(-hw * 0.62, hh + dot1R * 3.1, dot2R, 0, Math.PI * 2)
      finishFillStroke()
      break
    }

    case 'shout-burst': {
      const spikes = 16
      const outerRx = hw * 1.24
      const outerRy = hh * 1.38
      const innerRx = hw * 0.96
      const innerRy = hh * 0.98
      ctx.beginPath()
      for (let i = 0; i < spikes * 2; i++) {
        const angle = (i / (spikes * 2)) * Math.PI * 2
        const isOuter = i % 2 === 0
        const px = Math.cos(angle) * (isOuter ? outerRx : innerRx)
        const py = Math.sin(angle) * (isOuter ? outerRy : innerRy)
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      finishFillStroke()
      break
    }

    case 'chat-pill': {
      const r = Math.min(hh, 28 * scaleFactor)
      ctx.beginPath()
      ctx.moveTo(-hw + r, -hh)
      ctx.lineTo(hw - r, -hh)
      ctx.arcTo(hw, -hh, hw, hh, r)
      ctx.arcTo(hw, hh, -hw, hh, r)
      ctx.lineTo(-hw + r * 0.45, hh)
      ctx.quadraticCurveTo(-hw - 8 * scaleFactor, hh + 8 * scaleFactor, -hw - 12 * scaleFactor, hh + 6 * scaleFactor)
      ctx.quadraticCurveTo(-hw - 2 * scaleFactor, hh - 4 * scaleFactor, -hw, hh - r * 0.55)
      ctx.lineTo(-hw, -hh + r)
      ctx.arcTo(-hw, -hh, hw, -hh, r)
      ctx.closePath()
      finishFillStroke()
      break
    }

    case 'tape-strip': {
      const jag = 7 * scaleFactor
      ctx.beginPath()
      ctx.moveTo(-hw, -hh)
      ctx.lineTo(hw, -hh - 2 * scaleFactor)
      ctx.lineTo(hw - jag, -hh * 0.35)
      ctx.lineTo(hw + jag * 0.5, 0)
      ctx.lineTo(hw - jag * 0.7, hh * 0.4)
      ctx.lineTo(hw + jag * 0.3, hh)
      ctx.lineTo(-hw, hh + 2 * scaleFactor)
      ctx.lineTo(-hw + jag, hh * 0.35)
      ctx.lineTo(-hw - jag * 0.5, 0)
      ctx.lineTo(-hw + jag * 0.7, -hh * 0.4)
      ctx.closePath()
      finishFillStroke()
      break
    }

    case 'cyber-hud': {
      const cut = Math.min(18 * scaleFactor, hh * 0.6)
      ctx.shadowColor = bubble.strokeColor
      ctx.shadowBlur = 14 * scaleFactor
      ctx.beginPath()
      ctx.moveTo(-hw + cut, -hh)
      ctx.lineTo(hw, -hh)
      ctx.lineTo(hw, hh - cut)
      ctx.lineTo(hw - cut, hh)
      ctx.lineTo(-hw, hh)
      ctx.lineTo(-hw, -hh + cut)
      ctx.closePath()
      finishFillStroke()

      // Corner accent ticks
      ctx.shadowBlur = 0
      ctx.beginPath()
      ctx.moveTo(-hw, -hh + cut * 1.4)
      ctx.lineTo(-hw, -hh + cut)
      ctx.lineTo(-hw + cut, -hh)
      ctx.lineTo(-hw + cut * 1.4, -hh)
      ctx.stroke()
      break
    }

    case 'ribbon-banner': {
      const wingW = Math.max(18 * scaleFactor, h * 0.38)
      const wingDrop = 6 * scaleFactor
      // Left & right swallowtail wings
      ctx.beginPath()
      ctx.moveTo(-hw, -hh + wingDrop)
      ctx.lineTo(-hw - wingW, -hh + wingDrop)
      ctx.lineTo(-hw - wingW * 0.65, wingDrop)
      ctx.lineTo(-hw - wingW, hh + wingDrop)
      ctx.lineTo(-hw, hh + wingDrop)
      ctx.closePath()
      finishFillStroke()

      ctx.beginPath()
      ctx.moveTo(hw, -hh + wingDrop)
      ctx.lineTo(hw + wingW, -hh + wingDrop)
      ctx.lineTo(hw + wingW * 0.65, wingDrop)
      ctx.lineTo(hw + wingW, hh + wingDrop)
      ctx.lineTo(hw, hh + wingDrop)
      ctx.closePath()
      finishFillStroke()

      // Center ribbon body
      traceRoundedRect(ctx, -hw, -hh, w, h, 4 * scaleFactor)
      finishFillStroke()
      break
    }

    case 'sticky-note': {
      const fold = Math.min(20 * scaleFactor, hh * 0.65)
      ctx.shadowColor = 'rgba(0,0,0,0.45)'
      ctx.shadowBlur = 14 * scaleFactor
      ctx.shadowOffsetY = 6 * scaleFactor
      ctx.beginPath()
      ctx.moveTo(-hw, -hh)
      ctx.lineTo(hw, -hh)
      ctx.lineTo(hw, hh - fold)
      ctx.lineTo(hw - fold, hh)
      ctx.lineTo(-hw, hh)
      ctx.closePath()
      finishFillStroke()

      // Folded bottom-right triangle
      ctx.shadowBlur = 0
      ctx.shadowOffsetY = 0
      ctx.fillStyle = 'rgba(0,0,0,0.14)'
      ctx.beginPath()
      ctx.moveTo(hw, hh - fold)
      ctx.lineTo(hw - fold, hh - fold)
      ctx.lineTo(hw - fold, hh)
      ctx.closePath()
      ctx.fill()
      if (strokeW > 0.25) ctx.stroke()
      break
    }

    case 'quote-bracket': {
      // Soft translucent backing + bold editorial left/right brackets
      ctx.fillRect(-hw, -hh, w, h)
      const arm = Math.min(18 * scaleFactor, hw * 0.35)
      ctx.lineWidth = Math.max(3 * scaleFactor, strokeW)
      ctx.beginPath()
      // Left bracket
      ctx.moveTo(-hw + arm, -hh)
      ctx.lineTo(-hw, -hh)
      ctx.lineTo(-hw, hh)
      ctx.lineTo(-hw + arm, hh)
      // Right bracket
      ctx.moveTo(hw - arm, -hh)
      ctx.lineTo(hw, -hh)
      ctx.lineTo(hw, hh)
      ctx.lineTo(hw - arm, hh)
      ctx.stroke()
      break
    }

    case 'pixel-dialog': {
      const step = Math.max(6 * scaleFactor, strokeW * 1.4)
      ctx.beginPath()
      ctx.moveTo(-hw + step, -hh)
      ctx.lineTo(hw - step, -hh)
      ctx.lineTo(hw - step, -hh + step)
      ctx.lineTo(hw, -hh + step)
      ctx.lineTo(hw, hh - step)
      ctx.lineTo(hw - step, hh - step)
      ctx.lineTo(hw - step, hh)
      ctx.lineTo(-hw + step, hh)
      ctx.lineTo(-hw + step, hh - step)
      ctx.lineTo(-hw, hh - step)
      ctx.lineTo(-hw, -hh + step)
      ctx.lineTo(-hw + step, -hh + step)
      ctx.closePath()
      ctx.lineJoin = 'miter'
      finishFillStroke()
      break
    }
  }

  ctx.restore()
}
