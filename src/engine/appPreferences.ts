import type {
  ComputeDevice,
  ExportFps,
  ExportResolutionId,
  WhisperModelId,
} from '../types/editor'

export type AppThemeMode = 'dark' | 'light'
export type AppUiShape = 'rounded' | 'boxy'

export interface AppPreferences {
  theme: AppThemeMode
  uiShape: AppUiShape
  reduceMotion: boolean
  autoSaveDrafts: boolean
  defaultModelId: WhisperModelId
  defaultComputeDevice: ComputeDevice
  defaultExportResolution: ExportResolutionId
  defaultExportFps: ExportFps
}

export const APP_PREFERENCES_STORAGE_KEY = 'scribecut.preferences.v1'

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  theme: 'dark',
  uiShape: 'rounded',
  reduceMotion: false,
  autoSaveDrafts: true,
  defaultModelId: 'onnx-community/whisper-base.en_timestamped',
  defaultComputeDevice: 'auto',
  defaultExportResolution: 'source',
  defaultExportFps: 30,
}

const VALID_MODELS: WhisperModelId[] = [
  'onnx-community/whisper-base.en_timestamped',
  'onnx-community/whisper-small.en_timestamped',
  'onnx-community/whisper-base_timestamped',
  'onnx-community/whisper-small_timestamped',
  'onnx-community/whisper-tiny.en_timestamped',
]

const VALID_RESOLUTIONS: ExportResolutionId[] = [
  'source',
  '480p',
  '720p',
  '960p',
  '1080p',
  '1200p',
  '1440p',
  '3k',
  '4k',
]

const VALID_FPS: ExportFps[] = [24, 30, 60]

export function loadAppPreferences(): AppPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_APP_PREFERENCES }
  try {
    const raw = window.localStorage.getItem(APP_PREFERENCES_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_APP_PREFERENCES }
    const parsed = JSON.parse(raw) as Partial<AppPreferences>
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      uiShape: parsed.uiShape === 'boxy' ? 'boxy' : 'rounded',
      reduceMotion: Boolean(parsed.reduceMotion),
      autoSaveDrafts:
        typeof parsed.autoSaveDrafts === 'boolean'
          ? parsed.autoSaveDrafts
          : true,
      defaultModelId:
        parsed.defaultModelId && VALID_MODELS.includes(parsed.defaultModelId)
          ? parsed.defaultModelId
          : DEFAULT_APP_PREFERENCES.defaultModelId,
      defaultComputeDevice:
        parsed.defaultComputeDevice === 'webgpu' ||
        parsed.defaultComputeDevice === 'wasm' ||
        parsed.defaultComputeDevice === 'auto'
          ? parsed.defaultComputeDevice
          : DEFAULT_APP_PREFERENCES.defaultComputeDevice,
      defaultExportResolution:
        parsed.defaultExportResolution &&
        VALID_RESOLUTIONS.includes(parsed.defaultExportResolution)
          ? parsed.defaultExportResolution
          : DEFAULT_APP_PREFERENCES.defaultExportResolution,
      defaultExportFps:
        parsed.defaultExportFps && VALID_FPS.includes(parsed.defaultExportFps)
          ? parsed.defaultExportFps
          : DEFAULT_APP_PREFERENCES.defaultExportFps,
    }
  } catch {
    return { ...DEFAULT_APP_PREFERENCES }
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      APP_PREFERENCES_STORAGE_KEY,
      JSON.stringify(prefs)
    )
  } catch {
    // Ignore storage quota errors
  }
}

export function applyAppPreferencesToDom(prefs: AppPreferences): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.theme = prefs.theme
  root.dataset.uiShape = prefs.uiShape
  root.dataset.reduceMotion = prefs.reduceMotion ? 'true' : 'false'
  root.classList.toggle('dark', prefs.theme === 'dark')
  root.style.colorScheme = prefs.theme
}

export interface ModelCacheStats {
  supported: boolean
  fileCount: number
  totalBytes: number
}

