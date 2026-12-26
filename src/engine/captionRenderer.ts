import type {
  AspectRatio,
  CaptionAnimationId,
  CaptionSettings,
  ExportResolutionId,
  FontWeightMode,
  FramingSettings,
  KeptSegment,
  LutAsset,
  TextCaseMode,
  TextOverlayClip,
  TextStyleCore,
  TranscriptToken,
  TransitionId,
  VideoClip,
} from '../types/editor'
import { toCanvasCompositeOperation } from './blendModes'
import {
  applyColorGradeToCanvas,
  isColorGradeNeutral,
} from './colorGradingEngine'
import { applyMaskToCanvas, isMaskActive } from './maskEngine'
import {
  EASINGS,
  evaluateCombinedMotion,
} from './motionEngine'
import { drawSpeechBubble } from './speechBubbles'
import { VISUAL_CAPTION_PRESETS } from './textPresets'
import {
  computeVideoDrawGeometry,
  createDefaultTransform,
  resolveClipTransformAtTime,
  resolveTextOverlayTransformAtTime,
} from './transformEngine'
import { renderTransitionCanvas } from './transitionEngine'

export interface CaptionPresetMeta {
  id: CaptionSettings['preset']
  name: string
  tagline: string
  defaultActiveColor: string
  defaultUppercase: boolean
  previewBg: string
}

export const CAPTION_PRESETS: CaptionPresetMeta[] = VISUAL_CAPTION_PRESETS.map(
  (p) => ({
    id: p.id,
    name: p.name,
    tagline: p.tagline,
    defaultActiveColor: p.style.activeColor,
    defaultUppercase: p.style.textCase === 'upper',
    previewBg: p.swatchBg,
  })
)

const KEYWORD_EMOJIS: Record<string, string> = {
  video: '🎬',
  videos: '🎬',
  money: '💸',
  free: '✨',
  fast: '⚡',
  seconds: '⏱️',
  fire: '🔥',
  viral: '🚀',
  secret: '🤫',
  stop: '🛑',
  cut: '✂️',
  cuts: '✂️',
  magic: '✨',
  ai: '🤖',
  brain: '🧠',
  love: '❤️',
  amazing: '🤯',
  crazy: '🤯',
  subscribe: '🔔',
  like: '👍',
  captions: '💬',
  caption: '💬',
  youtube: '▶️',
  tiktok: '🎵',
  reels: '📱',
  shorts: '📱',
  privacy: '🔒',
  offline: '💻',
  browser: '🌐',
  perfect: '🎯',
  mistake: '❌',
  mistakes: '❌',
  clean: '✨',
  pro: '🏆',
  export: '📦',
}

export function getAspectRatioNumeric(
  aspectRatio: AspectRatio,
  sourceWidth: number,
  sourceHeight: number
): number {
  const sw = Math.max(2, sourceWidth || 1280)
  const sh = Math.max(2, sourceHeight || 720)
  switch (aspectRatio) {
    case '16:9':
      return 16 / 9
    case '4:3':
      return 4 / 3
    case '2.35:1':
      return 2.35
    case '2:1':
      return 2
    case '1.85:1':
      return 1.85
    case '9:16':
      return 9 / 16
    case '3:4':
      return 3 / 4
    case '4:5':
      return 4 / 5
    case '1:1':
      return 1
    case 'original':
    default:
      return sw / sh
  }
}

export function getOutputDimensions(
  sourceWidth: number,
  sourceHeight: number,
  aspectRatio: AspectRatio,
  maxDimension = 1080
): { width: number; height: number } {
  const sw = Math.max(2, sourceWidth || 1280)
  const sh = Math.max(2, sourceHeight || 720)
  const ratio = getAspectRatioNumeric(aspectRatio, sw, sh)

  let targetW = sw
  let targetH = sh
  if (aspectRatio !== 'original') {
    if (ratio >= 1) {
      targetW = 1920
      targetH = targetW / ratio
    } else {
      targetH = 1920
      targetW = targetH * ratio
    }
  }

  // Fit inside maxDimension while keeping dimensions even (required for H.264!)
  const scale = Math.min(1, maxDimension / Math.max(targetW, targetH))
  const width = Math.max(2, Math.floor((targetW * scale) / 2) * 2)
  const height = Math.max(2, Math.floor((targetH * scale) / 2) * 2)
  return { width, height }
}

export interface ExportResolutionPreset {
  id: ExportResolutionId
  label: string
  badge: string
  /** Target short-edge pixel size (null = match source native resolution) */
  shortEdge: number | null
}

export const EXPORT_RESOLUTION_PRESETS: ExportResolutionPreset[] = [
  { id: 'source', label: 'Source', badge: 'Native', shortEdge: null },
  { id: '480p', label: '480p', badge: 'SD', shortEdge: 480 },
  { id: '720p', label: '720p', badge: 'HD', shortEdge: 720 },
  { id: '960p', label: '960p', badge: 'HD+', shortEdge: 960 },
  { id: '1080p', label: '1080p', badge: 'FHD', shortEdge: 1080 },
  { id: '1200p', label: '1200p', badge: 'HD++', shortEdge: 1200 },
  { id: '1440p', label: '2K', badge: '1440p', shortEdge: 1440 },
  { id: '3k', label: '3K', badge: '1800p', shortEdge: 1800 },
  { id: '4k', label: '4K', badge: '2160p', shortEdge: 2160 },
]

export function getSourceShortEdge(sourceWidth: number, sourceHeight: number): number {
  const sw = Math.max(2, sourceWidth || 1920)
  const sh = Math.max(2, sourceHeight || 1080)
  return Math.min(sw, sh)
}

export function isExportResolutionAvailable(
  resolutionId: ExportResolutionId,
  sourceWidth: number,
  sourceHeight: number
): boolean {
  if (resolutionId === 'source') return true
  const preset = EXPORT_RESOLUTION_PRESETS.find((p) => p.id === resolutionId)
  if (!preset || preset.shortEdge === null) return true
  return preset.shortEdge <= getSourceShortEdge(sourceWidth, sourceHeight)
}

/**
 * Computes true export pixel dimensions (even H.264 width/height) from the chosen
 * resolution preset and aspect ratio, automatically capped so it never upscales
 * past the source video's native short edge.
 */
