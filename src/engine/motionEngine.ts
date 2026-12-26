/**
 * ScribeCut Motion & Easing Engine
 *
 * Ported & unified from two MIT-licensed open-source video editors:
 *  - Augani/openreel-video (MIT): `animation/easing-functions.ts` & `text/text-animation-presets.ts`
 *  - walterlow/freecut (MIT): `keyframes/utils/motion-presets.ts` & `motion-preset-thumbnail.css`
 *
 * Pure, dependency-free TypeScript — shared 100% identically between live Canvas2D
 * preview and Mediabunny MP4 export.
 */

import type {
  InAnimationId,
  LoopAnimationId,
  OutAnimationId,
  TextMotionConfig,
} from '../types/editor'

type EasingFn = (t: number) => number

const PI = Math.PI
const c1 = 1.70158
const c2 = c1 * 1.525
const c3 = c1 + 1
const c4 = (2 * PI) / 3

const clamp01 = (t: number) => Math.max(0, Math.min(1, t))

// Ported from openreel-video/packages/core/src/animation/easing-functions.ts (MIT)
const bounceOut: EasingFn = (t) => {
  const n1 = 7.5625
  const d1 = 2.75
  if (t < 1 / d1) return n1 * t * t
  if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75
  if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375
  return n1 * (t -= 2.625 / d1) * t + 0.984375
}

const elasticOut: EasingFn = (t) =>
  t === 0
    ? 0
    : t === 1
    ? 1
    : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1

export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): EasingFn {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const derivX = (t: number) => (3 * ax * t + 2 * bx) * t + cx

  const solveX = (x: number) => {
    let t2 = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t2) - x
      if (Math.abs(err) < 1e-6) return t2
      const d = derivX(t2)
      if (Math.abs(d) < 1e-6) break
      t2 -= err / d
    }
    let t0 = 0
    let t1 = 1
    t2 = x
    while (t0 < t1) {
      const x2v = sampleX(t2)
      if (Math.abs(x2v - x) < 1e-6) return t2
      if (x > x2v) t0 = t2
      else t1 = t2
      t2 = (t1 - t0) * 0.5 + t0
    }
    return t2
  }

  return (t: number) => sampleY(solveX(clamp01(t)))
}

export const EASINGS = {
  linear: (t: number) => clamp01(t),
  easeInQuad: (t: number) => {
    const x = clamp01(t)
    return x * x
  },
  easeOutQuad: (t: number) => {
    const x = clamp01(t)
    return 1 - (1 - x) * (1 - x)
  },
  easeInOutQuad: (t: number) => {
    const x = clamp01(t)
    return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
  },
  easeInCubic: (t: number) => {
    const x = clamp01(t)
    return x * x * x
  },
  easeOutCubic: (t: number) => {
    const x = clamp01(t)
    return 1 - Math.pow(1 - x, 3)
  },
  easeOutExpo: (t: number) => {
    const x = clamp01(t)
    return x === 1 ? 1 : 1 - Math.pow(2, -10 * x)
  },
  easeOutBack: (t: number) => {
    const x = clamp01(t)
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2)
  },
  easeInOutBack: (t: number) => {
    const x = clamp01(t)
    return x < 0.5
      ? (Math.pow(2 * x, 2) * ((c2 + 1) * 2 * x - c2)) / 2
      : (Math.pow(2 * x - 2, 2) * ((c2 + 1) * (x * 2 - 2) + c2) + 2) / 2
  },
  easeOutBounce: (t: number) => bounceOut(clamp01(t)),
  easeOutBounceSmall: (t: number) => {
    const x = clamp01(t)
    return x + (bounceOut(x) - x) * 0.82
  },
  easeOutElasticSoft: (t: number) => {
    const x = clamp01(t)
    return x + (elasticOut(x) - x) * 0.65
  },
  /** freecut SPRING_SETTLE / OVERSHOOT / EASE_IN_SOFT curves */
  springSettle: cubicBezier(0.22, 1, 0.36, 1),
  overshoot: cubicBezier(0.34, 1.56, 0.64, 1),
  easeInSoft: cubicBezier(0.4, 0, 1, 1),
} as const

