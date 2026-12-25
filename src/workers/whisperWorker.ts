import { env, pipeline } from '@huggingface/transformers'

env.allowLocalModels = false
env.useBrowserCache = true

type Transcriber = Awaited<ReturnType<typeof pipeline<'automatic-speech-recognition'>>>

let cachedModelId: string | null = null
let cachedDevice: 'webgpu' | 'wasm' = 'wasm'
let cachedPipe: Transcriber | null = null

async function detectDevice(): Promise<'webgpu' | 'wasm'> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }
    if (nav.gpu) {
      const adapter = await nav.gpu.requestAdapter()
      if (adapter) return 'webgpu'
    }
  } catch {
    // Fallback to WASM
  }
  return 'wasm'
}

async function getPipeline(modelId: string): Promise<Transcriber> {
  if (cachedPipe && cachedModelId === modelId) {
    return cachedPipe
  }

  const preferredDevice = await detectDevice()
  const devicesToTry: ('webgpu' | 'wasm')[] =
    preferredDevice === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm']

  let lastError: unknown = null

  for (const device of devicesToTry) {
    try {
      self.postMessage({
        type: 'progress',
        status: 'loading-model',
        percent: 5,
        device,
        message: `Loading ${modelId.split('/').pop()} (${device.toUpperCase()})...`,
      })

      const pipe = await pipeline('automatic-speech-recognition', modelId, {
        device,
        dtype: device === 'webgpu' ? 'fp32' : 'q8',
        progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
          if (info.status === 'progress' && typeof info.progress === 'number') {
            self.postMessage({
              type: 'progress',
              status: 'loading-model',
              percent: Math.min(95, Math.round(info.progress)),
              device,
              message: `Caching model locally (${Math.round(info.progress)}%)...`,
            })
          }
        },
      })

      cachedPipe = pipe
      cachedModelId = modelId
      cachedDevice = device
      return pipe
    } catch (err) {
      lastError = err
    }
  }

  throw lastError ?? new Error('Failed to load Whisper model')
}

interface SpeechSpan {
  start: number // seconds
  end: number // seconds
}

/**
 * Energy-based Voice Activity Detection (VAD) on 16kHz mono PCM.
 * Splits audio on pauses >= 0.65s into clean padded speech spans (max 25s each).
 * This eliminates Whisper stopping early on long silences and prevents silence hallucinations.
 */
function extractSpeechSpans(pcm: Float32Array, sampleRate = 16000): SpeechSpan[] {
  const duration = pcm.length / sampleRate
  if (duration <= 0.1) return []

  const frameSec = 0.02
  const frameSamples = Math.floor(sampleRate * frameSec)
  const numFrames = Math.ceil(pcm.length / frameSamples)
  const thresholdDb = -40
  const minSplitSilenceFrames = Math.round(0.65 / frameSec)

  // Mark silent frames
  const isSilent = new Uint8Array(numFrames)
  for (let i = 0; i < numFrames; i++) {
    const s = i * frameSamples
    const e = Math.min(pcm.length, s + frameSamples)
    let sumSq = 0
    for (let j = s; j < e; j++) {
      const v = pcm[j]
      sumSq += v * v
    }
    const rms = Math.sqrt(sumSq / Math.max(1, e - s))
    const db = rms > 1e-7 ? 20 * Math.log10(rms) : -100
    isSilent[i] = db < thresholdDb ? 1 : 0
  }

  // Find silence breaks >= 0.65s
  const breaks: { start: number; end: number }[] = []
  let runStart = -1
  for (let i = 0; i < numFrames; i++) {
    if (isSilent[i]) {
      if (runStart === -1) runStart = i
    } else {
      if (runStart !== -1 && i - runStart >= minSplitSilenceFrames) {
        breaks.push({ start: runStart * frameSec, end: i * frameSec })
      }
      runStart = -1
    }
  }
  if (runStart !== -1 && numFrames - runStart >= minSplitSilenceFrames) {
    breaks.push({ start: runStart * frameSec, end: duration })
  }

  // Build speech spans between silence breaks
  const rawSpans: SpeechSpan[] = []
  let cursor = 0
  for (const b of breaks) {
    if (b.start - cursor > 0.15) {
      rawSpans.push({
        start: Math.max(0, cursor - 0.12),
        end: Math.min(duration, b.start + 0.12),
      })
    }
    cursor = b.end
  }
  if (duration - cursor > 0.15) {
    rawSpans.push({
      start: Math.max(0, cursor - 0.12),
      end: duration,
    })
  }

  if (rawSpans.length === 0) {
    return [{ start: 0, end: duration }]
  }

  // Split any individual span > 25s into <= 25s slices
  const finalSpans: SpeechSpan[] = []
  for (const sp of rawSpans) {
    if (sp.end - sp.start <= 25) {
      finalSpans.push(sp)
    } else {
      let c = sp.start
      while (c < sp.end) {
        const nextEnd = Math.min(sp.end, c + 24)
        finalSpans.push({ start: c, end: nextEnd })
        c = nextEnd
      }
    }
  }

  return finalSpans
}

