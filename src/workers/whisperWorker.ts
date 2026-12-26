import { env, pipeline } from '@huggingface/transformers'
import {
  collapseRepetitionLoops,
  detectHallucinationLoop,
  extractAdaptiveSpeechSpans,
  extractTimedWordsFromChunks,
  normalizeAndDeduplicateWords,
  splitSpanAtValley,
  type RawWhisperChunk,
  type SpeechSpan,
  type TimedWord,
} from '../engine/transcriptPostProcess'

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

function getFriendlyModelName(modelId: string): string {
  switch (modelId) {
    case 'onnx-community/whisper-base.en_timestamped':
      return 'Scribe Lite'
    case 'onnx-community/whisper-small.en_timestamped':
      return 'Scribe Pro'
    case 'onnx-community/whisper-base_timestamped':
      return 'Scribe Lite Global'
    case 'onnx-community/whisper-small_timestamped':
      return 'Scribe Pro Global'
    default:
      return 'Scribe Transcriber'
  }
}

async function getPipeline(
  modelId: string,
  targetDevice: 'webgpu' | 'wasm'
): Promise<Transcriber> {
  if (cachedPipe && cachedModelId === modelId && cachedDevice === targetDevice) {
    return cachedPipe
  }

  const modelLabel = getFriendlyModelName(modelId)

  self.postMessage({
    type: 'progress',
    status: 'loading-model',
    percent: 8,
    device: targetDevice,
    message: `Preparing ${modelLabel}…`,
  })

  const fileProgress = new Map<string, { loaded: number; total: number }>()

  // Official Hugging Face Transformers.js dtype per backend:
  // - WASM (CPU): q8 (fast, rock-solid on 100% of machines, near-fp32 accuracy)
  // - WebGPU (GPU): fp32 encoder + q4 decoder (avoids GTX/Turing q8 Device Lost crashes)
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
            ? Math.min(35, Math.max(8, Math.round((loadedSum / totalSum) * 26) + 8))
            : typeof info.progress === 'number'
              ? Math.min(35, Math.max(8, Math.round(info.progress * 0.26) + 8))
              : 12

        if (info.status === 'initiate' || info.status === 'download' || info.status === 'progress') {
          self.postMessage({
            type: 'progress',
            status: 'loading-model',
            percent: pct,
            device: targetDevice,
            message: `Preparing ${modelLabel}…`,
          })
        } else if (info.status === 'ready') {
          self.postMessage({
            type: 'progress',
            status: 'loading-model',
            percent: 38,
            device: targetDevice,
            message: `${modelLabel} ready — listening to speech…`,
          })
        }
      },
    }),
    240_000,
    `Model load (${targetDevice})`
  )

  cachedPipe = pipe
  cachedModelId = modelId
  cachedDevice = targetDevice
  return pipe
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
  chunks?: RawWhisperChunk[]
}

