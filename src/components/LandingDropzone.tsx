import {
  ArrowUpRight,
  FolderOpen,
  History,
  Layers,
  Scissors,
  Settings,
  Upload,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { LightningBolt } from './EditorialDecor'

interface LandingDropzoneProps {
  onSelectFiles: (files: File[]) => void
  onNewTimeline: () => void
  onLoadProjectFile?: (file: File) => void
  autosaveDraftName?: string | null
  onResumeAutosave?: () => void
  onOpenSettings?: () => void
}

export function LandingDropzone({
  onSelectFiles,
  onNewTimeline,
  onLoadProjectFile,
  autosaveDraftName,
  onResumeAutosave,
  onOpenSettings,
}: LandingDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const projectInputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    onSelectFiles(Array.from(files))
  }

  return (
    <div className="sc-landing-root min-h-screen flex flex-col bg-black text-white relative overflow-hidden">
      {/* Real ElevenLabs-inspired directional motion-blur & film-grain artwork */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <img
          src="./hero-bg.jpg"
          alt=""
          className="sc-landing-bg-img w-full h-full object-cover object-center opacity-90 scale-[1.02]"
        />
        <div className="sc-landing-bg-veil absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-black/25" />
        <div className="sc-landing-bg-veil absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />
      </div>

      {/* Clean Top Bar */}
      <header className="sc-landing-header relative z-10 w-full border-b border-white/15 bg-black/50 backdrop-blur-md px-6 sm:px-10 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-md bg-[#C6FF34] text-black flex items-center justify-center">
            <Scissors className="w-4 h-4 stroke-[2.5]" />
          </div>
          <span className="font-display font-bold text-xl tracking-tight text-white uppercase">
            ScribeCut
          </span>
          <span className="hidden sm:inline-block rounded-md font-mono-tech text-[11px] uppercase tracking-widest px-2.5 py-0.5 border border-[#7F3AED] text-[#C6FF34] bg-black/70">
            STUDIO / MIT
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 font-mono-tech text-[11px] uppercase tracking-wider text-zinc-200">
          <span className="hidden md:inline-block text-zinc-300">
            MULTI-TRACK + SCRIBE AI
          </span>
          <span className="sc-offline-badge px-2.5 py-1 rounded-md bg-white text-black font-bold">
            100% OFFLINE
          </span>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Open ScribeCut Settings (Theme, Rounded/Boxy UI, Defaults)"
              className="px-2.5 py-1.5 rounded-md border border-white/20 bg-black/70 hover:border-[#C6FF34] text-zinc-200 hover:text-[#C6FF34] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Split Editorial Layout */}
      <main className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 max-w-[1440px] w-full mx-auto px-6 sm:px-10 py-10 lg:py-14 gap-10 items-center">
        {/* Left Column */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-10">
          <div className="space-y-6">
            <h1 className="font-display font-bold text-4xl sm:text-6xl xl:text-[66px] leading-[0.98] tracking-[-0.02em] text-white uppercase">
              Edit video like a{' '}
              <span className="text-[#C6FF34]">text doc.</span>
            </h1>

            <p className="text-zinc-200 text-lg sm:text-xl max-w-xl leading-relaxed font-normal">
              Build multi-clip timelines with music tracks, cut silences and filler
              words in one click, burn viral word-by-word captions, and export clean
              MP4s locally with zero watermarks.
            </p>

            {/* Primary CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="px-6 py-3.5 rounded-lg bg-[#C6FF34] hover:bg-white text-black font-display font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 stroke-[2.5]" />
                Import Media
              </button>

              <button
                type="button"
                onClick={onNewTimeline}
                className="px-6 py-3.5 rounded-lg bg-[#7F3AED] hover:bg-[#9354ff] text-white font-display font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <Layers className="w-4 h-4 stroke-[2.2]" />
                + New Timeline
              </button>

              {onLoadProjectFile && (
                <>
                  <button
                    type="button"
                    onClick={() => projectInputRef.current?.click()}
                    className="px-5 py-3.5 rounded-lg bg-black/80 hover:border-[#C6FF34] border border-white/25 text-white font-display font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4 text-[#C6FF34]" />
                    Open .scribecut
                  </button>
                  <input
                    ref={projectInputRef}
                    type="file"
                    accept=".scribecut,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) onLoadProjectFile(f)
                      e.target.value = ''
                    }}
                  />
                </>
              )}

              {autosaveDraftName && onResumeAutosave && (
                <button
                  type="button"
                  onClick={onResumeAutosave}
                  className="px-4 py-3.5 rounded-lg bg-black/80 hover:border-[#C6FF34] border border-[#C6FF34]/50 text-[#C6FF34] font-mono-tech text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <History className="w-4 h-4" />
                  Resume Draft: {autosaveDraftName}
                </button>
              )}
            </div>
          </div>

          {/* Crisp 4-Column Spec Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-white/20 pt-6 gap-6">
            {[
              { code: '01', label: 'MULTI-CLIP', val: 'Split, trim & layer audio' },
              { code: '02', label: 'AUTO CLEAN', val: 'Highlight & cut fillers' },
              { code: '03', label: 'CAPTIONS', val: '6 viral word styles' },
              { code: '04', label: 'EXPORTS', val: 'MP4, SRT & Resolve' },
            ].map((spec) => (
              <div key={spec.code} className="space-y-1">
                <div className="font-mono-tech text-[11px] text-[#C6FF34] font-bold">
                  {spec.code} / {spec.label}
                </div>
                <div className="text-xs text-zinc-200 font-medium">{spec.val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Asymmetric Drop Card */}
        <div className="lg:col-span-5 relative flex flex-col items-center justify-center">
          <LightningBolt
            className="pointer-events-none absolute -top-7 right-5 w-14 h-22 z-20 rotate-[12deg]"
            glow
            fill="#FFFFFF"
          />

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
            className={`sc-landing-dropcard relative z-10 w-full max-w-[460px] min-h-[410px] asymm-drop-frame border flex flex-col items-center justify-center p-10 text-center cursor-pointer transition-all overflow-hidden backdrop-blur-xl ${
              dragging
                ? 'border-[#C6FF34] bg-[#C6FF34]/15'
                : 'border-white/25 bg-black/68 hover:border-[#C6FF34]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/*,audio/*"
              multiple
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />

            <div className="pointer-events-none absolute bottom-0 right-0 w-44 h-44 halftone-corner-lime opacity-70" />

            <div className="relative z-10 w-14 h-14 rounded-xl border border-[#7F3AED] bg-[#7F3AED]/20 flex items-center justify-center mb-6">
              <Upload className="w-6 h-6 text-[#C6FF34]" />
            </div>

            <div className="relative z-10 font-display font-bold text-2xl uppercase tracking-tight text-white mb-2">
              Drop Media Here
            </div>
            <p className="relative z-10 text-sm text-zinc-300 max-w-xs mb-7">
              Drop one or multiple videos &amp; MP3/WAV audio tracks. Runs 100% locally
              with zero uploads and zero accounts.
            </p>

            <div className="relative z-10 rounded-md font-mono-tech text-[11px] uppercase tracking-widest text-black bg-[#C6FF34] font-bold inline-flex items-center gap-1.5 px-4 py-2">
              Browse Files <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </div>
          </div>

          <div className="relative z-10 w-full max-w-[460px] mt-4 flex items-center justify-between font-mono-tech text-[11px] text-zinc-300">
            <span>WHISPER + MEDIABUNNY + WEBCODECS</span>
            <span className="text-[#C6FF34] font-bold">$0 / FOREVER</span>
          </div>
        </div>
      </main>
    </div>
  )
}