export function createDefaultTextMotion(
  overrides: Partial<TextMotionConfig> = {}
): TextMotionConfig {
  return {
    inPreset: 'none',
    outPreset: 'none',
    loopPreset: 'none',
    inDuration: 0.35,
    outDuration: 0.28,
    loopSpeed: 1.0,
    ...overrides,
  }
}

export interface MotionPresetMeta<T extends string> {
  id: T
  name: string
  tagline: string
  /** CSS class in index.css (adapted from freecut motion-preset-thumbnail.css) */
  hoverClass: string
  /** Optional angle CSS custom property for directional slide thumbnails */
  slideAngleDeg?: number
}

export const IN_ANIMATION_PRESETS: MotionPresetMeta<InAnimationId>[] = [
  { id: 'none', name: 'None', tagline: 'No entrance', hoverClass: '' },
  { id: 'fade-in', name: 'Fade In', tagline: 'Soft opacity fade', hoverClass: 'sc-anim-fade' },
  { id: 'pop-in', name: 'Pop In', tagline: 'Overshoot scale spring', hoverClass: 'sc-anim-pop' },
  { id: 'bounce-in', name: 'Bounce In', tagline: 'Bouncy drop settle', hoverClass: 'sc-anim-bounce' },
  { id: 'slide-in-up', name: 'Slide Up', tagline: 'Spring slide from below', hoverClass: 'sc-anim-slide-dir', slideAngleDeg: 270 },
  { id: 'slide-in-down', name: 'Slide Down', tagline: 'Spring slide from top', hoverClass: 'sc-anim-slide-dir', slideAngleDeg: 90 },
  { id: 'slide-in-left', name: 'Slide Left', tagline: 'Spring slide from left', hoverClass: 'sc-anim-slide-dir', slideAngleDeg: 0 },
  { id: 'slide-in-right', name: 'Slide Right', tagline: 'Spring slide from right', hoverClass: 'sc-anim-slide-dir', slideAngleDeg: 180 },
  { id: 'zoom-in', name: 'Zoom Slam', tagline: 'Dramatic shrink-to-fit', hoverClass: 'sc-anim-scale-down' },
  { id: 'spin-in', name: 'Spin In', tagline: '180° spring spin entrance', hoverClass: 'sc-anim-spin' },
  { id: 'rise-blur', name: 'Rise Focus', tagline: 'Soft blur-to-sharp rise', hoverClass: 'sc-anim-rise-blur' },
  { id: 'elastic-in', name: 'Elastic', tagline: 'Rubber-band spring', hoverClass: 'sc-anim-elastic' },
  { id: 'flip-in', name: 'Flip In', tagline: '3D card flip reveal', hoverClass: 'sc-anim-flip' },
  { id: 'drop-in', name: 'Tilt Drop', tagline: 'Tilted bounce landing', hoverClass: 'sc-anim-bounce' },
]

export const OUT_ANIMATION_PRESETS: MotionPresetMeta<OutAnimationId>[] = [
  { id: 'none', name: 'None', tagline: 'Hard cut exit', hoverClass: '' },
  { id: 'fade-out', name: 'Fade Out', tagline: 'Smooth fade away', hoverClass: 'sc-anim-fade' },
  { id: 'pop-out', name: 'Pop Out', tagline: 'Quick shrink vanish', hoverClass: 'sc-anim-scale-down' },
  { id: 'zoom-out', name: 'Zoom Away', tagline: 'Expand & fade out', hoverClass: 'sc-anim-zoom' },
  { id: 'slide-out-up', name: 'Exit Up', tagline: 'Slide out upward', hoverClass: 'sc-anim-slide-dir', slideAngleDeg: 270 },
  { id: 'slide-out-down', name: 'Exit Down', tagline: 'Slide out downward', hoverClass: 'sc-anim-slide-dir', slideAngleDeg: 90 },
  { id: 'slide-out-left', name: 'Exit Left', tagline: 'Slide out left', hoverClass: 'sc-anim-slide-dir', slideAngleDeg: 180 },
  { id: 'slide-out-right', name: 'Exit Right', tagline: 'Slide out right', hoverClass: 'sc-anim-slide-dir', slideAngleDeg: 0 },
]

