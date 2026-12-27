import {
  Cpu,
  HardDrive,
  Keyboard,
  Moon,
  Palette,
  RotateCcw,
  Sliders,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  clearLocalModelCache,
  DEFAULT_APP_PREFERENCES,
  formatBytesCompact,
  inspectModelCacheStats,
  type AppPreferences,
  type ModelCacheStats,
} from '../engine/appPreferences'
import { EXPORT_RESOLUTION_PRESETS } from '../engine/captionRenderer'
import type {
  ComputeDevice,
  ExportFps,
  ExportResolutionId,
  WhisperModelId,
} from '../types/editor'

interface SettingsModalProps {
  preferences: AppPreferences
  autosaveDraftName: string | null
  onChangePreferences: (next: AppPreferences) => void
  onClearAutosaveDraft: () => Promise<boolean>
  onNotify?: (message: string) => void
  onClose: () => void
}

type SettingsTab = 'appearance' | 'defaults' | 'storage' | 'shortcuts'

const MODEL_OPTIONS: Array<{ id: WhisperModelId; label: string; desc: string }> = [
  {
    id: 'onnx-community/whisper-base.en_timestamped',
    label: 'Scribe Lite (EN)',
    desc: 'Fast, lightweight English transcriber',
  },
  {
    id: 'onnx-community/whisper-small.en_timestamped',
    label: 'Scribe Pro (EN)',
    desc: 'Higher-accuracy English studio model',
  },
  {
    id: 'onnx-community/whisper-base_timestamped',
    label: 'Scribe Lite Global (99+)',
    desc: 'Fast multilingual (Urdu, Arabic, Hindi, Spanish & more)',
  },
  {
    id: 'onnx-community/whisper-small_timestamped',
    label: 'Scribe Pro Global (99+)',
    desc: 'Studio-grade 99+ language accuracy',
  },
]

const SHORTCUTS: Array<{ keys: string; action: string }> = [
  { keys: 'Space', action: 'Play / Pause timeline' },
  { keys: 'S', action: 'Split clip at playhead' },
  { keys: 'Del / Backspace', action: 'Cut selected word or delete clip' },
  { keys: 'Ctrl + Z', action: 'Undo last edit' },
  { keys: 'Ctrl + Y', action: 'Redo edit' },
  { keys: 'Ctrl + S', action: 'Save .scribecut project file' },
  { keys: 'Esc', action: 'Exit Crop / Transform / Mask mode' },
]

