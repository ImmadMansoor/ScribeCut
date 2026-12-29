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
import { isSoftwareAdapterText } from '../engine/gpuDiagnostics'
import type { TranscriptionFailureStage } from '../types/editor'

env.allowLocalModels = false
env.useBrowserCache = true

type Transcriber = Awaited<ReturnType<typeof pipeline<'automatic-speech-recognition'>>>

interface SessionRunTracker {
  entered: number
  resolved: number
  rejected: number
  inFlight: number
}

interface WorkerStageError extends Error {
  stage: TranscriptionFailureStage
  isNetworkError?: boolean
  isGpuError?: boolean
  chainPoisoned?: boolean
  deviceLostReason?: string
  completedSlices?: number
  partialWords?: TimedWord[]
}

let cachedModelId: string | null = null
let cachedDevice: 'webgpu' | 'wasm' = 'wasm'
let cachedPipe: Transcriber | null = null
let cachedAdapterLabel: string | null = null
let chainPoisoned = false
let activeDeviceLost: { reason: string; message: string } | null = null

function getActiveDeviceLost(): { reason: string; message: string } | null {
  return activeDeviceLost
}

const watchedDevices = new WeakSet<object>()
const wrappedPipelines = new WeakMap<object, SessionRunTracker>()

self.postMessage({ type: 'ready' })

function makeStageError(
  message: string,
  stage: TranscriptionFailureStage,
  extra: Partial<Omit<WorkerStageError, 'name' | 'message' | 'stack' | 'stage'>> = {}
): WorkerStageError {
  const err = new Error(message) as WorkerStageError
  err.stage = stage
  Object.assign(err, extra)
  return err
}

function isLikelyNetworkError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase()
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return (
      msg.includes('fetch') ||
      msg.includes('network') ||
      msg.includes('offline') ||
      msg.includes('load') ||
      msg.includes('locate')
    )
  }
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('err_internet_disconnected') ||
    msg.includes('err_network') ||
    msg.includes('err_name_not_resolved') ||
    msg.includes('could not locate file') ||
    msg.includes('unauthorized access to file') ||
    msg.includes('http error') ||
    /status\s*(4\d\d|5\d\d)/.test(msg)
  )
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          makeStageError(`${label} timed out after ${ms}ms`, 'timeout', {
            chainPoisoned: true,
          })
        ),
      ms
    )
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

interface AdapterInfoLike {
  isFallbackAdapter?: boolean
  vendor?: string
  architecture?: string
  device?: string
  description?: string
}

function formatAdapterLabel(info: AdapterInfoLike | undefined | null): string | null {
  if (!info) return null
  const parts = [
    (info.description || info.device || '').trim(),
    (info.vendor || '').trim(),
    (info.architecture || '').trim(),
  ].filter(Boolean)
  if (parts.length === 0) return null
  // Deduplicate identical strings (case-insensitive)
  const unique: string[] = []
  for (const p of parts) {
    if (!unique.some((u) => u.toLowerCase() === p.toLowerCase())) unique.push(p)
  }
  return unique.join(' · ')
}

async function verifyWorkerWebGpuAvailable(): Promise<void> {
  const gpu = (navigator as unknown as {
    gpu?: {
      requestAdapter: (opts?: { powerPreference?: string }) => Promise<{
        isFallbackAdapter?: boolean
        info?: AdapterInfoLike
        requestAdapterInfo?: () => Promise<AdapterInfoLike>
      } | null>
    }
  }).gpu

  if (!gpu) {
    throw makeStageError('WebGPU API is unavailable in this worker.', 'adapter-probe', {
      isGpuError: true,
    })
  }

  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)
  if (!adapter) {
    throw makeStageError('No WebGPU adapter exposed to this worker.', 'adapter-probe', {
      isGpuError: true,
    })
  }

  const info =
    adapter.info ??
    (typeof adapter.requestAdapterInfo === 'function'
      ? await adapter.requestAdapterInfo().catch(() => undefined)
      : undefined)
  const combined = `${info?.vendor ?? ''} ${info?.architecture ?? ''} ${info?.device ?? ''} ${info?.description ?? ''}`
  if (info?.isFallbackAdapter || adapter.isFallbackAdapter || isSoftwareAdapterText(combined)) {
    throw makeStageError(
      'Only a software fallback WebGPU adapter is available.',
      'adapter-probe',
      { isGpuError: true }
    )
  }
}