export const LOOP_ANIMATION_PRESETS: MotionPresetMeta<LoopAnimationId>[] = [
  { id: 'none', name: 'None', tagline: 'Steady resting state', hoverClass: '' },
  { id: 'pulse', name: 'Pulse', tagline: 'Heartbeat scale beat', hoverClass: 'sc-anim-pulse' },
  { id: 'shake', name: 'Shake', tagline: 'High-energy camera shake', hoverClass: 'sc-anim-shake' },
  { id: 'wobble', name: 'Wobble', tagline: 'Playful pendulum tilt', hoverClass: 'sc-anim-wobble' },
  { id: 'wave', name: 'Wave Float', tagline: 'Smooth vertical sine bob', hoverClass: 'sc-anim-wave' },
  { id: 'flash', name: 'Flash', tagline: 'Rhythmic opacity strobe', hoverClass: 'sc-anim-fade' },
  { id: 'float-drift', name: 'Float Drift', tagline: 'Organic floating drift', hoverClass: 'sc-anim-drift' },
  { id: 'rainbow', name: 'Rainbow', tagline: 'Continuous hue cycle', hoverClass: 'sc-anim-rainbow' },
]

export interface EvaluatedMotionTransform {
  scaleX: number
  scaleY: number
  offsetX: number
  offsetY: number
  rotationDeg: number
  opacity: number
  blurPx: number
  colorOverride?: string
}

export const IDENTITY_MOTION: EvaluatedMotionTransform = {
  scaleX: 1,
  scaleY: 1,
  offsetX: 0,
  offsetY: 0,
  rotationDeg: 0,
  opacity: 1,
  blurPx: 0,
}

function evaluateInPreset(
  preset: InAnimationId,
  pRaw: number,
  unitSizePx: number
): EvaluatedMotionTransform {
  const p = clamp01(pRaw)
  if (preset === 'none' || p >= 1) return IDENTITY_MOTION
  const travel = Math.max(24, unitSizePx * 1.15)

  switch (preset) {
    case 'fade-in':
      return { ...IDENTITY_MOTION, opacity: EASINGS.easeOutQuad(p) }
    case 'pop-in': {
      const e = EASINGS.overshoot(p)
      const s = Math.max(0.05, 0.55 + 0.45 * e)
      return { ...IDENTITY_MOTION, scaleX: s, scaleY: s, opacity: EASINGS.easeOutQuad(p) }
    }
    case 'bounce-in': {
      const b = EASINGS.easeOutBounce(p)
      return {
        ...IDENTITY_MOTION,
        offsetY: -travel * 0.9 * (1 - b),
        opacity: Math.min(1, p * 3),
      }
    }
    case 'slide-in-up': {
      const e = EASINGS.springSettle(p)
      return { ...IDENTITY_MOTION, offsetY: travel * (1 - e), opacity: EASINGS.easeOutQuad(p) }
    }
    case 'slide-in-down': {
      const e = EASINGS.springSettle(p)
      return { ...IDENTITY_MOTION, offsetY: -travel * (1 - e), opacity: EASINGS.easeOutQuad(p) }
    }
    case 'slide-in-left': {
      const e = EASINGS.springSettle(p)
      return { ...IDENTITY_MOTION, offsetX: -travel * 1.4 * (1 - e), opacity: EASINGS.easeOutQuad(p) }
    }
    case 'slide-in-right': {
      const e = EASINGS.springSettle(p)
      return { ...IDENTITY_MOTION, offsetX: travel * 1.4 * (1 - e), opacity: EASINGS.easeOutQuad(p) }
    }
    case 'zoom-in': {
      const e = EASINGS.easeOutExpo(p)
      const s = 1.5 - 0.5 * e
      return { ...IDENTITY_MOTION, scaleX: s, scaleY: s, opacity: EASINGS.easeOutQuad(p) }
    }
    case 'spin-in': {
      const e = EASINGS.springSettle(p)
      const s = 0.72 + 0.28 * e
      return {
        ...IDENTITY_MOTION,
        rotationDeg: -180 * (1 - e),
        scaleX: s,
        scaleY: s,
        opacity: EASINGS.easeOutQuad(p),
      }
    }
    case 'rise-blur': {
      const e = EASINGS.easeOutCubic(p)
      const s = 0.88 + 0.12 * e
      return {
        ...IDENTITY_MOTION,
        offsetY: travel * 0.65 * (1 - e),
        scaleX: s,
        scaleY: s,
        blurPx: Math.max(0, 8 * (1 - p)),
        opacity: p,
      }
    }
    case 'elastic-in': {
      const e = EASINGS.easeOutElasticSoft(p)
      const s = Math.max(0.05, 0.2 + 0.8 * e)
      return { ...IDENTITY_MOTION, scaleX: s, scaleY: s, opacity: Math.min(1, p * 4) }
    }
    case 'flip-in': {
      const e = EASINGS.easeOutBack(p)
      const sy = Math.max(0.05, Math.abs(Math.cos(((1 - Math.min(1, e)) * Math.PI) / 2)))
      return { ...IDENTITY_MOTION, scaleX: 1, scaleY: sy, opacity: p > 0.08 ? 1 : 0 }
    }
    case 'drop-in': {
      const b = EASINGS.easeOutBounceSmall(p)
      return {
        ...IDENTITY_MOTION,
        offsetY: -travel * (1 - b),
        rotationDeg: -12 * (1 - b),
        opacity: Math.min(1, p * 3.5),
      }
    }
  }
}

