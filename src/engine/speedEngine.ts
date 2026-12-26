/**
 * Speed Control & Variable Speed Ramp Engine
 *
 * Ported & streamlined from openreel-video (`speed-engine.ts` + `speed-presets.ts`, MIT),
 * providing constant speed (0.25x–8x), reverse playback, pitch preservation, and
 * 6 CapCut/OpenReel speed-ramp curves with numerical integration for exact timeline sync.
 */

import type { ClipSpeedConfig, SpeedRampPoint } from '../types/editor'

export const SPEED_MIN = 0.2
export const SPEED_MAX = 8.0

export const DEFAULT_CLIP_SPEED: ClipSpeedConfig = {
  rate: 1,
  reverse: false,
  preservePitch: true,
  rampPoints: undefined,
  rampPresetId: null,
}

export function createDefaultSpeed(
  overrides?: Partial<ClipSpeedConfig>
): ClipSpeedConfig {
  return { ...DEFAULT_CLIP_SPEED, ...overrides }
}

export function clampSpeedRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1
  return Math.max(SPEED_MIN, Math.min(SPEED_MAX, Math.round(rate * 100) / 100))
}

export function isSpeedDefault(speed?: ClipSpeedConfig | null): boolean {
  if (!speed) return true
  const hasRamp = Boolean(speed.rampPoints && speed.rampPoints.length >= 2)
  return (
    !hasRamp &&
    Math.abs(speed.rate - 1) < 0.005 &&
    !speed.reverse
  )
}

export const QUICK_SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4] as const

export interface SpeedRampPresetMeta {
  id: string
  name: string
  description: string
  points: SpeedRampPoint[]
}

/**
 * Ported directly from openreel-video's `SPEED_CURVE_PRESETS` (MIT).
 */
export const SPEED_RAMP_PRESETS: SpeedRampPresetMeta[] = [
  {
    id: 'flash',
    name: 'Flash',
    description: 'Fast burst in the middle',
    points: [
      { t: 0, speed: 0.6 },
      { t: 0.3, speed: 3.5 },
      { t: 0.7, speed: 3.5 },
      { t: 1, speed: 0.6 },
    ],
  },
  {
    id: 'smooth-slow-mo',
    name: 'Smooth Slow-Mo',
    description: 'Gradual slow down & ramp back up',
    points: [
      { t: 0, speed: 1.2 },
      { t: 0.3, speed: 0.35 },
      { t: 0.7, speed: 0.35 },
      { t: 1, speed: 1.2 },
    ],
  },
  {
    id: 'hero-moment',
    name: 'Hero Moment',
    description: 'Dramatic slow-down at the peak',
    points: [
      { t: 0, speed: 1.8 },
      { t: 0.35, speed: 0.25 },
      { t: 0.65, speed: 0.25 },
      { t: 1, speed: 1.8 },
    ],
  },
  {
    id: 'montage',
    name: 'Montage',
    description: 'Smooth acceleration throughout',
    points: [
      { t: 0, speed: 0.8 },
      { t: 0.5, speed: 1.6 },
      { t: 1, speed: 3.5 },
    ],
  },
  {
    id: 'jump-cut',
    name: 'Beat Pulse',
    description: 'Alternating fast & normal rhythm',
    points: [
      { t: 0, speed: 1.0 },
      { t: 0.25, speed: 2.8 },
      { t: 0.5, speed: 0.9 },
      { t: 0.75, speed: 2.8 },
      { t: 1, speed: 1.0 },
    ],
  },
  {
    id: 'bullet-time',
    name: 'Bullet Time',
    description: 'Near-freeze dramatic center',
    points: [
      { t: 0, speed: 2.2 },
      { t: 0.4, speed: 0.2 },
      { t: 0.6, speed: 0.2 },
      { t: 1, speed: 2.2 },
    ],
  },
]

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

/**
 * Evaluates instantaneous playback speed at normalized clip progress `u` in [0, 1].
 */
export function getSpeedAtNormalizedPos(
  rate: number,
  rampPoints: SpeedRampPoint[] | undefined,
  u: number
): number {
  const base = clampSpeedRate(rate)
  if (!rampPoints || rampPoints.length < 2) return base

  const sorted = [...rampPoints].sort((a, b) => a.t - b.t)
  const clampedU = Math.max(0, Math.min(1, u))

  if (clampedU <= sorted[0].t) return clampSpeedRate(sorted[0].speed)
  if (clampedU >= sorted[sorted.length - 1].t) {
    return clampSpeedRate(sorted[sorted.length - 1].speed)
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]
    const b = sorted[i + 1]
    if (clampedU >= a.t && clampedU <= b.t) {
      const span = b.t - a.t
      if (span <= 1e-5) return clampSpeedRate(b.speed)
      const f = smoothstep((clampedU - a.t) / span)
      return clampSpeedRate(a.speed + (b.speed - a.speed) * f)
    }
  }
  return base
}

