import type {
  ClipCrop,
  ClipTransform,
  CropAspectPreset,
  CubicBezierControlPoints,
  FramingSettings,
  KeptSegment,
  Keyframe,
  KeyframeEasingId,
  KeyframeProperty,
  TextOverlayClip,
  VideoClip,
} from '../types/editor'

export const KEYFRAME_TIME_TOLERANCE = 0.045

export const DEFAULT_CLIP_TRANSFORM: ClipTransform = {
  positionX: 0,
  positionY: 0,
  scaleX: 100,
  scaleY: 100,
  uniformScale: true,
  rotation: 0,
  opacity: 100,
  flipH: false,
  flipV: false,
  fitMode: 'cover',
}

export const DEFAULT_CLIP_CROP: ClipCrop = {
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
  aspectLock: 'free',
}

export function createDefaultTransform(
  overrides?: Partial<ClipTransform>
): ClipTransform {
  return { ...DEFAULT_CLIP_TRANSFORM, ...overrides }
}

export function createDefaultCrop(overrides?: Partial<ClipCrop>): ClipCrop {
  return { ...DEFAULT_CLIP_CROP, ...overrides }
}

export interface EasingPresetMeta {
  id: KeyframeEasingId
  label: string
  shortLabel: string
  bezier: CubicBezierControlPoints
}

export const EASING_PRESETS: EasingPresetMeta[] = [
  { id: 'linear', label: 'Linear', shortLabel: 'LIN', bezier: [0, 0, 1, 1] },
  { id: 'ease-in', label: 'Ease In', shortLabel: 'IN', bezier: [0.42, 0, 1, 1] },
  { id: 'ease-out', label: 'Ease Out', shortLabel: 'OUT', bezier: [0, 0, 0.58, 1] },
  {
    id: 'ease-in-out',
    label: 'Ease In-Out',
    shortLabel: 'I/O',
    bezier: [0.42, 0, 0.58, 1],
  },
  { id: 'smooth', label: 'Smooth S', shortLabel: 'SMTH', bezier: [0.65, 0, 0.35, 1] },
  {
    id: 'overshoot',
    label: 'Spring Pop',
    shortLabel: 'SPRG',
    bezier: [0.34, 1.56, 0.64, 1],
  },
  { id: 'hold', label: 'Hold (Step)', shortLabel: 'HOLD', bezier: [0, 0, 1, 1] },
  {
    id: 'cubic-bezier',
    label: 'Custom Bezier',
    shortLabel: 'BEZ',
    bezier: [0.25, 0.1, 0.25, 1],
  },
]

export const KEYFRAME_PROPERTY_LABELS: Record<KeyframeProperty, string> = {
  positionX: 'Pos X',
  positionY: 'Pos Y',
  scaleX: 'Scale X',
  scaleY: 'Scale Y',
  rotation: 'Rotation',
  opacity: 'Opacity',
}

export const CROP_ASPECT_PRESETS: {
  id: CropAspectPreset
  label: string
  ratio: number | null
}[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '21:9', label: '21:9', ratio: 21 / 9 },
]

export function getPresetBezier(
  easing: KeyframeEasingId,
  custom?: CubicBezierControlPoints
): CubicBezierControlPoints {
  if (easing === 'cubic-bezier' && custom) return custom
  const found = EASING_PRESETS.find((e) => e.id === easing)
  return found ? found.bezier : [0.42, 0, 0.58, 1]
}

function sampleCurve(p1: number, p2: number, u: number): number {
  const c = 3 * p1
  const b = 3 * (p2 - p1) - c
  const a = 1 - c - b
  return ((a * u + b) * u + c) * u
}

function sampleCurveDerivative(p1: number, p2: number, u: number): number {
  const c = 3 * p1
  const b = 3 * (p2 - p1) - c
  const a = 1 - c - b
  return (3 * a * u + 2 * b) * u + c
}