function evaluateOutPreset(
  preset: OutAnimationId,
  pRaw: number,
  unitSizePx: number
): EvaluatedMotionTransform {
  // p = 0 at start of exit window (resting), p = 1 at clip end (exited)
  const p = clamp01(pRaw)
  if (preset === 'none' || p <= 0) return IDENTITY_MOTION
  const e = EASINGS.easeInSoft(p)
  const travel = Math.max(24, unitSizePx * 1.15)

  switch (preset) {
    case 'fade-out':
      return { ...IDENTITY_MOTION, opacity: 1 - e }
    case 'pop-out': {
      const s = Math.max(0.05, 1 - 0.45 * e)
      return { ...IDENTITY_MOTION, scaleX: s, scaleY: s, opacity: 1 - e }
    }
    case 'zoom-out': {
      const s = 1 + 0.45 * e
      return { ...IDENTITY_MOTION, scaleX: s, scaleY: s, opacity: 1 - e }
    }
    case 'slide-out-up':
      return { ...IDENTITY_MOTION, offsetY: -travel * e, opacity: 1 - e }
    case 'slide-out-down':
      return { ...IDENTITY_MOTION, offsetY: travel * e, opacity: 1 - e }
    case 'slide-out-left':
      return { ...IDENTITY_MOTION, offsetX: -travel * 1.4 * e, opacity: 1 - e }
    case 'slide-out-right':
      return { ...IDENTITY_MOTION, offsetX: travel * 1.4 * e, opacity: 1 - e }
  }
}

