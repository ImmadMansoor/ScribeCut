export interface SpeechEnhancementResult {
  pcm: Float32Array
  applied: boolean
  estimatedSnrDb: number
}

// 20 Bark-spaced frequency band edges (Hz) covering 0..8kHz (16kHz Nyquist)
const BARK_BAND_EDGES_HZ = [
  0, 85, 160, 250, 350, 480, 630, 800, 1000, 1250, 1550, 1900, 2300, 2800,
  3400, 4100, 4900, 5800, 6800, 8000,
]

function fftInPlace(re: Float32Array, im: Float32Array, invert = false): void {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let tmp = re[i]
      re[i] = re[j]
      re[j] = tmp
      tmp = im[i]
      im[i] = im[j]
      im[j] = tmp
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((2 * Math.PI) / len) * (invert ? -1 : 1)
    const wlenRe = Math.cos(ang)
    const wlenIm = Math.sin(ang)
    const half = len >> 1

    for (let i = 0; i < n; i += len) {
      let wRe = 1
      let wIm = 0
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j]
        const uIm = im[i + j]
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe

        re[i + j] = uRe + vRe
        im[i + j] = uIm + vIm
        re[i + j + half] = uRe - vRe
        im[i + j + half] = uIm - vIm

        const nextWRe = wRe * wlenRe - wIm * wlenIm
        wIm = wRe * wlenIm + wIm * wlenRe
        wRe = nextWRe
      }
    }
  }

  if (invert) {
    for (let i = 0; i < n; i++) {
      re[i] /= n
      im[i] /= n
    }
  }
}

/**
 * Zero-dependency, 0 MB psychoacoustic Bark-band STFT Wiener speech enhancer
 * designed specifically as a pre-Whisper ASR front-end on 16 kHz mono PCM.
 *
 * Key design choices (validated head-to-head on noisy multi-speaker audio):
 *  - 1024-sample Hann window (64 ms @ 16 kHz) with 75% overlap (hop = 256)
 *    to eliminate musical-noise artifacts that confuse Whisper mel spectrograms.
 *  - 20 Bark-spaced frequency bands with linear bin interpolation to preserve
 *    natural speech formants and consonants.
 *  - Automatic SNR gate (> 28 dB): bypasses completely on clean studio mics so
 *    already-clean audio stays 100% untouched.
 *  - Never mutates the input PCM buffer (user playback & export audio remain untouched).
 */
