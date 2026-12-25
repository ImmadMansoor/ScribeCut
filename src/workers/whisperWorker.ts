import { env, pipeline } from '@huggingface/transformers'

env.allowLocalModels = false
env.useBrowserCache = true

type Transcriber = Awaited<ReturnType<typeof pipeline<'automatic-speech-recognition'>>>

let cachedModelId: string | null = null
let cachedDevice: 'webgpu' | 'wasm' = 'wasm'
let cachedPipe: Transcriber | null = null

// Immediately signal main thread that worker script loaded cleanly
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

async function detectWebGpu(): Promise<boolean> {
  try {
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }
    if (!nav.gpu) return false
    const adapter = await withTimeout(nav.gpu.requestAdapter(), 2500, 'WebGPU adapter check')
    return Boolean(adapter)
  } catch {
    return false
  }
}

function formatMb(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

async function getPipeline(
  modelId: string,
  requestedDevice: 'auto' | 'webgpu' | 'wasm'
): Promise<Transcriber> {
  if (
    cachedPipe &&
    cachedModelId === modelId &&
    (requestedDevice === 'auto' || cachedDevice === requestedDevice)
  ) {
    return cachedPipe
  }

  // Dispose old pipeline if switching device/model
  if (cachedPipe) {
    try {
      await (cachedPipe as unknown as { dispose?: () => Promise<void> }).dispose?.()
    } catch {
      // ignore
    }
    cachedPipe = null
  }

  let devicesToTry: ('webgpu' | 'wasm')[] = ['wasm']
  if (requestedDevice === 'webgpu') {
    devicesToTry = ['webgpu', 'wasm']
  } else if (requestedDevice === 'auto') {
    self.postMessage({
      type: 'progress',
      status: 'loading-model',
      percent: 6,
      message: 'Detecting WebGPU / CPU hardware...',
    })
    const hasGpu = await detectWebGpu()
    devicesToTry = hasGpu ? ['webgpu', 'wasm'] : ['wasm']
  }

  let lastError: unknown = null

  for (const device of devicesToTry) {
    try {
      self.postMessage({
        type: 'progress',
        status: 'loading-model',
        percent: 8,
        device,
        message: `Initializing ${modelId.split('/').pop()} on ${device.toUpperCase()}...`,
      })

      const fileProgress = new Map<string, { loaded: number; total: number }>()

      const pipe = await withTimeout(
        pipeline('automatic-speech-recognition', modelId, {
          device,
          // q8 keeps download ~40MB and runs fast on both GTX/RTX WebGPU and CPU WASM
          dtype: 'q8',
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
                ? Math.min(95, Math.max(8, Math.round((loadedSum / totalSum) * 90) + 5))
                : typeof info.progress === 'number'
                  ? Math.min(95, Math.max(8, Math.round(info.progress)))
                  : 12

            if (info.status === 'initiate' || info.status === 'download') {
              self.postMessage({
                type: 'progress',
                status: 'loading-model',
                percent: pct,
                device,
                message: `Fetching ${fname} from Hugging Face (${device.toUpperCase()})...`,
              })
            } else if (info.status === 'progress') {
              const sizeStr =
                totalSum > 0 ? ` • ${formatMb(loadedSum)} / ${formatMb(totalSum)}` : ''
              self.postMessage({
                type: 'progress',
                status: 'loading-model',
                percent: pct,
                device,
                message: `Downloading ${fname}${sizeStr}`,
              })
            } else if (info.status === 'ready') {
              self.postMessage({
                type: 'progress',
                status: 'loading-model',
                percent: 96,
                device,
                message: `Model ready on ${device.toUpperCase()}!`,
              })
            }
          },
        }),
        180_000,
        `Model load (${device})`
      )

      cachedPipe = pipe
      cachedModelId = modelId
      cachedDevice = device
      return pipe
    } catch (err) {
      lastError = err
      self.postMessage({
        type: 'progress',
        status: 'loading-model',
        percent: 10,
        message:
          device === 'webgpu'
            ? 'WebGPU unavailable — switching to local CPU (WASM)...'
            : 'Retrying local engine...',
      })
    }
  }

  throw lastError ?? new Error('Failed to load Whisper model from Hugging Face')
}

interface SpeechSpan {
  start: number
  end: number
}

/**
 * Energy-based Voice Activity Detection (VAD) on 16kHz mono PCM.
 * Splits audio on pauses >= 0.65s into clean padded speech spans (max 25s each).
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
  device?: 'auto' | 'webgpu' | 'wasm'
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
    const requestedDevice = msg.device ?? 'auto'
    let transcriber = await getPipeline(msg.modelId, requestedDevice)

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
        message: `Transcribing speech block ${idx + 1} / ${spans.length} on ${cachedDevice.toUpperCase()}...`,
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
          45_000,
          'Whisper inference'
        )) as WhisperOutput
      } catch (inferErr) {
        // If WebGPU failed/timed out during inference, cleanly fail over to WASM CPU once
        if (cachedDevice === 'webgpu') {
          self.postMessage({
            type: 'progress',
            status: 'loading-model',
            percent: pct,
            device: 'wasm',
            message: 'WebGPU stalled — switching seamlessly to CPU (WASM)...',
          })
          transcriber = await getPipeline(msg.modelId, 'wasm')
          output = (await transcriber(slice, {
            ...baseOptions,
            return_timestamps: 'word',
          })) as WhisperOutput
        } else {
          isWordLevel = false
          try {
            output = (await transcriber(slice, {
              ...baseOptions,
              return_timestamps: true,
            })) as WhisperOutput
          } catch {
            throw inferErr
          }
        }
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
      device: cachedDevice,
    })
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    })
  }
})