function evaluateLoopPreset(
  preset: LoopAnimationId,
  elapsedSec: number,
  speed: number,
  unitSizePx: number
): EvaluatedMotionTransform {
  if (preset === 'none') return IDENTITY_MOTION
  const t = Math.max(0, elapsedSec) * Math.max(0.25, speed)

  switch (preset) {
    case 'pulse': {
      const s = 1 + 0.1 * Math.sin(t * Math.PI * 2.4)
      return { ...IDENTITY_MOTION, scaleX: s, scaleY: s }
    }
    case 'shake': {
      const amp = Math.max(3, unitSizePx * 0.08)
      return {
        ...IDENTITY_MOTION,
        offsetX: Math.sin(t * 36) * amp,
        offsetY: Math.cos(t * 47) * amp * 0.45,
      }
    }
    case 'wobble':
      return {
        ...IDENTITY_MOTION,
        rotationDeg: Math.sin(t * Math.PI * 2.8) * 7,
      }
    case 'wave':
      return {
        ...IDENTITY_MOTION,
        offsetY: Math.sin(t * Math.PI * 2.2) * Math.max(4, unitSizePx * 0.14),
      }
    case 'flash': {
      const alpha = 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(t * Math.PI * 3.2))
      return { ...IDENTITY_MOTION, opacity: alpha }
    }
    case 'float-drift': {
      // Smooth organic sway ported from freecut mp-drift math
      const amp = Math.max(4, unitSizePx * 0.12)
      return {
        ...IDENTITY_MOTION,
        offsetX: Math.cos(t * Math.PI * 1.2) * amp,
        offsetY: Math.sin(t * Math.PI * 1.2) * amp * 0.85,
        rotationDeg: -Math.sin(t * Math.PI * 0.6) * 4.5,
      }
    }
    case 'rainbow': {
      const hue = Math.round((t * 140) % 360)
      return {
        ...IDENTITY_MOTION,
        colorOverride: `hsl(${hue}, 92%, 62%)`,
      }
    }
  }
}

/**
 * Composes Entrance (In), Continuous Emphasis (Loop), and Exit (Out) animations
 * cleanly across a clip or caption block's lifetime.
 * Entry takes priority when In and Out windows overlap (matching openreel-video).
 */
export function evaluateCombinedMotion(
  motion: TextMotionConfig | undefined,
  elapsedSec: number,
  totalDurationSec: number,
  unitSizePx: number
): EvaluatedMotionTransform {
  if (!motion) return IDENTITY_MOTION
  if (
    motion.inPreset === 'none' &&
    motion.outPreset === 'none' &&
    motion.loopPreset === 'none'
  ) {
    return IDENTITY_MOTION
  }

  const safeDur = Math.max(0.12, totalDurationSec)
  const t = Math.max(0, Math.min(safeDur, elapsedSec))

  // Cap in/out windows so very short caption blocks still animate cleanly
  const inDur =
    motion.inPreset !== 'none'
      ? Math.min(Math.max(0.08, motion.inDuration), safeDur * 0.65)
      : 0
  const outDur =
    motion.outPreset !== 'none'
      ? Math.min(Math.max(0.08, motion.outDuration), Math.max(0.08, safeDur - inDur * 0.5))
      : 0

  const inT =
    inDur > 0 && t < inDur
      ? evaluateInPreset(motion.inPreset, t / inDur, unitSizePx)
      : IDENTITY_MOTION

  const outStart = safeDur - outDur
  const outT =
    outDur > 0 && t > outStart && (inDur === 0 || t >= inDur)
      ? evaluateOutPreset(motion.outPreset, (t - outStart) / outDur, unitSizePx)
      : IDENTITY_MOTION

  const loopT =
    motion.loopPreset !== 'none'
      ? evaluateLoopPreset(motion.loopPreset, t, motion.loopSpeed, unitSizePx)
      : IDENTITY_MOTION

  return {
    scaleX: inT.scaleX * loopT.scaleX * outT.scaleX,
    scaleY: inT.scaleY * loopT.scaleY * outT.scaleY,
    offsetX: inT.offsetX + loopT.offsetX + outT.offsetX,
    offsetY: inT.offsetY + loopT.offsetY + outT.offsetY,
    rotationDeg: inT.rotationDeg + loopT.rotationDeg + outT.rotationDeg,
    opacity: clamp01(inT.opacity * loopT.opacity * outT.opacity),
    blurPx: inT.blurPx + outT.blurPx,
    colorOverride: loopT.colorOverride,
  }
}
