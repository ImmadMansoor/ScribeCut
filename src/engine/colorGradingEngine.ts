import type {
  ClipColorGrade,
  ColorBasicAdjustments,
  ColorWheelsAdjustments,
  ColorWheelValue,
  CurveChannelId,
  CurvePoint,
  HslChannelAdjustment,
  HslChannelId,
  LutAsset,
  RgbCurvesAdjustments,
} from '../types/editor'
import { sampleLut3D } from './lutParser'

export const HSL_CHANNELS: {
  id: HslChannelId
  label: string
  swatch: string
  centerHue: number // degrees 0..360
  width: number // half-bandwidth in degrees
}[] = [
  { id: 'red', label: 'Red', swatch: '#EF4444', centerHue: 0, width: 32 },
  { id: 'orange', label: 'Orange', swatch: '#F97316', centerHue: 30, width: 28 },
  { id: 'yellow', label: 'Yellow', swatch: '#EAB308', centerHue: 60, width: 32 },
  { id: 'green', label: 'Green', swatch: '#22C55E', centerHue: 120, width: 52 },
  { id: 'cyan', label: 'Cyan', swatch: '#06B6D4', centerHue: 185, width: 38 },
  { id: 'blue', label: 'Blue', swatch: '#3B82F6', centerHue: 235, width: 42 },
  { id: 'purple', label: 'Purple', swatch: '#A855F7', centerHue: 282, width: 34 },
  { id: 'magenta', label: 'Magenta', swatch: '#EC4899', centerHue: 326, width: 34 },
]

export const DEFAULT_COLOR_BASIC: ColorBasicAdjustments = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  saturation: 0,
  vibrance: 0,
  sharpen: 0,
  vignette: 0,
  fade: 0,
  grain: 0,
}

export function createDefaultHsl(): Record<HslChannelId, HslChannelAdjustment> {
  return {
    red: { hue: 0, saturation: 0, luminance: 0 },
    orange: { hue: 0, saturation: 0, luminance: 0 },
    yellow: { hue: 0, saturation: 0, luminance: 0 },
    green: { hue: 0, saturation: 0, luminance: 0 },
    cyan: { hue: 0, saturation: 0, luminance: 0 },
    blue: { hue: 0, saturation: 0, luminance: 0 },
    purple: { hue: 0, saturation: 0, luminance: 0 },
    magenta: { hue: 0, saturation: 0, luminance: 0 },
  }
}

export function createDefaultCurves(): RgbCurvesAdjustments {
  return {
    master: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
    red: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
    green: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
    blue: [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ],
  }
}

export function createDefaultColorWheels(): ColorWheelsAdjustments {
  return {
    lift: { x: 0, y: 0, luma: 0 },
    gamma: { x: 0, y: 0, luma: 0 },
    gain: { x: 0, y: 0, luma: 0 },
    offset: { x: 0, y: 0, luma: 0 },
  }
}

export function createDefaultColorGrade(
  overrides?: Partial<ClipColorGrade>
): ClipColorGrade {
  return {
    enabled: true,
    basic: { ...DEFAULT_COLOR_BASIC, ...overrides?.basic },
    hsl: overrides?.hsl ? structuredClone(overrides.hsl) : createDefaultHsl(),
    curves: overrides?.curves
      ? structuredClone(overrides.curves)
      : createDefaultCurves(),
    wheels: overrides?.wheels
      ? structuredClone(overrides.wheels)
      : createDefaultColorWheels(),
    lutId: overrides?.lutId ?? null,
    lutIntensity: overrides?.lutIntensity ?? 100,
    activePresetId: overrides?.activePresetId ?? null,
  }
}

function isCurveIdentity(pts: CurvePoint[]): boolean {
  if (pts.length !== 2) return false
  return (
    Math.abs(pts[0].x) < 0.001 &&
    Math.abs(pts[0].y) < 0.001 &&
    Math.abs(pts[1].x - 1) < 0.001 &&
    Math.abs(pts[1].y - 1) < 0.001
  )
}

function isWheelNeutral(w: ColorWheelValue): boolean {
  return (
    Math.abs(w.x) < 0.001 &&
    Math.abs(w.y) < 0.001 &&
    Math.abs(w.luma) < 0.001
  )
}

