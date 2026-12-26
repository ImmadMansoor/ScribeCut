import type { GpuAdapterInfo } from '../types/editor'

interface GpuAdapterLike {
  info?: {
    vendor?: string
    architecture?: string
    description?: string
    device?: string
  }
  requestAdapterInfo?: () => Promise<{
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

/**
 * Probes WebGPU adapter availability & vendor info cleanly without crashing.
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
    const description = (
      rawInfo?.description ||
      rawInfo?.device ||
      [vendor, architecture].filter(Boolean).join(' ') ||
      'WebGPU Adapter Active'
    ).trim()

    const combined = `${vendor} ${description}`.toLowerCase()
    const isIntegratedLikely =
      combined.includes('intel') ||
      combined.includes('uhd') ||
      combined.includes('iris') ||
      combined.includes('basic render') ||
      combined.includes('swiftshader')

    return {
      supported: true,
      available: true,
      vendor,
      architecture,
      description,
      isIntegratedLikely,
    }
  } catch (err) {
    return {
      supported: true,
      available: false,
      vendor: '',
      architecture: '',
      description: 'WebGPU probe failed',
      isIntegratedLikely: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * PowerShell snippet a Windows user can optionally run to ask Windows to prefer
 * their High-Performance GPU for Chrome/Edge and open Windows Graphics Settings.
 */
export const WINDOWS_GPU_POWERSHELL_SNIPPET = `Start-Process "ms-settings:display-advancedgraphics"`

/**
 * Generates an optional, transparent Windows .bat helper script that sets Windows'
 * per-app High-Performance GPU preference for Chrome/Edge/Brave (user-level registry,
 * no admin required) and opens Windows Graphics Settings. Note: Lenovo/Asus BIOS
 * Hybrid / MUX mode can only be toggled inside Lenovo Vantage / Armoury Crate.
 */
export function buildWindowsGpuHelperScript(): string {
  return [
    '@echo off',
    'title ScribeCut - Windows High-Performance GPU Helper',
    'echo ============================================================',
    'echo  ScribeCut - Windows Browser GPU Helper',
    'echo ============================================================',
    'echo.',
    'echo This script sets Windows "High Performance GPU" preference for',
    'echo Chrome, Edge, and Brave (current user only) and opens Windows',
    'echo Graphics Settings so you can confirm or adjust it.',
    'echo.',
    'echo Note: Laptop Hybrid / MUX GPU Mode (Lenovo Vantage / Asus',
    'echo Armoury Crate) is controlled by your laptop firmware and must',
    'echo be switched inside that app if needed.',
    'echo.',
    'set "REG_KEY=HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences"',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (',
    '  reg add "%REG_KEY%" /v "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" /t REG_SZ /d "GpuPreference=2;" /f >nul',
    '  echo [OK] Set Chrome (Program Files) to High-Performance GPU',
    ')',
    'if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" (',
    '  reg add "%REG_KEY%" /v "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" /t REG_SZ /d "GpuPreference=2;" /f >nul',
    '  echo [OK] Set Chrome (x86) to High-Performance GPU',
    ')',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (',
    '  reg add "%REG_KEY%" /v "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" /t REG_SZ /d "GpuPreference=2;" /f >nul',
    '  echo [OK] Set Microsoft Edge to High-Performance GPU',
    ')',
    'if exist "%ProgramFiles%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe" (',
    '  reg add "%REG_KEY%" /v "%ProgramFiles%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe" /t REG_SZ /d "GpuPreference=2;" /f >nul',
    '  echo [OK] Set Brave Browser to High-Performance GPU',
    ')',
    'echo.',
    'echo Opening Windows Graphics Settings...',
    'start ms-settings:display-advancedgraphics',
    'echo Restart your browser after updating GPU settings.',
    'pause',
  ].join('\r\n')
}