async function inspectOrtWebGpuDevice(): Promise<string> {
  const onnxEnv = env.backends.onnx as unknown as {
    webgpu?: {
      device?:
        | Promise<{
            adapterInfo?: AdapterInfoLike
            lost?: Promise<{ reason?: string; message?: string }>
          }>
        | {
            adapterInfo?: AdapterInfoLike
            lost?: Promise<{ reason?: string; message?: string }>
          }
    }
  }
  const rawDev = onnxEnv?.webgpu?.device
  if (!rawDev) return 'unknown'
  const dev = await rawDev
  if (!dev) return 'unknown'

  if (dev.adapterInfo?.isFallbackAdapter || isSoftwareAdapterText(formatAdapterLabel(dev.adapterInfo) ?? '')) {
    throw makeStageError('ONNX selected a software adapter.', 'adapter-probe', { isGpuError: true })
  }

  if (!watchedDevices.has(dev)) {
    watchedDevices.add(dev)
    dev.lost?.then((info) => {
      activeDeviceLost = {
        reason: info?.reason || 'unknown',
        message: info?.message || 'WebGPU device lost',
      }
      chainPoisoned = true
      self.postMessage({ type: 'device-lost' })
    })
  }
  return formatAdapterLabel(dev.adapterInfo) ?? 'unknown'
}

function attachSessionTracker(pipe: Transcriber): SessionRunTracker {
  const existing = wrappedPipelines.get(pipe as unknown as object)
  if (existing) return existing

  const tracker: SessionRunTracker = {
    entered: 0,
    resolved: 0,
    rejected: 0,
    inFlight: 0,
  }
  const sessions = (
    pipe as unknown as {
      model?: {
        sessions?: Record<string, { run?: (...args: unknown[]) => Promise<unknown> }>
      }
    }
  ).model?.sessions

  if (sessions) {
    for (const sess of Object.values(sessions)) {
      if (!sess || typeof sess.run !== 'function') continue
      const origRun = sess.run.bind(sess)
      sess.run = async (...args: unknown[]) => {
        tracker.entered++
        tracker.inFlight++
        try {
          const result = await origRun(...args)
          tracker.resolved++
          return result
        } catch (err) {
          tracker.rejected++
          // Transformers.js webInferenceChain stays rejected once any session.run fails
          chainPoisoned = true
          throw err
        } finally {
          tracker.inFlight = Math.max(0, tracker.inFlight - 1)
        }
      }
    }
  }

  wrappedPipelines.set(pipe as unknown as object, tracker)
  return tracker
}