/**
 * Computes effective edited duration of a source span [sourceStart, sourceEnd]
 * under either constant speed or variable speed ramping (numerical integration of 1/speed).
 */
export function computeEffectiveSpanDuration(
  sourceStart: number,
  sourceEnd: number,
  clipSourceStart: number,
  clipSourceDuration: number,
  speedRate: number,
  rampPoints?: SpeedRampPoint[]
): number {
  const span = Math.max(0, sourceEnd - sourceStart)
  if (span <= 0.0001) return 0
  const rate = clampSpeedRate(speedRate)

  if (!rampPoints || rampPoints.length < 2 || clipSourceDuration <= 0.01) {
    return span / rate
  }

  const steps = Math.max(24, Math.min(200, Math.ceil(span * 40)))
  const dt = span / steps
  let total = 0
  for (let i = 0; i < steps; i++) {
    const srcT = sourceStart + (i + 0.5) * dt
    const u = (srcT - clipSourceStart) / clipSourceDuration
    const spd = getSpeedAtNormalizedPos(rate, rampPoints, u)
    total += dt / spd
  }
  return total
}

/**
 * Maps an edited offset inside a segment `[0, segEditedDuration]` to the exact
 * source timestamp inside `[segStart, segEnd]`, accounting for constant speed,
 * speed ramp curves, and reverse playback.
 */
export function mapSegmentEditedOffsetToSource(
  offsetInSegEdited: number,
  segStart: number,
  segEnd: number,
  clipSourceStart: number,
  clipSourceDuration: number,
  speedRate: number,
  reverse: boolean,
  rampPoints?: SpeedRampPoint[]
): { sourceTime: number; instantSpeed: number } {
  const span = Math.max(0, segEnd - segStart)
  const rate = clampSpeedRate(speedRate)
  if (span <= 0.0001) {
    return { sourceTime: segStart, instantSpeed: rate }
  }

  // Constant speed fast path
  if (!rampPoints || rampPoints.length < 2 || clipSourceDuration <= 0.01) {
    const srcAdvance = Math.max(0, Math.min(span, offsetInSegEdited * rate))
    const sourceTime = reverse ? segEnd - srcAdvance : segStart + srcAdvance
    return { sourceTime, instantSpeed: rate }
  }

  // Variable speed ramp: integrate forward (or backward if reversed) until elapsed matches offsetInSegEdited
  const steps = Math.max(24, Math.min(200, Math.ceil(span * 40)))
  const dt = span / steps
  let accumEdited = 0
  const target = Math.max(0, offsetInSegEdited)

  for (let i = 0; i < steps; i++) {
    const srcT = reverse ? segEnd - (i + 0.5) * dt : segStart + (i + 0.5) * dt
    const u = (srcT - clipSourceStart) / clipSourceDuration
    const spd = getSpeedAtNormalizedPos(rate, rampPoints, u)
    const stepEdited = dt / spd

    if (accumEdited + stepEdited >= target) {
      const remEdited = target - accumEdited
      const remSrc = remEdited * spd
      const finalSrc = reverse
        ? Math.max(segStart, segEnd - i * dt - remSrc)
        : Math.min(segEnd, segStart + i * dt + remSrc)
      return { sourceTime: finalSrc, instantSpeed: spd }
    }
    accumEdited += stepEdited
  }

  const endU = ((reverse ? segStart : segEnd) - clipSourceStart) / clipSourceDuration
  return {
    sourceTime: reverse ? segStart : segEnd,
    instantSpeed: getSpeedAtNormalizedPos(rate, rampPoints, endU),
  }
}

/**
 * Inverse mapping: converts a source timestamp inside a segment to edited offset.
 */
export function mapSegmentSourceToEditedOffset(
  sourceTime: number,
  segStart: number,
  segEnd: number,
  clipSourceStart: number,
  clipSourceDuration: number,
  speedRate: number,
  reverse: boolean,
  rampPoints?: SpeedRampPoint[]
): number {
  const clamped = Math.max(segStart, Math.min(segEnd, sourceTime))
  if (!reverse) {
    return computeEffectiveSpanDuration(
      segStart,
      clamped,
      clipSourceStart,
      clipSourceDuration,
      speedRate,
      rampPoints
    )
  }
  return computeEffectiveSpanDuration(
    clamped,
    segEnd,
    clipSourceStart,
    clipSourceDuration,
    speedRate,
    rampPoints
  )
}