export function isColorGradeNeutral(grade?: ClipColorGrade | null): boolean {
  if (!grade || !grade.enabled) return true
  const b = grade.basic
  const basicNeutral =
    b.exposure === 0 &&
    b.brightness === 0 &&
    b.contrast === 0 &&
    b.highlights === 0 &&
    b.shadows === 0 &&
    b.whites === 0 &&
    b.blacks === 0 &&
    b.temperature === 0 &&
    b.tint === 0 &&
    b.saturation === 0 &&
    b.vibrance === 0 &&
    b.sharpen === 0 &&
    b.vignette === 0 &&
    b.fade === 0 &&
    b.grain === 0

  if (!basicNeutral) return false
  if (grade.lutId && grade.lutIntensity > 0) return false

  for (const ch of HSL_CHANNELS) {
    const h = grade.hsl[ch.id]
    if (h && (h.hue !== 0 || h.saturation !== 0 || h.luminance !== 0)) {
      return false
    }
  }

  for (const ch of ['master', 'red', 'green', 'blue'] as CurveChannelId[]) {
    if (!isCurveIdentity(grade.curves[ch])) return false
  }

  if (
    !isWheelNeutral(grade.wheels.lift) ||
    !isWheelNeutral(grade.wheels.gamma) ||
    !isWheelNeutral(grade.wheels.gain) ||
    !isWheelNeutral(grade.wheels.offset)
  ) {
    return false
  }

  return true
}

export interface ColorGradePreset {
  id: string
  name: string
  tagline: string
  swatchGradient: string
  build: () => ClipColorGrade
}

export const COLOR_GRADE_PRESETS: ColorGradePreset[] = [
  {
    id: 'cinematic-teal',
    name: 'Cinema Teal',
    tagline: 'Teal shadows, warm skin',
    swatchGradient: 'linear-gradient(135deg, #0E4D64 0%, #E07A38 100%)',
    build: () =>
      createDefaultColorGrade({
        activePresetId: 'cinematic-teal',
        lutId: 'builtin-teal-orange',
        lutIntensity: 78,
        basic: { ...DEFAULT_COLOR_BASIC, contrast: 14, vibrance: 16, vignette: 24 },
      }),
  },
  {
    id: 'kodak-film',
    name: 'Kodak 2383',
    tagline: '35mm print emulation',
    swatchGradient: 'linear-gradient(135deg, #1E293B 0%, #D97706 100%)',
    build: () =>
      createDefaultColorGrade({
        activePresetId: 'kodak-film',
        lutId: 'builtin-kodak-2383',
        lutIntensity: 85,
        basic: { ...DEFAULT_COLOR_BASIC, contrast: 10, fade: 8, grain: 14, vignette: 18 },
      }),
  },
  {
    id: 'crisp-creator',
    name: 'Crisp Studio',
    tagline: 'Clean punchy YouTube look',
    swatchGradient: 'linear-gradient(135deg, #111827 0%, #38BDF8 100%)',
    build: () =>
      createDefaultColorGrade({
        activePresetId: 'crisp-creator',
        basic: {
          ...DEFAULT_COLOR_BASIC,
          exposure: 6,
          contrast: 16,
          highlights: -10,
          shadows: 14,
          vibrance: 18,
          sharpen: 24,
        },
      }),
  },
  {
    id: 'golden-warm',
    name: 'Golden Hour',
    tagline: 'Warm sunset glow',
    swatchGradient: 'linear-gradient(135deg, #7C2D12 0%, #FBBF24 100%)',
    build: () =>
      createDefaultColorGrade({
        activePresetId: 'golden-warm',
        lutId: 'builtin-golden-hour',
        lutIntensity: 75,
        basic: { ...DEFAULT_COLOR_BASIC, temperature: 16, shadows: 10, vignette: 16 },
      }),
  },
  {
    id: 'moody-noir',
    name: 'Moody Noir',
    tagline: 'High-contrast B&W',
    swatchGradient: 'linear-gradient(135deg, #09090B 0%, #D4D4D8 100%)',
    build: () =>
      createDefaultColorGrade({
        activePresetId: 'moody-noir',
        lutId: 'builtin-moody-noir',
        lutIntensity: 100,
        basic: { ...DEFAULT_COLOR_BASIC, contrast: 22, grain: 20, vignette: 32 },
      }),
  },
  {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    tagline: 'Electric magenta & blue',
    swatchGradient: 'linear-gradient(135deg, #4C1D95 0%, #EC4899 100%)',
    build: () =>
      createDefaultColorGrade({
        activePresetId: 'cyber-neon',
        lutId: 'builtin-cyber-neon',
        lutIntensity: 82,
        basic: { ...DEFAULT_COLOR_BASIC, contrast: 18, saturation: 14, vignette: 26 },
      }),
  },
  {
    id: 'vintage-matte',
    name: 'Vintage Matte',
    tagline: 'Lifted faded film blacks',
    swatchGradient: 'linear-gradient(135deg, #44403C 0%, #A8A29E 100%)',
    build: () =>
      createDefaultColorGrade({
        activePresetId: 'vintage-matte',
        lutId: 'builtin-matte-vintage',
        lutIntensity: 88,
        basic: { ...DEFAULT_COLOR_BASIC, fade: 18, grain: 22, temperature: 10 },
      }),
  },
  {
    id: 'vivid-pop',
    name: 'Vivid Shorts',
    tagline: 'High-retention Reels pop',
    swatchGradient: 'linear-gradient(135deg, #059669 0%, #C6FF34 100%)',
    build: () =>
      createDefaultColorGrade({
        activePresetId: 'vivid-pop',
        basic: {
          ...DEFAULT_COLOR_BASIC,
          contrast: 20,
          saturation: 18,
          vibrance: 24,
          shadows: 12,
          sharpen: 30,
        },
      }),
  },
]