async function getPipeline(
  jobId: number,
  modelId: string,
  targetDevice: 'webgpu' | 'wasm',
  cacheOnly = false
): Promise<{ pipe: Transcriber; reused: boolean; adapterLabel: string | null }> {
  if (chainPoisoned || activeDeviceLost) {
    throw makeStageError(
      activeDeviceLost?.message || 'Worker inference chain requires a fresh session.',
      'session-create',
      {
        chainPoisoned: true,
        isGpuError: targetDevice === 'webgpu',
        deviceLostReason: activeDeviceLost?.reason,
      }
    )
  }

  if (cachedPipe && cachedModelId === modelId && cachedDevice === targetDevice) {
    return {
      pipe: cachedPipe,
      reused: true,
      adapterLabel: cachedAdapterLabel,
    }
  }

  if (targetDevice === 'webgpu') {
    await verifyWorkerWebGpuAvailable()
  }

  const modelLabel = getFriendlyModelName(modelId)

  self.postMessage({
    type: 'progress',
    jobId,
    status: 'loading-model',
    percent: 8,
    device: targetDevice,
    workerReused: false,
    message: `Preparing ${modelLabel}…`,
  })

  const fileProgress = new Map<string, { loaded: number; total: number }>()

  // Official Hugging Face Transformers.js dtype per backend:
  // - WASM (CPU): q8
  // - WebGPU (GPU): fp32 encoder + q4 decoder
  const dtype =
    targetDevice === 'webgpu'
      ? { encoder_model: 'fp32' as const, decoder_model_merged: 'q4' as const }
      : ('q8' as const)

  let pipe: Transcriber
  try {
    pipe = await withTimeout(
      pipeline('automatic-speech-recognition', modelId, {
        device: targetDevice,
        local_files_only: cacheOnly,
        dtype,
        progress_callback: (info: {
          status?: string
          progress?: number
          loaded?: number
          total?: number
          file?: string
        }) => {
          if (
            info.file &&
            typeof info.loaded === 'number' &&
            typeof info.total === 'number'
          ) {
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

          if (
            info.status === 'initiate' ||
            info.status === 'download' ||
            info.status === 'progress'
          ) {
            self.postMessage({
              type: 'progress',
              jobId,
              status: 'loading-model',
              percent: pct,
              device: targetDevice,
              workerReused: false,
              message: `Preparing ${modelLabel}…`,
            })
          } else if (info.status === 'ready') {
            self.postMessage({
              type: 'progress',
              jobId,
              status: 'loading-model',
              percent: 38,
              device: targetDevice,
              workerReused: false,
              message: `${modelLabel} ready — listening to speech…`,
            })
          }
        },
      }),
      240_000,
      `Model load (${targetDevice})`
    )
  } catch (err) {
    chainPoisoned = true
    const lost = getActiveDeviceLost()
    const netErr = isLikelyNetworkError(err)
    const stage: TranscriptionFailureStage =
      (err as WorkerStageError)?.stage === 'timeout'
        ? 'timeout'
        : netErr
          ? 'model-download'
          : 'session-create'
    throw makeStageError(
      err instanceof Error ? err.message : String(err),
      stage,
      {
        chainPoisoned: true,
        isNetworkError: netErr,
        isGpuError: targetDevice === 'webgpu' && !netErr,
        deviceLostReason: lost?.reason,
      }
    )
  }

  const adapterLabel =
    targetDevice === 'webgpu' ? await inspectOrtWebGpuDevice() : null
  attachSessionTracker(pipe)

  cachedPipe = pipe
  cachedModelId = modelId
  cachedDevice = targetDevice
  cachedAdapterLabel = adapterLabel
  return { pipe, reused: false, adapterLabel }
}

interface TranscribeRequest {
  type: 'transcribe'
  jobId: number
  audio: Float32Array
  modelId: string
  device: 'webgpu' | 'wasm'
  language?: string
  startSliceIndex?: number
  priorWords?: TimedWord[]
  priorApproximate?: boolean
}

type WhisperOutput = {
  text?: string
  chunks?: RawWhisperChunk[]
}

interface SliceResult {
  words: TimedWord[]
  usedApproximateTimestamps: boolean
}

async function runSingleSlice(
  transcriber: Transcriber,
  tracker: SessionRunTracker,
  pcm: Float32Array,
  span: SpeechSpan,
  sampleRate: number,
  targetDevice: 'webgpu' | 'wasm',
  baseOptions: Record<string, unknown>,
  antiLoop: boolean,
  isFirstInference: boolean
): Promise<SliceResult> {
  const startSample = Math.max(0, Math.floor(span.start * sampleRate))
  const endSample = Math.min(pcm.length, Math.ceil(span.end * sampleRate))
  const slice = pcm.subarray(startSample, endSample)
  const sliceDuration = slice.length / sampleRate
  if (sliceDuration < 0.12) return { words: [], usedApproximateTimestamps: false }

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
  const before = { ...tracker }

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
    const timedOut = (err as WorkerStageError)?.stage === 'timeout'
    const sessionRejected = tracker.rejected > before.rejected
    const generationCompletedCleanly =
      !timedOut &&
      !sessionRejected &&
      !activeDeviceLost &&
      !chainPoisoned &&
      tracker.inFlight === 0 &&
      tracker.entered > before.entered &&
      tracker.resolved > before.resolved

    // Only retry segment timestamps on the same worker when generation resolved
    // cleanly and the error occurred afterward during word alignment / decoding.
    if (!generationCompletedCleanly) {
      if (sessionRejected || timedOut || activeDeviceLost) {
        chainPoisoned = true
      }
      const stage: TranscriptionFailureStage = timedOut
        ? 'timeout'
        : sessionRejected || activeDeviceLost
          ? isFirstInference
            ? 'first-inference'
            : 'inference'
          : 'post-process'
      throw makeStageError(
        activeDeviceLost?.message || (err instanceof Error ? err.message : String(err)),
        stage,
        {
          chainPoisoned: chainPoisoned || sessionRejected || timedOut,
          isGpuError: targetDevice === 'webgpu' && (sessionRejected || timedOut || Boolean(activeDeviceLost)),
          deviceLostReason: activeDeviceLost?.reason,
        }
      )
    }

    // Healthy responsive session: attempt segment-level timestamps once and disclose loss of precision
    isWordLevel = false
    try {
      output = (await withTimeout(
        transcriber(slice, {
          ...decodeOptions,
          return_timestamps: true,
        }) as Promise<WhisperOutput>,
        60_000,
        `Whisper segment fallback (${targetDevice})`
      )) as WhisperOutput
    } catch (fallbackErr) {
      chainPoisoned = true
      throw makeStageError(
        fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
        isFirstInference ? 'first-inference' : 'inference',
        {
          chainPoisoned: true,
          isGpuError: targetDevice === 'webgpu',
          deviceLostReason: activeDeviceLost?.reason,
        }
      )
    }
  }

  let estimated = !isWordLevel
  const words = extractTimedWordsFromChunks(
    output.chunks ?? [],
    output.text,
    span,
    sliceDuration,
    isWordLevel,
    () => { estimated = true }
  )
  return { words, usedApproximateTimestamps: estimated }
}