interface TranscribeRequest {
  type: 'transcribe'
  audio: Float32Array
  modelId: string
  language?: string
}

type WhisperOutput = {
  text?: string
  chunks?: Array<{ text: string; timestamp: [number | null, number | null] }>
}

self.addEventListener('message', async (event: MessageEvent<TranscribeRequest>) => {
  const msg = event.data
  if (msg.type !== 'transcribe') return

  try {
    const transcriber = await getPipeline(msg.modelId)
    const sampleRate = 16000
    const spans = extractSpeechSpans(msg.audio, sampleRate)
    const isEnglishOnly = msg.modelId.includes('.en')

    const allWords: Array<{ text: string; start: number; end: number }> = []

    for (let idx = 0; idx < spans.length; idx++) {
      const span = spans[idx]
      const pct = 15 + Math.round((idx / Math.max(1, spans.length)) * 80)
      self.postMessage({
        type: 'progress',
        status: 'transcribing',
        percent: pct,
        device: cachedDevice,
        message: `Transcribing speech block ${idx + 1} / ${spans.length} (${cachedDevice.toUpperCase()})...`,
      })

      const startSample = Math.max(0, Math.floor(span.start * sampleRate))
      const endSample = Math.min(msg.audio.length, Math.ceil(span.end * sampleRate))
      const slice = msg.audio.subarray(startSample, endSample)
      const sliceDuration = slice.length / sampleRate
      if (sliceDuration < 0.12) continue

      const baseOptions: Record<string, unknown> = {}
      if (!isEnglishOnly && msg.language && msg.language !== 'auto') {
        baseOptions.language = msg.language
        baseOptions.task = 'transcribe'
      }

      let output: WhisperOutput
      let isWordLevel = true

      try {
        output = (await transcriber(slice, {
          ...baseOptions,
          return_timestamps: 'word',
        })) as WhisperOutput
      } catch {
        isWordLevel = false
        output = (await transcriber(slice, {
          ...baseOptions,
          return_timestamps: true,
        })) as WhisperOutput
      }

      const rawChunks = output.chunks ?? []

      // If chunks came back empty or obviously broken, distribute full text across the speech span
      if (rawChunks.length === 0 && output.text?.trim()) {
        const parts = output.text.trim().split(/\s+/).filter(Boolean)
        const totalChars = parts.reduce((acc, p) => acc + Math.max(1, p.length), 0)
        let cursor = span.start
        for (const p of parts) {
          const share = (Math.max(1, p.length) / totalChars) * sliceDuration
          allWords.push({ text: p, start: cursor, end: cursor + share })
          cursor += share
        }
        continue
      }

      // Check whether timestamps look valid within [0, sliceDuration + 0.5]
      const validTimestamps = rawChunks.every((c) => {
        const s = c.timestamp?.[0]
        return typeof s === 'number' && s >= 0 && s <= sliceDuration + 0.6
      })

      if (!validTimestamps) {
        const joined = rawChunks
          .map((c) => c.text.trim())
          .join(' ')
          .trim()
        const parts = joined.split(/\s+/).filter(Boolean)
        const totalChars = parts.reduce((acc, p) => acc + Math.max(1, p.length), 0)
        let cursor = span.start
        for (const p of parts) {
          const share = (Math.max(1, p.length) / totalChars) * sliceDuration
          allWords.push({ text: p, start: cursor, end: cursor + share })
          cursor += share
        }
        continue
      }

      rawChunks.forEach((chunk, i) => {
        const relStart = typeof chunk.timestamp?.[0] === 'number' ? chunk.timestamp[0] : 0
        const nextRelStart =
          typeof rawChunks[i + 1]?.timestamp?.[0] === 'number'
            ? (rawChunks[i + 1].timestamp[0] as number)
            : sliceDuration
        const relEnd =
          typeof chunk.timestamp?.[1] === 'number'
            ? chunk.timestamp[1]
            : Math.min(sliceDuration, Math.max(relStart + 0.15, nextRelStart))

        const absStart = Math.min(span.end, span.start + Math.max(0, relStart))
        const absEnd = Math.min(
          span.end,
          Math.max(absStart + 0.05, span.start + Math.min(sliceDuration, relEnd))
        )

        const text = chunk.text.trim()
        if (!text) return

        const parts = isWordLevel ? [text] : text.split(/\s+/).filter(Boolean)
        if (parts.length === 1) {
          allWords.push({ text: parts[0], start: absStart, end: absEnd })
        } else {
          const totalChars = parts.reduce((acc, p) => acc + Math.max(1, p.length), 0)
          const segDur = Math.max(0.08, absEnd - absStart)
          let cursor = absStart
          for (const p of parts) {
            const share = (Math.max(1, p.length) / totalChars) * segDur
            allWords.push({ text: p, start: cursor, end: cursor + share })
            cursor += share
          }
        }
      })
    }

    self.postMessage({
      type: 'complete',
      words: allWords,
      device: cachedDevice,
    })
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    })
  }
})