async function runSingleSlice(
  transcriber: Transcriber,
  pcm: Float32Array,
  span: SpeechSpan,
  sampleRate: number,
  targetDevice: 'webgpu' | 'wasm',
  baseOptions: Record<string, unknown>,
  antiLoop: boolean
): Promise<TimedWord[]> {
  const startSample = Math.max(0, Math.floor(span.start * sampleRate))
  const endSample = Math.min(pcm.length, Math.ceil(span.end * sampleRate))
  const slice = pcm.subarray(startSample, endSample)
  const sliceDuration = slice.length / sampleRate
  if (sliceDuration < 0.12) return []

  // Cap max_new_tokens proportionally to slice duration so Whisper can never burn 448 tokens looping
  const maxNewTokens = Math.min(256, Math.max(48, Math.ceil(sliceDuration * 9)))
  const decodeOptions: Record<string, unknown> = {
    ...baseOptions,
    max_new_tokens: maxNewTokens,
    ...(antiLoop
      ? {
          repetition_penalty: 1.15,
          no_repeat_ngram_size: 4,
        }
      : {}),
  }

  let output: WhisperOutput
  let isWordLevel = true

  try {
    output = (await withTimeout(
      transcriber(slice, {
        ...decodeOptions,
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
    output = (await withTimeout(
      transcriber(slice, {
        ...decodeOptions,
        return_timestamps: true,
      }) as Promise<WhisperOutput>,
      60_000,
      `Whisper fallback (${targetDevice})`
    )) as WhisperOutput
  }

  return extractTimedWordsFromChunks(
    output.chunks ?? [],
    output.text,
    span,
    sliceDuration,
    isWordLevel
  )
}

async function transcribeSpanSafely(
  transcriber: Transcriber,
  pcm: Float32Array,
  span: SpeechSpan,
  sampleRate: number,
  targetDevice: 'webgpu' | 'wasm',
  baseOptions: Record<string, unknown>,
  depth = 0
): Promise<TimedWord[]> {
  const sliceDuration = Math.max(0.1, span.end - span.start)

  // Pass 1: clean natural decoding with bounded max_new_tokens
  const firstPass = await runSingleSlice(
    transcriber,
    pcm,
    span,
    sampleRate,
    targetDevice,
    baseOptions,
    false
  )

  if (!detectHallucinationLoop(firstPass, sliceDuration)) {
    return firstPass
  }

  // Pass 2: Whisper looped (e.g. "I remember that." x30) — retry with anti-repetition decoding
  const antiLoopPass = await runSingleSlice(
    transcriber,
    pcm,
    span,
    sampleRate,
    targetDevice,
    baseOptions,
    true
  )

  if (!detectHallucinationLoop(antiLoopPass, sliceDuration)) {
    return antiLoopPass
  }

  // Pass 3: If dense crosstalk/music still caused a loop, split at quietest internal valley once
  if (depth === 0 && sliceDuration >= 5) {
    const halves = splitSpanAtValley(pcm, span, sampleRate)
    if (halves) {
      const left = await runSingleSlice(
        transcriber,
        pcm,
        halves[0],
        sampleRate,
        targetDevice,
        baseOptions,
        true
      )
      const right = await runSingleSlice(
        transcriber,
        pcm,
        halves[1],
        sampleRate,
        targetDevice,
        baseOptions,
        true
      )
      return collapseRepetitionLoops([...left, ...right])
    }
  }

  return collapseRepetitionLoops(antiLoopPass)
}

self.addEventListener('message', async (event: MessageEvent<TranscribeRequest>) => {
  const msg = event.data
  if (msg.type !== 'transcribe') return

  const targetDevice = msg.device === 'webgpu' ? 'webgpu' : 'wasm'

  try {
    const transcriber = await getPipeline(msg.modelId, targetDevice)
    const sampleRate = 16000
    const totalDuration = msg.audio.length / sampleRate
    const spans = extractAdaptiveSpeechSpans(msg.audio, sampleRate)
    const isEnglishOnly = msg.modelId.includes('.en')

    const baseOptions: Record<string, unknown> = {}
    if (!isEnglishOnly && msg.language && msg.language !== 'auto') {
      baseOptions.language = msg.language
      baseOptions.task = 'transcribe'
    }

    const allWords: TimedWord[] = []

    for (let idx = 0; idx < spans.length; idx++) {
      const span = spans[idx]
      const pct = 40 + Math.round((idx / Math.max(1, spans.length)) * 56)
      self.postMessage({
        type: 'progress',
        status: 'transcribing',
        percent: pct,
        device: targetDevice,
        message: `Transcribing speech (${idx + 1} / ${spans.length})…`,
      })

      const spanWords = await transcribeSpanSafely(
        transcriber,
        msg.audio,
        span,
        sampleRate,
        targetDevice,
        baseOptions
      )
      allWords.push(...spanWords)
    }

    const cleanedWords = normalizeAndDeduplicateWords(allWords, totalDuration)

    self.postMessage({
      type: 'complete',
      words: cleanedWords,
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
