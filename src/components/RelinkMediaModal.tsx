import { CheckCircle2, Film, FolderOpen, Music, X } from 'lucide-react'
import { useRef } from 'react'
import type {
  ScribeCutProjectFile,
  SerializedMediaManifest,
} from '../engine/projectStorage'
import { formatTime } from '../engine/timeline'

interface RelinkMediaModalProps {
  project: ScribeCutProjectFile
  linkedFilesByManifestId: Record<string, File>
  onProvideFiles: (files: File[]) => void
  onConfirmLoad: () => void
  onCancel: () => void
}

export function RelinkMediaModal({
  project,
  linkedFilesByManifestId,
  onProvideFiles,
  onConfirmLoad,
  onCancel,
}: RelinkMediaModalProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  const manifests: SerializedMediaManifest[] = project.mediaManifests
  const linkedCount = manifests.filter(
    (m) => Boolean(linkedFilesByManifestId[m.id])
  ).length
  const allLinked = linkedCount === manifests.length

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl bg-[#08080C] border-2 border-[#C6FF34] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#222229] bg-black flex items-center justify-between gap-2">
          <div>
            <div className="font-mono-tech text-[10px] font-bold uppercase text-[#C6FF34]">
              Relink Project Media
            </div>
            <h3 className="font-display font-bold text-sm uppercase tracking-wider text-white">
              {project.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-md border border-[#262632] hover:border-white text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <p className="text-xs text-zinc-300 leading-relaxed">
            Browsers don&apos;t store local file paths for privacy. Select the
            source video/audio files below to restore all transcripts, cuts,
            captions, keyframes, color grades, transitions, and speed edits.
          </p>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const dropped = Array.from(e.dataTransfer.files)
              if (dropped.length > 0) onProvideFiles(dropped)
            }}
            onClick={() => inputRef.current?.click()}
            className="rounded-lg border border-dashed border-[#7F3AED] hover:border-[#C6FF34] bg-black/70 p-4 text-center cursor-pointer transition-colors"
          >
            <FolderOpen className="w-6 h-6 text-[#C6FF34] mx-auto mb-1.5" />
            <div className="font-mono-tech text-[11px] font-bold uppercase text-white">
              Drop or Click to Locate Media Files
            </div>
            <div className="font-mono-tech text-[9px] text-zinc-400 mt-0.5">
              Auto-matches by filename &amp; file size ({linkedCount} /{' '}
              {manifests.length} linked)
            </div>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="video/*,audio/*"
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? [])
                if (picked.length > 0) onProvideFiles(picked)
                e.target.value = ''
              }}
            />
          </div>

          <div className="max-h-48 overflow-y-auto space-y-1.5">
            {manifests.map((m) => {
              const linked = linkedFilesByManifestId[m.id]
              return (
                <div
                  key={m.id}
                  className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 ${
                    linked
                      ? 'border-[#C6FF34]/60 bg-[#C6FF34]/8'
                      : 'border-[#24242E] bg-black'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {m.kind === 'video' ? (
                      <Film className="w-3.5 h-3.5 text-[#C6FF34] shrink-0" />
                    ) : (
                      <Music className="w-3.5 h-3.5 text-[#7F3AED] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-mono-tech text-[10px] font-bold text-white truncate">
                        {m.name}
                      </div>
                      <div className="font-mono-tech text-[9px] text-zinc-500">
                        {formatTime(m.duration)} •{' '}
                        {(m.size / (1024 * 1024)).toFixed(1)} MB
                      </div>
                    </div>
                  </div>
                  {linked ? (
                    <span className="font-mono-tech text-[9px] font-bold uppercase text-[#C6FF34] inline-flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Linked
                    </span>
                  ) : (
                    <span className="font-mono-tech text-[9px] uppercase text-amber-400 shrink-0">
                      Missing
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[#222229] bg-black flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-md border border-[#2A2A34] hover:border-white font-mono-tech text-[10px] uppercase text-zinc-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!allLinked}
            onClick={onConfirmLoad}
            className="px-4 py-1.5 rounded-md bg-[#C6FF34] hover:bg-white disabled:opacity-40 text-black font-mono-tech text-[10px] font-bold uppercase cursor-pointer"
          >
            Open Project ({linkedCount}/{manifests.length})
          </button>
        </div>
      </div>
    </div>
  )
}
