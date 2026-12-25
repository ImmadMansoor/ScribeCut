import type { AudioAnalysis, SilenceRange, SilenceSettings } from '../types/editor'

const FRAME_DURATION = 0.02 // 20ms analysis windows
const WAVEFORM_BARS = 360

/**
 * Decodes audio from any video or audio File in-browser using Web Audio API.
 * Produces:
 *  - 16kHz mono Float32Array for local Whisper transcription
 *  - Per-20ms RMS dB envelope for instant adjustable silence detection
 *  - Normalized waveform peaks for UI rendering
 */
export async function analyzeMediaAudio(file: File): Promise<AudioAnalysis> {
  const arrayBuffer = await file.arrayBuffer()
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AudioCtx()

  let audioBuffer: AudioBuffer
  try {
    audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0))
  } finally {
    await ctx.close()
  }

  const duration = audioBuffer.duration
  const sampleRate = audioBuffer.sampleRate
  const mono = mixToMono(audioBuffer)

  // Compute RMS dB per 20ms frame
  const samplesPerFrame = Math.max(1, Math.floor(sampleRate * FRAME_DURATION))
  const frameCount = Math.ceil(mono.length / samplesPerFrame)
  const rmsDb: number[] = new Array(frameCount)

  for (let i = 0; i < frameCount; i++) {
    const start = i * samplesPerFrame
    const end = Math.min(mono.length, start + samplesPerFrame)
    let sumSq = 0
    for (let j = start; j < end; j++) {
      const s = mono[j]
      sumSq += s * s
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start))
    rmsDb[i] = rms > 1e-7 ? 20 * Math.log10(rms) : -100
  }

  // Compute normalized visual waveform peaks
  const samplesPerBar = Math.max(1, Math.floor(mono.length / WAVEFORM_BARS))
  const peaks: number[] = []
  let maxPeak = 0.001

  for (let i = 0; i < WAVEFORM_BARS; i++) {
    const start = i * samplesPerBar
    const end = Math.min(mono.length, start + samplesPerBar)
    let peak = 0
    for (let j = start; j < end; j++) {
      const v = Math.abs(mono[j])
      if (v > peak) peak = v
    }
    peaks.push(peak)
    if (peak > maxPeak) maxPeak = peak
  }

  const normalizedPeaks = peaks.map((p) => Math.min(1, p / maxPeak))

  // Resample to 16kHz mono for Whisper
  const pcm16k = await resampleTo16k(audioBuffer)

  return {
    duration,
    sampleRate,
    peaks: normalizedPeaks,
    rmsDb,
    frameDuration: FRAME_DURATION,
    pcm16k,
    audioBuffer,
  }
}

function mixToMono(buffer: AudioBuffer): Float32Array {
  const length = buffer.length
  const channels = buffer.numberOfChannels
  if (channels === 1) {
    return buffer.getChannelData(0)
  }
  const out = new Float32Array(length)
  for (let c = 0; c < channels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) {
      out[i] += data[i] / channels
    }
  }
  return out
}

async function resampleTo16k(audioBuffer: AudioBuffer): Promise<Float32Array> {
  const targetRate = 16000
  const targetLength = Math.max(1, Math.ceil(audioBuffer.duration * targetRate))
  const offline = new OfflineAudioContext(1, targetLength, targetRate)
  const source = offline.createBufferSource()
  source.buffer = audioBuffer
  source.connect(offline.destination)
  source.start(0)
  const rendered = await offline.startRendering()
  return rendered.getChannelData(0)
}

/**
 * Instantly detects silence ranges from cached RMS dB frames.
 */
export function detectSilences(
  rmsDb: number[],
  frameDuration: number,
  duration: number,
  settings: SilenceSettings
): SilenceRange[] {
  const { thresholdDb, minSilenceSec, paddingMs } = settings
  const paddingSec = paddingMs / 1000
  const rawSilences: SilenceRange[] = []

  let inSilence = false
  let silenceStart = 0

  for (let i = 0; i < rmsDb.length; i++) {
    const isSilent = rmsDb[i] < thresholdDb
    const t = i * frameDuration

    if (isSilent && !inSilence) {
      inSilence = true
      silenceStart = t
    } else if (!isSilent && inSilence) {
      inSilence = false
      const silenceEnd = t
      if (silenceEnd - silenceStart >= minSilenceSec) {
        const paddedStart = silenceStart + paddingSec
        const paddedEnd = silenceEnd - paddingSec
        if (paddedEnd - paddedStart >= 0.12) {
          rawSilences.push({ start: paddedStart, end: paddedEnd })
        }
      }
    }
  }

  if (inSilence) {
    const silenceEnd = duration
    if (silenceEnd - silenceStart >= minSilenceSec) {
      const paddedStart = silenceStart + paddingSec
      if (silenceEnd - paddedStart >= 0.12) {
        rawSilences.push({ start: paddedStart, end: silenceEnd })
      }
    }
  }

  return rawSilences
}