export function enhanceSpeechForAsr(
  pcm: Float32Array,
  sampleRate = 16000
): SpeechEnhancementResult {
  const N = 1024
  const hop = 256 // 75% overlap
  if (pcm.length < N * 4) {
    return { pcm, applied: false, estimatedSnrDb: 99 }
  }

  const bins = (N >> 1) + 1
  const win = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / N))
  }

  const bandBins = BARK_BAND_EDGES_HZ.map((hz) =>
    Math.max(0, Math.min(bins - 1, Math.round((hz * N) / sampleRate)))
  )
  const numBands = bandBins.length - 1
  const numFrames = Math.floor((pcm.length - N) / hop) + 1

  const bandPow: Float32Array[] = Array.from(
    { length: numBands },
    () => new Float32Array(numFrames)
  )
  const frameSpeechEnergy = new Float32Array(numFrames)
  const re = new Float32Array(N)
  const im = new Float32Array(N)

  // Pass 1: analyze Bark-band power spectrum & estimate clip SNR
  for (let f = 0; f < numFrames; f++) {
    const off = f * hop
    re.fill(0)
    im.fill(0)
    for (let i = 0; i < N; i++) {
      re[i] = pcm[off + i] * win[i]
    }
    fftInPlace(re, im, false)

    let speechSum = 0
    for (let b = 0; b < numBands; b++) {
      const s = bandBins[b]
      const e = Math.max(s + 1, bandBins[b + 1])
      let sum = 0
      for (let k = s; k < e; k++) {
        sum += re[k] * re[k] + im[k] * im[k]
      }
      bandPow[b][f] = sum / (e - s)
      if (b >= 1) speechSum += sum
    }
    frameSpeechEnergy[f] = speechSum
  }

  const sortedEnergy = Array.from(frameSpeechEnergy).sort((a, b) => a - b)
  const p85 = sortedEnergy[Math.floor(numFrames * 0.85)] ?? 0
  const p10 = sortedEnergy[Math.floor(numFrames * 0.10)] ?? 0
  if (p85 < 1e-9) {
    return { pcm, applied: false, estimatedSnrDb: 99 }
  }

  const estimatedSnrDb = 10 * Math.log10((p85 + 1e-12) / (p10 + 1e-12))

  // Clean studio microphones (> 28 dB SNR): bypass untouched
  if (estimatedSnrDb > 28) {
    return { pcm, applied: false, estimatedSnrDb }
  }

  // Estimate per-band background noise floor from 25th percentile across the clip
  const noiseBand = new Float32Array(numBands)
  for (let b = 0; b < numBands; b++) {
    const sorted = Array.from(bandPow[b]).sort((a, c) => a - c)
    noiseBand[b] = sorted[Math.floor(sorted.length * 0.25)] ?? 1e-12
  }

  const maxReductionDb = 12
  const oversub = 1.6
  const minGain = Math.pow(10, -maxReductionDb / 20)
  const hpfBin = Math.round((85 * N) / sampleRate)

  const out = new Float32Array(pcm.length)
  const norm = new Float32Array(pcm.length)
  const smoothGain = new Float32Array(numBands).fill(1.0)
  const binGain = new Float32Array(bins)

  // Pass 2: smooth Bark-band Wiener gain + 75% overlap-add synthesis
  for (let f = 0; f < numFrames; f++) {
    const off = f * hop
    re.fill(0)
    im.fill(0)
    for (let i = 0; i < N; i++) {
      re[i] = pcm[off + i] * win[i]
    }
    fftInPlace(re, im, false)

    for (let b = 0; b < numBands; b++) {
      const p = bandPow[b][f]
      const n = noiseBand[b] * oversub + 1e-12
      const snr = Math.max(0, p / n - 1)
      const targetGain = Math.max(minGain, Math.min(1.0, snr / (snr + 1)))
      // Fast attack when speech begins, gentler release to preserve word endings
      const smoothing = targetGain > smoothGain[b] ? 0.55 : 0.82
      smoothGain[b] = smoothing * smoothGain[b] + (1 - smoothing) * targetGain
    }

    for (let b = 0; b < numBands; b++) {
      const s = bandBins[b]
      const e = Math.max(s + 1, bandBins[b + 1])
      const g0 = smoothGain[b]
      const g1 = smoothGain[Math.min(numBands - 1, b + 1)]
      const width = Math.max(1, e - s)
      for (let k = s; k < e && k < bins; k++) {
        binGain[k] = g0 + (g1 - g0) * ((k - s) / width)
      }
    }
    binGain[bins - 1] = smoothGain[numBands - 1]

    for (let k = 0; k < bins; k++) {
      const g = k < hpfBin ? 0.1 : binGain[k]
      re[k] *= g
      im[k] *= g
      if (k > 0 && k < N >> 1) {
        re[N - k] = re[k]
        im[N - k] = -im[k]
      }
    }

    fftInPlace(re, im, true)

    for (let i = 0; i < N && off + i < out.length; i++) {
      const w = win[i]
      out[off + i] += re[i] * w
      norm[off + i] += w * w
    }
  }

  for (let i = 0; i < out.length; i++) {
    if (norm[i] > 1e-6) {
      const v = out[i] / norm[i]
      out[i] = v > 1 ? 1 : v < -1 ? -1 : v
    } else {
      out[i] = pcm[i]
    }
  }

  return { pcm: out, applied: true, estimatedSnrDb }
}