export function getExportDimensions(
  sourceWidth: number,
  sourceHeight: number,
  aspectRatio: AspectRatio,
  resolution: ExportResolutionId = 'source'
): {
  width: number
  height: number
  shortEdge: number
  effectiveResolution: ExportResolutionId
} {
  const sw = Math.max(2, sourceWidth || 1920)
  const sh = Math.max(2, sourceHeight || 1080)
  const sourceShort = Math.min(sw, sh)

  const preset = EXPORT_RESOLUTION_PRESETS.find((p) => p.id === resolution)
  const canUsePreset =
    preset != null && preset.shortEdge != null && preset.shortEdge <= sourceShort

  const effectiveResolution: ExportResolutionId = canUsePreset ? preset.id : 'source'
  const targetShort = canUsePreset && preset.shortEdge != null ? preset.shortEdge : sourceShort

  const ratio = getAspectRatioNumeric(aspectRatio, sw, sh)

  const rawW = ratio >= 1 ? targetShort * ratio : targetShort
  const rawH = ratio >= 1 ? targetShort : targetShort / ratio

  const width = Math.max(2, Math.round(rawW / 2) * 2)
  const height = Math.max(2, Math.round(rawH / 2) * 2)

  return {
    width,
    height,
    shortEdge: Math.min(width, height),
    effectiveResolution,
  }
}

export interface CaptionGroup {
  id: string
  words: TranscriptToken[]
  start: number
  end: number
}

/**
 * Groups kept words into visual caption chunks of N words, breaking on
 * sentence punctuation or long pauses (>0.45s).
 */
export function buildCaptionGroups(
  tokens: TranscriptToken[],
  wordsPerLine: number
): CaptionGroup[] {
  const keptWords = tokens.filter(
    (t) => t.kind === 'word' && !t.deleted && !t.text.startsWith('[Speech ')
  )
  const groups: CaptionGroup[] = []
  let current: TranscriptToken[] = []

  const flush = () => {
    if (current.length === 0) return
    groups.push({
      id: current[0].id,
      words: current,
      start: current[0].start,
      end: current[current.length - 1].end,
    })
    current = []
  }

  for (let i = 0; i < keptWords.length; i++) {
    const word = keptWords[i]
    const prev = current[current.length - 1]
    const gap = prev ? word.start - prev.end : 0

    if (current.length > 0 && (current.length >= wordsPerLine || gap > 0.45)) {
      flush()
    }

    current.push(word)

    if (/[.!?]$/.test(word.text) && current.length >= Math.min(2, wordsPerLine)) {
      flush()
    }
  }

  flush()
  return groups
}