/**
 * Solves cubic-bezier(x1, y1, x2, y2) for a given normalized progress x in [0, 1]
 * using Newton-Raphson iteration with bisection fallback. Supports overshoot y < 0 or y > 1.
 */
export function solveCubicBezier(
  x: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  if (x1 === y1 && x2 === y2) return x

  const cx1 = Math.max(0, Math.min(1, x1))
  const cx2 = Math.max(0, Math.min(1, x2))

  let u = x
  for (let i = 0; i < 6; i++) {
    const err = sampleCurve(cx1, cx2, u) - x
    if (Math.abs(err) < 1e-6) {
      return sampleCurve(y1, y2, u)
    }
    const d = sampleCurveDerivative(cx1, cx2, u)
    if (Math.abs(d) < 1e-6) break
    u -= err / d
    if (u < 0 || u > 1) break
  }

  // Bisection fallback guarantees convergence for steep curves
  let lo = 0
  let hi = 1
  u = x
  for (let i = 0; i < 14; i++) {
    const cur = sampleCurve(cx1, cx2, u)
    if (Math.abs(cur - x) < 1e-5) break
    if (cur < x) lo = u
    else hi = u
    u = (lo + hi) * 0.5
  }

  return sampleCurve(y1, y2, u)
}

export function evaluateEasing(
  easing: KeyframeEasingId,
  progress: number,
  customBezier?: CubicBezierControlPoints
): number {
  const t = Math.max(0, Math.min(1, progress))
  if (easing === 'linear') return t
  if (easing === 'hold') return t >= 1 ? 1 : 0
  const [x1, y1, x2, y2] = getPresetBezier(easing, customBezier)
  return solveCubicBezier(t, x1, y1, x2, y2)
}

/**
 * Evaluates a single animated numeric property at clip-local time.
 */
export function evaluateKeyframedProperty(
  keyframes: Keyframe[] | undefined,
  property: KeyframeProperty,
  clipLocalTime: number,
  fallbackValue: number
): number {
  if (!keyframes || keyframes.length === 0) return fallbackValue
  const propKfs = keyframes
    .filter((k) => k.property === property)
    .sort((a, b) => a.time - b.time)
  if (propKfs.length === 0) return fallbackValue

  const t = Math.max(0, clipLocalTime)
  if (t <= propKfs[0].time) return propKfs[0].value
  if (t >= propKfs[propKfs.length - 1].time) {
    return propKfs[propKfs.length - 1].value
  }

  for (let i = 0; i < propKfs.length - 1; i++) {
    const k0 = propKfs[i]
    const k1 = propKfs[i + 1]
    if (t >= k0.time && t <= k1.time) {
      const span = k1.time - k0.time
      if (span <= 1e-5) return k1.value
      const rawProgress = (t - k0.time) / span
      const eased = evaluateEasing(k0.easing, rawProgress, k0.bezier)
      return k0.value + (k1.value - k0.value) * eased
    }
  }

  return propKfs[propKfs.length - 1].value
}

export function resolveClipTransformAtTime(
  clip: Pick<VideoClip, 'transform' | 'keyframes'> | null | undefined,
  clipLocalTime: number
): ClipTransform {
  const base = createDefaultTransform(clip?.transform)
  const kfs = clip?.keyframes
  if (!kfs || kfs.length === 0) return base

  return {
    ...base,
    positionX: evaluateKeyframedProperty(kfs, 'positionX', clipLocalTime, base.positionX),
    positionY: evaluateKeyframedProperty(kfs, 'positionY', clipLocalTime, base.positionY),
    scaleX: Math.max(
      1,
      evaluateKeyframedProperty(kfs, 'scaleX', clipLocalTime, base.scaleX)
    ),
    scaleY: Math.max(
      1,
      evaluateKeyframedProperty(kfs, 'scaleY', clipLocalTime, base.scaleY)
    ),
    rotation: evaluateKeyframedProperty(kfs, 'rotation', clipLocalTime, base.rotation),
    opacity: Math.max(
      0,
      Math.min(100, evaluateKeyframedProperty(kfs, 'opacity', clipLocalTime, base.opacity))
    ),
  }
}

