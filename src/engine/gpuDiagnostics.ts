import type { GpuAdapterInfo } from '../types/editor'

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
