import { Loader2, Music, Plus, Trash2, Volume2, VolumeX } from 'lucide-react'
import { useRef, useState } from 'react'
import { formatShortTime } from '../engine/timeline'
import type { AudioClip, MediaAsset } from '../types/editor'

interface AudioBinPanelProps {
  audioAssets: MediaAsset[]
  audioClips: AudioClip[]
  addedAudioAssetIds: Set<string>
  selectedAudioClipId: string | null
  onImportAudioFiles: (files: File[]) => void
  onAddAudioToTimeline: (assetId: string) => void
  onRemoveAudioAsset: (assetId: string) => void
  onSelectAudioClip: (clipId: string) => void
  onUpdateAudioClip: (clipId: string, patch: Partial<AudioClip>) => void
  onDeleteAudioClip: (clipId: string) => void
}

export function AudioBinPanel({
  audioAssets,
  audioClips,
  addedAudioAssetIds,
  selectedAudioClipId,
  onImportAudioFiles,
  onAddAudioToTimeline,
  onRemoveAudioAsset,
  onSelectAudioClip,
  onUpdateAudioClip,
  onDeleteAudioClip,
}: AudioBinPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return
    onImportAudioFiles(Array.from(list))
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#060608] overflow-hidden">
      {/* Import Dropzone */}
      <div className="p-3 border-b border-[#222229] bg-black">
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            handleFiles(e.dataTransfer.files)
          }}
          onClick={() => inputRef.current?.click()}
          className={`rounded-xl border border-dashed px-3 py-3.5 text-center cursor-pointer transition-colors ${
            dragging
              ? 'border-[#C6FF34] bg-[#C6FF34]/12'
              : 'border-[#2E2E3A] bg-[#0A0A0E] hover:border-[#C6FF34]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <div className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#7F3AED] text-white mb-1.5">
            <Music className="w-4 h-4" />
          </div>
          <div className="font-display font-bold text-xs uppercase tracking-wider text-white">
            Import Music &amp; Audio
          </div>
          <p className="font-mono-tech text-[10px] text-zinc-400 mt-1">
            MP3, WAV, M4A, OGG — plays in sync &amp; mixes into MP4
          </p>
        </div>
      </div>

      {/* Scrollable Audio Library + Timeline Track Mixer */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Imported Audio Library */}
        <div className="space-y-2">
          <div className="font-mono-tech text-[10px] uppercase tracking-widest text-zinc-400">
            Audio Library ({audioAssets.length})
          </div>

          {audioAssets.length === 0 ? (
            <div className="rounded-lg border border-[#1E1E26] bg-black p-4 text-center">
              <p className="text-xs text-zinc-400">
                No audio files imported yet. Drop background music, SFX, or voiceover
                MP3/WAV files above.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {audioAssets.map((asset) => {
                const isAdded = addedAudioAssetIds.has(asset.id)
                return (
                <div
                  key={asset.id}
                  className={`rounded-xl border bg-black p-2 flex items-center gap-2.5 transition-colors ${
                    isAdded
                      ? 'border-[#7F3AED]/70'
                      : 'border-[#222229] hover:border-[#7F3AED]'
                  }`}
                >
                  <div className="w-8 h-8 rounded-md bg-[#7F3AED]/20 border border-[#7F3AED]/50 text-[#C6FF34] flex items-center justify-center shrink-0">
                    {asset.analyzing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Music className="w-4 h-4" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div
                        className="text-xs font-medium text-white truncate"
                        title={asset.name}
                      >
                        {asset.name}
                      </div>
                      {isAdded && (
                        <span className="shrink-0 px-1.5 py-0.2 rounded bg-[#C6FF34]/15 border border-[#C6FF34]/35 font-mono-tech text-[8px] font-bold text-[#C6FF34]">
                          Added
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="font-mono-tech text-[10px] text-zinc-500">
                        {asset.analyzing ? 'Decoding...' : formatShortTime(asset.duration)}
                      </span>
                      {asset.analysis && (
                        <div className="flex-1 h-2.5 flex items-end gap-[1px] overflow-hidden opacity-70">
                          {asset.analysis.peaks
                            .filter((_, i) => i % 10 === 0)
                            .map((p, idx) => (
                              <span
                                key={idx}
                                className="flex-1 bg-[#7F3AED]"
                                style={{ height: `${Math.max(15, Math.round(p * 100))}%` }}
                              />
                            ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={asset.analyzing || !asset.analysis}
                    onClick={() => onAddAudioToTimeline(asset.id)}
                    title="Add to Audio Track on timeline"
                    className="px-2 py-1 rounded-md bg-[#C6FF34] hover:bg-white disabled:opacity-40 text-black font-mono-tech text-[10px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Plus className="w-3 h-3 stroke-[2.6]" />
                    Track
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveAudioAsset(asset.id)}
                    title="Remove from library"
                    className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Active Audio Clips on Timeline */}
        {audioClips.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-[#1E1E26]">
            <div className="font-mono-tech text-[10px] uppercase tracking-widest text-[#C6FF34]">
              Audio Track Clips ({audioClips.length})
            </div>

            <div className="space-y-2">
              {audioClips.map((clip) => {
                const isSelected = clip.id === selectedAudioClipId
                const dur = Math.max(0, clip.sourceEnd - clip.sourceStart)
                return (
                  <div
                    key={clip.id}
                    onClick={() => onSelectAudioClip(clip.id)}
                    className={`rounded-lg border p-2.5 bg-black space-y-2.5 transition-colors cursor-pointer ${
                      isSelected ? 'border-[#C6FF34]' : 'border-[#222229] hover:border-[#3A3A48]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {clip.name}
                        </div>
                        <div className="font-mono-tech text-[10px] text-zinc-400">
                          {formatShortTime(clip.timelineStart)} →{' '}
                          {formatShortTime(clip.timelineStart + dur)} ({dur.toFixed(1)}s)
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onUpdateAudioClip(clip.id, { muted: !clip.muted })
                          }}
                          title={clip.muted ? 'Unmute track' : 'Mute track'}
                          className="p-1 rounded-md border border-[#2A2A34] hover:border-white text-zinc-300 cursor-pointer"
                        >
                          {clip.muted ? (
                            <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-[#C6FF34]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            onDeleteAudioClip(clip.id)
                          }}
                          title="Remove from timeline"
                          className="p-1 rounded-md border border-[#2A2A34] hover:border-rose-500 text-zinc-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-between font-mono-tech text-[10px]">
                        <span className="text-zinc-400 uppercase">Volume</span>
                        <span className="text-[#C6FF34]">
                          {Math.round(clip.volume * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={clip.volume}
                        onChange={(e) =>
                          onUpdateAudioClip(clip.id, { volume: Number(e.target.value) })
                        }
                        className="w-full"
                      />

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <div className="flex justify-between font-mono-tech text-[9px] text-zinc-400 mb-0.5">
                            <span>FADE IN</span>
                            <span className="text-white">{clip.fadeIn.toFixed(1)}s</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={4}
                            step={0.1}
                            value={clip.fadeIn}
                            onChange={(e) =>
                              onUpdateAudioClip(clip.id, {
                                fadeIn: Number(e.target.value),
                              })
                            }
                            className="w-full"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between font-mono-tech text-[9px] text-zinc-400 mb-0.5">
                            <span>FADE OUT</span>
                            <span className="text-white">{clip.fadeOut.toFixed(1)}s</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={4}
                            step={0.1}
                            value={clip.fadeOut}
                            onChange={(e) =>
                              onUpdateAudioClip(clip.id, {
                                fadeOut: Number(e.target.value),
                              })
                            }
                            className="w-full"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-[#222229] bg-black font-mono-tech text-[10px] uppercase tracking-wider text-zinc-500 flex items-center justify-between">
        <span>AUDIO MIXER READY</span>
        <span className="text-[#C6FF34]">DRAG CLIPS ON TRACK A1</span>
      </div>
    </div>
  )
}