export async function inspectModelCacheStats(): Promise<ModelCacheStats> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { supported: false, fileCount: 0, totalBytes: 0 }
  }
  try {
    const hasCache = await window.caches.has('transformers-cache')
    if (!hasCache) {
      return { supported: true, fileCount: 0, totalBytes: 0 }
    }
    const cache = await window.caches.open('transformers-cache')
    const keys = await cache.keys()
    let totalBytes = 0
    for (const req of keys) {
      const res = await cache.match(req)
      if (!res) continue
      const cl = res.headers.get('content-length')
      if (cl && Number.isFinite(Number(cl))) {
        totalBytes += Number(cl)
      } else {
        try {
          const blob = await res.clone().blob()
          totalBytes += blob.size
        } catch {
          // Ignore opaque entries
        }
      }
    }
    return { supported: true, fileCount: keys.length, totalBytes }
  } catch {
    return { supported: true, fileCount: 0, totalBytes: 0 }
  }
}

export async function clearLocalModelCache(): Promise<boolean> {
  if (typeof window === 'undefined' || !('caches' in window)) return false
  try {
    return await window.caches.delete('transformers-cache')
  } catch {
    return false
  }
}

export interface OrtRuntimeUrls {
  version: string
  mjs: string
  wasm: string
}

function isSafariBelow26WithoutWebGpu(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua)
  if (!isSafari) return false
  const match = ua.match(/Version\/(\d+)/)
  const major = match ? Number(match[1]) : 99
  return major < 26 && !('gpu' in navigator)
}

/**
 * Returns the exact jsDelivr runtime URLs expected by the installed
 * `@huggingface/transformers` build (matching `transformers.web.js`).
 */
