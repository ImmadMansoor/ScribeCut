import type { GpuAdapterInfo, TranscriptionFailureStage } from '../types/editor'

interface GpuAdapterLike {
  isFallbackAdapter?: boolean
  info?: {
    isFallbackAdapter?: boolean
    vendor?: string
    architecture?: string
    description?: string
    device?: string
  }
  requestAdapterInfo?: () => Promise<{
    isFallbackAdapter?: boolean
    vendor?: string
    architecture?: string
    description?: string
    device?: string
  }>
}

interface GpuLike {
  requestAdapter: (options?: {
    powerPreference?: 'high-performance' | 'low-power'
  }) => Promise<GpuAdapterLike | null>
}

export function isSoftwareAdapterText(combined: string): boolean {
  const lower = combined.toLowerCase()
  return (
    lower.includes('swiftshader') ||
    lower.includes('basic render') ||
    lower.includes('llvmpipe') ||
    lower.includes('software')
  )
}

/**
 * Probes browser WebGPU adapter availability & vendor info without crashing.
 * Note: This is a browser-adapter probe, not proof of which adapter an ONNX session uses.
 */
export async function probeWebGpuAdapter(): Promise<GpuAdapterInfo> {
  const gpu = (navigator as unknown as { gpu?: GpuLike }).gpu
  if (!gpu) {
    return {
      supported: false,
      available: false,
      vendor: '',
      architecture: '',
      description: 'WebGPU API not exposed in this browser',
      isFallbackAdapter: false,
      isIntegratedLikely: false,
      error: 'WebGPU is disabled or unsupported in this browser build.',
    }
  }

  try {
    const adapter = await gpu.requestAdapter({
      powerPreference: 'high-performance',
    })
    if (!adapter) {
      return {
        supported: true,
        available: false,
        vendor: '',
        architecture: '',
        description: 'No WebGPU hardware adapter found',
        isFallbackAdapter: false,
        isIntegratedLikely: false,
        error: 'Hardware acceleration may be off or blocked by your GPU driver.',
      }
    }

    const rawInfo =
      adapter.info ??
      (typeof adapter.requestAdapterInfo === 'function'
        ? await adapter.requestAdapterInfo().catch(() => undefined)
        : undefined)

    const vendor = (rawInfo?.vendor ?? '').trim()
    const architecture = (rawInfo?.architecture ?? '').trim()
    const device = (rawInfo?.device ?? '').trim()
    const rawDesc = (rawInfo?.description ?? '').trim()
    const description = (
      rawDesc ||
      device ||
      [vendor, architecture].filter(Boolean).join(' · ') ||
      'unknown'
    ).trim()

    const combined = `${vendor} ${architecture} ${device} ${rawDesc}`.toLowerCase()
    const isFallbackAdapter =
      Boolean(rawInfo?.isFallbackAdapter || adapter.isFallbackAdapter) || isSoftwareAdapterText(combined)
    const isIntegratedLikely =
      combined.includes('intel') ||
      combined.includes('uhd') ||
      combined.includes('iris') ||
      isFallbackAdapter

    return {
      supported: true,
      available: !isFallbackAdapter,
      vendor,
      architecture,
      description,
      isFallbackAdapter,
      isIntegratedLikely,
      ...(isFallbackAdapter
        ? { error: 'Only a software fallback WebGPU adapter is exposed.' }
        : {}),
    }
  } catch (err) {
    return {
      supported: true,
      available: false,
      vendor: '',
      architecture: '',
      description: 'WebGPU probe failed',
      isFallbackAdapter: false,
      isIntegratedLikely: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * Windows Settings URI command users can paste in Run / PowerShell to open
 * Windows Graphics Settings directly (no registry writes or scripts).
 */
export const WINDOWS_GPU_SETTINGS_CMD = `Start-Process "ms-settings:display-advancedgraphics"`

/**
 * Matches Transformers.js invalid cache/remote configuration errors so they are
 * never misclassified as missing files or GPU failures.
 */
export function isInvalidModelConfigError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase()
  return msg.includes('invalid configuration detected')
}

/**
 * Matches Transformers.js local-only / missing-model-file errors specifically,
 * without matching configuration errors or unrelated GPU errors containing "local".
 */
export function isLocalCacheMissError(err: unknown): boolean {
  if (isInvalidModelConfigError(err)) return false
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name ?? '')
      : ''
  if (name === 'ModelFileNotFoundError') return true
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase()
  return (
    msg.includes('file was not found locally at') ||
    msg.includes('local file missing at') ||
    msg.includes('attempted to load a remote file from') ||
    msg.includes('could not locate file')
  )
}

export function isLikelyNetworkError(err: unknown): boolean {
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

export type PrepareFailureReason = 'device-error' | 'cache-miss' | 'timeout' | 'other'

export interface ClassifiedPrepareFailure {
  reason: PrepareFailureReason
  stage: TranscriptionFailureStage
  isCacheMiss: boolean
  isNetworkError: boolean
  isGpuError: boolean
  message: string
}

/**
 * Classifies a loader/prepare failure before applying generic GPU fallback flags.
 * Precedence: confirmed device loss / adapter-probe -> timeout -> local cache miss -> network -> device/other.
 */
export function classifyPrepareFailure(
  err: unknown,
  opts: {
    targetDevice: 'webgpu' | 'wasm'
    deviceLostMessage?: string | null
    stageHint?: TranscriptionFailureStage
  }
): ClassifiedPrepareFailure {
  const rawMsg = err instanceof Error ? err.message : String(err)

  if (opts.deviceLostMessage || opts.stageHint === 'adapter-probe') {
    return {
      reason: 'device-error',
      stage: opts.stageHint === 'adapter-probe' ? 'adapter-probe' : 'session-create',
      isCacheMiss: false,
      isNetworkError: false,
      isGpuError: opts.targetDevice === 'webgpu',
      message: opts.deviceLostMessage || rawMsg,
    }
  }

  if (opts.stageHint === 'timeout') {
    return {
      reason: 'timeout',
      stage: 'timeout',
      isCacheMiss: false,
      isNetworkError: false,
      isGpuError: opts.targetDevice === 'webgpu',
      message: rawMsg,
    }
  }

  if (isInvalidModelConfigError(err)) {
    return {
      reason: 'other',
      stage: 'session-create',
      isCacheMiss: false,
      isNetworkError: false,
      isGpuError: false,
      message: rawMsg,
    }
  }

  if (isLocalCacheMissError(err)) {
    return {
      reason: 'cache-miss',
      stage: 'model-download',
      isCacheMiss: true,
      isNetworkError: false,
      isGpuError: false,
      message: rawMsg,
    }
  }

  if (isLikelyNetworkError(err)) {
    return {
      reason: 'cache-miss',
      stage: 'model-download',
      isCacheMiss: false,
      isNetworkError: true,
      isGpuError: false,
      message: rawMsg,
    }
  }

  return {
    reason: opts.targetDevice === 'webgpu' ? 'device-error' : 'other',
    stage: opts.stageHint || 'session-create',
    isCacheMiss: false,
    isNetworkError: false,
    isGpuError: opts.targetDevice === 'webgpu',
    message: rawMsg,
  }
}
