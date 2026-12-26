import type { LutAsset } from '../types/editor'

/**
 * Parses an Adobe/DaVinci `.cube` file (both 3D and 1D LUTs) into a normalized
 * R-fastest 3D `LutAsset` ready for trilinear sampling & GPU baking.
 */
export function parseCubeLut(text: string, fileName: string): LutAsset {
  const lines = text.split(/\r?\n/)
  let title = fileName.replace(/\.[^.]+$/, '')
  let size3d = 0
  let size1d = 0
  let domainMin: [number, number, number] = [0, 0, 0]
  let domainMax: [number, number, number] = [1, 1, 1]
  const rawValues: number[] = []

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue

    const upper = line.toUpperCase()
    if (upper.startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/i)
      if (m?.[1]?.trim()) title = m[1].trim()
      continue
    }
    if (upper.startsWith('LUT_3D_SIZE')) {
      const parts = line.split(/\s+/)
      const n = Number(parts[1])
      if (Number.isFinite(n) && n >= 2 && n <= 129) size3d = Math.round(n)
      continue
    }
    if (upper.startsWith('LUT_1D_SIZE')) {
      const parts = line.split(/\s+/)
      const n = Number(parts[1])
      if (Number.isFinite(n) && n >= 2 && n <= 65536) size1d = Math.round(n)
      continue
    }
    if (upper.startsWith('DOMAIN_MIN')) {
      const parts = line.split(/\s+/).slice(1).map(Number)
      if (parts.length >= 3 && parts.every(Number.isFinite)) {
        domainMin = [parts[0], parts[1], parts[2]]
      }
      continue
    }
    if (upper.startsWith('DOMAIN_MAX')) {
      const parts = line.split(/\s+/).slice(1).map(Number)
      if (parts.length >= 3 && parts.every(Number.isFinite)) {
        domainMax = [parts[0], parts[1], parts[2]]
      }
      continue
    }
    if (
      upper.startsWith('LUT_3D_INPUT_RANGE') ||
      upper.startsWith('LUT_1D_INPUT_RANGE')
    ) {
      const parts = line.split(/\s+/).slice(1).map(Number)
      if (parts.length >= 2 && parts.every(Number.isFinite)) {
        domainMin = [parts[0], parts[0], parts[0]]
        domainMax = [parts[1], parts[1], parts[1]]
      }
      continue
    }

    // Numeric RGB triplet
    const parts = line.split(/\s+/)
    if (parts.length >= 3) {
      const r = Number(parts[0])
      const g = Number(parts[1])
      const b = Number(parts[2])
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        rawValues.push(r, g, b)
      }
    }
  }

  const tripletCount = Math.floor(rawValues.length / 3)
  if (tripletCount === 0) {
    throw new Error(`No LUT color entries found in "${fileName}".`)
  }

  // Convert 1D LUT into a compact 17^3 3D LUT so the GPU pipeline stays unified
  if (size1d > 0 && size3d === 0) {
    const outSize = 17
    const out = new Float32Array(outSize * outSize * outSize * 3)
    const sample1d = (v: number, ch: number) => {
      const clamped = Math.max(0, Math.min(1, v))
      const pos = clamped * (tripletCount - 1)
      const i0 = Math.floor(pos)
      const i1 = Math.min(tripletCount - 1, i0 + 1)
      const f = pos - i0
      return rawValues[i0 * 3 + ch] * (1 - f) + rawValues[i1 * 3 + ch] * f
    }

    let dst = 0
    for (let bi = 0; bi < outSize; bi++) {
      const bVal = sample1d(bi / (outSize - 1), 2)
      for (let gi = 0; gi < outSize; gi++) {
        const gVal = sample1d(gi / (outSize - 1), 1)
        for (let ri = 0; ri < outSize; ri++) {
          out[dst++] = sample1d(ri / (outSize - 1), 0)
          out[dst++] = gVal
          out[dst++] = bVal
        }
      }
    }
    return {
      id: `lut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: title,
      fileName,
      size: outSize,
      data: out,
      domainMin,
      domainMax,
    }
  }

  const inferredSize =
    size3d > 0 ? size3d : Math.round(Math.cbrt(tripletCount))
  const expected = inferredSize * inferredSize * inferredSize
  if (inferredSize < 2 || tripletCount < expected) {
    throw new Error(
      `Invalid 3D .cube LUT "${fileName}" (expected ${expected} RGB rows, got ${tripletCount}).`
    )
  }

  const data = new Float32Array(expected * 3)
  for (let i = 0; i < expected * 3; i++) {
    data[i] = Math.max(0, Math.min(1, rawValues[i]))
  }

  return {
    id: `lut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: title,
    fileName,
    size: inferredSize,
    data,
    domainMin,
    domainMax,
  }
}

/**
 * Parses an Autodesk / Lustre / Flame `.3dl` file into the same canonical R-fastest
 * 3D `LutAsset` layout. Handles 10-bit (0..1023), 12-bit (0..4095), and 16-bit (0..65535)
 * output integers automatically, and transposes `.3dl` B-fastest ordering to R-fastest.
 */
