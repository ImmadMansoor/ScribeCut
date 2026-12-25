import { ArrowUpRight, Play, Scissors, Upload } from 'lucide-react'
import { useRef, useState } from 'react'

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
    <div className="min-h-screen flex flex-col bg-black text-white">
      {/* Top Swiss Hairline Bar */}
      <header className="w-full border-b border-[#222229] px-6 sm:px-10 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-[#C6FF34] text-black flex items-center justify-center">
            <Scissors className="w-4 h-4 stroke-[2.5]" />
          </div>
          <span className="font-display font-bold text-xl tracking-tight text-white uppercase">
            ScribeCut
          </span>
          <span className="hidden sm:inline-block font-mono-tech text-[11px] uppercase tracking-widest px-2 py-0.5 border border-[#7F3AED] text-[#C6FF34] bg-[#7F3AED]/15">
            v1.0 / MIT
          </span>
        </div>

        <div className="flex items-center gap-5 font-mono-tech text-[11px] uppercase tracking-wider text-zinc-400">
          <span className="hidden md:inline-block">WEBGPU + WASM ENGINE</span>
          <span className="text-[#C6FF34]">100% LOCAL • ZERO UPLOAD</span>
        </div>
      </header>

      {/* Main Split Editorial Grid */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 max-w-[1440px] w-full mx-auto">
        {/* Left Column: Stark Typography + Spec Sheet */}
        <div className="lg:col-span-7 p-6 sm:p-12 lg:p-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#222229]">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#C6FF34] border border-[#222229] bg-[#0A0A0D] px-3 py-1.5">
              <span className="w-2 h-2 bg-[#C6FF34]" />
              OPEN-SOURCE DESCRIPT &amp; SUBMAGIC ALTERNATIVE
            </div>

            <h1 className="font-display font-bold text-4xl sm:text-6xl xl:text-[64px] leading-[0.98] tracking-[-0.02em] text-white uppercase">
              Edit video like a{' '}
              <span className="text-[#C6FF34]">text doc.</span>
            </h1>

            <p className="text-zinc-300 text-lg sm:text-xl max-w-xl leading-relaxed font-normal">
              Drop any talking video. Cut awkward silences &amp; filler words in one
              click, burn bold word-by-word captions, and export clean MP4s — right on
              your GPU &amp; CPU with zero watermarks.
            </p>

            {/* Primary Action Row */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="px-6 py-3.5 bg-[#C6FF34] hover:bg-[#d5ff66] text-black font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2.5 transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 stroke-[2.5]" />
                Open Video File
              </button>

              <button
                type="button"
                disabled={loadingDemo}
                onClick={onLoadDemo}
                className="px-6 py-3.5 bg-[#7F3AED] hover:bg-[#9155ff] text-white font-bold text-sm uppercase tracking-wider inline-flex items-center gap-2.5 transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" />
                {loadingDemo ? 'Loading Demo...' : 'Try Sample Video'}
              </button>
            </div>
          </div>

          {/* Bottom 4-Cell Spec Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-[#222229] mt-12 pt-6 gap-6">
            {[
              { code: '01', label: 'TEXT CUTS', val: 'Delete words → cut video' },
              { code: '02', label: 'AUTO CLEAN', val: 'Silences + "um / uh"' },
              { code: '03', label: 'CAPTIONS', val: '6 viral word styles' },
              { code: '04', label: 'EXPORTS', val: 'MP4, SRT & Resolve' },
            ].map((spec) => (
              <div key={spec.code} className="space-y-1">
                <div className="font-mono-tech text-[11px] text-[#7F3AED] font-bold">
                  {spec.code} / {spec.label}
                </div>
                <div className="text-xs text-zinc-300 font-medium">{spec.val}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: High-Contrast Interactive Drop Zone */}
        <div className="lg:col-span-5 p-6 sm:p-12 flex flex-col justify-center bg-[#060608]">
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
            className={`w-full aspect-square max-h-[460px] border-2 border-dashed flex flex-col items-center justify-center p-8 text-center cursor-pointer transition-all relative ${
              dragging
                ? 'border-[#C6FF34] bg-[#C6FF34]/10'
                : 'border-[#2E2E38] bg-[#0A0A0D] hover:border-[#7F3AED]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/*,audio/*"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />

            {/* Corner registration marks */}
            <span className="absolute top-3 left-3 w-3 h-3 border-t-2 border-l-2 border-[#C6FF34]" />
            <span className="absolute top-3 right-3 w-3 h-3 border-t-2 border-r-2 border-[#C6FF34]" />
            <span className="absolute bottom-3 left-3 w-3 h-3 border-b-2 border-l-2 border-[#7F3AED]" />
            <span className="absolute bottom-3 right-3 w-3 h-3 border-b-2 border-r-2 border-[#7F3AED]" />

            <div className="w-16 h-16 border border-[#7F3AED] bg-[#7F3AED]/15 flex items-center justify-center mb-6">
              <Upload className="w-7 h-7 text-[#C6FF34]" />
            </div>

            <div className="font-display font-bold text-xl uppercase tracking-tight text-white mb-2">
              Drop Media Here
            </div>
            <p className="text-sm text-zinc-400 max-w-xs mb-6">
              MP4, MOV, WebM, MKV or WAV. Runs locally using WebGPU &amp; WebCodecs — no
              cloud uploads, no accounts.
            </p>

            <div className="font-mono-tech text-[11px] uppercase tracking-widest text-[#C6FF34] inline-flex items-center gap-1.5 border border-[#2A2A34] px-3 py-1.5 bg-black">
              Click to Browse <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between font-mono-tech text-[11px] text-zinc-500">
            <span>POWERED BY WHISPER + WAVESURFER + WEBCODECS</span>
            <span className="text-white">$0 / FOREVER</span>
          </div>
        </div>
      </main>
    </div>
  )
}