async function transcribeSpanSafely(
  transcriber: Transcriber,
  tracker: SessionRunTracker,
  pcm: Float32Array,
  span: SpeechSpan,
  sampleRate: number,
  targetDevice: 'webgpu' | 'wasm',
  baseOptions: Record<string, unknown>,
  isFirstInference: boolean,
  depth = 0
): Promise<SliceResult> {
  const sliceDuration = Math.max(0.1, span.end - span.start)

  const firstPass = await runSingleSlice(
    transcriber,
    tracker,
    pcm,
    span,
    sampleRate,
    targetDevice,
    baseOptions,
    false,
    isFirstInference
  )

  if (!detectHallucinationLoop(firstPass.words, sliceDuration)) {
    return firstPass
  }

  const antiLoopPass = await runSingleSlice(
    transcriber,
    tracker,
    pcm,
    span,
    sampleRate,
    targetDevice,
    baseOptions,
    true,
    false
  )

  if (!detectHallucinationLoop(antiLoopPass.words, sliceDuration)) {
    return antiLoopPass
  }

  if (depth === 0 && sliceDuration >= 5) {
    const halves = splitSpanAtValley(pcm, span, sampleRate)
    if (halves) {
      const left = await runSingleSlice(
        transcriber,
        tracker,
        pcm,
        halves[0],
        sampleRate,
        targetDevice,
        baseOptions,
        true,
        false
      )
      const right = await runSingleSlice(
        transcriber,
        tracker,
        pcm,
        halves[1],
        sampleRate,
        targetDevice,
        baseOptions,
        true,
        false
      )
      return {
        words: collapseRepetitionLoops([...left.words, ...right.words]),
        usedApproximateTimestamps:
          left.usedApproximateTimestamps || right.usedApproximateTimestamps,
      }
    }
  }

  return {
    words: collapseRepetitionLoops(antiLoopPass.words),
    usedApproximateTimestamps: antiLoopPass.usedApproximateTimestamps,
  }
}

type PrepareRequest = Pick<TranscribeRequest, 'modelId' | 'device'> & { type: 'prepare' }