export function applyTextCase(text: string, mode: TextCaseMode): string {
  if (mode === 'upper') return text.toUpperCase()
  if (mode === 'lower') return text.toLowerCase()
  if (mode === 'title') {
    return text.replace(
      /\b([a-zA-Z])([a-zA-Z']*)/g,
      (_, first: string, rest: string) => first.toUpperCase() + rest.toLowerCase()
    )
  }
  return text
}

/**
 * Merges global caption styling with any per-caption-block override (when Apply-to-all was off).
 */
export function resolveEffectiveCaptionStyle(
  captions: CaptionSettings,
  groupId: string
): TextStyleCore {
  const ov = captions.groupOverrides?.[groupId]
  if (!ov) return captions
  return {
    ...captions,
    ...ov,
    motion: ov.motion
      ? { ...(captions.motion ?? { inPreset: 'none', outPreset: 'none', loopPreset: 'none', inDuration: 0.35, outDuration: 0.28, loopSpeed: 1 }), ...ov.motion }
      : captions.motion,
    bubble: ov.bubble
      ? { ...(captions.bubble ?? { id: 'none', fillColor: '#FFFFFF', strokeColor: '#090A0F', strokeWidth: 4, opacity: 96, padX: 28, padY: 18, flipX: false }), ...ov.bubble }
      : captions.bubble,
    stroke: ov.stroke ? { ...captions.stroke, ...ov.stroke } : captions.stroke,
    background: ov.background
      ? { ...captions.background, ...ov.background }
      : captions.background,
    glow: ov.glow ? { ...captions.glow, ...ov.glow } : captions.glow,
    shadow: ov.shadow ? { ...captions.shadow, ...ov.shadow } : captions.shadow,
    curve: ov.curve ? { ...captions.curve, ...ov.curve } : captions.curve,
  }
}

export interface CurvedCharPlacement {
  char: string
  x: number
  y: number
  angle: number // radians
}

/**
 * Pure geometry helper computing per-character positions & tangent rotations
 * along a circular arc. strength in [-100, 100]: positive curves upward (arch),
 * negative curves downward (smile).
 */
export function computeCurvedCharPlacements(
  chars: string[],
  charWidths: number[],
  letterSpacing: number,
  strength: number
): CurvedCharPlacement[] {
  if (chars.length === 0) return []
  const clamped = Math.max(-100, Math.min(100, strength))
  const totalWidth =
    charWidths.reduce((acc, w) => acc + w, 0) +
    Math.max(0, chars.length - 1) * letterSpacing

  if (Math.abs(clamped) < 0.5 || totalWidth <= 1) {
    let cursor = -totalWidth / 2
    return chars.map((char, i) => {
      const w = charWidths[i] ?? 0
      const x = cursor + w / 2
      cursor += w + letterSpacing
      return { char, x, y: 0, angle: 0 }
    })
  }

  // Max sweep is ~300 degrees (5.2 rad) at |strength| = 100
  const maxSweepRad = (Math.abs(clamped) / 100) * Math.PI * 1.65
  const radius = Math.max(40, totalWidth / maxSweepRad)
  const sign = clamped > 0 ? 1 : -1

  let cursor = -totalWidth / 2
  return chars.map((char, i) => {
    const w = charWidths[i] ?? 0
    const arcOffset = cursor + w / 2
    cursor += w + letterSpacing
    const theta = (arcOffset / radius) * sign
    // For positive strength (arch), center of circle sits below text at y = +radius
    const x = Math.sin(theta) * radius * sign
    const y = (radius - Math.cos(theta) * radius) * sign
    return {
      char,
      x,
      y,
      angle: theta,
    }
  })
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

function fontWeightToCss(weight: FontWeightMode): string {
  if (weight === 'normal') return '400'
  if (weight === 'bold') return '700'
  return '900'
}

function measureWithTracking(
  ctx: CanvasRenderingContext2D,
  text: string,
  trackingPx: number
): number {
  if (!text) return 0
  const base = ctx.measureText(text).width
  if (Math.abs(trackingPx) < 0.05 || text.length <= 1) return base
  return base + (text.length - 1) * trackingPx
}

function drawTextWithTracking(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  trackingPx: number,
  mode: 'fill' | 'stroke'
): void {
  if (!text) return
  if (Math.abs(trackingPx) < 0.05 || text.length <= 1) {
    if (mode === 'stroke') ctx.strokeText(text, centerX, y)
    else ctx.fillText(text, centerX, y)
    return
  }

  const chars = Array.from(text)
  const widths = chars.map((c) => ctx.measureText(c).width)
  const totalW =
    widths.reduce((a, b) => a + b, 0) + (chars.length - 1) * trackingPx
  let x = centerX - totalW / 2
  for (let i = 0; i < chars.length; i++) {
    const cx = x + widths[i] / 2
    if (mode === 'stroke') ctx.strokeText(chars[i], cx, y)
    else ctx.fillText(chars[i], cx, y)
    x += widths[i] + trackingPx
  }
}

interface MotionTransform {
  scale: number
  offsetX: number
  offsetY: number
  opacity: number
  glowBoost: number
}

function evaluateAnimationMotion(
  animation: CaptionAnimationId,
  elapsedSec: number,
  fontSize: number
): MotionTransform {
  const t = Math.max(0, elapsedSec)
  switch (animation) {
    case 'pop': {
      const pop = 1 + 0.16 * Math.exp(-t * 14) + 0.05
      return { scale: pop, offsetX: 0, offsetY: 0, opacity: 1, glowBoost: 0 }
    }
    case 'bounce': {
      const p = Math.min(1, t / 0.24)
      const dy = -Math.sin(p * Math.PI) * fontSize * 0.22 * (1 - p * 0.4)
      const sc = 1 + 0.1 * Math.exp(-t * 10)
      return { scale: sc, offsetX: 0, offsetY: dy, opacity: 1, glowBoost: 0 }
    }
    case 'elastic': {
      const p = Math.min(1, t / 0.36)
      const sc = Math.max(0.35, 0.45 + 0.63 * EASINGS.easeOutElasticSoft(p))
      return { scale: sc, offsetX: 0, offsetY: 0, opacity: Math.min(1, p * 4), glowBoost: 0 }
    }
    case 'slide-up': {
      const p = Math.min(1, t / 0.16)
      const ease = 1 - Math.pow(1 - p, 3)
      return {
        scale: 1,
        offsetX: 0,
        offsetY: (1 - ease) * fontSize * 0.32,
        opacity: 0.25 + 0.75 * ease,
        glowBoost: 0,
      }
    }
    case 'zoom': {
      const p = Math.min(1, t / 0.15)
      const ease = 1 - Math.pow(1 - p, 3)
      return {
        scale: 0.72 + 0.34 * ease,
        offsetX: 0,
        offsetY: 0,
        opacity: Math.min(1, 0.3 + ease * 0.7),
        glowBoost: 0,
      }
    }
    case 'fade': {
      const p = Math.min(1, t / 0.18)
      return { scale: 1, offsetX: 0, offsetY: 0, opacity: 0.2 + 0.8 * p, glowBoost: 0 }
    }
    case 'glow-pulse': {
      const pulse = 0.5 + 0.5 * Math.sin(t * 9)
      return { scale: 1.04, offsetX: 0, offsetY: 0, opacity: 1, glowBoost: 12 * pulse }
    }
    case 'wave': {
      const dy = Math.sin(t * Math.PI * 3.4) * fontSize * 0.14
      return { scale: 1.04, offsetX: 0, offsetY: dy, opacity: 1, glowBoost: 0 }
    }
    case 'glitch': {
      const phase = Math.floor(t * 22)
      const seed = Math.sin(phase * 12.9898) * 43758.5453
      const r = seed - Math.floor(seed)
      const jitterX = r > 0.45 ? (r - 0.5) * fontSize * 0.24 : 0
      return { scale: 1.04, offsetX: jitterX, offsetY: 0, opacity: 1, glowBoost: 8 }
    }
    case 'karaoke-pill': {
      const pop = 1 + 0.12 * Math.exp(-t * 14) + 0.04
      return { scale: pop, offsetX: 0, offsetY: 0, opacity: 1, glowBoost: 0 }
    }
    case 'typewriter':
    case 'none':
    default:
      return { scale: 1, offsetX: 0, offsetY: 0, opacity: 1, glowBoost: 0 }
  }
}

let cachedBlendCanvas: HTMLCanvasElement | null = null
let cachedVideoStageCanvas: HTMLCanvasElement | null = null
let cachedTransitionInCanvas: HTMLCanvasElement | null = null

export interface TransitionBlendInput {
  fromFrame: CanvasImageSource
  transitionId: TransitionId
  /** Eased transition progress in [0, 1] */
  progress: number
}

/**
 * Renders ONLY the video layer (transform + crop + color grade + mask) onto `targetCtx`.
 * Used to capture outgoing/incoming clip frames for A -> B transitions.
 */
export function renderVideoLayerToCanvas(
  targetCtx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  activeSegment: KeptSegment | null,
  framing: FramingSettings,
  editedTime: number,
  activeVideoClip?: VideoClip | null,
  clipLocalTime = 0,
  lutsById?: Record<string, LutAsset>,
  colorCompareMode: 'graded' | 'original' | 'split' = 'graded'
): void {
  const cw = targetCtx.canvas.width
  const ch = targetCtx.canvas.height
  targetCtx.fillStyle = '#050608'
  targetCtx.fillRect(0, 0, cw, ch)

  const vw = video.videoWidth || 1280
  const vh = video.videoHeight || 720

  const resolvedTransform = resolveClipTransformAtTime(activeVideoClip, clipLocalTime)
  const geom = computeVideoDrawGeometry(
    vw,
    vh,
    cw,
    ch,
    framing,
    activeSegment,
    resolvedTransform,
    activeVideoClip?.crop
  )

  const drawTransformedVideo = (ctx2: CanvasRenderingContext2D) => {
    ctx2.save()
    ctx2.globalAlpha = geom.opacity
    ctx2.imageSmoothingEnabled = true
    ctx2.imageSmoothingQuality = 'high'
    ctx2.translate(geom.centerX, geom.centerY)
    if (Math.abs(geom.rotationDeg) > 0.01) {
      ctx2.rotate((geom.rotationDeg * Math.PI) / 180)
    }
    ctx2.scale(
      geom.scaleX * (geom.flipH ? -1 : 1),
      geom.scaleY * (geom.flipV ? -1 : 1)
    )
    ctx2.drawImage(
      video,
      geom.sx,
      geom.sy,
      geom.sw,
      geom.sh,
      -geom.dw / 2,
      -geom.dh / 2,
      geom.dw,
      geom.dh
    )
    ctx2.restore()
  }

  const colorGrade = activeVideoClip?.colorGrade
  const hasActiveGrade =
    Boolean(colorGrade) &&
    !isColorGradeNeutral(colorGrade) &&
    colorCompareMode !== 'original'
  const mask = activeVideoClip?.mask
  const hasActiveMask = isMaskActive(mask)

  if (!hasActiveGrade && !hasActiveMask) {
    drawTransformedVideo(targetCtx)
    return
  }

  if (typeof document === 'undefined') {
    drawTransformedVideo(targetCtx)
    return
  }

  if (!cachedVideoStageCanvas) {
    cachedVideoStageCanvas = document.createElement('canvas')
  }
  if (
    cachedVideoStageCanvas.width !== cw ||
    cachedVideoStageCanvas.height !== ch
  ) {
    cachedVideoStageCanvas.width = cw
    cachedVideoStageCanvas.height = ch
  }
  const stageCtx = cachedVideoStageCanvas.getContext('2d')
  if (!stageCtx) {
    drawTransformedVideo(targetCtx)
    return
  }

  stageCtx.clearRect(0, 0, cw, ch)
  drawTransformedVideo(stageCtx)

  let videoOutputCanvas: HTMLCanvasElement = cachedVideoStageCanvas
  if (hasActiveGrade && colorGrade) {
    const activeLut =
      colorGrade.lutId && lutsById ? lutsById[colorGrade.lutId] ?? null : null
    const gradedCanvas = applyColorGradeToCanvas(
      cachedVideoStageCanvas,
      colorGrade,
      activeLut,
      editedTime
    )

    if (colorCompareMode === 'split') {
      const halfW = Math.floor(cw / 2)
      targetCtx.save()
      targetCtx.drawImage(cachedVideoStageCanvas, 0, 0, halfW, ch, 0, 0, halfW, ch)
      targetCtx.drawImage(
        gradedCanvas,
        halfW,
        0,
        cw - halfW,
        ch,
        halfW,
        0,
        cw - halfW,
        ch
      )
      targetCtx.strokeStyle = '#C6FF34'
      targetCtx.lineWidth = Math.max(2, cw * 0.0025)
      targetCtx.beginPath()
      targetCtx.moveTo(halfW, 0)
      targetCtx.lineTo(halfW, ch)
      targetCtx.stroke()
      targetCtx.restore()
      if (hasActiveMask && mask) {
        const masked = applyMaskToCanvas(gradedCanvas, mask)
        targetCtx.drawImage(
          masked,
          halfW,
          0,
          cw - halfW,
          ch,
          halfW,
          0,
          cw - halfW,
          ch
        )
      }
      return
    }
    videoOutputCanvas = gradedCanvas
  }

  if (hasActiveMask && mask) {
    videoOutputCanvas = applyMaskToCanvas(videoOutputCanvas, mask)
  }
  targetCtx.drawImage(videoOutputCanvas, 0, 0)
}

/**
 * Composites a single layer onto `targetCtx` with exact CapCut/Photoshop layer
 * blend mode semantics. When `blendMode === 'normal'`, draws directly with zero
 * overhead; otherwise renders the full text+stroke+glow+bubble layer onto a
 * reusable offscreen buffer first so sub-passes never self-blend against each other.
 */
function renderWithLayerBlend(
  targetCtx: CanvasRenderingContext2D,
  blendMode: TextStyleCore['blendMode'],
  drawLayer: (ctx: CanvasRenderingContext2D) => void
): void {
  const compositeOp = toCanvasCompositeOperation(blendMode)
  if (compositeOp === 'source-over' || typeof document === 'undefined') {
    drawLayer(targetCtx)
    return
  }

  const cw = targetCtx.canvas.width
  const ch = targetCtx.canvas.height
  if (!cachedBlendCanvas) {
    cachedBlendCanvas = document.createElement('canvas')
  }
  if (cachedBlendCanvas.width !== cw || cachedBlendCanvas.height !== ch) {
    cachedBlendCanvas.width = cw
    cachedBlendCanvas.height = ch
  }
  const offCtx = cachedBlendCanvas.getContext('2d')
  if (!offCtx) {
    drawLayer(targetCtx)
    return
  }

  offCtx.clearRect(0, 0, cw, ch)
  drawLayer(offCtx)

  targetCtx.save()
  targetCtx.globalCompositeOperation = compositeOp
  targetCtx.drawImage(cachedBlendCanvas, 0, 0)
  targetCtx.restore()
}

/**
 * Renders one video frame + per-clip crop/transform/keyframes + color grading (LUT/Basic/HSL/Curves/Wheels)
 * + shape mask + auto punch-in zoom + styled auto-captions + standalone Text Overlay clips
 * onto any 2D Canvas (100% WYSIWYG between live preview & MP4 export).
 */
export function renderCompositeFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  sourceTime: number,
  activeSegment: KeptSegment | null,
  captionGroups: CaptionGroup[],
  captions: CaptionSettings,
  framing: FramingSettings,
  editedTime = 0,
  textOverlays: TextOverlayClip[] = [],
  hoverPreviewElapsedSec?: number,
  activeVideoClip?: VideoClip | null,
  clipLocalTime = 0,
  cropPreviewMode = false,
  lutsById?: Record<string, LutAsset>,
  colorCompareMode: 'graded' | 'original' | 'split' = 'graded',
  transitionBlend?: TransitionBlendInput | null
): void {
  const cw = ctx.canvas.width
  const ch = ctx.canvas.height

  // Background fill
  ctx.fillStyle = '#050608'
  ctx.fillRect(0, 0, cw, ch)

  const vw = video.videoWidth || 1280
  const vh = video.videoHeight || 720

  if (cropPreviewMode) {
    // In interactive Crop Mode, show the full uncropped source frame contain-fitted
    // so the user can see and drag all 4 edges freely.
    const containTransform = createDefaultTransform({ fitMode: 'contain' })
    const uncroppedGeom = computeVideoDrawGeometry(
      vw,
      vh,
      cw,
      ch,
      { ...framing, autoPunchZoom: false, panX: 0 },
      null,
      containTransform,
      null
    )
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(
      video,
      uncroppedGeom.sx,
      uncroppedGeom.sy,
      uncroppedGeom.sw,
      uncroppedGeom.sh,
      uncroppedGeom.centerX - uncroppedGeom.dw / 2,
      uncroppedGeom.centerY - uncroppedGeom.dh / 2,
      uncroppedGeom.dw,
      uncroppedGeom.dh
    )
    ctx.restore()
    return
  }

  if (
    transitionBlend &&
    transitionBlend.transitionId !== 'none' &&
    typeof document !== 'undefined'
  ) {
    if (!cachedTransitionInCanvas) {
      cachedTransitionInCanvas = document.createElement('canvas')
    }
    if (
      cachedTransitionInCanvas.width !== cw ||
      cachedTransitionInCanvas.height !== ch
    ) {
      cachedTransitionInCanvas.width = cw
      cachedTransitionInCanvas.height = ch
    }
    const inCtx = cachedTransitionInCanvas.getContext('2d')
    if (inCtx) {
      renderVideoLayerToCanvas(
        inCtx,
        video,
        activeSegment,
        framing,
        editedTime,
        activeVideoClip,
        clipLocalTime,
        lutsById,
        colorCompareMode
      )
      renderTransitionCanvas(
        ctx,
        transitionBlend.fromFrame,
        cachedTransitionInCanvas,
        transitionBlend.transitionId,
        transitionBlend.progress,
        cw,
        ch
      )
    } else {
      renderVideoLayerToCanvas(
        ctx,
        video,
        activeSegment,
        framing,
        editedTime,
        activeVideoClip,
        clipLocalTime,
        lutsById,
        colorCompareMode
      )
    }
  } else {
    renderVideoLayerToCanvas(
      ctx,
      video,
      activeSegment,
      framing,
      editedTime,
      activeVideoClip,
      clipLocalTime,
      lutsById,
      colorCompareMode
    )
  }

  // 1. Render Auto-Captions if enabled
  if (captions.enabled) {
    let activeGroup: CaptionGroup | undefined
    for (let i = 0; i < captionGroups.length; i++) {
      const g = captionGroups[i]
      const next = captionGroups[i + 1]
      const effectiveStart = g.start - 0.03
      const effectiveEnd = next
        ? Math.min(g.end + 0.14, next.start - 0.01)
        : g.end + 0.14
      if (sourceTime >= effectiveStart && sourceTime <= effectiveEnd) {
        activeGroup = g
        break
      }
    }
    if (activeGroup) {
      const effectiveStyle = resolveEffectiveCaptionStyle(captions, activeGroup.id)
      renderWithLayerBlend(ctx, effectiveStyle.blendMode, (layerCtx) =>
        drawStyledCaptionGroup(
          layerCtx,
          activeGroup,
          sourceTime,
          effectiveStyle,
          captions.showEmojis,
          hoverPreviewElapsedSec
        )
      )
    }
  }

  // 2. Render Standalone Text Overlays active at editedTime
  for (const overlay of textOverlays) {
    if (editedTime >= overlay.timelineStart && editedTime <= overlay.timelineEnd) {
      renderWithLayerBlend(ctx, overlay.style.blendMode, (layerCtx) =>
        drawTextOverlayClip(layerCtx, overlay, editedTime, hoverPreviewElapsedSec)
      )
    }
  }
}

function drawStyledCaptionGroup(
  ctx: CanvasRenderingContext2D,
  group: CaptionGroup,
  sourceTime: number,
  style: TextStyleCore,
  showEmojis: boolean,
  hoverPreviewElapsedSec?: number
): void {
  const cw = ctx.canvas.width
  const ch = ctx.canvas.height
  const minDim = Math.min(cw, ch)
  const scaleFactor = minDim / 720
  const basePx = minDim * 0.068 * (style.fontSize / 100)

  const fontWeight = fontWeightToCss(style.fontWeight)
  const fontStyle = style.italic ? 'italic' : 'normal'
  const trackingPx = style.letterSpacing * scaleFactor

  // Active word index
  let activeIdx = group.words.findIndex(
    (w) => sourceTime >= w.start - 0.02 && sourceTime <= w.end + 0.04
  )
  if (activeIdx === -1) {
    for (let i = group.words.length - 1; i >= 0; i--) {
      if (sourceTime >= group.words[i].start) {
        activeIdx = i
        break
      }
    }
    if (activeIdx === -1) activeIdx = 0
  }

  // Typewriter reveals words up to activeIdx
  const visibleWords =
    style.animation === 'typewriter'
      ? group.words.slice(0, activeIdx + 1)
      : group.words

  if (visibleWords.length === 0) return

  // Optional smart emoji above active caption group
  let matchedEmoji = ''
  if (showEmojis) {
    for (const w of group.words) {
      const clean = w.text.toLowerCase().replace(/[^a-z]/g, '')
      if (KEYWORD_EMOJIS[clean]) {
        matchedEmoji = KEYWORD_EMOJIS[clean]
        break
      }
    }
  }

  const labels = visibleWords.map((w) => applyTextCase(w.text, style.textCase))

  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, style.opacity / 100))
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'

  const maxLineW = cw * 0.86
  let effectiveFontSize = basePx
  ctx.font = `${fontStyle} ${fontWeight} ${effectiveFontSize}px ${style.fontFamily}`

  const widestWord = Math.max(
    1,
    ...labels.map((label) => measureWithTracking(ctx, label, trackingPx) * 1.05)
  )
  if (widestWord > maxLineW) {
    effectiveFontSize = Math.max(14, effectiveFontSize * (maxLineW / widestWord))
    ctx.font = `${fontStyle} ${fontWeight} ${effectiveFontSize}px ${style.fontFamily}`
  }

  const spaceW = Math.max(
    ctx.measureText(' ').width * 1.35 + trackingPx,
    effectiveFontSize * 0.34
  )
  const wordWidths = labels.map((label) =>
    measureWithTracking(ctx, label, trackingPx)
  )

  // Wrap into lines
  const lines: number[][] = [[]]
  let currentLineW = 0
  for (let i = 0; i < labels.length; i++) {
    const w = wordWidths[i]
    if (lines[lines.length - 1].length > 0 && currentLineW + spaceW + w > maxLineW) {
      lines.push([i])
      currentLineW = w
    } else {
      lines[lines.length - 1].push(i)
      currentLineW += (lines[lines.length - 1].length > 1 ? spaceW : 0) + w
    }
  }

  const lineHeight = effectiveFontSize * Math.max(0.85, style.lineHeight)
  const totalBlockH = lines.length * lineHeight
  const anchorX = (style.positionX / 100) * cw
  const anchorY = (style.positionY / 100) * ch

  // Combined Phase 3 In / Loop / Out motion transform
  const groupDuration =
    hoverPreviewElapsedSec !== undefined
      ? 1.6
      : Math.max(0.25, group.end - group.start)
  const groupElapsed =
    hoverPreviewElapsedSec !== undefined
      ? hoverPreviewElapsedSec
      : Math.max(0, sourceTime - group.start)

  const combinedMotion = evaluateCombinedMotion(
    style.motion,
    groupElapsed,
    groupDuration,
    effectiveFontSize
  )

  // Apply anchor transform (position + motion offset + rotation + scale + blur)
  ctx.translate(anchorX + combinedMotion.offsetX, anchorY + combinedMotion.offsetY)
  const totalRot = style.rotation + combinedMotion.rotationDeg
  if (Math.abs(totalRot) > 0.05) {
    ctx.rotate((totalRot * Math.PI) / 180)
  }
  ctx.scale(combinedMotion.scaleX, combinedMotion.scaleY)
  ctx.globalAlpha *= combinedMotion.opacity
  if (combinedMotion.blurPx > 0.25) {
    ctx.filter = `blur(${combinedMotion.blurPx.toFixed(1)}px)`
  }

  // Group-level entrance animation for slide-up/fade/zoom when appropriate
  if (
    style.animation === 'slide-up' ||
    style.animation === 'fade' ||
    style.animation === 'zoom'
  ) {
    const gm = evaluateAnimationMotion(style.animation, groupElapsed, effectiveFontSize)
    ctx.globalAlpha *= gm.opacity
    ctx.translate(gm.offsetX, gm.offsetY)
    ctx.scale(gm.scale, gm.scale)
  }

  const effectiveStyleForGlyphs: TextStyleCore = combinedMotion.colorOverride
    ? { ...style, color: combinedMotion.colorOverride, activeColor: combinedMotion.colorOverride }
    : style

  const startY = -totalBlockH / 2 + lineHeight / 2

  // Draw optional emoji above block
  if (matchedEmoji) {
    ctx.save()
    ctx.font = `${Math.round(effectiveFontSize * 1.02)}px 'Segoe UI Emoji', 'Apple Color Emoji', sans-serif`
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 12
    ctx.fillText(matchedEmoji, 0, startY - lineHeight * 0.92)
    ctx.restore()
  }

  const lineWidths = lines.map(
    (lineIndices) =>
      lineIndices.reduce((acc, idx) => acc + wordWidths[idx], 0) +
      Math.max(0, lineIndices.length - 1) * spaceW
  )
  const maxRenderedLineW = Math.max(1, ...lineWidths)

  const getLineStartX = (lineW: number) => {
    if (style.textAlign === 'left') return -maxRenderedLineW / 2
    if (style.textAlign === 'right') return maxRenderedLineW / 2 - lineW
    return -lineW / 2
  }

  const hasBubble = Boolean(style.bubble && style.bubble.id !== 'none')

  // Curved / Arc Text Mode (only when Background & Speech Bubble are disabled)
  if (
    style.curve.enabled &&
    !style.background.enabled &&
    !hasBubble &&
    Math.abs(style.curve.strength) >= 0.5
  ) {
    const fullText = labels.join(' ')
    const chars = Array.from(fullText)
    ctx.font = `${fontStyle} ${fontWeight} ${effectiveFontSize}px ${style.fontFamily}`
    const charWidths = chars.map((c) => ctx.measureText(c).width)
    const placements = computeCurvedCharPlacements(
      chars,
      charWidths,
      trackingPx,
      style.curve.strength
    )

    // Determine character range of active word so active highlight works on curved text too!
    let activeCharStart = 0
    let activeCharEnd = 0
    let cursor = 0
    labels.forEach((lbl, idx) => {
      if (idx === activeIdx) {
        activeCharStart = cursor
        activeCharEnd = cursor + Array.from(lbl).length
      }
      cursor += Array.from(lbl).length + 1
    })

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i]
      const isCharActive = i >= activeCharStart && i < activeCharEnd
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.angle)
      ctx.font = `${fontStyle} ${fontWeight} ${effectiveFontSize}px ${style.fontFamily}`
      renderSingleGlyphOrWord(
        ctx,
        p.char,
        effectiveFontSize,
        0,
        scaleFactor,
        effectiveStyleForGlyphs,
        isCharActive,
        0
      )
      ctx.restore()
    }
    ctx.restore()
    return
  }

  // Vector Speech Bubble (Phase 3)
  if (hasBubble && style.bubble) {
    drawSpeechBubble(
      ctx,
      style.bubble,
      maxRenderedLineW,
      totalBlockH,
      scaleFactor
    )
  }

  // Background Box or Per-Line Pill
  if (!hasBubble && style.background.enabled) {
    const bg = style.background
    const padX = bg.padX * scaleFactor
    const padY = bg.padY * scaleFactor
    const radius = bg.radius * scaleFactor
    const offX = bg.offsetX * scaleFactor
    const offY = bg.offsetY * scaleFactor
    const bgFill = hexToRgba(bg.color, bg.opacity)

    ctx.save()
    ctx.fillStyle = bgFill
    if (bg.mode === 'box') {
      const boxW = maxRenderedLineW + padX * 2
      const boxH = totalBlockH + padY * 1.4
      roundRect(
        ctx,
        -boxW / 2 + offX,
        -boxH / 2 + offY,
        boxW,
        boxH,
        radius
      )
      ctx.fill()
    } else {
      lines.forEach((_, lineIdx) => {
        const lineW = lineWidths[lineIdx]
        const lx = getLineStartX(lineW)
        const ly = startY + lineIdx * lineHeight
        roundRect(
          ctx,
          lx - padX + offX,
          ly - effectiveFontSize / 2 - padY * 0.55 + offY,
          lineW + padX * 2,
          effectiveFontSize + padY * 1.1,
          radius
        )
        ctx.fill()
      })
    }
    ctx.restore()
  }

  // Draw each word
  lines.forEach((lineIndices, lineIdx) => {
    const lineW = lineWidths[lineIdx]
    let x = getLineStartX(lineW)
    const y = startY + lineIdx * lineHeight

    for (const idx of lineIndices) {
      const label = labels[idx]
      const w = wordWidths[idx]
      const wordCenterX = x + w / 2
      const isActive = idx === activeIdx
      const token = visibleWords[idx]

      const wordElapsed =
        hoverPreviewElapsedSec !== undefined
          ? hoverPreviewElapsedSec % 0.9
          : Math.max(0, sourceTime - token.start)
      const wordMotion =
        isActive &&
        (style.animation === 'pop' ||
          style.animation === 'bounce' ||
          style.animation === 'elastic' ||
          style.animation === 'wave' ||
          style.animation === 'glitch' ||
          style.animation === 'karaoke-pill' ||
          style.animation === 'glow-pulse')
          ? evaluateAnimationMotion(style.animation, wordElapsed, effectiveFontSize)
          : { scale: 1, offsetX: 0, offsetY: 0, opacity: 1, glowBoost: 0 }

      ctx.save()
      ctx.translate(wordCenterX + wordMotion.offsetX, y + wordMotion.offsetY)
      ctx.scale(wordMotion.scale, wordMotion.scale)
      ctx.font = `${fontStyle} ${fontWeight} ${effectiveFontSize}px ${style.fontFamily}`

      // Active highlight pill (karaoke-pill animation)
      if (style.animation === 'karaoke-pill' && isActive) {
        const px = effectiveFontSize * 0.24
        const py = effectiveFontSize * 0.18
        ctx.save()
        ctx.fillStyle = effectiveStyleForGlyphs.activeColor
        ctx.shadowColor = effectiveStyleForGlyphs.activeColor
        ctx.shadowBlur = 16 * scaleFactor
        roundRect(
          ctx,
          -w / 2 - px,
          -effectiveFontSize / 2 - py / 2,
          w + px * 2,
          effectiveFontSize + py,
          effectiveFontSize * 0.24
        )
        ctx.fill()
        ctx.restore()

        // High-contrast dark ink on bright highlight pill
        ctx.fillStyle = '#090A0F'
        drawTextWithTracking(ctx, label, 0, 0, trackingPx, 'fill')
      } else {
        renderSingleGlyphOrWord(
          ctx,
          label,
          effectiveFontSize,
          trackingPx,
          scaleFactor,
          effectiveStyleForGlyphs,
          isActive,
          wordMotion.glowBoost
        )
      }

      // Optional underline
      if (style.underline) {
        const ulY = effectiveFontSize * 0.44
        const ulH = Math.max(2, effectiveFontSize * 0.065)
        ctx.fillStyle = isActive ? style.activeColor : style.color
        ctx.fillRect(-w / 2, ulY, w, ulH)
      }

      ctx.restore()
      x += w + spaceW
    }
  })

  ctx.restore()
}