export function parse3dlLut(text: string, fileName: string): LutAsset {
  const lines = text.split(/\r?\n/)
  const title = fileName.replace(/\.[^.]+$/, '')
  const triplets: [number, number, number][] = []
  let maxVal = 0
  let meshSize = 0

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#') || line.startsWith('3DMESH')) continue
    if (line.startsWith('Mesh')) {
      const parts = line.split(/\s+/).slice(1).map(Number)
      if (parts.length >= 2 && Number.isFinite(parts[0])) {
        meshSize = Math.pow(2, parts[0]) + 1
      }
      continue
    }

    const nums = line.split(/\s+/).map(Number)
    if (nums.some((n) => !Number.isFinite(n))) continue

    // First line with >3 numbers is the input shaper / mesh header (e.g. "0 64 128 ... 1023")
    if (nums.length > 3 && triplets.length === 0) {
      meshSize = nums.length
      continue
    }

    if (nums.length >= 3) {
      const r = nums[0]
      const g = nums[1]
      const b = nums[2]
      maxVal = Math.max(maxVal, r, g, b)
      triplets.push([r, g, b])
    }
  }

  const size = meshSize >= 2 ? meshSize : Math.round(Math.cbrt(triplets.length))
  const expected = size * size * size
  if (size < 2 || triplets.length < expected) {
    throw new Error(
      `Invalid .3dl LUT "${fileName}" (expected ${expected} entries, got ${triplets.length}).`
    )
  }

  // Detect bit-depth scale (float 0..1, 10-bit 1023, 12-bit 4095, 14-bit 16383, 16-bit 65535)
  let denom = 4095
  if (maxVal <= 1.05) denom = 1
  else if (maxVal <= 255) denom = 255
  else if (maxVal <= 1023) denom = 1023
  else if (maxVal <= 4095) denom = 4095
  else if (maxVal <= 16383) denom = 16383
  else denom = 65535

  // .3dl iterates B fastest (r outer, g middle, b inner). Convert to canonical R-fastest (.cube) layout.
  const data = new Float32Array(expected * 3)
  let srcIdx = 0
  for (let ri = 0; ri < size; ri++) {
    for (let gi = 0; gi < size; gi++) {
      for (let bi = 0; bi < size; bi++) {
        const [r, g, b] = triplets[srcIdx++]
        const dstIdx = (bi * size * size + gi * size + ri) * 3
        data[dstIdx] = Math.max(0, Math.min(1, r / denom))
        data[dstIdx + 1] = Math.max(0, Math.min(1, g / denom))
        data[dstIdx + 2] = Math.max(0, Math.min(1, b / denom))
      }
    }
  }

  return {
    id: `lut-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: title,
    fileName,
    size,
    data,
    domainMin: [0, 0, 0],
    domainMax: [1, 1, 1],
  }
}

export function parseLutFile(text: string, fileName: string): LutAsset {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.3dl')) {
    return parse3dlLut(text, fileName)
  }
  return parseCubeLut(text, fileName)
}

/**
 * Trilinear interpolation of an RGB color [0..1] through a canonical R-fastest 3D LUT.
 */
export function sampleLut3D(
  lut: LutAsset,
  rIn: number,
  gIn: number,
  bIn: number
): [number, number, number] {
  const n = lut.size
  const maxIdx = n - 1
  const [minR, minG, minB] = lut.domainMin
  const [maxR, maxG, maxB] = lut.domainMax

  const rn = Math.max(0, Math.min(1, (rIn - minR) / Math.max(1e-5, maxR - minR)))
  const gn = Math.max(0, Math.min(1, (gIn - minG) / Math.max(1e-5, maxG - minG)))
  const bn = Math.max(0, Math.min(1, (bIn - minB) / Math.max(1e-5, maxB - minB)))

  const rf = rn * maxIdx
  const gf = gn * maxIdx
  const bf = bn * maxIdx

  const r0 = Math.floor(rf)
  const g0 = Math.floor(gf)
  const b0 = Math.floor(bf)
  const r1 = Math.min(maxIdx, r0 + 1)
  const g1 = Math.min(maxIdx, g0 + 1)
  const b1 = Math.min(maxIdx, b0 + 1)

  const dr = rf - r0
  const dg = gf - g0
  const db = bf - b0

  const data = lut.data
  const strideG = n
  const strideB = n * n

  const idx = (ri: number, gi: number, bi: number) =>
    (bi * strideB + gi * strideG + ri) * 3

  const i000 = idx(r0, g0, b0)
  const i100 = idx(r1, g0, b0)
  const i010 = idx(r0, g1, b0)
  const i110 = idx(r1, g1, b0)
  const i001 = idx(r0, g0, b1)
  const i101 = idx(r1, g0, b1)
  const i011 = idx(r0, g1, b1)
  const i111 = idx(r1, g1, b1)

  const out: [number, number, number] = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    const c00 = data[i000 + c] * (1 - dr) + data[i100 + c] * dr
    const c10 = data[i010 + c] * (1 - dr) + data[i110 + c] * dr
    const c01 = data[i001 + c] * (1 - dr) + data[i101 + c] * dr
    const c11 = data[i011 + c] * (1 - dr) + data[i111 + c] * dr
    const c0 = c00 * (1 - dg) + c10 * dg
    const c1 = c01 * (1 - dg) + c11 * dg
    out[c] = c0 * (1 - db) + c1 * db
  }

  return out
}

/**
 * Generates procedural built-in 17^3 film LUTs so users can preview real 3D LUTs
 * immediately even before importing custom `.cube` / `.3dl` files.
 */
function generateProceduralLut(
  id: string,
  name: string,
  transform: (r: number, g: number, b: number) => [number, number, number]
): LutAsset {
  const size = 17
  const data = new Float32Array(size * size * size * 3)
  let ptr = 0
  for (let bi = 0; bi < size; bi++) {
    const b = bi / (size - 1)
    for (let gi = 0; gi < size; gi++) {
      const g = gi / (size - 1)
      for (let ri = 0; ri < size; ri++) {
        const r = ri / (size - 1)
        const [or, og, ob] = transform(r, g, b)
        data[ptr++] = Math.max(0, Math.min(1, or))
        data[ptr++] = Math.max(0, Math.min(1, og))
        data[ptr++] = Math.max(0, Math.min(1, ob))
      }
    }
  }
  return {
    id,
    name,
    fileName: `${id}.cube`,
    size,
    data,
    domainMin: [0, 0, 0],
    domainMax: [1, 1, 1],
    builtIn: true,
  }
}

const sCurve = (v: number, strength = 0.25) => {
  const c = Math.max(0, Math.min(1, v))
  const s = c * c * (3 - 2 * c)
  return c * (1 - strength) + s * strength
}

export const BUILTIN_LUTS: LutAsset[] = [
  generateProceduralLut('builtin-teal-orange', 'Teal & Orange', (r, g, b) => {
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const shadow = Math.pow(1 - l, 1.8)
    const high = Math.pow(l, 1.4)
    const nr = sCurve(r + high * 0.11 - shadow * 0.07, 0.35)
    const ng = sCurve(g + high * 0.02 + shadow * 0.03, 0.3)
    const nb = sCurve(b - high * 0.1 + shadow * 0.14, 0.35)
    return [nr, ng, nb]
  }),
  generateProceduralLut('builtin-kodak-2383', 'Kodak 2383 Film', (r, g, b) => {
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const lift = 0.025
    let nr = lift + sCurve(r * 1.03, 0.45) * (1 - lift * 1.4)
    let ng = lift * 0.9 + sCurve(g * 1.0, 0.42) * (1 - lift * 1.2)
    let nb = lift * 1.15 + sCurve(b * 0.94, 0.48) * (1 - lift * 1.5)
    // Classic warm highlights & cool cyan-green shadows
    nr += Math.pow(l, 2) * 0.06 - Math.pow(1 - l, 2) * 0.03
    nb += Math.pow(1 - l, 2) * 0.05 - Math.pow(l, 2) * 0.05
    return [nr, ng, nb]
  }),
  generateProceduralLut('builtin-moody-noir', 'Moody B&W Noir', (r, g, b) => {
    const l = 0.28 * r + 0.62 * g + 0.1 * b
    const c = sCurve(Math.pow(Math.max(0, l), 1.08), 0.65)
    return [c * 0.99, c, c * 1.02]
  }),
  generateProceduralLut('builtin-golden-hour', 'Golden Hour', (r, g, b) => {
    const nr = sCurve(r * 1.09 + 0.03, 0.28)
    const ng = sCurve(g * 1.02 + 0.01, 0.25)
    const nb = sCurve(b * 0.86, 0.22)
    return [nr, ng, nb]
  }),
  generateProceduralLut('builtin-cyber-neon', 'Cyberpunk Neon', (r, g, b) => {
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const nr = sCurve(r * 1.08 + Math.pow(l, 2.2) * 0.08, 0.45)
    const ng = sCurve(g * 0.92 + Math.pow(1 - l, 1.8) * 0.07, 0.35)
    const nb = sCurve(b * 1.14 + 0.04, 0.45)
    return [nr, ng, nb]
  }),
  generateProceduralLut('builtin-matte-vintage', 'Vintage Matte', (r, g, b) => {
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const desat = 0.22
    let nr = r * (1 - desat) + l * desat
    let ng = g * (1 - desat) + l * desat
    let nb = b * (1 - desat) + l * desat
    nr = 0.055 + nr * 0.88 + 0.02
    ng = 0.05 + ng * 0.87 + 0.01
    nb = 0.065 + nb * 0.82
    return [nr, ng, nb]
  }),
]