self.addEventListener('message', async (event: MessageEvent<TranscribeRequest | PrepareRequest>) => {
  const msg = event.data
  if (msg.type === 'prepare') {
    // Transformers requires local models enabled for cache-only loading.
    // This worker is discarded on any miss. Never fetch remote weights speculatively.
    env.allowLocalModels = true
    env.allowRemoteModels = false
    try {
      const loaded = await getPipeline(0, msg.modelId, msg.device, true)
      self.postMessage({
        type: 'prepared',
        device: msg.device,
        adapterLabel: loaded.adapterLabel,
      })
    } catch (err) {
      const stageErr = err as WorkerStageError
      const rawMsg = err instanceof Error ? err.message : String(err)
      const lower = rawMsg.toLowerCase()
      const lost = getActiveDeviceLost()
      const reason = lost || stageErr.stage === 'adapter-probe' || stageErr.isGpuError
        ? 'device-error'
        : stageErr.stage === 'timeout'
          ? 'timeout'
          : lower.includes('local') || lower.includes('not found') || lower.includes('locate') || lower.includes('cache') || stageErr.isNetworkError
            ? 'cache-miss'
            : 'other'
      self.postMessage({
        type: 'prepare-failed',
        device: msg.device,
        reason,
        stage: stageErr.stage || 'session-create',
        message: lost?.message || rawMsg,
      })
    } finally {
      env.allowLocalModels = false
      env.allowRemoteModels = true
    }
    return
  }
  if (msg.type !== 'transcribe') return

  const targetDevice = msg.device === 'webgpu' ? 'webgpu' : 'wasm'
  const jobId = msg.jobId ?? 0
  const startSliceIndex = Math.max(0, msg.startSliceIndex ?? 0)
  const accumulatedWords: TimedWord[] = Array.isArray(msg.priorWords)
    ? [...msg.priorWords]
    : []
  let completedSlices = startSliceIndex
  let usedApproximateTimestamps = Boolean(msg.priorApproximate)
  let adapterLabel: string | null = cachedAdapterLabel
  let workerReused = false

  try {
    const loaded = await getPipeline(jobId, msg.modelId, targetDevice)
    const transcriber = loaded.pipe
    workerReused = loaded.reused
    adapterLabel = loaded.adapterLabel
    const tracker = attachSessionTracker(transcriber)

    const sampleRate = 16000
    const totalDuration = msg.audio.length / sampleRate
    const spans = extractAdaptiveSpeechSpans(msg.audio, sampleRate)
    const isEnglishOnly = msg.modelId.includes('.en')

    const baseOptions: Record<string, unknown> = {}
    if (!isEnglishOnly && msg.language && msg.language !== 'auto') {
      baseOptions.language = msg.language
      baseOptions.task = 'transcribe'
    }

    for (let idx = startSliceIndex; idx < spans.length; idx++) {
      const span = spans[idx]
      const pct = 40 + Math.round((idx / Math.max(1, spans.length)) * 56)
      self.postMessage({
        type: 'progress',
        jobId,
        status: 'transcribing',
        percent: pct,
        device: targetDevice,
        adapterLabel,
        workerReused,
        message: `Transcribing speech (${idx + 1} / ${spans.length})…`,
      })

      const sliceRes = await transcribeSpanSafely(
        transcriber,
        tracker,
        msg.audio,
        span,
        sampleRate,
        targetDevice,
        baseOptions,
        idx === startSliceIndex && !workerReused
      )
      if (sliceRes.usedApproximateTimestamps) usedApproximateTimestamps = true
      accumulatedWords.push(...sliceRes.words)
      completedSlices = idx + 1
    }

    const cleanedWords = normalizeAndDeduplicateWords(accumulatedWords, totalDuration)

    self.postMessage({
      type: 'complete',
      jobId,
      words: cleanedWords,
      device: targetDevice,
      adapterLabel,
      workerReused,
      usedApproximateTimestamps,
    })
  } catch (err) {
    const stageErr = err as WorkerStageError
    self.postMessage({
      type: 'error',
      jobId,
      device: targetDevice,
      adapterLabel,
      stage: stageErr.stage || 'inference',
      isNetworkError: Boolean(stageErr.isNetworkError),
      isGpuError: Boolean(stageErr.isGpuError),
      chainPoisoned: Boolean(stageErr.chainPoisoned || chainPoisoned),
      deviceLostReason: stageErr.deviceLostReason || activeDeviceLost?.reason,
      completedSlices,
      partialWords: accumulatedWords,
      usedApproximateTimestamps,
      message: err instanceof Error ? err.message : String(err),
    })
  }
})
