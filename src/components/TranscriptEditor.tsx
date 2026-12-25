import {
  Check,
  Cpu,
  FileUp,
  Loader2,
  Redo2,
  RotateCcw,
  Scissors,
  Sparkles,
  Square,
  Trash2,
  Undo2,
  VolumeX,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { formatTime } from '../engine/timeline'
import type {
  ComputeDevice,
  EditStats,
  TranscriptionProgress,
  TranscriptToken,
  WhisperModelId,
} from '../types/editor'

interface TranscriptEditorProps {
  tokens: TranscriptToken[]
  stats: EditStats
  currentSourceTime: number
  selectedId: string | null
  transcription: TranscriptionProgress
  modelId: WhisperModelId
  computeDevice: ComputeDevice
  onModelChange: (modelId: WhisperModelId) => void
  onComputeDeviceChange: (device: ComputeDevice) => void
  onStartTranscribe: () => void
  onCancelTranscribe: () => void
  onImportSrt: (file: File) => void
  onSelectToken: (token: TranscriptToken) => void
  onToggleDeleteToken: (id: string) => void
  onEditWordText: (id: string, newText: string) => void
  onRemoveAllSilences: () => void
  onRemoveAllFillers: () => void
  onRestoreAll: () => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
}

export function TranscriptEditor({
  tokens,
  stats,
  currentSourceTime,
  selectedId,
  transcription,
  modelId,
  computeDevice,
  onModelChange,
  onComputeDeviceChange,
  onStartTranscribe,
  onCancelTranscribe,
  onImportSrt,
  onSelectToken,
  onToggleDeleteToken,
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

  const allSilencesCut =
    stats.silenceCount > 0 && stats.deletedSilences === stats.silenceCount
  const allFillersCut =
    stats.fillerCount > 0 && stats.deletedFillers === stats.fillerCount

  const isBusy =
    transcription.status === 'loading-model' || transcription.status === 'transcribing'

  const commitEdit = () => {
    if (editingId && editDraft.trim()) {
      onEditWordText(editingId, editDraft.trim())
    }
    setEditingId(null)
  }

  return (
    <div className="flex flex-col h-full bg-[#060609] asymm-panel border border-white/15 overflow-hidden relative">
      {/* Subtle halftone dot texture in top corner */}
      <div className="pointer-events-none absolute top-0 right-0 w-40 h-28 halftone-violet-burst opacity-35" />

      {/* Module Header */}
      <div className="relative z-10 px-4 py-3 border-b border-white/12 bg-black/80 backdrop-blur-md space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="font-mono-tech text-[11px] font-bold px-1.5 py-0.5 bg-[#7F3AED] text-white">
              01
            </span>
            <h2 className="font-display font-bold text-sm uppercase tracking-wider text-white">
              Transcript
            </h2>
            {stats.savedSeconds > 0.1 && (
              <span className="font-mono-tech text-[11px] font-bold px-2.5 py-0.5 asymm-pill bg-[#C6FF34] text-black">
                -{stats.savedSeconds.toFixed(1)}s ({Math.round(stats.savedPercent)}%)
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Undo (Ctrl+Z)"
              className="p-1.5 border border-white/15 bg-black hover:border-[#C6FF34] text-zinc-300 disabled:opacity-30 transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Redo (Ctrl+Y)"
              className="p-1.5 border border-white/15 bg-black hover:border-[#C6FF34] text-zinc-300 disabled:opacity-30 transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRestoreAll}
              disabled={stats.deletedWords === 0 && stats.deletedSilences === 0}
              title="Restore all cuts"
              className="px-2.5 py-1.5 border border-white/15 bg-black hover:border-white text-zinc-200 disabled:opacity-30 font-mono-tech text-[11px] uppercase inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>

        {/* 1-Click Magic Cuts Row */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRemoveAllSilences}
            disabled={stats.silenceCount === 0}
            className={`px-3.5 py-1.5 asymm-pill text-xs font-bold uppercase tracking-wide inline-flex items-center gap-1.5 transition-all border disabled:opacity-35 cursor-pointer ${
              allSilencesCut
                ? 'bg-[#7F3AED] text-white border-[#7F3AED] shadow-[0_0_16px_rgba(127,58,237,0.45)]'
                : 'bg-black hover:border-[#7F3AED] text-white border-white/20'
            }`}
          >
            <VolumeX className="w-3.5 h-3.5 text-[#C6FF34]" />
            {allSilencesCut ? 'Silences Cut' : 'Cut Silences'}
            <span className="font-mono-tech text-[10px] px-1.5 bg-black/60 text-[#C6FF34]">
              {stats.silenceCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onRemoveAllFillers}
            disabled={stats.fillerCount === 0}
            className={`px-3.5 py-1.5 asymm-pill text-xs font-bold uppercase tracking-wide inline-flex items-center gap-1.5 transition-all border disabled:opacity-35 cursor-pointer ${
              allFillersCut
                ? 'bg-[#7F3AED] text-white border-[#7F3AED] shadow-[0_0_16px_rgba(127,58,237,0.45)]'
                : 'bg-black hover:border-[#C6FF34] text-white border-white/20'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#C6FF34]" />
            {allFillersCut ? 'Fillers Cut' : 'Cut "Um / Uh"'}
            <span className="font-mono-tech text-[10px] px-1.5 bg-black/60 text-[#C6FF34]">
              {stats.fillerCount}
            </span>
          </button>

          <div className="flex-1" />

          <input
            ref={srtInputRef}
            type="file"
            accept=".srt,.vtt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) onImportSrt(file)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            onClick={() => srtInputRef.current?.click()}
            className="px-2.5 py-1.5 bg-black hover:border-white text-zinc-200 font-mono-tech text-[11px] uppercase inline-flex items-center gap-1.5 border border-white/20 transition-colors cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5" />
            SRT
          </button>
        </div>

        {/* Offline Whisper Engine Bar with Model + GPU/CPU Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-white/10">
          <select
            value={modelId}
            disabled={isBusy}
            onChange={(e) => onModelChange(e.target.value as WhisperModelId)}
            className="bg-black border border-white/20 px-2 py-1.5 font-mono-tech text-[10px] text-white focus:outline-none focus:border-[#C6FF34]"
          >
            <option value="onnx-community/whisper-tiny.en_timestamped">
              WHISPER-TINY.EN (~40MB)
            </option>
            <option value="onnx-community/whisper-base_timestamped">
              WHISPER-BASE 99 LANGS (~75MB)
            </option>
          </select>

          <select
            value={computeDevice}
            disabled={isBusy}
            onChange={(e) => onComputeDeviceChange(e.target.value as ComputeDevice)}
            title="Choose GPU (WebGPU) or CPU (WASM)"
            className="bg-black border border-white/20 px-2 py-1.5 font-mono-tech text-[10px] text-[#C6FF34] focus:outline-none focus:border-[#C6FF34]"
          >
            <option value="auto">AUTO (GPU→CPU)</option>
            <option value="webgpu">GPU (WEBGPU)</option>
            <option value="wasm">CPU (WASM)</option>
          </select>

          {isBusy ? (
            <button
              type="button"
              onClick={onCancelTranscribe}
              className="px-3 py-1.5 asymm-pill bg-[#7F3AED] hover:bg-rose-600 text-white font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Square className="w-3 h-3 fill-white" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartTranscribe}
              className="px-3.5 py-1.5 asymm-pill bg-[#C6FF34] hover:bg-white text-black font-bold text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Cpu className="w-3.5 h-3.5" />
              {transcription.status === 'done' ? 'Re-Transcribe' : 'Transcribe AI'}
            </button>
          )}

          {transcription.device && transcription.status === 'done' && (
            <span className="font-mono-tech text-[10px] uppercase text-[#C6FF34] inline-flex items-center gap-1 border border-[#C6FF34]/40 px-2 py-0.5 bg-[#C6FF34]/10">
              <Check className="w-3 h-3" />
              {transcription.device}
            </span>
          )}
        </div>

        {/* Live Progress */}
        {isBusy && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between font-mono-tech text-[11px] text-[#C6FF34] gap-2">
              <span className="inline-flex items-center gap-1.5 truncate">
                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                <span className="truncate">{transcription.message}</span>
              </span>
              <span className="shrink-0">{transcription.percent}%</span>
            </div>
            <div className="h-1.5 w-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#7F3AED] to-[#C6FF34] transition-all duration-300"
                style={{ width: `${Math.max(6, transcription.percent)}%` }}
              />
            </div>
          </div>
        )}

        {transcription.status === 'error' && (
          <div className="font-mono-tech text-xs text-white bg-[#7F3AED]/25 border border-[#7F3AED] px-3 py-2">
            ERROR: {transcription.message} — Try switching device to <strong>CPU (WASM)</strong> and clicking Transcribe AI.
          </div>
        )}
      </div>

      {/* Document Word Flow */}
      <div className="flex-1 overflow-y-auto p-5 bg-[#060609]">
        {tokens.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-zinc-400 py-12">
            <Scissors className="w-8 h-8 mb-3 text-[#C6FF34]" />
            <p className="font-display text-sm uppercase text-white">
              Ready to Transcribe
            </p>
            <p className="text-xs text-zinc-400 mt-1 max-w-xs">
              Click &ldquo;Transcribe AI&rdquo; to convert speech into editable words.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-baseline gap-x-1 gap-y-2.5 leading-relaxed text-[16px]">
            {tokens.map((token) => {
              const isActive =
                !token.deleted &&
                currentSourceTime >= token.start - 0.03 &&
                currentSourceTime <= token.end + 0.03
              const isSelected = selectedId === token.id

              if (token.kind === 'silence') {
                return (
                  <button
                    key={token.id}
                    type="button"
                    onClick={() => onToggleDeleteToken(token.id)}
                    title={
                      token.deleted
                        ? 'Silence cut — click to restore'
                        : 'Click to cut this pause'
                    }
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 mx-0.5 asymm-pill font-mono-tech text-[11px] font-semibold transition-all select-none border cursor-pointer ${
                      token.deleted
                        ? 'bg-[#7F3AED]/25 text-zinc-400 border-[#7F3AED] line-through'
                        : 'bg-black text-zinc-300 border-white/20 hover:border-[#7F3AED] hover:text-white'
                    }`}
                  >
                    <VolumeX className="w-3 h-3 text-[#7F3AED]" />
                    {token.text}
                  </button>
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
                    className="px-2 py-0.5 bg-black border-2 border-[#C6FF34] text-white text-[15px] w-32 focus:outline-none"
                  />
                )
              }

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
                  title={`${formatTime(token.start)} • Click to jump • Right-click or Delete/X to cut • Double-click to fix spelling`}
                  className={`group relative inline-flex items-center px-1.5 py-0.5 cursor-pointer transition-colors select-none ${
                    token.deleted
                      ? 'text-zinc-600 line-through decoration-[#7F3AED] decoration-2 bg-[#7F3AED]/10'
                      : isActive
                        ? 'bg-[#C6FF34] text-black font-bold rounded-[8px_2px_8px_2px]'
                        : isSelected
                          ? 'bg-white/10 text-white ring-1 ring-[#C6FF34]'
                          : token.isFiller
                            ? 'text-[#C6FF34] border-b-2 border-[#7F3AED] bg-[#7F3AED]/15 hover:bg-[#7F3AED]/30'
                            : 'text-white hover:bg-white/10'
                  }`}
                >
                  {token.text}
                  {isSelected && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onToggleDeleteToken(token.id)
                      }}
                      title={token.deleted ? 'Restore word' : 'Cut word'}
                      className="ml-1.5 p-0.5 bg-black hover:bg-[#7F3AED] text-white border border-white/25"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </span>
              )
            })}
          </div>
        )}
      </div>

      {/* Footer Spec Bar */}
      <div className="px-4 py-2 border-t border-white/12 bg-black font-mono-tech text-[10px] uppercase tracking-wider text-zinc-400 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="text-white">CLICK</strong> SEEK &bull;{' '}
          <strong className="text-white">DEL / X</strong> CUT &bull;{' '}
          <strong className="text-white">DBL-CLICK</strong> EDIT
        </span>
        <span className="text-[#C6FF34] font-bold">
          {stats.totalWords - stats.deletedWords}/{stats.totalWords} WORDS KEPT
        </span>
      </div>
    </div>
  )
}