// ---------------------------------------------------------------------------
// Monotone Cubic Hermite Spline (Fritsch-Carlson) for smooth RGB Curves
// ---------------------------------------------------------------------------

export function buildCurveLut256(points: CurvePoint[]): Float32Array {
  const lut = new Float32Array(256)
  const sorted = [...points]
    .map((p) => ({
      x: Math.max(0, Math.min(1, p.x)),
      y: Math.max(0, Math.min(1, p.y)),
    }))
    .sort((a, b) => a.x - b.x)

  // Deduplicate near-identical x values
  const pts: CurvePoint[] = []
  for (const p of sorted) {
    if (pts.length === 0 || p.x - pts[pts.length - 1].x > 0.002) {
      pts.push(p)
    } else {
      pts[pts.length - 1] = p
    }
  }

  if (pts.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i / 255
    return lut
  }
  if (pts.length === 1) {
    lut.fill(pts[0].y)
    return lut
  }

  const n = pts.length
  const d: number[] = new Array(n - 1)
  const m: number[] = new Array(n)

  for (let i = 0; i < n - 1; i++) {
    const dx = Math.max(1e-5, pts[i + 1].x - pts[i].x)
    d[i] = (pts[i + 1].y - pts[i].y) / dx
  }

  m[0] = d[0]
  m[n - 1] = d[n - 2]
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0
    } else {
      m[i] = (d[i - 1] + d[i]) * 0.5
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-6) {
      m[i] = 0
      m[i + 1] = 0
    } else {
      const a = m[i] / d[i]
      const b = m[i + 1] / d[i]
      const sq = a * a + b * b
      if (sq > 9) {
        const tau = 3 / Math.sqrt(sq)
        m[i] = tau * a * d[i]
        m[i + 1] = tau * b * d[i]
      }
    }
  }

  let seg = 0
  for (let i = 0; i < 256; i++) {
    const x = i / 255
    if (x <= pts[0].x) {
      lut[i] = pts[0].y
      continue
    }
    if (x >= pts[n - 1].x) {
      lut[i] = pts[n - 1].y
      continue
    }
    while (seg < n - 2 && x > pts[seg + 1].x) seg++
    const x0 = pts[seg].x
    const x1 = pts[seg + 1].x
    const h = Math.max(1e-5, x1 - x0)
    const t = (x - x0) / h
    const t2 = t * t
    const t3 = t2 * t
    const h00 = 2 * t3 - 3 * t2 + 1
    const h10 = t3 - 2 * t2 + t
    const h01 = -2 * t3 + 3 * t2
    const h11 = t3 - t2
    const val =
      h00 * pts[seg].y +
      h10 * h * m[seg] +
      h01 * pts[seg + 1].y +
      h11 * h * m[seg + 1]
    lut[i] = Math.max(0, Math.min(1, val))
  }

  return lut
}