export interface ResolvedTextOverlayTransform {
  positionX: number
  positionY: number
  scaleX: number
  scaleY: number
  rotation: number
  opacity: number
}

export function resolveTextOverlayTransformAtTime(
  overlay: TextOverlayClip,
  clipLocalTime: number
): ResolvedTextOverlayTransform {
  const kfs = overlay.keyframes
  const basePosX = overlay.style.positionX
  const basePosY = overlay.style.positionY
  const baseRot = overlay.style.rotation
  const baseOp = overlay.style.opacity

  if (!kfs || kfs.length === 0) {
    return {
      positionX: basePosX,
      positionY: basePosY,
      scaleX: 100,
      scaleY: 100,
      rotation: baseRot,
      opacity: baseOp,
    }
  }

  return {
    positionX: evaluateKeyframedProperty(kfs, 'positionX', clipLocalTime, basePosX),
    positionY: evaluateKeyframedProperty(kfs, 'positionY', clipLocalTime, basePosY),
    scaleX: Math.max(10, evaluateKeyframedProperty(kfs, 'scaleX', clipLocalTime, 100)),
    scaleY: Math.max(10, evaluateKeyframedProperty(kfs, 'scaleY', clipLocalTime, 100)),
    rotation: evaluateKeyframedProperty(kfs, 'rotation', clipLocalTime, baseRot),
    opacity: Math.max(
      0,
      Math.min(100, evaluateKeyframedProperty(kfs, 'opacity', clipLocalTime, baseOp))
    ),
  }
}

export function normalizeCrop(crop?: Partial<ClipCrop> | null): ClipCrop {
  const base = createDefaultCrop(crop ?? undefined)
  let left = Math.max(0, Math.min(0.92, base.left))
  let right = Math.max(0, Math.min(0.92, base.right))
  let top = Math.max(0, Math.min(0.92, base.top))
  let bottom = Math.max(0, Math.min(0.92, base.bottom))

  const minSpan = 0.08
  if (left + right > 1 - minSpan) {
    const excess = left + right - (1 - minSpan)
    left = Math.max(0, left - excess * 0.5)
    right = Math.max(0, right - excess * 0.5)
  }
  if (top + bottom > 1 - minSpan) {
    const excess = top + bottom - (1 - minSpan)
    top = Math.max(0, top - excess * 0.5)
    bottom = Math.max(0, bottom - excess * 0.5)
  }

  return {
    left: Math.round(left * 10000) / 10000,
    top: Math.round(top * 10000) / 10000,
    right: Math.round(right * 10000) / 10000,
    bottom: Math.round(bottom * 10000) / 10000,
    aspectLock: base.aspectLock,
  }
}

export function isCropDefault(crop?: ClipCrop | null): boolean {
  if (!crop) return true
  return (
    crop.left < 0.001 &&
    crop.top < 0.001 &&
    crop.right < 0.001 &&
    crop.bottom < 0.001
  )
}

export function isTransformDefault(t?: ClipTransform | null): boolean {
  if (!t) return true
  return (
    Math.abs(t.positionX) < 0.05 &&
    Math.abs(t.positionY) < 0.05 &&
    Math.abs(t.scaleX - 100) < 0.05 &&
    Math.abs(t.scaleY - 100) < 0.05 &&
    Math.abs(t.rotation) < 0.05 &&
    Math.abs(t.opacity - 100) < 0.05 &&
    !t.flipH &&
    !t.flipV &&
    t.fitMode === 'cover'
  )
}

/**
 * Computes a centered crop matching the requested aspect ratio inside a source video of (vw x vh).
 */
