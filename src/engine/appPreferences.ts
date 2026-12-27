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

export interface ModelBackendCacheStatus {
  supported: boolean
  wasmCached: boolean
  webgpuCached: boolean
}

/**
 * Checks whether complete ONNX weights for a specific Whisper model & backend
 * are already stored in `transformers-cache`, avoiding surprise downloads.
 */
export async function inspectModelBackendCache(
  modelId: WhisperModelId
): Promise<ModelBackendCacheStatus> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { supported: false, wasmCached: false, webgpuCached: false }
  }
  try {
    const hasCache = await window.caches.has('transformers-cache')
    if (!hasCache) {
      return { supported: true, wasmCached: false, webgpuCached: false }
    }
    const cache = await window.caches.open('transformers-cache')
    const keys = await cache.keys()
    const modelUrls = keys
      .map((req) => req.url)
      .filter((url) => url.includes(modelId))

    const hasFile = (suffix: string) =>
      modelUrls.some((url) => {
        const clean = url.split('?')[0]
        return clean.endsWith(suffix)
      })

    const wasmCached =
      hasFile('/onnx/encoder_model_quantized.onnx') &&
      hasFile('/onnx/decoder_model_merged_quantized.onnx')
    const webgpuCached =
      hasFile('/onnx/encoder_model.onnx') &&
      hasFile('/onnx/decoder_model_merged_q4.onnx')

    return { supported: true, wasmCached, webgpuCached }
  } catch {
    return { supported: true, wasmCached: false, webgpuCached: false }
  }
}

export function formatBytesCompact(bytes: number): string {
  if (bytes <= 0) return '0 MB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