function renderSingleGlyphOrWord(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number,
  trackingPx: number,
  scaleFactor: number,
  style: TextStyleCore,
  isActive: boolean,
  glowBoost: number
): void {
  const fillColor = isActive ? style.activeColor : style.color

  // 1. Optional Glow pass
  if (style.glow.enabled && style.glow.intensity > 0) {
    ctx.save()
    const glowColor = isActive ? style.activeColor : style.glow.color
    ctx.shadowColor = hexToRgba(glowColor, style.glow.intensity)
    ctx.shadowBlur = (style.glow.range + glowBoost) * scaleFactor
    ctx.fillStyle = fillColor
    drawTextWithTracking(ctx, text, 0, 0, trackingPx, 'fill')
    ctx.restore()
  }

  // 2. Shadow setup
  ctx.save()
  if (style.shadow.enabled && style.shadow.opacity > 0) {
    const rad = (style.shadow.angle * Math.PI) / 180
    ctx.shadowColor = hexToRgba(style.shadow.color, style.shadow.opacity)
    ctx.shadowBlur = style.shadow.blur * scaleFactor
    ctx.shadowOffsetX = Math.cos(rad) * style.shadow.distance * scaleFactor
    ctx.shadowOffsetY = Math.sin(rad) * style.shadow.distance * scaleFactor
  }

  // 3. Optional Stroke pass
  if (style.stroke.enabled && style.stroke.width > 0) {
    ctx.lineJoin = 'round'
    ctx.miterLimit = 2
    ctx.lineWidth = Math.max(1.5, style.stroke.width * (fontSize / 50))
    ctx.strokeStyle = style.stroke.color
    drawTextWithTracking(ctx, text, 0, 0, trackingPx, 'stroke')
    // Avoid doubling shadow onto fill
    ctx.shadowBlur = 0
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 0
  }

  // 4. Fill pass
  ctx.fillStyle = fillColor
  drawTextWithTracking(ctx, text, 0, 0, trackingPx, 'fill')
  ctx.restore()
}

