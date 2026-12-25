import { env, pipeline } from '@huggingface/transformers'

env.allowLocalModels = false
env.useBrowserCache = true

type Transcriber = Awaited<ReturnType<typeof pipeline<'automatic-speech-recognition'>>>

let cachedModelId: string | null = null
let cachedDevice: 'webgpu' | 'wasm' = 'wasm'
let cachedPipe: Transcriber | null = null

self.postMessage({ type: 'ready' })

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
    promise.then(
      (val) => {
        clearTimeout(timer)
        resolve(val)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

function formatMb(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function getPipeline(
  modelId: string,
  targetDevice: 'webgpu' | 'wasm'
): Promise<Transcriber> {
  if (cachedPipe && cachedModelId === modelId && cachedDevice === targetDevice) {
    return cachedPipe
  }

  self.postMessage({
    type: 'progress',
    status: 'loading-model',
    percent: 8,
    device: targetDevice,
    message: `Loading ${modelId.split('/').pop()} on ${targetDevice.toUpperCase()}...`,
  })

  const fileProgress = new Map<string, { loaded: number; total: number }>()

  // Official Hugging Face Transformers.js dtype per backend:
  // - WASM (CPU): q8 (~40MB, rock-solid on 100% of machines)
  // - WebGPU (GPU): fp32 encoder + q4 decoder (avoids GTX/Turing q8 Device Lost crashes!)
  const dtype =
    targetDevice === 'webgpu'
      ? { encoder_model: 'fp32' as const, decoder_model_merged: 'q4' as const }
      : ('q8' as const)

  const pipe = await withTimeout(
    pipeline('automatic-speech-recognition', modelId, {
      device: targetDevice,
      dtype,
      progress_callback: (info: {
        status?: string
        progress?: number
        loaded?: number
        total?: number
        file?: string
      }) => {
        const fname = info.file ? info.file.split('/').pop() : 'weights'
        if (info.file && typeof info.loaded === 'number' && typeof info.total === 'number') {
          fileProgress.set(info.file, { loaded: info.loaded, total: info.total })
        }

        let loadedSum = 0
        let totalSum = 0
        fileProgress.forEach((v) => {
          loadedSum += v.loaded
          totalSum += v.total
        })

        const pct =
          totalSum > 0
            ? Math.min(95, Math.max(8, Math.round((loadedSum / totalSum) * 85) + 8))
            : typeof info.progress === 'number'
              ? Math.min(95, Math.max(8, Math.round(info.progress)))
              : 12

        if (info.status === 'initiate' || info.status === 'download') {
          self.postMessage({
            type: 'progress',
            status: 'loading-model',
            percent: pct,
            device: targetDevice,
            message: `Fetching ${fname} (${targetDevice.toUpperCase()})...`,
          })
        } else if (info.status === 'progress') {
          const sizeStr =
            totalSum > 0 ? ` • ${formatMb(loadedSum)} / ${formatMb(totalSum)}` : ''
          self.postMessage({
            type: 'progress',
            status: 'loading-model',
            percent: pct,
            device: targetDevice,
            message: `Downloading ${fname}${sizeStr}`,
          })
        } else if (info.status === 'ready') {
          self.postMessage({
            type: 'progress',
            status: 'loading-model',
            percent: 96,
            device: targetDevice,
            message: `Model ready on ${targetDevice.toUpperCase()}`,
          })
        }
      },
    }),
    180_000,
    `Model load (${targetDevice})`
  )

  cachedPipe = pipe
  cachedModelId = modelId
  cachedDevice = targetDevice
  return pipe
}

interface SpeechSpan {
  start: number
  end: number
}

/**
 * Energy-based Voice Activity Detection (VAD) on 16kHz mono PCM.
 * Splits audio on pauses >= 0.65s into clean padded speech spans (max 20s each)
 * to keep memory low and prevent Whisper silence hallucinations or early stops.
 */
function extractSpeechSpans(pcm: Float32Array, sampleRate = 16000): SpeechSpan[] {
  const duration = pcm.length / sampleRate
  if (duration <= 0.1) return []

  const frameSec = 0.02
  const frameSamples = Math.floor(sampleRate * frameSec)
  const numFrames = Math.ceil(pcm.length / frameSamples)
  const thresholdDb = -40
  const minSplitSilenceFrames = Math.round(0.65 / frameSec)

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

  const finalSpans: SpeechSpan[] = []
  for (const sp of rawSpans) {
    if (sp.end - sp.start <= 20) {
      finalSpans.push(sp)
    } else {
      let c = sp.start
      while (c < sp.end) {
        const nextEnd = Math.min(sp.end, c + 19)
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
  device: 'webgpu' | 'wasm'
  language?: string
}

type WhisperOutput = {
  text?: string
  chunks?: Array<{ text: string; timestamp: [number | null, number | null] }>
}

self.addEventListener('message', async (event: MessageEvent<TranscribeRequest>) => {
  const msg = event.data
  if (msg.type !== 'transcribe') return

  const targetDevice = msg.device === 'webgpu' ? 'webgpu' : 'wasm'

  try {
    const transcriber = await getPipeline(msg.modelId, targetDevice)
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
        device: targetDevice,
        message: `Transcribing speech block ${idx + 1} / ${spans.length} on ${targetDevice.toUpperCase()}...`,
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
        output = (await withTimeout(
          transcriber(slice, {
            ...baseOptions,
            return_timestamps: 'word',
          }) as Promise<WhisperOutput>,
          60_000,
          `Whisper inference (${targetDevice})`
        )) as WhisperOutput
      } catch (err) {
        // If WebGPU failed (e.g. Device Lost), bubble up so main thread terminates poisoned worker & spawns fresh WASM worker
        if (targetDevice === 'webgpu') {
          throw err
        }
        isWordLevel = false
        output = (await transcriber(slice, {
          ...baseOptions,
          return_timestamps: true,
        })) as WhisperOutput
      }

      const rawChunks = output.chunks ?? []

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
      device: targetDevice,
    })
  } catch (err) {
    self.postMessage({
      type: 'error',
      device: targetDevice,
      message: err instanceof Error ? err.message : String(err),
    })
  }
})
