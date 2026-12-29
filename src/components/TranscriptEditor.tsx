import {
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  EyeOff,
  FileUp,
  HelpCircle,
  Info,
  Play,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  VolumeX,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { useEffect, useRef, useState } from 'react'
import {
  probeWebGpuAdapter,
  WINDOWS_GPU_SETTINGS_CMD,
} from '../engine/gpuDiagnostics'
import { formatTime } from '../engine/timeline'
import type {
  ComputeDevice,
  EditStats,
  GpuAdapterInfo,
  MediaAsset,
  TranscriptionProgress,
  TranscriptToken,
  WhisperModelId,
} from '../types/editor'

interface TranscriptEditorProps {
  videoAssets: MediaAsset[]
  activeAssetId: string | null
  onSelectActiveAsset: (assetId: string) => void
  tokens: TranscriptToken[]
  stats: EditStats
  currentSourceTime: number
  selectedId: string | null
  transcription: TranscriptionProgress
  modelId: WhisperModelId
  computeDevice: ComputeDevice
  onModelChange: (modelId: WhisperModelId) => void
  onComputeDeviceChange: (device: ComputeDevice) => void
  onSwitchToAuto?: () => void
  onUseWebGpuNow?: () => void
  onStartTranscribe: () => void
  onCancelTranscribe: () => void
  onImportSrt: (file: File) => void
  onSelectToken: (token: TranscriptToken) => void
  onPreviewToken: (token: TranscriptToken) => void
  onToggleDeleteToken: (id: string) => void
  onIgnoreTokenHighlight: (id: string) => void
  onEditWordText: (id: string, newText: string) => void
  onRemoveAllSilences: () => void
  onRemoveAllFillers: () => void
  onRestoreAll: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
}

interface TranscriberModelMeta {
  id: WhisperModelId
  label: string
  shortTag: string
  description: string
}

const TRANSCRIBER_MODELS: TranscriberModelMeta[] = [
  {
    id: 'onnx-community/whisper-base.en_timestamped',
    label: 'Scribe Lite (EN)',
    shortTag: 'Fast · English',
    description: 'Lightweight English transcriber for fast, everyday edits.',
  },
  {
    id: 'onnx-community/whisper-small.en_timestamped',
    label: 'Scribe Pro (EN)',
    shortTag: 'Studio · English',
    description: 'Higher-accuracy English model for names, accents & punctuation.',
  },
  {
    id: 'onnx-community/whisper-base_timestamped',
    label: 'Scribe Lite Global (99+)',
    shortTag: 'Fast · 99+ Lang',
    description: 'Fast multilingual model supporting 99+ languages (Urdu, Arabic, Hindi, Spanish & more).',
  },
  {
    id: 'onnx-community/whisper-small_timestamped',
    label: 'Scribe Pro Global (99+)',
    shortTag: 'Studio · 99+ Lang',
    description: 'Studio-grade multilingual model supporting 99+ languages with top accuracy.',
  },
]

const SKELETON_ROWS: Array<{
  segments: Array<{ w: string; kind?: 'word' | 'silence' }>
  delayMs: number
}> = [
  {
    delayMs: 0,
    segments: [
      { w: '24%' },
      { w: '32%' },
      { w: '16%' },
      { w: '20%' },
    ],
  },
  {
    delayMs: 140,
    segments: [
      { w: '19%' },
      { w: '13%', kind: 'silence' },
      { w: '35%' },
      { w: '25%' },
    ],
  },
  {
    delayMs: 280,
    segments: [
      { w: '42%' },
      { w: '26%' },
      { w: '22%' },
    ],
  },
  {
    delayMs: 420,
    segments: [
      { w: '28%' },
      { w: '18%' },
      { w: '14%', kind: 'silence' },
      { w: '30%' },
    ],
  },
  {
    delayMs: 560,
    segments: [
      { w: '36%' },
      { w: '24%' },
      { w: '29%' },
    ],
  },
  {
    delayMs: 700,
    segments: [
      { w: '22%' },
      { w: '34%' },
      { w: '15%' },
    ],
  },
]

export function TranscriptEditor({
  videoAssets,
  activeAssetId,
  onSelectActiveAsset,
  tokens,
  stats,
  currentSourceTime,
  selectedId,
  transcription,
  modelId,
  computeDevice,
  onModelChange,
  onComputeDeviceChange,
  onSwitchToAuto,
  onUseWebGpuNow,
  onStartTranscribe,
  onCancelTranscribe,
  onImportSrt,
  onSelectToken,
  onPreviewToken,
  onToggleDeleteToken,
  onIgnoreTokenHighlight,
  onEditWordText,
  onRemoveAllSilences,
  onRemoveAllFillers,
  onRestoreAll,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: TranscriptEditorProps) {
  const srtInputRef = useRef<HTMLInputElement>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [gpuInfo, setGpuInfo] = useState<GpuAdapterInfo | null>(null)
  const [showGpuGuide, setShowGpuGuide] = useState(false)
  const [showModelInfo, setShowModelInfo] = useState(false)
  const [copiedCmd, setCopiedCmd] = useState(false)

  useEffect(() => {
    if (
      computeDevice === 'auto' ||
      computeDevice === 'webgpu' ||
      showGpuGuide ||
      transcription.gpuFallbackReason
    ) {
      let cancelled = false
      probeWebGpuAdapter().then((info) => {
        if (!cancelled) setGpuInfo(info)
      })
      return () => {
        cancelled = true
      }
    }
  }, [computeDevice, showGpuGuide, transcription.gpuFallbackReason])

  const allSilencesCut =
    stats.silenceCount > 0 && stats.deletedSilences === stats.silenceCount
  const allFillersCut =
    stats.fillerCount > 0 && stats.deletedFillers === stats.fillerCount

  const isBusy =
    transcription.status === 'loading-model' || transcription.status === 'transcribing'
  const isTranscribingActiveAsset =
    isBusy && (!transcription.assetId || transcription.assetId === activeAssetId)
  const currentModelMeta =
    TRANSCRIBER_MODELS.find((m) => m.id === modelId) ?? TRANSCRIBER_MODELS[0]

  const activeAsset = videoAssets.find((a) => a.id === activeAssetId) ?? null
  const canTranscribe = Boolean(activeAsset?.analysis)

  const commitEdit = () => {
    if (editingId && editDraft.trim()) {
      onEditWordText(editingId, editDraft.trim())
    }
    setEditingId(null)
  }

  const handleCopyGpuCommand = () => {
    navigator.clipboard?.writeText(WINDOWS_GPU_SETTINGS_CMD).catch(() => {})
    setCopiedCmd(true)
    setTimeout(() => setCopiedCmd(false), 2000)
  }

  const gpuGuideVisible = showGpuGuide

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#060608] overflow-hidden">
      {/* Compact Controls Header */}
      <div className="px-3.5 py-3 border-b border-[#222229] bg-black space-y-2.5">
        {/* Top Row: Clip selector + Undo/Redo/Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {videoAssets.length > 1 ? (
              <select
                value={activeAssetId ?? ''}
                onChange={(e) => onSelectActiveAsset(e.target.value)}
                className="bg-[#0A0A0E] border border-[#2A2A34] px-2 py-1 font-mono-tech text-[10px] text-white max-w-[180px] truncate focus:outline-none focus:border-[#C6FF34]"
                title="Choose which video clip's transcript to edit"
              >
                {videoAssets.map((a, idx) => (
                  <option key={a.id} value={a.id}>
                    Clip {idx + 1}: {a.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="font-mono-tech text-[11px] uppercase tracking-wider text-zinc-300 truncate max-w-[180px]">
                {activeAsset ? activeAsset.name : 'No Video Selected'}
              </span>
            )}
            {stats.savedSeconds > 0.1 && (
              <span className="font-mono-tech text-[10px] font-bold px-1.5 py-0.5 bg-[#C6FF34] text-black shrink-0">
                -{stats.savedSeconds.toFixed(1)}s
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="p-1.5 rounded-md border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 disabled:opacity-30 transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="p-1.5 rounded-md border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 disabled:opacity-30 transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRestoreAll}
              disabled={stats.deletedWords === 0 && stats.deletedSilences === 0}
              title="Restore all transcript cuts"
              className="px-2 py-1.5 rounded-md border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-200 disabled:opacity-30 font-mono-tech text-[10px] uppercase inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>

        {/* Clean Transcriber & Compute Dropdowns */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <div className="space-y-1 relative">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="sc-transcriber-select"
                className="font-mono-tech text-[9px] uppercase tracking-widest text-zinc-400"
              >
                Transcriber
              </label>
              <button
                type="button"
                aria-label="About Scribe Transcriber models"
                aria-expanded={showModelInfo}
                onMouseEnter={() => setShowModelInfo(true)}
                onMouseLeave={() => setShowModelInfo(false)}
                onFocus={() => setShowModelInfo(true)}
                onBlur={() => setShowModelInfo(false)}
                onClick={() => setShowModelInfo((v) => !v)}
                className="text-zinc-500 hover:text-[#C6FF34] focus:text-[#C6FF34] transition-colors cursor-help focus:outline-none inline-flex items-center"
              >
                <Info className="w-3 h-3" />
              </button>
            </div>
            {showModelInfo && (
              <div
                role="tooltip"
                onMouseEnter={() => setShowModelInfo(true)}
                onMouseLeave={() => setShowModelInfo(false)}
                className="absolute left-0 top-5 z-50 w-[308px] max-w-[calc(100vw-2rem)] rounded-xl bg-[#0B0B10] border border-[#2F2F3D] shadow-[0_12px_32px_rgba(0,0,0,0.88)] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#22222B] pb-1.5">
                  <span className="font-mono-tech text-[9px] font-bold uppercase tracking-wider text-[#C6FF34]">
                    Transcriber Models
                  </span>
                  <span className="font-mono-tech text-[8px] uppercase text-zinc-400">
                    100% Local AI
                  </span>
                </div>
                <div className="space-y-1.5">
                  {TRANSCRIBER_MODELS.map((m) => {
                    const isCurrent = m.id === modelId
                    return (
                      <div
                        key={m.id}
                        className={`px-2 py-1.5 rounded-lg border ${
                          isCurrent
                            ? 'border-[#C6FF34]/60 bg-[#C6FF34]/10'
                            : 'border-[#1E1E27] bg-black/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`font-mono-tech text-[10px] font-bold ${
                              isCurrent ? 'text-[#C6FF34]' : 'text-white'
                            }`}
                          >
                            {m.label}
                          </span>
                          <span className="font-mono-tech text-[8px] uppercase text-zinc-400 shrink-0">
                            {m.shortTag}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-400 leading-snug mt-0.5">
                          {m.description}
                        </p>
                      </div>
                    )
                  })}
                </div>
                <p className="font-mono-tech text-[9px] text-zinc-500 leading-snug pt-0.5 border-t border-[#1D1D26]">
                  Cached once in your browser — never duplicates or uploads your video.
                </p>
              </div>
            )}
            <select
              id="sc-transcriber-select"
              value={modelId}
              disabled={isBusy}
              onChange={(e) => onModelChange(e.target.value as WhisperModelId)}
              className="w-full rounded-md bg-[#0A0A0E] border border-[#2A2A34] px-2 py-1.5 font-mono-tech text-[10px] text-white focus:outline-none focus:border-[#C6FF34]"
            >
              {TRANSCRIBER_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <label className="space-y-1">
            <span className="block font-mono-tech text-[9px] uppercase tracking-widest text-zinc-400">
              Compute Engine
            </span>
            <select
              aria-label="Compute Engine"
              value={computeDevice}
              disabled={isBusy}
              onChange={(e) => onComputeDeviceChange(e.target.value as ComputeDevice)}
              className="w-full rounded-md bg-[#0A0A0E] border border-[#2A2A34] px-2 py-1.5 font-mono-tech text-[10px] text-[#C6FF34] focus:outline-none focus:border-[#C6FF34]"
            >
              <option value="auto">Auto — WebGPU Preferred</option>
              <option value="webgpu">GPU — WebGPU</option>
              <option value="wasm">CPU — WASM (Stable)</option>
            </select>
          </label>
        </div>

        {/* One-click upgrade prompt for existing CPU profiles */}
        {computeDevice === 'wasm' && onSwitchToAuto && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-[#2A2A34] bg-[#0D0D12] px-2.5 py-1.5 text-[10px] text-zinc-300">
            <span>Using saved CPU mode.</span>
              {onSwitchToAuto && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onSwitchToAuto}
                  className="font-mono-tech text-[10px] uppercase text-[#C6FF34] hover:underline disabled:opacity-40 cursor-pointer shrink-0"
                >
                  {gpuInfo && !gpuInfo.available ? 'Switch to Auto' : 'Switch to Auto (GPU)'}
                </button>
              )}
          </div>
        )}

        {/* Active Session / Browser Adapter Status */}
        {(computeDevice === 'auto' || computeDevice === 'webgpu' || transcription.device) && (
          <div className="border border-[#2A2A34] bg-[#0B0B10] px-2.5 py-2 space-y-1.5 rounded-md">
            <div className="flex items-start justify-between gap-2">
              <div className="font-mono-tech text-[10px] text-zinc-300 space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5" data-testid="transcription-backend-status">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      transcription.device === 'webgpu'
                        ? 'bg-[#C6FF34]'
                        : transcription.gpuFallbackReason
                          ? 'bg-amber-400'
                          : gpuInfo?.available
                            ? 'bg-[#C6FF34]'
                            : 'bg-zinc-500'
                    }`}
                  />
                  {transcription.status === 'error' ? (
                    <span>Transcription failed</span>
                  ) : transcription.status === 'loading-model' ? (
                    <span>
                      {transcription.device
                        ? `Preparing ${transcription.device === 'webgpu' ? 'WebGPU' : 'CPU'}${
                            transcription.adapterLabel && transcription.adapterLabel !== 'unknown'
                              ? ` (${transcription.adapterLabel})`
                              : ''
                          }${transcription.workerReused ? ' · Warm session' : ''}`
                        : 'Checking transcriber…'}
                    </span>
                  ) : transcription.status === 'done' && transcription.device === 'webgpu' ? (
                    <span>
                      Active: <strong className="text-white">WebGPU session succeeded</strong>
                      {transcription.adapterLabel && transcription.adapterLabel !== 'unknown'
                        ? ` (${transcription.adapterLabel})`
                        : ''}
                      {transcription.workerReused ? ' · Warm session' : ''}
                    </span>
                  ) : transcription.device === 'webgpu' ? (
                    <span>
                      Active: <strong className="text-white">WebGPU</strong>
                      {transcription.adapterLabel && transcription.adapterLabel !== 'unknown'
                        ? ` (${transcription.adapterLabel})`
                        : ''}
                      {transcription.workerReused ? ' · Warm session' : ''}
                    </span>
                  ) : transcription.device === 'wasm' ? (
                    <span>
                      Active: <strong className="text-white">CPU (WASM)</strong>
                      {transcription.workerReused ? ' · Warm session' : ''}
                    </span>
                  ) : (
                    <span>
                      Browser adapter:{' '}
                      <strong className="text-white">
                        {gpuInfo ? gpuInfo.description : 'Checking…'}
                      </strong>
                    </span>
                  )}
                </div>
                {transcription.status === 'done' && transcription.device === 'webgpu' && (
                  <div className="text-[9px] text-zinc-400">
                    ONNX Runtime may run individual unsupported ops on CPU.
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowGpuGuide((v) => !v)}
                className="font-mono-tech text-[10px] uppercase text-[#C6FF34] hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <HelpCircle className="w-3 h-3" />
                {showGpuGuide ? 'Hide' : 'GPU Guide'}
              </button>
            </div>

            {transcription.cacheNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10px] text-zinc-300 bg-black/60 border border-[#2A2A34] px-2 py-1">
                <span>{transcription.cacheNotice}</span>
                {onUseWebGpuNow && transcription.device === 'wasm' && !transcription.gpuFallbackReason && (
                  <button
                    type="button"
                    disabled={isBusy || !canTranscribe}
                    onClick={onUseWebGpuNow}
                    className="text-[#C6FF34] hover:underline uppercase font-bold disabled:opacity-40 cursor-pointer shrink-0"
                  >
                    Use GPU now
                  </button>
                )}
              </div>
            )}

            {transcription.gpuFallbackReason && (
              <div
                data-testid="gpu-fallback-banner"
                className="font-mono-tech text-[10px] text-amber-300 bg-black/60 border border-amber-500/30 px-2 py-1"
              >
                WebGPU fallback
                {transcription.failureStage ? ` [${transcription.failureStage}]` : ''}:{' '}
                {transcription.gpuFallbackReason}.
                {transcription.status === 'done' && transcription.device === 'wasm'
                  ? ' Completed on CPU. Your selection is unchanged.' : ''}
              </div>
            )}

            {transcription.recoveryNotice && (
              <div
                data-testid="gpu-recovery-banner"
                className="font-mono-tech text-[10px] text-amber-200 bg-amber-500/10 border border-amber-500/30 px-2 py-1"
              >
                {transcription.recoveryNotice}
              </div>
            )}

            {transcription.timestampWarning && (
              <div className="flex items-start gap-1.5 font-mono-tech text-[10px] text-amber-200 bg-amber-500/10 border border-amber-500/30 px-2 py-1">
                <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                <span>{transcription.timestampWarning}</span>
              </div>
            )}
          </div>
        )}

        {/* GPU Diagnostics & Windows Graphics Settings Guide (no scripts or registry edits) */}
        {gpuGuideVisible && (
          <div className="border border-[#7F3AED] bg-[#7F3AED]/10 p-2.5 space-y-2 text-[11px] text-zinc-200">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-xs uppercase text-white">
                Windows GPU Setup Guide
              </span>
              <button
                type="button"
                onClick={() => setShowGpuGuide(false)}
                className="font-mono-tech text-[10px] text-zinc-400 hover:text-white cursor-pointer"
              >
                CLOSE
              </button>
            </div>

            <ol className="list-decimal list-inside space-y-1 text-[11px] text-zinc-300 leading-snug">
              <li>
                In Chrome/Edge open{' '}
                <code className="text-[#C6FF34]">chrome://settings/system</code> and enable{' '}
                <strong>Use graphics acceleration when available</strong>.
              </li>
              <li>
                On Windows hybrid laptops, integrated graphics (e.g. Intel UHD) already work
                with WebGPU. To optionally route your whole browser to a dedicated GPU, open{' '}
                <strong>Windows Settings → System → Display → Graphics</strong>, set your
                browser to <strong>High performance</strong>, and restart the browser.
              </li>
            </ol>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCopyGpuCommand}
                className="px-2.5 py-1 border border-[#2E2E3A] bg-black hover:border-white text-zinc-200 font-mono-tech text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedCmd ? <Check className="w-3 h-3 text-[#C6FF34]" /> : <Copy className="w-3 h-3" />}
                {copiedCmd ? 'Copied!' : 'Copy Graphics Settings Cmd'}
              </button>
            </div>
          </div>
        )}

        {/* Primary Transcribe + Quick Clean Row */}
        <div className="flex flex-wrap items-center gap-1.5">
          {isBusy ? (
            <button
              type="button"
              onClick={onCancelTranscribe}
              className="px-3 py-1.5 rounded-md bg-[#7F3AED] hover:bg-rose-600 text-white font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3 fill-white" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              disabled={!canTranscribe}
              onClick={onStartTranscribe}
              className="px-3.5 py-1.5 rounded-md bg-[#C6FF34] hover:bg-white disabled:opacity-40 text-black font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Cpu className="w-3.5 h-3.5" />
              {transcription.status === 'done' && transcription.assetId === activeAssetId
                ? 'Re-Transcribe'
                : 'Transcribe AI'}
            </button>
          )}

          <button
            type="button"
            onClick={onRemoveAllSilences}
            disabled={stats.silenceCount === 0}
            className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wide inline-flex items-center gap-1 transition-colors border disabled:opacity-35 cursor-pointer ${
              allSilencesCut
                ? 'bg-[#7F3AED] text-white border-[#7F3AED]'
                : 'bg-[#0D0D12] hover:border-[#7F3AED] text-white border-[#2A2A34]'
            }`}
          >
            <VolumeX className="w-3 h-3 text-[#C6FF34]" />
            Silences
            <span className="rounded font-mono-tech text-[10px] px-1 bg-black/50 text-[#C6FF34]">
              {stats.silenceCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onRemoveAllFillers}
            disabled={stats.fillerCount === 0}
            className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wide inline-flex items-center gap-1 transition-colors border disabled:opacity-35 cursor-pointer ${
              allFillersCut
                ? 'bg-[#7F3AED] text-white border-[#7F3AED]'
                : 'bg-[#0D0D12] hover:border-[#C6FF34] text-white border-[#2A2A34]'
            }`}
          >
            <Sparkles className="w-3 h-3 text-[#C6FF34]" />
            Fillers
            <span className="rounded font-mono-tech text-[10px] px-1 bg-black/50 text-[#C6FF34]">
              {stats.fillerCount}
            </span>
          </button>

          <div className="flex-1" />

          <input
            ref={srtInputRef}
            type="file"
            accept=".srt,.vtt,.sbv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) onImportSrt(file)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            disabled={!canTranscribe}
            onClick={() => srtInputRef.current?.click()}
            className="px-2 py-1.5 rounded-md bg-[#0D0D12] hover:border-white disabled:opacity-35 text-zinc-300 font-mono-tech text-[10px] uppercase inline-flex items-center gap-1 border border-[#2A2A34] transition-colors cursor-pointer"
          >
            <FileUp className="w-3 h-3" />
            SRT
          </button>
        </div>

        {/* Compact Animated Transcribing Strip (ONLY visible while actively running) */}
        {isBusy && (
          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center justify-between font-mono-tech text-[10px] text-[#C6FF34] gap-2">
              <span className="inline-flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="inline-flex items-end gap-[2px] h-3 shrink-0"
                >
                  {[0, 120, 240, 90, 200].map((delay, idx) => (
                    <span
                      key={idx}
                      className="sc-eq-bar h-full"
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  ))}
                </span>
                <span className="truncate text-white">
                  {transcription.message || 'Transcribing audio…'}
                </span>
              </span>
              <span className="shrink-0 font-bold text-[#C6FF34]">
                {transcription.percent}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#16161F] overflow-hidden">
              <div
                className="sc-ai-progress-bar h-full rounded-full transition-all duration-300"
                style={{ width: `${Math.max(8, transcription.percent)}%` }}
              />
            </div>
          </div>
        )}

        {transcription.status === 'error' && (
          <div className="font-mono-tech text-[11px] text-white bg-[#7F3AED]/20 border border-[#7F3AED] px-2.5 py-1.5">
            ERROR: {transcription.message}
          </div>
        )}
      </div>

      {/* Document Word Flow */}
      <div className="flex-1 overflow-y-auto p-4 bg-[#060608]">
        {!activeAsset ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 py-10">
            <Scissors className="w-7 h-7 mb-2.5 text-[#7F3AED]" />
            <p className="font-display text-xs uppercase text-white">
              Add a Video First
            </p>
            <p className="text-xs text-zinc-400 mt-1 max-w-[230px]">
              Import a video in the Media tab, then come here to transcribe and cut
              filler words or silences in one click.
            </p>
          </div>
        ) : isTranscribingActiveAsset ? (
          <div
            aria-live="polite"
            aria-busy="true"
            className="space-y-4 py-1 select-none"
          >
            {/* Glowing AI Status Header */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#7F3AED]/40 bg-gradient-to-r from-[#7F3AED]/15 via-[#101018] to-[#C6FF34]/10">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-[#C6FF34] animate-pulse shrink-0" />
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-white truncate">
                  {transcription.status === 'loading-model'
                    ? `Warming up ${currentModelMeta.label}`
                    : 'Generating AI Transcript'}
                </span>
              </div>
              <span className="rounded font-mono-tech text-[9px] uppercase px-1.5 py-0.5 bg-black/70 border border-[#2C2C38] text-[#C6FF34] shrink-0">
                {currentModelMeta.shortTag}
              </span>
            </div>

            {/* Google AI Overview-style Shimmering Transcript Skeleton */}
            <div className="space-y-3">
              {SKELETON_ROWS.map((row, rowIdx) => (
                <div key={rowIdx} className="flex items-center gap-2">
                  {row.segments.map((seg, segIdx) => {
                    const delay = row.delayMs + segIdx * 65
                    const style = {
                      width: seg.w,
                      '--sc-shimmer-delay': `${delay}ms`,
                    } as CSSProperties
                    return (
                      <div
                        key={segIdx}
                        style={style}
                        className={`sc-ai-shimmer h-[22px] rounded-md ${
                          seg.kind === 'silence' ? 'sc-ai-shimmer-silence' : ''
                        }`}
                      />
                    )
                  })}
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-[#181822] flex items-center justify-between font-mono-tech text-[9px] uppercase tracking-wider text-zinc-500">
              <span>Analyzing speech &amp; word timestamps locally</span>
              <span className="text-zinc-400">{transcription.percent}%</span>
            </div>
          </div>
        ) : tokens.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-zinc-500 py-10">
            <Scissors className="w-7 h-7 mb-2.5 text-[#7F3AED]" />
            <p className="font-display text-xs uppercase text-white">
              Ready to Transcribe
            </p>
            <p className="text-xs text-zinc-400 mt-1 max-w-[240px]">
              Choose your Transcriber above and click{' '}
              <strong className="text-white">Transcribe AI</strong> to turn speech into
              clickable words &amp; highlighted filler zones.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-1 gap-y-2.5 leading-relaxed text-[15px]">
            {tokens.map((token) => {
              const isActive =
                !token.deleted &&
                currentSourceTime >= token.start - 0.03 &&
                currentSourceTime <= token.end + 0.03
              const isSelected = selectedId === token.id

              if (token.kind === 'silence') {
                return (
                  <span key={token.id} className="group relative inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => onToggleDeleteToken(token.id)}
                      title={
                        token.deleted
                          ? 'Silence cut (click to restore)'
                          : 'Click to cut this pause'
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md font-mono-tech text-[10px] font-semibold transition-all select-none border cursor-pointer ${
                        token.deleted
                          ? 'bg-[#7F3AED]/20 text-zinc-400 border-[#7F3AED] line-through'
                          : 'bg-amber-500/10 text-amber-200 border-amber-500/40 hover:border-[#C6FF34] hover:text-white'
                      }`}
                    >
                      <VolumeX className="w-3 h-3 text-amber-400" />
                      {token.text}
                    </button>
                  </span>
                )
              }

              if (editingId === token.id) {
                return (
                  <input
                    key={token.id}
                    autoFocus
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    onBlur={commitEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitEdit()
                      if (e.key === 'Escape') setEditingId(null)
                    }}
                    className="px-2 py-0.5 bg-black border-2 border-[#C6FF34] text-white text-[14px] w-32 focus:outline-none"
                  />
                )
              }

              const showFillerHighlight = token.isFiller && !token.ignored

              return (
                <span
                  key={token.id}
                  onClick={() => onSelectToken(token)}
                  onDoubleClick={() => {
                    setEditingId(token.id)
                    setEditDraft(token.text)
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    onToggleDeleteToken(token.id)
                  }}
                  title={`${formatTime(token.start)} • Click to jump • Double-click to fix spelling`}
                  className={`group relative inline-flex items-center px-1.5 py-0.5 rounded-md cursor-pointer transition-colors select-none ${
                    token.deleted
                      ? 'text-zinc-600 line-through decoration-[#7F3AED] decoration-2 bg-[#7F3AED]/10'
                      : isActive
                        ? 'bg-[#C6FF34] text-black font-bold'
                        : isSelected
                          ? 'bg-[#1A1A22] text-white ring-1 ring-[#C6FF34]'
                          : showFillerHighlight
                            ? 'text-[#C6FF34] border-b-2 border-[#7F3AED] bg-[#7F3AED]/20 hover:bg-[#7F3AED]/35'
                            : 'text-white hover:bg-[#18181F]'
                  }`}
                >
                  {token.text}

                  {/* Quick Hover / Selected Actions for highlighted filler words or selected word */}
                  {(isSelected || (showFillerHighlight && !token.deleted)) && (
                    <span
                      onClick={(e) => e.stopPropagation()}
                      className={`${
                        isSelected
                          ? 'inline-flex'
                          : 'hidden group-hover:inline-flex'
                      } items-center gap-0.5 ml-1.5 bg-black border border-[#2E2E38] p-0.5`}
                    >
                      <button
                        type="button"
                        onClick={() => onPreviewToken(token)}
                        title="Preview this word"
                        className="p-0.5 hover:bg-[#24242E] text-zinc-200 cursor-pointer"
                      >
                        <Play className="w-2.5 h-2.5 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleDeleteToken(token.id)}
                        title={token.deleted ? 'Restore word' : 'Delete / cut word'}
                        className="p-0.5 hover:bg-rose-600 text-white cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                      {showFillerHighlight && !token.deleted && (
                        <button
                          type="button"
                          onClick={() => onIgnoreTokenHighlight(token.id)}
                          title="Keep word & dismiss highlight"
                          className="p-0.5 hover:bg-[#24242E] text-zinc-400 hover:text-white cursor-pointer"
                        >
                          <EyeOff className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  )}
                </span>
              )
            })}
          </div>
        )}
      </div>

      {/* Footer Spec Bar */}
      <div className="px-3.5 py-2 border-t border-[#222229] bg-black font-mono-tech text-[10px] uppercase tracking-wider text-zinc-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="text-white">CLICK</strong> SEEK &bull;{' '}
          <strong className="text-white">DEL</strong> CUT &bull;{' '}
          <strong className="text-white">DBL-CLICK</strong> EDIT
        </span>
        <span className="text-[#C6FF34]">
          {stats.totalWords - stats.deletedWords}/{stats.totalWords} WORDS
        </span>
      </div>
    </div>
  )
}