export function getExpectedOrtRuntimeUrls(): OrtRuntimeUrls {
  const version = typeof __ORT_WEB_VERSION__ === 'string' ? __ORT_WEB_VERSION__ : ''
  const prefix = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${version}/dist/`
  const suffix = isSafariBelow26WithoutWebGpu() ? '' : '.asyncify'
  return {
    version,
    mjs: `${prefix}ort-wasm-simd-threaded${suffix}.mjs`,
    wasm: `${prefix}ort-wasm-simd-threaded${suffix}.wasm`,
  }
}

export interface ModelBackendCacheStatus {
  supported: boolean
  metadataCached: boolean
  wasmWeightsCached: boolean
  webgpuWeightsCached: boolean
  /** True only when both backend weights and required metadata JSONs exist under /resolve/main. */
  wasmCached: boolean
  webgpuCached: boolean
  /** True only when both exact version- and variant-matched ORT runtime URLs exist in transformers-cache. */
  runtimeCached: boolean
  offlineReadyWasm: boolean
  offlineReadyWebgpu: boolean
}

export interface BackendChoiceResult {
  device: 'webgpu' | 'wasm'
  gpuFallbackReason?: string
  failureStage?: 'adapter-probe'
  cacheNotice?: string
  offlineError?: string
}

/**
 * Shared backend selector used by both speculative `prepare` and foreground clicks.
 * Avoids downloading unrequested weights and requires exact runtime URLs when offline.
 */
export function resolveBackendChoice(params: {
  requested: ComputeDevice
  forceBackend?: 'webgpu' | 'wasm'
  cache: ModelBackendCacheStatus
  gpuAvailable: boolean
  gpuError?: string
  isOnline: boolean
}): BackendChoiceResult {
  const { requested, forceBackend, cache, gpuAvailable, gpuError, isOnline } = params
  let device: 'webgpu' | 'wasm'
  let gpuFallbackReason: string | undefined
  let failureStage: 'adapter-probe' | undefined
  let cacheNotice: string | undefined

  if (forceBackend) {
    device = forceBackend
  } else if (requested === 'wasm') {
    device = 'wasm'
  } else if (!gpuAvailable) {
    device = 'wasm'
    if (requested === 'webgpu') {
      gpuFallbackReason = gpuError || 'No hardware WebGPU adapter available'
      failureStage = 'adapter-probe'
    }
  } else if (
    requested === 'auto' &&
    cache.wasmWeightsCached &&
    !cache.webgpuWeightsCached
  ) {
    // Avoid an unexpected second ~150MB download when CPU weights are already cached
    device = 'wasm'
    cacheNotice =
      'Using cached CPU weights to avoid a second download. Switch to GPU to download WebGPU weights.'
  } else {
    device = 'webgpu'
  }

  const targetOfflineReady =
    device === 'webgpu' ? cache.offlineReadyWebgpu : cache.offlineReadyWasm
  const targetModelCached =
    device === 'webgpu' ? cache.webgpuCached : cache.wasmCached
  const targetWeightsOnly =
    device === 'webgpu' ? cache.webgpuWeightsCached : cache.wasmWeightsCached

  if (!isOnline && !targetOfflineReady) {
    if (device === 'webgpu' && cache.offlineReadyWasm && !forceBackend) {
      return {
        device: 'wasm',
        cacheNotice: 'Offline — using cached CPU weights.',
      }
    }
    const offlineError = targetModelCached && !cache.runtimeCached
      ? 'Offline and ONNX Runtime files for this build are missing from local cache. Model weights are preserved — reconnect once to finish setup.'
      : targetWeightsOnly && !cache.metadataCached
        ? 'Offline and required model metadata files are missing from local cache. Reconnect once to finish caching.'
        : 'Offline and required model weights are not cached locally. Reconnect once to download.'
    return {
      device,
      gpuFallbackReason,
      failureStage,
      cacheNotice,
      offlineError,
    }
  }

  return { device, gpuFallbackReason, failureStage, cacheNotice }
}

/**
 * Checks whether required metadata JSONs, backend ONNX weights (at revision `main`),
 * and exact version-matched ORT runtime assets are present in `transformers-cache`.
 */
export async function inspectModelBackendCache(
  modelId: WhisperModelId
): Promise<ModelBackendCacheStatus> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return {
      supported: false,
      metadataCached: false,
      wasmWeightsCached: false,
      webgpuWeightsCached: false,
      wasmCached: false,
      webgpuCached: false,
      runtimeCached: false,
      offlineReadyWasm: false,
      offlineReadyWebgpu: false,
    }
  }
  try {
    const hasCache = await window.caches.has('transformers-cache')
    if (!hasCache) {
      return {
        supported: true,
        metadataCached: false,
        wasmWeightsCached: false,
        webgpuWeightsCached: false,
        wasmCached: false,
        webgpuCached: false,
        runtimeCached: false,
        offlineReadyWasm: false,
        offlineReadyWebgpu: false,
      }
    }
    const cache = await window.caches.open('transformers-cache')
    const keys = await cache.keys()
    const paths = new Set(keys.map((req) => new URL(req.url).pathname))
    const hasFile = (suffix: string) =>
      paths.has('/' + modelId + '/resolve/main' + suffix)

    const metadataCached =
      hasFile('/config.json') &&
      hasFile('/tokenizer.json') &&
      hasFile('/tokenizer_config.json') &&
      hasFile('/preprocessor_config.json')

    const wasmWeightsCached =
      hasFile('/onnx/encoder_model_quantized.onnx') &&
      hasFile('/onnx/decoder_model_merged_quantized.onnx')
    const webgpuWeightsCached =
      hasFile('/onnx/encoder_model.onnx') &&
      hasFile('/onnx/decoder_model_merged_q4.onnx')

    const wasmCached = metadataCached && wasmWeightsCached
    const webgpuCached = metadataCached && webgpuWeightsCached

    const expected = getExpectedOrtRuntimeUrls()
    const urlSet = new Set(keys.map((req) => req.url.split('?')[0]))
    const runtimeCached =
      Boolean(expected.version) &&
      urlSet.has(expected.mjs) &&
      urlSet.has(expected.wasm)

    return {
      supported: true,
      metadataCached,
      wasmWeightsCached,
      webgpuWeightsCached,
      wasmCached,
      webgpuCached,
      runtimeCached,
      offlineReadyWasm: wasmCached && runtimeCached,
      offlineReadyWebgpu: webgpuCached && runtimeCached,
    }
  } catch {
    return {
      supported: true,
      metadataCached: false,
      wasmWeightsCached: false,
      webgpuWeightsCached: false,
      wasmCached: false,
      webgpuCached: false,
      runtimeCached: false,
      offlineReadyWasm: false,
      offlineReadyWebgpu: false,
    }
  }
}

export function formatBytesCompact(bytes: number): string {
  if (bytes <= 0) return '0 MB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