function sampleCurveLut(lut: Float32Array, v: number): number {
  const clamped = Math.max(0, Math.min(1, v))
  const pos = clamped * 255
  const i0 = Math.floor(pos)
  const i1 = Math.min(255, i0 + 1)
  const f = pos - i0
  return lut[i0] * (1 - f) + lut[i1] * f
}

// ---------------------------------------------------------------------------
// Color space helpers: RGB <-> HSL & Color Wheel (x, y) -> RGB tint
// ---------------------------------------------------------------------------

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) * 0.5
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60
  else if (max === g) h = ((b - r) / d + 2) * 60
  else h = ((r - g) / d + 4) * 60
  return [h, s, l]
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360
  if (s <= 1e-5) return [l, l, l]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const hue2rgb = (tIn: number) => {
    let t = tIn
    if (t < 0) t += 1
    if (t > 1) t -= 1
    if (t < 1 / 6) return p + (q - p) * 6 * t
    if (t < 1 / 2) return q
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6
    return p
  }
  return [hue2rgb(h + 1 / 3), hue2rgb(h), hue2rgb(h - 1 / 3)]
}

/**
 * Converts a color wheel puck position (x, y) inside the unit circle into
 * a zero-sum RGB chromaticity offset matching a standard hue wheel
 * (0° = Red at right, 120° = Green at bottom-left, 240° = Blue at top-left).
 */