function drawTextOverlayClip(
  ctx: CanvasRenderingContext2D,
  overlay: TextOverlayClip,
  editedTime: number,
  hoverPreviewElapsedSec?: number
): void {
  const raw = overlay.text.trim()
  if (!raw) return
  const style = overlay.style
  const cw = ctx.canvas.width
  const ch = ctx.canvas.height
  const minDim = Math.min(cw, ch)
  const scaleFactor = minDim / 720
  const basePx = minDim * 0.068 * (style.fontSize / 100)
  const fontWeight = fontWeightToCss(style.fontWeight)
  const fontStyle = style.italic ? 'italic' : 'normal'
  const trackingPx = style.letterSpacing * scaleFactor

  const clipDuration =
    hoverPreviewElapsedSec !== undefined
      ? 1.6
      : Math.max(0.25, overlay.timelineEnd - overlay.timelineStart)
  const elapsed =
    hoverPreviewElapsedSec !== undefined
      ? hoverPreviewElapsedSec
      : Math.max(0, editedTime - overlay.timelineStart)

  const motion = evaluateAnimationMotion(style.animation, elapsed, basePx)
  const combinedMotion = evaluateCombinedMotion(
    style.motion,
    elapsed,
    clipDuration,
    basePx
  )

  const transformedLines = raw
    .split('\n')
    .map((line) => applyTextCase(line, style.textCase))

  // Typewriter reveals characters progressively over first 0.8s
  const linesToDraw =
    style.animation === 'typewriter'
      ? (() => {
          const joined = transformedLines.join('\n')
          const ratio = Math.min(1, elapsed / Math.min(0.9, Math.max(0.25, clipDuration)))
          const count = Math.max(1, Math.ceil(joined.length * ratio))
          return joined.slice(0, count).split('\n')
        })()
      : transformedLines

  const kfTransform = resolveTextOverlayTransformAtTime(overlay, elapsed)

  ctx.save()
  ctx.globalAlpha = Math.max(
    0,
    Math.min(1, (kfTransform.opacity / 100) * motion.opacity * combinedMotion.opacity)
  )
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.font = `${fontStyle} ${fontWeight} ${basePx}px ${style.fontFamily}`

  const anchorX = (kfTransform.positionX / 100) * cw
  const anchorY = (kfTransform.positionY / 100) * ch
  ctx.translate(
    anchorX + motion.offsetX + combinedMotion.offsetX,
    anchorY + motion.offsetY + combinedMotion.offsetY
  )
  const totalRot = kfTransform.rotation + combinedMotion.rotationDeg
  if (Math.abs(totalRot) > 0.05) {
    ctx.rotate((totalRot * Math.PI) / 180)
  }
  ctx.scale(
    motion.scale * combinedMotion.scaleX * (kfTransform.scaleX / 100),
    motion.scale * combinedMotion.scaleY * (kfTransform.scaleY / 100)
  )
  if (combinedMotion.blurPx > 0.25) {
    ctx.filter = `blur(${combinedMotion.blurPx.toFixed(1)}px)`
  }

  const effectiveStyleForGlyphs: TextStyleCore = combinedMotion.colorOverride
    ? { ...style, color: combinedMotion.colorOverride }
    : style

  const hasBubble = Boolean(style.bubble && style.bubble.id !== 'none')

  // Curved / Arc Text for single-line overlay
  if (
    style.curve.enabled &&
    !style.background.enabled &&
    !hasBubble &&
    Math.abs(style.curve.strength) >= 0.5
  ) {
    const joined = linesToDraw.join(' ')
    const chars = Array.from(joined)
    const charWidths = chars.map((c) => ctx.measureText(c).width)
    const placements = computeCurvedCharPlacements(
      chars,
      charWidths,
      trackingPx,
      style.curve.strength
    )
    for (const p of placements) {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.rotate(p.angle)
      renderSingleGlyphOrWord(
        ctx,
        p.char,
        basePx,
        0,
        scaleFactor,
        effectiveStyleForGlyphs,
        false,
        motion.glowBoost
      )
      ctx.restore()
    }
    ctx.restore()
    return
  }

  const lineHeight = basePx * Math.max(0.85, style.lineHeight)
  const totalH = linesToDraw.length * lineHeight
  const lineWidths = linesToDraw.map((l) => measureWithTracking(ctx, l, trackingPx))
  const maxW = Math.max(1, ...lineWidths)
  const startY = -totalH / 2 + lineHeight / 2

  const getCenterX = (lw: number) => {
    if (style.textAlign === 'left') return -maxW / 2 + lw / 2
    if (style.textAlign === 'right') return maxW / 2 - lw / 2
    return 0
  }

  if (hasBubble && style.bubble) {
    drawSpeechBubble(ctx, style.bubble, maxW, totalH, scaleFactor)
  }

  if (!hasBubble && style.background.enabled) {
    const bg = style.background
    const padX = bg.padX * scaleFactor
    const padY = bg.padY * scaleFactor
    const radius = bg.radius * scaleFactor
    const offX = bg.offsetX * scaleFactor
    const offY = bg.offsetY * scaleFactor
    ctx.save()
    ctx.fillStyle = hexToRgba(bg.color, bg.opacity)
    if (bg.mode === 'box') {
      roundRect(
        ctx,
        -maxW / 2 - padX + offX,
        -totalH / 2 - padY * 0.7 + offY,
        maxW + padX * 2,
        totalH + padY * 1.4,
        radius
      )
      ctx.fill()
    } else {
      linesToDraw.forEach((_, idx) => {
        const lw = lineWidths[idx]
        const cx = getCenterX(lw)
        const ly = startY + idx * lineHeight
        roundRect(
          ctx,
          cx - lw / 2 - padX + offX,
          ly - basePx / 2 - padY * 0.55 + offY,
          lw + padX * 2,
          basePx + padY * 1.1,
          radius
        )
        ctx.fill()
      })
    }
    ctx.restore()
  }

  linesToDraw.forEach((line, idx) => {
    const lw = lineWidths[idx]
    const cx = getCenterX(lw)
    const ly = startY + idx * lineHeight
    ctx.save()
    ctx.translate(cx, ly)
    renderSingleGlyphOrWord(
      ctx,
      line,
      basePx,
      trackingPx,
      scaleFactor,
      effectiveStyleForGlyphs,
      false,
      motion.glowBoost
    )
    if (style.underline) {
      ctx.fillStyle = effectiveStyleForGlyphs.color
      ctx.fillRect(-lw / 2, basePx * 0.44, lw, Math.max(2, basePx * 0.065))
    }
    ctx.restore()
  })

  ctx.restore()
}

function roundRect(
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
