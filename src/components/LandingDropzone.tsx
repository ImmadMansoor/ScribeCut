import { ArrowUpRight, Play, Scissors, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { LightningBolt } from './EditorialDecor'

interface LandingDropzoneProps {
  onSelectFile: (file: File) => void
  onLoadDemo: () => void
  loadingDemo: boolean
}

export function LandingDropzone({
  onSelectFile,
  onLoadDemo,
  loadingDemo,
}: LandingDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    onSelectFile(files[0])
  }

  return (
    <div className="min-h-screen flex flex-col bg-black text-white relative overflow-hidden">
      {/* Real ElevenLabs-inspired directional motion-blur & film-grain artwork */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <img
          src="./hero-bg.jpg"
          alt=""
          className="w-full h-full object-cover object-center opacity-90 scale-[1.02]"
        />
        {/* Subtle readability scrim on the left where headline sits, keeping right artwork vivid */}
        <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/45 to-black/25" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />
      </div>

      {/* Clean Sharp Top Bar (No Ruler, No Colliding Shapes) */}
      <header className="relative z-10 w-full border-b border-white/15 bg-black/50 backdrop-blur-md px-6 sm:px-10 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-[#C6FF34] text-black flex items-center justify-center">
            <Scissors className="w-4 h-4 stroke-[2.5]" />
          </div>
          <span className="font-display font-bold text-xl tracking-tight text-white uppercase">
            ScribeCut
          </span>
          <span className="hidden sm:inline-block font-mono-tech text-[11px] uppercase tracking-widest px-2.5 py-0.5 border border-[#7F3AED] text-[#C6FF34] bg-black/70">
            v1.0 / MIT
          </span>
        </div>

        <div className="flex items-center gap-5 font-mono-tech text-[11px] uppercase tracking-wider text-zinc-200">
          <span className="hidden md:inline-block text-zinc-300">
            WEBGPU + WASM ENGINE
          </span>
          <span className="px-2.5 py-1 bg-white text-black font-bold">
            100% OFFLINE
          </span>
        </div>
      </header>

      {/* Main Split Editorial Layout */}
      <main className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 max-w-[1440px] w-full mx-auto px-6 sm:px-10 py-10 lg:py-14 gap-10 items-center">
        {/* Left Column: Clean Bold Typography + Specs */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-10">
          <div className="space-y-6">
            <h1 className="font-display font-bold text-4xl sm:text-6xl xl:text-[66px] leading-[0.98] tracking-[-0.02em] text-white uppercase">
              Edit video like a{' '}
              <span className="text-[#C6FF34]">text doc.</span>
            </h1>

            <p className="text-zinc-200 text-lg sm:text-xl max-w-xl leading-relaxed font-normal">
              Drop any talking video to cut awkward silences and filler words in one
              click, burn bold word-by-word captions, and export clean MP4s locally on
              your device with zero watermarks.
            </p>

            {/* Clean Sharp Primary CTA Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="px-6 py-3.5 bg-[#C6FF34] hover:bg-white text-black font-display font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 stroke-[2.5]" />
                Open Video File
              </button>

              <button
                type="button"
                disabled={loadingDemo}
                onClick={onLoadDemo}
                className="px-6 py-3.5 bg-[#7F3AED] hover:bg-[#9354ff] text-white font-display font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                {loadingDemo ? 'Loading Demo...' : 'Try Sample Video'}
              </button>
            </div>
          </div>

          {/* Crisp 4-Column Spec Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-white/20 pt-6 gap-6">
            {[
              { code: '01', label: 'TEXT CUTS', val: 'Delete words to cut video' },
              { code: '02', label: 'AUTO CLEAN', val: 'Silences & "um / uh"' },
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

        {/* Right Column: Clean Asymmetric Drop Card + Intersecting White Lightning Bolt */}
        <div className="lg:col-span-5 relative flex flex-col items-center justify-center">
          {/* Crisp angular white lightning vector intersecting the outer top-right corner */}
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
            className={`relative z-10 w-full max-w-[460px] min-h-[410px] asymm-drop-frame border flex flex-col items-center justify-center p-10 text-center cursor-pointer transition-all overflow-hidden backdrop-blur-xl ${
              dragging
                ? 'border-[#C6FF34] bg-[#C6FF34]/15'
                : 'border-white/25 bg-black/68 hover:border-[#C6FF34]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/*,audio/*"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />

            {/* Subtle halftone dot texture in bottom-right corner only */}
            <div className="pointer-events-none absolute bottom-0 right-0 w-44 h-44 halftone-corner-lime opacity-70" />

            {/* Clean Square Upload Icon (Zero Overlapping Elements) */}
            <div className="relative z-10 w-14 h-14 border border-[#7F3AED] bg-[#7F3AED]/20 flex items-center justify-center mb-6">
              <Upload className="w-6 h-6 text-[#C6FF34]" />
            </div>

            <div className="relative z-10 font-display font-bold text-2xl uppercase tracking-tight text-white mb-2">
              Drop Media Here
            </div>
            <p className="relative z-10 text-sm text-zinc-300 max-w-xs mb-7">
              MP4, MOV, WebM, MKV or WAV. Runs locally on your GPU and CPU with zero
              uploads and zero accounts.
            </p>

            <div className="relative z-10 font-mono-tech text-[11px] uppercase tracking-widest text-black bg-[#C6FF34] font-bold inline-flex items-center gap-1.5 px-4 py-2">
              Browse Files <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </div>
          </div>

          <div className="relative z-10 w-full max-w-[460px] mt-4 flex items-center justify-between font-mono-tech text-[11px] text-zinc-300">
            <span>WHISPER + WAVESURFER + WEBCODECS</span>
            <span className="text-[#C6FF34] font-bold">$0 / FOREVER</span>
          </div>
        </div>
      </main>
    </div>
  )
}