export function wheelXyToRgbDelta(x: number, y: number): [number, number, number] {
  const mag = Math.min(1, Math.hypot(x, y))
  if (mag < 1e-4) return [0, 0, 0]
  const angle = Math.atan2(y, x)
  const r = Math.cos(angle)
  const g = Math.cos(angle - (2 * Math.PI) / 3)
  const b = Math.cos(angle + (2 * Math.PI) / 3)
  return [r * mag, g * mag, b * mag]
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

/**
 * Evaluates the full color-point pipeline (Basic + Color Wheels + RGB Curves +
 * 8-Channel HSL + 3D LUT) on a single RGB triplet [0..1].
 * Used both to bake the real-time 17^3 GPU LUT strip and for deterministic unit testing.
 */
export function evaluateColorGradeRgb(
  rIn: number,
  gIn: number,
  bIn: number,
  grade: ClipColorGrade,
  activeLut: LutAsset | null,
  precomputedCurves?: {
    master: Float32Array
    red: Float32Array
    green: Float32Array
    blue: Float32Array
  }
): [number, number, number] {
  if (!grade.enabled) return [rIn, gIn, bIn]

  let r = rIn
  let g = gIn
  let b = bIn

  const basic = grade.basic

  // 1. Exposure (EV stops: ±2 stops across -100..100) & Brightness
  if (basic.exposure !== 0) {
    const mult = Math.pow(2, basic.exposure / 50)
    r *= mult
    g *= mult
    b *= mult
  }
  if (basic.brightness !== 0) {
    const off = (basic.brightness / 100) * 0.35
    r += off
    g += off
    b += off
  }

  // 2. White Balance: Temperature (Blue <-> Amber) & Tint (Green <-> Magenta)
  if (basic.temperature !== 0 || basic.tint !== 0) {
    const temp = (basic.temperature / 100) * 0.22
    const tint = (basic.tint / 100) * 0.18
    r += temp + tint * 0.45
    g -= tint * 0.65
    b -= temp - tint * 0.45
  }

  // 3. Highlights / Shadows / Whites / Blacks tonal zones
  if (
    basic.highlights !== 0 ||
    basic.shadows !== 0 ||
    basic.whites !== 0 ||
    basic.blacks !== 0
  ) {
    const luma = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b)
    const shadowW = Math.pow(1 - luma, 2)
    const highW = Math.pow(luma, 2)
    const whiteW = Math.pow(luma, 3.6)
    const blackW = Math.pow(1 - luma, 3.6)

    const delta =
      (basic.shadows / 100) * 0.32 * shadowW +
      (basic.highlights / 100) * 0.32 * highW +
      (basic.whites / 100) * 0.28 * whiteW +
      (basic.blacks / 100) * 0.28 * blackW

    r += delta
    g += delta
    b += delta
  }

  // 4. Contrast around middle gray (0.5)
  if (basic.contrast !== 0) {
    const factor = 1 + (basic.contrast / 100) * 0.85
    r = (r - 0.5) * factor + 0.5
    g = (g - 0.5) * factor + 0.5
    b = (b - 0.5) * factor + 0.5
  }

  // 5. Film Fade (lifts matte black floor)
  if (basic.fade > 0) {
    const f = (basic.fade / 100) * 0.22
    r = f + r * (1 - f)
    g = f + g * (1 - f)
    b = f + b * (1 - f)
  }

  r = clamp01(r)
  g = clamp01(g)
  b = clamp01(b)

  // 6. 4-Way Color Wheels (DaVinci Lift / Gamma / Gain / Offset)
  const { lift, gamma, gain, offset } = grade.wheels
  if (!isWheelNeutral(lift)) {
    const [dr, dg, db] = wheelXyToRgbDelta(lift.x, lift.y)
    const s = 0.28
    const l = lift.luma * 0.25
    r = r + (dr * s + l) * (1 - r)
    g = g + (dg * s + l) * (1 - g)
    b = b + (db * s + l) * (1 - b)
  }
  if (!isWheelNeutral(gamma)) {
    const [dr, dg, db] = wheelXyToRgbDelta(gamma.x, gamma.y)
    const s = 0.45
    const l = gamma.luma * 0.45
    r = Math.pow(clamp01(r), Math.pow(2, -(dr * s + l)))
    g = Math.pow(clamp01(g), Math.pow(2, -(dg * s + l)))
    b = Math.pow(clamp01(b), Math.pow(2, -(db * s + l)))
  }
  if (!isWheelNeutral(gain)) {
    const [dr, dg, db] = wheelXyToRgbDelta(gain.x, gain.y)
    const s = 0.4
    const l = gain.luma * 0.4
    r *= Math.max(0.1, 1 + dr * s + l)
    g *= Math.max(0.1, 1 + dg * s + l)
    b *= Math.max(0.1, 1 + db * s + l)
  }
  if (!isWheelNeutral(offset)) {
    const [dr, dg, db] = wheelXyToRgbDelta(offset.x, offset.y)
    const s = 0.22
    const l = offset.luma * 0.25
    r += dr * s + l
    g += dg * s + l
    b += db * s + l
  }

  r = clamp01(r)
  g = clamp01(g)
  b = clamp01(b)

  // 7. RGB Curves (Master + R/G/B)
  const curves = precomputedCurves ?? {
    master: buildCurveLut256(grade.curves.master),
    red: buildCurveLut256(grade.curves.red),
    green: buildCurveLut256(grade.curves.green),
    blue: buildCurveLut256(grade.curves.blue),
  }
  r = sampleCurveLut(curves.red, sampleCurveLut(curves.master, r))
  g = sampleCurveLut(curves.green, sampleCurveLut(curves.master, g))
  b = sampleCurveLut(curves.blue, sampleCurveLut(curves.master, b))

  // 8. Global Saturation & Vibrance (smart skin-protecting vibrance)
  if (basic.saturation !== 0 || basic.vibrance !== 0) {
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const maxC = Math.max(r, g, b)
    const minC = Math.min(r, g, b)
    const currentSat = maxC - minC
    const satMult =
      1 +
      basic.saturation / 100 +
      (basic.vibrance / 100) * (1 - currentSat) * 0.9
    r = clamp01(luma + (r - luma) * Math.max(0, satMult))
    g = clamp01(luma + (g - luma) * Math.max(0, satMult))
    b = clamp01(luma + (b - luma) * Math.max(0, satMult))
  }

  // 9. 8-Band HSL Secondary Qualifier
  let anyHsl = false
  for (const ch of HSL_CHANNELS) {
    const adj = grade.hsl[ch.id]
    if (adj && (adj.hue !== 0 || adj.saturation !== 0 || adj.luminance !== 0)) {
      anyHsl = true
      break
    }
  }
  if (anyHsl) {
    const [h, s, l] = rgbToHsl(r, g, b)
    if (s > 0.03) {
      let dH = 0
      let dS = 0
      let dL = 0
      for (const ch of HSL_CHANNELS) {
        const adj = grade.hsl[ch.id]
        if (!adj || (adj.hue === 0 && adj.saturation === 0 && adj.luminance === 0)) {
          continue
        }
        let dist = Math.abs(h - ch.centerHue)
        if (dist > 180) dist = 360 - dist
        if (dist < ch.width) {
          // Smooth raised-cosine band weight
          const w = 0.5 * (1 + Math.cos((dist / ch.width) * Math.PI))
          // Feather smoothly out for near-gray pixels so neutral shadows don't tint
          const satGate = Math.min(1, s * 5)
          const eff = w * satGate
          dH += adj.hue * eff
          dS += (adj.saturation / 100) * eff
          dL += (adj.luminance / 100) * 0.35 * eff
        }
      }
      if (Math.abs(dH) > 0.01 || Math.abs(dS) > 0.001 || Math.abs(dL) > 0.001) {
        const nextS = clamp01(s * Math.max(0, 1 + dS))
        const nextL = clamp01(l + dL)
        ;[r, g, b] = hslToRgb(h + dH, nextS, nextL)
      }
    }
  }

  // 10. 3D LUT (.cube / .3dl / built-in) blended by lutIntensity
  if (activeLut && grade.lutIntensity > 0) {
    const [lr, lg, lb] = sampleLut3D(activeLut, r, g, b)
    const mix = Math.max(0, Math.min(1, grade.lutIntensity / 100))
    r = r * (1 - mix) + lr * mix
    g = g * (1 - mix) + lg * mix
    b = b * (1 - mix) + lb * mix
  }

  return [clamp01(r), clamp01(g), clamp01(b)]
}

