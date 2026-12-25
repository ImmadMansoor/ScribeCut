import { ArrowUpRight, Play, Scissors, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { CircularStamp, LightningBolt, StarburstGlyph } from './EditorialDecor'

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
      {/* Full-bleed ElevenLabs directional motion-blur gradient canvas */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -inset-24 editorial-blur-canvas opacity-65" />
        <div className="absolute inset-0 halftone-dots opacity-[0.16]" />
        <div className="absolute inset-0 film-grain" />
        {/* Dark radial vignette for high-contrast readability */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(0,0,0,0.35)_0%,rgba(0,0,0,0.88)_85%)]" />
      </div>

      {/* Top Editorial Navbar + Ruler Tick Strip */}
      <header className="relative z-10 w-full border-b border-white/15 bg-black/55 backdrop-blur-md">
        <div className="px-6 sm:px-10 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 asymm-pill bg-[#C6FF34] text-black flex items-center justify-center shadow-[0_0_24px_rgba(198,255,52,0.4)]">
              <Scissors className="w-4 h-4 stroke-[2.5]" />
            </div>
            <span className="font-display font-bold text-xl tracking-tight text-white uppercase">
              ScribeCut
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 font-mono-tech text-[10px] uppercase tracking-widest px-2.5 py-1 asymm-pill border border-[#7F3AED] text-white bg-[#7F3AED]/30">
              <StarburstGlyph className="w-2.5 h-2.5" fill="#C6FF34" />
              v1.0 / OPEN SOURCE
            </span>
          </div>

          <div className="flex items-center gap-4 font-mono-tech text-[11px] uppercase tracking-wider">
            <span className="hidden md:inline-block text-zinc-300">
              WHISPER + WAVESURFER + WEBCODECS
            </span>
            <span className="px-3 py-1 asymm-pill bg-white text-black font-bold">
              100% OFFLINE
            </span>
          </div>
        </div>
        <div className="h-2.5 w-full ruler-ticks opacity-70" />
      </header>

      {/* Main Asymmetric Editorial Layout */}
      <main className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 max-w-[1460px] w-full mx-auto px-6 sm:px-10 py-8 lg:py-12 gap-8 items-center">
        {/* Left Asymmetric Column (7 cols) */}
        <div className="lg:col-span-7 flex flex-col justify-between space-y-8">
          <div className="space-y-6">
            {/* Horizon 303 Ticket Pill */}
            <div className="inline-flex items-center gap-3 asymm-ticket border border-white/20 bg-black/70 backdrop-blur-md pl-2 pr-5 py-1.5">
              <span className="w-6 h-6 rounded-full bg-[#7F3AED] flex items-center justify-center font-mono-tech text-[10px] font-bold text-[#C6FF34]">
                01
              </span>
              <span className="font-mono-tech text-[11px] uppercase tracking-[0.14em] text-white">
                FREE DESCRIPT &amp; SUBMAGIC ALTERNATIVE
              </span>
            </div>

            {/* Expressive Editorial Headline */}
            <div className="relative">
              <h1 className="font-display font-bold text-4xl sm:text-6xl xl:text-[68px] leading-[0.95] tracking-[-0.02em] text-white uppercase">
                Edit video{' '}
                <span className="inline-block px-3 py-0.5 bg-[#7F3AED] text-white asymm-pill align-middle text-[0.72em]">
                  like
                </span>{' '}
                <br className="hidden sm:block" />a{' '}
                <span className="text-[#C6FF34] drop-shadow-[0_0_28px_rgba(198,255,52,0.35)]">
                  text doc.
                </span>
              </h1>
            </div>

            <p className="text-zinc-200 text-base sm:text-xl max-w-xl leading-relaxed">
              Drop any talking video. Cut silences &amp; filler words in one click, burn
              bold animated word-by-word captions, and export crisp MP4s — completely
              local on your device with zero watermarks.
            </p>

            {/* Primary CTA Buttons with Horizon 303 Asymmetric Curves */}
            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="px-7 py-4 asymm-pill bg-[#C6FF34] hover:bg-white text-black font-display font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2.5 transition-all shadow-[0_0_32px_rgba(198,255,52,0.35)] cursor-pointer"
              >
                <Upload className="w-4 h-4 stroke-[2.5]" />
                Open Video File
              </button>

              <button
                type="button"
                disabled={loadingDemo}
                onClick={onLoadDemo}
                className="px-7 py-4 asymm-pill bg-[#7F3AED] hover:bg-[#9354ff] text-white font-display font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2.5 transition-all border border-white/20 disabled:opacity-60 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                {loadingDemo ? 'Loading Demo...' : 'Try Sample Video'}
              </button>
            </div>
          </div>

          {/* Editorial Asymmetric Spec Strip (DO SCIENCE color blocks + tick hairline) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-white/15">
            {[
              {
                code: '01',
                label: 'TEXT CUTS',
                val: 'Delete words → cut video',
                accent: 'border-[#C6FF34]/50',
                dot: 'bg-[#C6FF34]',
              },
              {
                code: '02',
                label: 'AUTO CLEAN',
                val: 'Silences + "um / uh"',
                accent: 'border-[#7F3AED]/70',
                dot: 'bg-[#7F3AED]',
              },
              {
                code: '03',
                label: 'CAPTIONS',
                val: '6 viral word presets',
                accent: 'border-white/30',
                dot: 'bg-white',
              },
              {
                code: '04',
                label: 'EXPORTS',
                val: 'MP4, SRT & Resolve',
                accent: 'border-[#C6FF34]/50',
                dot: 'bg-[#C6FF34]',
              },
            ].map((spec) => (
              <div
                key={spec.code}
                className={`p-3.5 bg-black/65 backdrop-blur-md border ${spec.accent} rounded-[18px_4px_18px_4px] space-y-1.5`}
              >
                <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold tracking-widest text-zinc-300">
                  <span>
                    {spec.code} // {spec.label}
                  </span>
                  <span className={`w-2 h-2 rounded-full ${spec.dot}`} />
                </div>
                <div className="text-xs text-white font-medium">{spec.val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column (5 cols): Asymmetric Dropzone + Halftone Burst + Intersecting White Lightning Bolts */}
        <div className="lg:col-span-5 relative flex flex-col items-center justify-center py-4">
          {/* Jagged Angular White Vector Lightning Bolts Intersecting the Frame Border (Image 6 inspo) */}
          <LightningBolt
            className="pointer-events-none absolute -top-6 right-8 w-16 h-24 z-20 rotate-[10deg]"
            glow
            fill="#FFFFFF"
          />
          <LightningBolt
            className="pointer-events-none absolute bottom-12 -left-2 w-14 h-20 z-20 -rotate-[18deg] opacity-90"
            fill="#C6FF34"
          />
          {/* Subtle blurred directional lightning echo behind frame */}
          <LightningBolt
            className="pointer-events-none absolute top-10 -right-5 w-24 h-36 z-0 rotate-[18deg] opacity-40 blur-[6px]"
            fill="#7F3AED"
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
            className={`relative z-10 w-full max-w-[480px] min-h-[430px] asymm-hero-drop border-2 flex flex-col items-center justify-center p-9 text-center cursor-pointer transition-all overflow-hidden backdrop-blur-xl ${
              dragging
                ? 'border-[#C6FF34] bg-[#C6FF34]/15 scale-[1.01]'
                : 'border-white/25 bg-black/75 hover:border-[#C6FF34]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/*,audio/*"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />

            {/* FHG / DO SCIENCE Radial Halftone Dot-Matrix Bursts Inside Card */}
            <div className="pointer-events-none absolute -top-12 -left-12 w-64 h-64 halftone-violet-burst opacity-90" />
            <div className="pointer-events-none absolute -bottom-16 -right-12 w-64 h-64 halftone-lime-burst opacity-85" />

            {/* Top-left Horizon 303 Stamp */}
            <CircularStamp className="absolute top-4 left-5 opacity-90" />

            {/* Geometric Plus Crosshair */}
            <span className="pointer-events-none absolute top-5 right-6 font-mono-tech text-xl text-white/70">
              +
            </span>

            <div className="relative z-10 w-16 h-16 asymm-pill bg-[#7F3AED] border border-white/30 flex items-center justify-center mb-6 shadow-[0_0_28px_rgba(127,58,237,0.55)]">
              <Upload className="w-7 h-7 text-[#C6FF34]" />
            </div>

            <div className="relative z-10 font-display font-bold text-2xl uppercase tracking-tight text-white mb-2">
              Drop Media Here
            </div>
            <p className="relative z-10 text-sm text-zinc-300 max-w-xs mb-7">
              MP4, MOV, WebM, MKV or WAV. Runs locally on your GPU/CPU — zero uploads,
              zero accounts.
            </p>

            <div className="relative z-10 font-mono-tech text-[11px] uppercase tracking-widest text-black bg-[#C6FF34] font-bold inline-flex items-center gap-1.5 px-4 py-2 asymm-pill">
              Browse Files <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </div>
          </div>

          <div className="relative z-10 w-full max-w-[480px] mt-4 flex items-center justify-between font-mono-tech text-[11px] text-zinc-300 px-2">
            <span>PRIVACY-FIRST LOCAL STUDIO</span>
            <span className="text-[#C6FF34] font-bold">$0 / FOREVER</span>
          </div>
        </div>
      </main>
    </div>
  )
}