export function applyCropAspectPreset(
  current: ClipCrop | undefined,
  preset: CropAspectPreset,
  sourceWidth: number,
  sourceHeight: number
): ClipCrop {
  const norm = normalizeCrop(current)
  if (preset === 'free') {
    return { ...norm, aspectLock: 'free' }
  }
  const meta = CROP_ASPECT_PRESETS.find((p) => p.id === preset)
  const targetRatio = meta?.ratio
  if (!targetRatio || sourceWidth <= 0 || sourceHeight <= 0) {
    return { ...norm, aspectLock: preset }
  }

  const srcRatio = sourceWidth / sourceHeight
  if (srcRatio > targetRatio) {
    // Crop left & right equally
    const keptFracW = Math.min(1, targetRatio / srcRatio)
    const insetX = (1 - keptFracW) / 2
    return normalizeCrop({
      left: insetX,
      right: insetX,
      top: 0,
      bottom: 0,
      aspectLock: preset,
    })
  } else {
    // Crop top & bottom equally
    const keptFracH = Math.min(1, srcRatio / targetRatio)
    const insetY = (1 - keptFracH) / 2
    return normalizeCrop({
      left: 0,
      right: 0,
      top: insetY,
      bottom: insetY,
      aspectLock: preset,
    })
  }
}

export interface VideoDrawGeometry {
  // Source rectangle in original video pixels
  sx: number
  sy: number
  sw: number
  sh: number
  // Base destination size on canvas before clip scale/rotation
  dw: number
  dh: number
  // Canvas center after clip positionX/positionY
  centerX: number
  centerY: number
  scaleX: number
  scaleY: number
  rotationDeg: number
  flipH: boolean
  flipV: boolean
  opacity: number
}

/**
 * Shared pure geometry calculation used by both Canvas rendering (`renderCompositeFrame`)
 * and the interactive Transform/Crop gizmo overlay in `VideoPreview`.
 */
export function computeVideoDrawGeometry(
  vw: number,
  vh: number,
  cw: number,
  ch: number,
  framing: FramingSettings,
  activeSegment: KeptSegment | null,
  transform: ClipTransform,
  crop?: ClipCrop | null
): VideoDrawGeometry {
  const safeVw = Math.max(2, vw || 1280)
  const safeVh = Math.max(2, vh || 720)
  const normCrop = normalizeCrop(crop)

  // 1. User clip crop in source video pixel coordinates
  const userCropX = safeVw * normCrop.left
  const userCropY = safeVh * normCrop.top
  const userCropW = Math.max(2, safeVw * (1 - normCrop.left - normCrop.right))
  const userCropH = Math.max(2, safeVh * (1 - normCrop.top - normCrop.bottom))

  const croppedRatio = userCropW / userCropH
  const canvasRatio = cw / ch

  let sx = userCropX
  let sy = userCropY
  let sw = userCropW
  let sh = userCropH
  let dw = cw
  let dh = ch

  if (transform.fitMode === 'cover') {
    // Cover-fit: crop source to match canvas aspect ratio, honoring framing.panX
    if (croppedRatio > canvasRatio) {
      sw = userCropH * canvasRatio
      sh = userCropH
    } else {
      sw = userCropW
      sh = userCropW / canvasRatio
    }
    const maxShiftX = Math.max(0, userCropW - sw)
    const panFraction = (framing.panX + 50) / 100
    sx = userCropX + maxShiftX * panFraction
    sy = userCropY + Math.max(0, (userCropH - sh) / 2)
  } else if (transform.fitMode === 'contain') {
    // Contain-fit: show entire cropped source inside canvas (letterbox/pillarbox)
    if (croppedRatio > canvasRatio) {
      dw = cw
      dh = cw / croppedRatio
    } else {
      dh = ch
      dw = ch * croppedRatio
    }
  }
  // 'fill' stretches userCropW x userCropH to cw x ch

  // 2. Alternating auto punch-in zoom on odd jump-cut segments
  const shouldZoom =
    framing.autoPunchZoom &&
    activeSegment !== null &&
    activeSegment.cutIndex % 2 === 1
  const punchZoom = shouldZoom ? framing.zoomAmount : 1

  if (punchZoom > 1.001) {
    const zoomedW = sw / punchZoom
    const zoomedH = sh / punchZoom
    sx += (sw - zoomedW) / 2
    sy += (sh - zoomedH) / 2
    sw = zoomedW
    sh = zoomedH
  }

  return {
    sx,
    sy,
    sw,
    sh,
    dw,
    dh,
    centerX: cw / 2 + (transform.positionX / 100) * cw,
    centerY: ch / 2 + (transform.positionY / 100) * ch,
    scaleX: Math.max(0.01, transform.scaleX / 100),
    scaleY: Math.max(0.01, transform.scaleY / 100),
    rotationDeg: transform.rotation,
    flipH: transform.flipH,
    flipV: transform.flipV,
    opacity: Math.max(0, Math.min(1, transform.opacity / 100)),
  }
}