// ---------------------------------------------------------------------------
// Baked 17^3 Combined LUT Cache (289 x 17 RGBA Uint8Array for WebGL1 & WebGL2)
// ---------------------------------------------------------------------------

const BAKED_LUT_SIZE = 17

interface BakedLutCacheEntry {
  key: string
  rgba: Uint8Array
}

let lastBakedEntry: BakedLutCacheEntry | null = null

function computeGradeFingerprint(
  grade: ClipColorGrade,
  activeLut: LutAsset | null
): string {
  return JSON.stringify({
    e: grade.enabled,
    b: {
      ...grade.basic,
      // Spatial GPU uniforms don't require LUT rebaking
      sharpen: 0,
      vignette: 0,
      grain: 0,
    },
    h: grade.hsl,
    c: grade.curves,
    w: grade.wheels,
    l: activeLut?.id ?? null,
    li: grade.lutIntensity,
  })
}

export function getBakedGradeLutStrip(
  grade: ClipColorGrade,
  activeLut: LutAsset | null
): { size: number; rgba: Uint8Array; changed: boolean } {
  const key = computeGradeFingerprint(grade, activeLut)
  if (lastBakedEntry && lastBakedEntry.key === key) {
    return { size: BAKED_LUT_SIZE, rgba: lastBakedEntry.rgba, changed: false }
  }

  const curves = {
    master: buildCurveLut256(grade.curves.master),
    red: buildCurveLut256(grade.curves.red),
    green: buildCurveLut256(grade.curves.green),
    blue: buildCurveLut256(grade.curves.blue),
  }

  const N = BAKED_LUT_SIZE
  const width = N * N // 289 (blue slice * N + red)
  const height = N // 17 (green)
  const rgba = new Uint8Array(width * height * 4)

  for (let bi = 0; bi < N; bi++) {
    const b = bi / (N - 1)
    for (let gi = 0; gi < N; gi++) {
      const g = gi / (N - 1)
      for (let ri = 0; ri < N; ri++) {
        const r = ri / (N - 1)
        const [or, og, ob] = evaluateColorGradeRgb(r, g, b, grade, activeLut, curves)
        const px = bi * N + ri
        const py = gi
        const idx = (py * width + px) * 4
        rgba[idx] = Math.round(or * 255)
        rgba[idx + 1] = Math.round(og * 255)
        rgba[idx + 2] = Math.round(ob * 255)
        rgba[idx + 3] = 255
      }
    }
  }

  lastBakedEntry = { key, rgba }
  return { size: N, rgba, changed: true }
}

