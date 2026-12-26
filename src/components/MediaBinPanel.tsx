import { Film, Loader2, Plus, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { formatShortTime } from '../engine/timeline'
import type { MediaAsset } from '../types/editor'

interface MediaBinPanelProps {
  videoAssets: MediaAsset[]
  addedAssetIds: Set<string>
  onImportFiles: (files: File[]) => void
  onAddToTimeline: (assetId: string) => void
  onRemoveAsset: (assetId: string) => void
}

export function MediaBinPanel({
  videoAssets,
  addedAssetIds,
  onImportFiles,
  onAddToTimeline,
  onRemoveAsset,
}: MediaBinPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return
    onImportFiles(Array.from(list))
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
          className={`rounded-xl border border-dashed px-3 py-4 text-center cursor-pointer transition-colors ${
            dragging
              ? 'border-[#C6FF34] bg-[#C6FF34]/12'
              : 'border-[#2E2E3A] bg-[#0A0A0E] hover:border-[#C6FF34]'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="video/*,audio/*"
            multiple
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files)
              e.target.value = ''
            }}
          />
          <div className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#C6FF34] text-black mb-2">
            <Plus className="w-4 h-4 stroke-[2.8]" />
          </div>
          <div className="font-display font-bold text-xs uppercase tracking-wider text-white">
            Import Videos &amp; Media
          </div>
          <p className="font-mono-tech text-[10px] text-zinc-400 mt-1">
            Drop multiple MP4, MOV, WebM or audio files
          </p>
        </div>
      </div>

      {/* Media Grid */}
      <div className="flex-1 overflow-y-auto p-3">
        {videoAssets.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
            <Upload className="w-7 h-7 text-[#7F3AED] mb-2.5" />
            <p className="font-display text-xs uppercase tracking-wider text-white">
              Media Bin Is Empty
            </p>
            <p className="text-xs text-zinc-400 mt-1 max-w-[230px]">
              Add one or more videos above. Imported videos automatically appear here so
              you can drop them onto the timeline anytime.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {videoAssets.map((asset) => {
              const isAdded = addedAssetIds.has(asset.id)
              return (
                <div
                  key={asset.id}
                  className={`group rounded-xl border bg-black overflow-hidden flex flex-col transition-colors ${
                    isAdded
                      ? 'border-[#C6FF34]/55'
                      : 'border-[#222229] hover:border-[#C6FF34]'
                  }`}
                >
                  <div className="sc-preserve-dark relative aspect-video bg-[#0C0C10] flex items-center justify-center overflow-hidden">
                    {asset.thumbnailUrl ? (
                      <img
                        src={asset.thumbnailUrl}
                        alt={asset.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Film className="w-6 h-6 text-zinc-600" />
                    )}

                    {asset.analyzing && (
                      <div className="absolute inset-0 bg-black/75 flex items-center justify-center gap-1.5 font-mono-tech text-[10px] text-[#C6FF34]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        DECODING
                      </div>
                    )}

                    {isAdded && !asset.analyzing && (
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-sm font-mono-tech text-[9px] font-bold text-[#C6FF34] border border-[#C6FF34]/35">
                        Added
                      </span>
                    )}

                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/80 backdrop-blur-sm font-mono-tech text-[10px] text-white/95 border border-white/10">
                      {formatShortTime(asset.duration)}
                    </span>

                    <button
                      type="button"
                      onClick={() => onAddToTimeline(asset.id)}
                      disabled={asset.analyzing || asset.duration <= 0}
                      title="Add to track"
                      aria-label={`Add ${asset.name} to track`}
                      className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full bg-[#C6FF34] hover:bg-white disabled:opacity-40 text-black flex items-center justify-center shadow-lg transition-transform hover:scale-105 cursor-pointer"
                    >
                      <Plus className="w-4 h-4 stroke-[2.8]" />
                    </button>
                  </div>

                  <div className="px-2 py-1.5 flex items-center justify-between gap-1.5 border-t border-[#1A1A22]">
                    <div className="min-w-0">
                      <div
                        className="text-[11px] font-medium text-white truncate"
                        title={asset.name}
                      >
                        {asset.name}
                      </div>
                      <div className="font-mono-tech text-[9px] text-zinc-500">
                        {asset.width && asset.height
                          ? `${asset.width}×${asset.height}`
                          : 'VIDEO'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveAsset(asset.id)}
                      title="Remove from media bin"
                      className="p-1 text-zinc-500 hover:text-rose-400 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-[#222229] bg-black font-mono-tech text-[10px] uppercase tracking-wider text-zinc-500 flex items-center justify-between">
        <span>{videoAssets.length} VIDEO ASSET{videoAssets.length === 1 ? '' : 'S'}</span>
        <span className="text-[#C6FF34]">CLICK + TO ADD CLIP</span>
      </div>
    </div>
  )
}