// ---------------------------------------------------------------------------
// Keyframe CRUD & Navigation Helpers
// ---------------------------------------------------------------------------

export function findKeyframeAtTime(
  keyframes: Keyframe[] | undefined,
  property: KeyframeProperty,
  time: number,
  tolerance = KEYFRAME_TIME_TOLERANCE
): Keyframe | undefined {
  if (!keyframes) return undefined
  return keyframes.find(
    (k) => k.property === property && Math.abs(k.time - time) <= tolerance
  )
}

export function hasKeyframesForProperty(
  keyframes: Keyframe[] | undefined,
  property: KeyframeProperty
): boolean {
  if (!keyframes || keyframes.length === 0) return false
  return keyframes.some((k) => k.property === property)
}

export function upsertKeyframe(
  keyframes: Keyframe[] | undefined,
  property: KeyframeProperty,
  time: number,
  value: number,
  easing: KeyframeEasingId = 'ease-in-out',
  bezier?: CubicBezierControlPoints
): Keyframe[] {
  const list = [...(keyframes ?? [])]
  const clampedTime = Math.max(0, Math.round(time * 1000) / 1000)
  const existingIdx = list.findIndex(
    (k) =>
      k.property === property &&
      Math.abs(k.time - clampedTime) <= KEYFRAME_TIME_TOLERANCE
  )

  if (existingIdx !== -1) {
    const prev = list[existingIdx]
    list[existingIdx] = {
      ...prev,
      value,
      easing: prev.easing,
      bezier: prev.bezier,
    }
  } else {
    list.push({
      id: `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: clampedTime,
      property,
      value,
      easing,
      bezier: easing === 'cubic-bezier' ? bezier ?? [0.25, 0.1, 0.25, 1] : undefined,
    })
  }

  return list.sort((a, b) => a.time - b.time)
}

export function removeKeyframe(
  keyframes: Keyframe[] | undefined,
  keyframeId: string
): Keyframe[] {
  return (keyframes ?? []).filter((k) => k.id !== keyframeId)
}

export function removeKeyframeAtTime(
  keyframes: Keyframe[] | undefined,
  property: KeyframeProperty,
  time: number,
  tolerance = KEYFRAME_TIME_TOLERANCE
): Keyframe[] {
  return (keyframes ?? []).filter(
    (k) =>
      !(k.property === property && Math.abs(k.time - time) <= tolerance)
  )
}

export function updateKeyframeEasing(
  keyframes: Keyframe[] | undefined,
  keyframeId: string,
  easing: KeyframeEasingId,
  bezier?: CubicBezierControlPoints
): Keyframe[] {
  return (keyframes ?? []).map((k) =>
    k.id === keyframeId
      ? {
          ...k,
          easing,
          bezier:
            easing === 'cubic-bezier'
              ? bezier ?? k.bezier ?? [0.25, 0.1, 0.25, 1]
              : undefined,
        }
      : k
  )
}

export function updateKeyframesAtTimeEasing(
  keyframes: Keyframe[] | undefined,
  time: number,
  easing: KeyframeEasingId,
  bezier?: CubicBezierControlPoints,
  tolerance = KEYFRAME_TIME_TOLERANCE
): Keyframe[] {
  return (keyframes ?? []).map((k) =>
    Math.abs(k.time - time) <= tolerance
      ? {
          ...k,
          easing,
          bezier:
            easing === 'cubic-bezier'
              ? bezier ?? k.bezier ?? [0.25, 0.1, 0.25, 1]
              : undefined,
        }
      : k
  )
}

export function moveKeyframesAtTime(
  keyframes: Keyframe[] | undefined,
  oldTime: number,
  newTime: number,
  maxDuration?: number,
  tolerance = KEYFRAME_TIME_TOLERANCE
): Keyframe[] {
  const clamped = Math.max(
    0,
    maxDuration !== undefined ? Math.min(maxDuration, newTime) : newTime
  )
  const rounded = Math.round(clamped * 1000) / 1000
  return (keyframes ?? [])
    .map((k) =>
      Math.abs(k.time - oldTime) <= tolerance ? { ...k, time: rounded } : k
    )
    .sort((a, b) => a.time - b.time)
}

export interface KeyframeTimeGroup {
  time: number
  keyframes: Keyframe[]
  properties: KeyframeProperty[]
  easing: KeyframeEasingId
  bezier?: CubicBezierControlPoints
}

/**
 * Groups keyframes occurring at the same clip-local timestamp (within 40ms)
 * for crisp diamond markers on the timeline & inspector list.
 */
export function groupKeyframesByTime(
  keyframes: Keyframe[] | undefined
): KeyframeTimeGroup[] {
  if (!keyframes || keyframes.length === 0) return []
  const sorted = [...keyframes].sort((a, b) => a.time - b.time)
  const groups: KeyframeTimeGroup[] = []

  for (const kf of sorted) {
    const last = groups[groups.length - 1]
    if (last && Math.abs(last.time - kf.time) <= KEYFRAME_TIME_TOLERANCE) {
      last.keyframes.push(kf)
      if (!last.properties.includes(kf.property)) {
        last.properties.push(kf.property)
      }
    } else {
      groups.push({
        time: kf.time,
        keyframes: [kf],
        properties: [kf.property],
        easing: kf.easing,
        bezier: kf.bezier,
      })
    }
  }
  return groups
}

export function findPrevNextKeyframeTime(
  keyframes: Keyframe[] | undefined,
  currentTime: number
): { prev: number | null; next: number | null } {
  const groups = groupKeyframesByTime(keyframes)
  let prev: number | null = null
  let next: number | null = null
  for (const g of groups) {
    if (g.time < currentTime - KEYFRAME_TIME_TOLERANCE) {
      prev = g.time
    } else if (g.time > currentTime + KEYFRAME_TIME_TOLERANCE && next === null) {
      next = g.time
    }
  }
  return { prev, next }
}

/**
 * Splits a clip's keyframes when the clip is split at `splitLocalTime`.
 */
export function splitKeyframesAtTime(
  keyframes: Keyframe[] | undefined,
  splitLocalTime: number
): { left: Keyframe[]; right: Keyframe[] } {
  if (!keyframes || keyframes.length === 0) {
    return { left: [], right: [] }
  }
  const left: Keyframe[] = []
  const right: Keyframe[] = []

  for (const kf of keyframes) {
    if (kf.time <= splitLocalTime + 0.01) {
      left.push({ ...kf })
    }
    if (kf.time >= splitLocalTime - 0.01) {
      right.push({
        ...kf,
        id: `${kf.id}-r`,
        time: Math.max(0, Math.round((kf.time - splitLocalTime) * 1000) / 1000),
      })
    }
  }
  return { left, right }
}

export type KeyframeMotionPresetId =
  | 'ken-burns-in'
  | 'ken-burns-out'
  | 'slow-pan-right'
  | 'whip-zoom'
  | 'fade-in-out'

export interface KeyframeMotionPresetMeta {
  id: KeyframeMotionPresetId
  label: string
  description: string
}

export const KEYFRAME_MOTION_PRESETS: KeyframeMotionPresetMeta[] = [
  {
    id: 'ken-burns-in',
    label: 'Ken Burns In',
    description: 'Smooth 100% → 118% push-in',
  },
  {
    id: 'ken-burns-out',
    label: 'Ken Burns Out',
    description: 'Smooth 118% → 100% pull-out',
  },
  {
    id: 'slow-pan-right',
    label: 'Cinematic Pan',
    description: '115% zoom with L → R drift',
  },
  {
    id: 'whip-zoom',
    label: 'Whip Zoom',
    description: 'Spring pop zoom punch',
  },
  {
    id: 'fade-in-out',
    label: 'Fade In / Out',
    description: '0% → 100% → 0% opacity',
  },
]

export function buildMotionPresetKeyframes(
  presetId: KeyframeMotionPresetId,
  clipDuration: number
): Keyframe[] {
  const dur = Math.max(0.4, Math.round(clipDuration * 100) / 100)
  const mk = (
    suffix: string,
    time: number,
    property: KeyframeProperty,
    value: number,
    easing: KeyframeEasingId = 'smooth'
  ): Keyframe => ({
    id: `kf-preset-${presetId}-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    time: Math.max(0, Math.min(dur, Math.round(time * 1000) / 1000)),
    property,
    value,
    easing,
  })

  switch (presetId) {
    case 'ken-burns-in':
      return [
        mk('sx0', 0, 'scaleX', 100, 'smooth'),
        mk('sy0', 0, 'scaleY', 100, 'smooth'),
        mk('sx1', dur, 'scaleX', 118, 'smooth'),
        mk('sy1', dur, 'scaleY', 118, 'smooth'),
      ]
    case 'ken-burns-out':
      return [
        mk('sx0', 0, 'scaleX', 118, 'smooth'),
        mk('sy0', 0, 'scaleY', 118, 'smooth'),
        mk('sx1', dur, 'scaleX', 100, 'smooth'),
        mk('sy1', dur, 'scaleY', 100, 'smooth'),
      ]
    case 'slow-pan-right':
      return [
        mk('sx0', 0, 'scaleX', 116, 'linear'),
        mk('sy0', 0, 'scaleY', 116, 'linear'),
        mk('px0', 0, 'positionX', -6, 'smooth'),
        mk('px1', dur, 'positionX', 6, 'smooth'),
      ]
    case 'whip-zoom': {
      const mid = Math.min(0.45, dur * 0.3)
      const end = Math.min(dur, mid + 0.55)
      return [
        mk('sx0', 0, 'scaleX', 100, 'overshoot'),
        mk('sy0', 0, 'scaleY', 100, 'overshoot'),
        mk('sx1', mid, 'scaleX', 124, 'ease-out'),
        mk('sy1', mid, 'scaleY', 124, 'ease-out'),
        mk('sx2', end, 'scaleX', 106, 'ease-out'),
        mk('sy2', end, 'scaleY', 106, 'ease-out'),
      ]
    }
    case 'fade-in-out': {
      const fadeDur = Math.min(0.55, dur * 0.25)
      return [
        mk('op0', 0, 'opacity', 0, 'ease-out'),
        mk('op1', fadeDur, 'opacity', 100, 'linear'),
        mk('op2', Math.max(fadeDur, dur - fadeDur), 'opacity', 100, 'ease-in'),
        mk('op3', dur, 'opacity', 0, 'ease-in'),
      ]
    }
  }
}