// ---------------------------------------------------------------------------
// Single-Pass WebGL GPU Color Grader (3D LUT + Sharpen + Vignette + Film Grain)
// ---------------------------------------------------------------------------

interface WebGlGraderState {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  program: WebGLProgram
  frameTex: WebGLTexture
  lutTex: WebGLTexture
  uFrame: WebGLUniformLocation | null
  uLut: WebGLUniformLocation | null
  uLutSize: WebGLUniformLocation | null
  uTexelSize: WebGLUniformLocation | null
  uSharpen: WebGLUniformLocation | null
  uVignette: WebGLUniformLocation | null
  uGrain: WebGLUniformLocation | null
  uSeed: WebGLUniformLocation | null
  uploadedLutKey: string
}

let gpuGrader: WebGlGraderState | null | undefined = undefined

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

const FRAG_SRC = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uFrame;
uniform sampler2D uLut;
uniform float uLutSize;
uniform vec2 uTexelSize;
uniform float uSharpen;
uniform float uVignette;
uniform float uGrain;
uniform float uSeed;

vec3 sample3DLut(vec3 color) {
  float N = uLutSize;
  float maxIdx = N - 1.0;
  float slice = clamp(color.b, 0.0, 1.0) * maxIdx;
  float slice0 = floor(slice);
  float slice1 = min(maxIdx, slice0 + 1.0);
  float frac = slice - slice0;

  float uOffset = (clamp(color.r, 0.0, 1.0) * maxIdx + 0.5) / (N * N);
  float v = (clamp(color.g, 0.0, 1.0) * maxIdx + 0.5) / N;

  float u0 = slice0 / N + uOffset;
  float u1 = slice1 / N + uOffset;

  vec3 c0 = texture2D(uLut, vec2(u0, v)).rgb;
  vec3 c1 = texture2D(uLut, vec2(u1, v)).rgb;
  return mix(c0, c1, frac);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec4 src = texture2D(uFrame, vUv);
  vec3 col = src.rgb;

  // Unsharp-mask sharpen in source space
  if (uSharpen > 0.001) {
    vec3 n = texture2D(uFrame, vUv + vec2(0.0, -uTexelSize.y)).rgb;
    vec3 s = texture2D(uFrame, vUv + vec2(0.0, uTexelSize.y)).rgb;
    vec3 e = texture2D(uFrame, vUv + vec2(uTexelSize.x, 0.0)).rgb;
    vec3 w = texture2D(uFrame, vUv + vec2(-uTexelSize.x, 0.0)).rgb;
    vec3 blur = (n + s + e + w) * 0.25;
    col = clamp(col + (col - blur) * (uSharpen * 1.45), 0.0, 1.0);
  }

  // Trilinear 3D LUT pass (Basic + Wheels + Curves + HSL + .cube/.3dl)
  col = sample3DLut(col);

  // Smooth elliptical vignette
  if (abs(uVignette) > 0.001) {
    vec2 centered = (vUv - 0.5) * 2.0;
    float dist = dot(centered, centered);
    float vig = smoothstep(0.35, 1.85, dist);
    if (uVignette > 0.0) {
      col *= (1.0 - vig * uVignette * 0.85);
    } else {
      col = mix(col, vec3(1.0), vig * (-uVignette) * 0.65);
    }
  }

  // Fine organic film grain
  if (uGrain > 0.001) {
    float n = hash12(gl_FragCoord.xy + vec2(uSeed * 137.0, uSeed * 293.0)) - 0.5;
    col = clamp(col + vec3(n * uGrain * 0.22), 0.0, 1.0);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), src.a);
}
`

function initGpuGrader(): WebGlGraderState | null {
  if (gpuGrader !== undefined) return gpuGrader
  if (typeof document === 'undefined') {
    gpuGrader = null
    return null
  }
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    antialias: false,
  })
  if (!gl) {
    gpuGrader = null
    return null
  }

  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type)
    if (!sh) return null
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh)
      return null
    }
    return sh
  }

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC)
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC)
  if (!vs || !fs) {
    gpuGrader = null
    return null
  }

  const program = gl.createProgram()
  if (!program) {
    gpuGrader = null
    return null
  }
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gpuGrader = null
    return null
  }

  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW
  )
  const loc = gl.getAttribLocation(program, 'aPos')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

  const createLinearTex = () => {
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return tex
  }

  gpuGrader = {
    canvas,
    gl,
    program,
    frameTex: createLinearTex(),
    lutTex: createLinearTex(),
    uFrame: gl.getUniformLocation(program, 'uFrame'),
    uLut: gl.getUniformLocation(program, 'uLut'),
    uLutSize: gl.getUniformLocation(program, 'uLutSize'),
    uTexelSize: gl.getUniformLocation(program, 'uTexelSize'),
    uSharpen: gl.getUniformLocation(program, 'uSharpen'),
    uVignette: gl.getUniformLocation(program, 'uVignette'),
    uGrain: gl.getUniformLocation(program, 'uGrain'),
    uSeed: gl.getUniformLocation(program, 'uSeed'),
    uploadedLutKey: '',
  }
  return gpuGrader
}

/**
 * Applies the full color grading pipeline to `sourceCanvas` in-place via WebGL GPU
 * (or CPU 3D LUT fallback if WebGL is unavailable). Returns the graded canvas to draw.
 */
export function applyColorGradeToCanvas(
  sourceCanvas: HTMLCanvasElement,
  grade: ClipColorGrade,
  activeLut: LutAsset | null,
  timeSeed = 0
): HTMLCanvasElement {
  if (isColorGradeNeutral(grade)) return sourceCanvas

  const width = sourceCanvas.width
  const height = sourceCanvas.height
  if (width <= 0 || height <= 0) return sourceCanvas

  const baked = getBakedGradeLutStrip(grade, activeLut)
  const gpu = initGpuGrader()

  if (gpu) {
    const { gl, canvas } = gpu
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    gl.useProgram(gpu.program)

    // Upload source video frame
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, gpu.frameTex)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      sourceCanvas
    )
    gl.uniform1i(gpu.uFrame, 0)

    // Upload baked 17^3 LUT strip only when grade changes
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, gpu.lutTex)
    const lutKey = lastBakedEntry?.key ?? ''
    if (gpu.uploadedLutKey !== lutKey) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        baked.size * baked.size,
        baked.size,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        baked.rgba
      )
      gpu.uploadedLutKey = lutKey
    }
    gl.uniform1i(gpu.uLut, 1)
    gl.uniform1f(gpu.uLutSize, baked.size)
    gl.uniform2f(gpu.uTexelSize, 1 / width, 1 / height)
    gl.uniform1f(gpu.uSharpen, Math.max(0, Math.min(1, grade.basic.sharpen / 100)))
    gl.uniform1f(gpu.uVignette, Math.max(-1, Math.min(1, grade.basic.vignette / 100)))
    gl.uniform1f(gpu.uGrain, Math.max(0, Math.min(1, grade.basic.grain / 100)))
    gl.uniform1f(gpu.uSeed, Math.floor(timeSeed * 24) % 997)

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    return canvas
  }

  // Fallback CPU trilinear LUT apply when WebGL is unavailable
  const ctx = sourceCanvas.getContext('2d')
  if (!ctx) return sourceCanvas
  const img = ctx.getImageData(0, 0, width, height)
  const px = img.data
  const N = baked.size
  const maxIdx = N - 1
  const stripW = N * N
  const lut = baked.rgba

  for (let i = 0; i < px.length; i += 4) {
    const ri = Math.round((px[i] / 255) * maxIdx)
    const gi = Math.round((px[i + 1] / 255) * maxIdx)
    const bi = Math.round((px[i + 2] / 255) * maxIdx)
    const li = (gi * stripW + bi * N + ri) * 4
    px[i] = lut[li]
    px[i + 1] = lut[li + 1]
    px[i + 2] = lut[li + 2]
  }
  ctx.putImageData(img, 0, 0)
  return sourceCanvas
}