export function SettingsModal({
  preferences,
  autosaveDraftName,
  onChangePreferences,
  onClearAutosaveDraft,
  onNotify,
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance')
  const [cacheStats, setCacheStats] = useState<ModelCacheStats | null>(null)
  const [clearingCache, setClearingCache] = useState(false)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    if (activeTab !== 'storage') return
    let cancelled = false
    inspectModelCacheStats().then((stats) => {
      if (!cancelled) {
        setCacheStats(stats)
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeTab])

  const patch = (partial: Partial<AppPreferences>) => {
    onChangePreferences({ ...preferences, ...partial })
  }

  const handleClearCache = async () => {
    setClearingCache(true)
    await clearLocalModelCache()
    const refreshed = await inspectModelCacheStats()
    setCacheStats(refreshed)
    setClearingCache(false)
    onNotify?.('Cleared cached local AI models')
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ScribeCut Studio Settings"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl bg-[#08080C] border-2 border-[#C6FF34] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#222229] bg-black flex items-center justify-between gap-3">
          <div>
            <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
              Studio Preferences
            </div>
            <h2 className="font-display font-bold text-base uppercase tracking-wider text-white">
              ScribeCut Settings
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-md border border-[#262632] hover:border-white text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-4 pt-3 pb-2 border-b border-[#1E1E26] bg-[#060608] flex flex-wrap gap-1.5">
          {(
            [
              { id: 'appearance', label: 'Appearance', icon: Palette },
              { id: 'defaults', label: 'Studio Defaults', icon: Sliders },
              { id: 'storage', label: 'Storage & Privacy', icon: HardDrive },
              { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-md font-mono-tech text-[10px] font-bold uppercase inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[#C6FF34] text-black border-[#C6FF34]'
                  : 'bg-black text-zinc-300 border-[#24242E] hover:border-[#C6FF34]/60 hover:text-white'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#060608]">
          {activeTab === 'appearance' && (
            <>
              {/* Theme Mode: Dark vs Light */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                    Color Theme
                  </span>
                  <span className="font-mono-tech text-[9px] uppercase text-zinc-400">
                    Video viewer stays dark for color accuracy
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => patch({ theme: 'dark' })}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer space-y-2 ${
                      preferences.theme === 'dark'
                        ? 'border-[#C6FF34] bg-[#C6FF34]/10 ring-1 ring-[#C6FF34]/50'
                        : 'border-[#252530] bg-black hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 font-display font-bold text-xs uppercase text-white">
                        <Moon className="w-4 h-4 text-[#C6FF34]" />
                        Dark Mode
                      </span>
                      {preferences.theme === 'dark' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#C6FF34] text-black font-mono-tech text-[8px] font-bold uppercase">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="sc-preserve-dark rounded-md border border-[#262630] bg-[#050508] p-2 flex items-center gap-1.5">
                      <span className="w-6 h-3 rounded-sm bg-[#C6FF34]" />
                      <span className="w-10 h-3 rounded-sm bg-[#7F3AED]" />
                      <span className="flex-1 h-3 rounded-sm bg-[#1A1A24]" />
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Pitch-black studio deck for low-glare editing &amp; grading.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => patch({ theme: 'light' })}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer space-y-2 ${
                      preferences.theme === 'light'
                        ? 'border-[#C6FF34] bg-[#C6FF34]/10 ring-1 ring-[#C6FF34]/50'
                        : 'border-[#252530] bg-black hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 font-display font-bold text-xs uppercase text-white">
                        <Sun className="w-4 h-4 text-amber-400" />
                        Light Mode
                      </span>
                      {preferences.theme === 'light' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#C6FF34] text-black font-mono-tech text-[8px] font-bold uppercase">
                          Active
                        </span>
                      )}
                    </div>
                    <div className="sc-preserve-dark rounded-md border border-[#CBD5E1] bg-[#F8FAFC] p-2 flex items-center gap-1.5">
                      <span className="w-6 h-3 rounded-sm bg-[#C6FF34] border border-black/15" />
                      <span className="w-10 h-3 rounded-sm bg-[#7F3AED]" />
                      <span className="flex-1 h-3 rounded-sm bg-[#E2E8F0]" />
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Bright daylight workspace with high-contrast charcoal text.
                    </p>
                  </button>
                </div>
              </div>

              {/* UI Corner Style: Rounded vs Boxy */}
              <div className="space-y-2 pt-3 border-t border-[#1C1C24]">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                    UI Corner Style
                  </span>
                  <span className="font-mono-tech text-[9px] uppercase text-zinc-400">
                    Applies to clips, buttons, cards &amp; modals
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => patch({ uiShape: 'rounded' })}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer space-y-2 ${
                      preferences.uiShape === 'rounded'
                        ? 'border-[#C6FF34] bg-[#C6FF34]/10 ring-1 ring-[#C6FF34]/50'
                        : 'border-[#252530] bg-black hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 font-display font-bold text-xs uppercase text-white">
                        <span
                          className="w-4 h-4 border-2 border-[#C6FF34] inline-block"
                          style={{ borderRadius: '5px' }}
                        />
                        Rounded (CapCut Style)
                      </span>
                      {preferences.uiShape === 'rounded' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#C6FF34] text-black font-mono-tech text-[8px] font-bold uppercase">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Smooth curved timeline clips, buttons, and floating bars.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => patch({ uiShape: 'boxy' })}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer space-y-2 ${
                      preferences.uiShape === 'boxy'
                        ? 'border-[#C6FF34] bg-[#C6FF34]/10 ring-1 ring-[#C6FF34]/50'
                        : 'border-[#252530] bg-black hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 font-display font-bold text-xs uppercase text-white">
                        <Square className="w-4 h-4 text-[#7F3AED]" />
                        Boxy (Sharp Grid)
                      </span>
                      {preferences.uiShape === 'boxy' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#C6FF34] text-black font-mono-tech text-[8px] font-bold uppercase">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Crisp 90° architectural corners across every panel &amp; clip.
                    </p>
                  </button>
                </div>
              </div>

              {/* Reduce Motion */}
              <div className="pt-3 border-t border-[#1C1C24]">
                <label className="rounded-lg border border-[#222229] bg-black px-3 py-2.5 flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-mono-tech text-[11px] font-bold uppercase text-white">
                      Reduce UI Animations
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Disables shimmer sweeps and hover preview motion in panels.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.reduceMotion}
                    onChange={(e) => patch({ reduceMotion: e.target.checked })}
                    className="accent-[#C6FF34] w-4 h-4 cursor-pointer"
                  />
                </label>
              </div>
            </>
          )}

          {activeTab === 'defaults' && (
            <div className="space-y-4">
              {/* Default Transcriber */}
              <div className="rounded-lg border border-[#222229] bg-black p-3 space-y-2.5">
                <div className="flex items-center gap-2 font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                  <Cpu className="w-3.5 h-3.5" />
                  Default Transcriber &amp; Engine
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="block font-mono-tech text-[9px] uppercase text-zinc-400">
                      Transcriber Model
                    </span>
                    <select
                      value={preferences.defaultModelId}
                      onChange={(e) =>
                        patch({
                          defaultModelId: e.target.value as WhisperModelId,
                        })
                      }
                      className="w-full rounded-md bg-[#0A0A0E] border border-[#2A2A34] px-2.5 py-2 font-mono-tech text-[11px] text-white focus:outline-none focus:border-[#C6FF34]"
                    >
                      {MODEL_OPTIONS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="block font-mono-tech text-[9px] uppercase text-zinc-400">
                      Compute Engine
                    </span>
                    <select
                      value={preferences.defaultComputeDevice}
                      onChange={(e) =>
                        patch({
                          defaultComputeDevice: e.target.value as ComputeDevice,
                        })
                      }
                      className="w-full rounded-md bg-[#0A0A0E] border border-[#2A2A34] px-2.5 py-2 font-mono-tech text-[11px] text-[#C6FF34] focus:outline-none focus:border-[#C6FF34]"
                    >
                      <option value="auto">Auto — WebGPU Preferred (Default)</option>
                      <option value="webgpu">GPU — WebGPU</option>
                      <option value="wasm">CPU — WASM (Stable)</option>
                    </select>
                  </label>
                </div>

                <p className="text-[11px] text-zinc-400">
                  {
                    MODEL_OPTIONS.find((m) => m.id === preferences.defaultModelId)
                      ?.desc
                  }
                </p>
              </div>

              {/* Default Export Settings */}
              <div className="rounded-lg border border-[#222229] bg-black p-3 space-y-2.5">
                <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                  Default MP4 Export
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="block font-mono-tech text-[9px] uppercase text-zinc-400">
                      Preferred Resolution (auto-capped to source)
                    </span>
                    <select
                      value={preferences.defaultExportResolution}
                      onChange={(e) =>
                        patch({
                          defaultExportResolution: e.target
                            .value as ExportResolutionId,
                        })
                      }
                      className="w-full rounded-md bg-[#0A0A0E] border border-[#2A2A34] px-2.5 py-2 font-mono-tech text-[11px] text-white focus:outline-none focus:border-[#C6FF34]"
                    >
                      {EXPORT_RESOLUTION_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} ({p.badge})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="space-y-1">
                    <span className="block font-mono-tech text-[9px] uppercase text-zinc-400">
                      Default Frame Rate
                    </span>
                    <div className="grid grid-cols-3 rounded-md overflow-hidden border border-[#2A2A34] bg-[#0A0A0E] p-0.5 gap-0.5">
                      {([24, 30, 60] as ExportFps[]).map((fps) => (
                        <button
                          key={fps}
                          type="button"
                          onClick={() => patch({ defaultExportFps: fps })}
                          className={`py-1.5 rounded font-mono-tech text-[10px] font-bold cursor-pointer transition-colors ${
                            preferences.defaultExportFps === fps
                              ? 'bg-[#C6FF34] text-black'
                              : 'text-zinc-400 hover:text-white'
                          }`}
                        >
                          {fps} fps
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'storage' && (
            <div className="space-y-3">
              {/* Cached AI Models */}
              <div className="rounded-lg border border-[#222229] bg-black p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#C6FF34]">
                      Local AI Model Cache
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Downloaded Scribe models are cached once in browser storage
                      so they never duplicate or re-download.
                    </p>
                  </div>
                  <span className="px-2 py-1 rounded-md border border-[#262632] bg-[#0A0A0E] font-mono-tech text-[10px] font-bold text-white shrink-0">
                    {!cacheStats
                      ? 'Scanning…'
                      : `${formatBytesCompact(cacheStats.totalBytes)} • ${cacheStats.fileCount} files`}
                  </span>
                </div>

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    disabled={clearingCache || !cacheStats || cacheStats.fileCount === 0}
                    onClick={() => void handleClearCache()}
                    className="px-3 py-1.5 rounded-md border border-rose-500/50 bg-rose-500/10 hover:bg-rose-600 hover:text-white text-rose-300 disabled:opacity-35 font-mono-tech text-[10px] font-bold uppercase inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {clearingCache ? 'Clearing…' : 'Clear Cached Models'}
                  </button>
                </div>
              </div>

              {/* Auto-Save Drafts */}
              <div className="rounded-lg border border-[#222229] bg-black p-3.5 space-y-2.5">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-white">
                      Auto-Save Project Drafts
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Saves your timeline locally in this browser every few
                      seconds so you can recover after a refresh.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.autoSaveDrafts}
                    onChange={(e) =>
                      patch({ autoSaveDrafts: e.target.checked })
                    }
                    className="accent-[#C6FF34] w-4 h-4 cursor-pointer shrink-0"
                  />
                </label>

                <div className="pt-2 border-t border-[#1B1B24] flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[10px] text-zinc-400">
                    {autosaveDraftName
                      ? `Saved draft: ${autosaveDraftName}`
                      : 'No auto-saved draft stored'}
                  </span>
                  <button
                    type="button"
                    disabled={!autosaveDraftName}
                    onClick={async () => {
                      const cleared = await onClearAutosaveDraft()
                      onNotify?.(cleared ? 'Cleared auto-saved project draft' : 'Could not clear draft')
                    }}
                    className="px-2.5 py-1 rounded-md border border-[#2A2A34] hover:border-rose-500 text-zinc-300 hover:text-rose-400 disabled:opacity-35 font-mono-tech text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear Draft
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'shortcuts' && (
            <div className="rounded-lg border border-[#222229] bg-black divide-y divide-[#181822]">
              {SHORTCUTS.map((s) => (
                <div
                  key={s.keys}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                >
                  <span className="text-xs text-zinc-200">{s.action}</span>
                  <kbd className="px-2 py-1 rounded-md border border-[#2F2F3D] bg-[#0B0B11] font-mono-tech text-[10px] font-bold text-[#C6FF34] shrink-0">
                    {s.keys}
                  </kbd>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#222229] bg-black flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onChangePreferences({ ...DEFAULT_APP_PREFERENCES })
              onNotify?.('Restored default ScribeCut settings')
            }}
            className="px-3 py-1.5 rounded-md border border-[#2A2A34] hover:border-white font-mono-tech text-[10px] uppercase text-zinc-300 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Defaults
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-[#C6FF34] hover:bg-white text-black font-mono-tech text-[10px] font-bold uppercase transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
