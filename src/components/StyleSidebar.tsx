import {
  Download,
  FileCode2,
  FileText,
  Film,
  Loader2,
  Sliders,
  Sparkles,
  Subtitles,
} from 'lucide-react'
import { useState } from 'react'
import { CAPTION_PRESETS } from '../engine/captionRenderer'
import type {
  CaptionSettings,
  ExportProgress,
  FramingSettings,
  SilenceSettings,
} from '../types/editor'

interface StyleSidebarProps {
  captions: CaptionSettings
  framing: FramingSettings
  silence: SilenceSettings
  exportProgress: ExportProgress
  onCaptionsChange: (next: CaptionSettings) => void
  onFramingChange: (next: FramingSettings) => void
  onSilenceChange: (next: SilenceSettings) => void
  onExportMp4: () => void
  onExportSrt: () => void
  onExportFcpxml: () => void
  onExportTxt: () => void
}

const COLOR_SWATCHES = [
  '#C6FF34', // ScribeCut Acid Lime
  '#facc15', // Hormozi Yellow
  '#7F3AED', // Electric Violet
  '#34d399', // Submagic Emerald
  '#fb923c', // MrBeast Orange
  '#22d3ee', // Cyber Cyan
  '#FFFFFF', // Pure White
]

export function StyleSidebar({
  captions,
  framing,
  silence,
  exportProgress,
  onCaptionsChange,
  onFramingChange,
  onSilenceChange,
  onExportMp4,
  onExportSrt,
  onExportFcpxml,
  onExportTxt,
}: StyleSidebarProps) {
  const [tab, setTab] = useState<'captions' | 'cuts' | 'export'>('captions')

  return (
    <div className="flex flex-col h-full bg-[#060608] overflow-hidden">
      {/* Module Header + Tabs */}
      <div className="border-b border-[#222229] bg-black">
        <div className="px-4 py-2.5 flex items-center gap-2.5 border-b border-[#18181F]">
          <span className="font-mono-tech text-[11px] font-bold text-[#7F3AED]">
            03
          </span>
          <h2 className="font-display font-bold text-sm uppercase tracking-wider text-white">
            Inspector
          </h2>
        </div>

        <div className="grid grid-cols-3">
          {[
            { id: 'captions' as const, label: 'Captions', icon: Sparkles },
            { id: 'cuts' as const, label: 'Cuts', icon: Sliders },
            { id: 'export' as const, label: 'Export', icon: Download },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`py-2.5 px-2 font-mono-tech text-[11px] font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                tab === item.id
                  ? 'border-[#C6FF34] text-[#C6FF34] bg-[#0D0D12]'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {tab === 'captions' && (
          <>
            <div className="flex items-center justify-between border border-[#222229] bg-black px-3 py-2.5">
              <span className="font-mono-tech text-[11px] uppercase font-bold text-white">
                Burned-In Captions
              </span>
              <button
                type="button"
                onClick={() =>
                  onCaptionsChange({ ...captions, enabled: !captions.enabled })
                }
                className={`w-10 h-5 transition-colors p-0.5 cursor-pointer ${
                  captions.enabled ? 'bg-[#C6FF34]' : 'bg-[#27272e]'
                }`}
              >
                <div
                  className={`w-4 h-4 transition-transform ${
                    captions.enabled
                      ? 'translate-x-5 bg-black'
                      : 'translate-x-0 bg-zinc-400'
                  }`}
                />
              </button>
            </div>

            {/* 6 Preset Cards */}
            <div className="space-y-2">
              <label className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                Caption Presets
              </label>
              <div className="grid grid-cols-2 gap-2">
                {CAPTION_PRESETS.map((p) => {
                  const active = captions.preset === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        onCaptionsChange({
                          ...captions,
                          enabled: true,
                          preset: p.id,
                          activeColor: p.defaultActiveColor,
                          uppercase: p.defaultUppercase,
                        })
                      }
                      className={`p-2.5 text-left border transition-colors bg-black cursor-pointer ${
                        active
                          ? 'border-[#C6FF34] bg-[#C6FF34]/10'
                          : 'border-[#222229] hover:border-[#7F3AED]'
                      }`}
                    >
                      <div className="font-display text-xs font-bold uppercase text-white">
                        {p.name}
                      </div>
                      <div className="text-[10px] text-zinc-400 mt-0.5 leading-snug">
                        {p.tagline}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Active Word Color */}
            <div className="space-y-2">
              <label className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                Active Word Highlight
              </label>
              <div className="flex items-center gap-2">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onCaptionsChange({ ...captions, activeColor: hex })}
                    className={`w-6 h-6 border transition-transform cursor-pointer ${
                      captions.activeColor === hex
                        ? 'scale-110 border-white ring-2 ring-[#7F3AED]'
                        : 'border-[#2E2E38] hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-4">
              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Size</span>
                  <span className="text-[#C6FF34]">{captions.fontSize}%</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={150}
                  value={captions.fontSize}
                  onChange={(e) =>
                    onCaptionsChange({ ...captions, fontSize: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Words / Line</span>
                  <span className="text-[#C6FF34]">{captions.wordsPerLine}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={captions.wordsPerLine}
                  onChange={(e) =>
                    onCaptionsChange({
                      ...captions,
                      wordsPerLine: Number(e.target.value),
                    })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Y-Position</span>
                  <span className="text-[#C6FF34]">{captions.positionY}%</span>
                </div>
                <input
                  type="range"
                  min={18}
                  max={88}
                  value={captions.positionY}
                  onChange={(e) =>
                    onCaptionsChange({ ...captions, positionY: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
            </div>

            {/* Toggles */}
            <div className="space-y-2.5 pt-3 border-t border-[#222229]">
              <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                <span>ALL CAPS Text</span>
                <input
                  type="checkbox"
                  checked={captions.uppercase}
                  onChange={(e) =>
                    onCaptionsChange({ ...captions, uppercase: e.target.checked })
                  }
                  className="accent-[#C6FF34] w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                <span>Auto Keyword Emojis (🔥 ✂️ 🎬)</span>
                <input
                  type="checkbox"
                  checked={captions.showEmojis}
                  onChange={(e) =>
                    onCaptionsChange({ ...captions, showEmojis: e.target.checked })
                  }
                  className="accent-[#C6FF34] w-4 h-4"
                />
              </label>
            </div>
          </>
        )}

        {tab === 'cuts' && (
          <>
            <div className="space-y-4">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#7F3AED]">
                Silence Detector
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Noise Floor</span>
                  <span className="text-[#C6FF34]">{silence.thresholdDb} dB</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={-18}
                  value={silence.thresholdDb}
                  onChange={(e) =>
                    onSilenceChange({ ...silence, thresholdDb: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Min Pause</span>
                  <span className="text-[#C6FF34]">
                    {silence.minSilenceSec.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1.5}
                  step={0.05}
                  value={silence.minSilenceSec}
                  onChange={(e) =>
                    onSilenceChange({
                      ...silence,
                      minSilenceSec: Number(e.target.value),
                    })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Edge Padding</span>
                  <span className="text-[#C6FF34]">{silence.paddingMs} ms</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={200}
                  step={10}
                  value={silence.paddingMs}
                  onChange={(e) =>
                    onSilenceChange({ ...silence, paddingMs: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-[#222229]">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-[#7F3AED]">
                Framing &amp; Jump Cuts
              </div>

              <div>
                <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                  <span className="text-zinc-300 uppercase">Horizontal Pan</span>
                  <span className="text-[#C6FF34]">{framing.panX}%</span>
                </div>
                <input
                  type="range"
                  min={-50}
                  max={50}
                  value={framing.panX}
                  onChange={(e) =>
                    onFramingChange({ ...framing, panX: Number(e.target.value) })
                  }
                  className="w-full"
                />
              </div>

              <label className="flex items-center justify-between text-xs text-zinc-200 cursor-pointer">
                <div>
                  <div className="font-semibold text-white">Auto Punch-In Zoom</div>
                  <div className="text-[10px] text-zinc-400">
                    Alternating subtle zoom on cuts
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={framing.autoPunchZoom}
                  onChange={(e) =>
                    onFramingChange({ ...framing, autoPunchZoom: e.target.checked })
                  }
                  className="accent-[#C6FF34] w-4 h-4"
                />
              </label>

              {framing.autoPunchZoom && (
                <div>
                  <div className="flex justify-between font-mono-tech text-[11px] mb-1">
                    <span className="text-zinc-300 uppercase">Zoom Scale</span>
                    <span className="text-[#C6FF34]">
                      {Math.round(framing.zoomAmount * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.04}
                    max={1.18}
                    step={0.01}
                    value={framing.zoomAmount}
                    onChange={(e) =>
                      onFramingChange({
                        ...framing,
                        zoomAmount: Number(e.target.value),
                      })
                    }
                    className="w-full"
                  />
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'export' && (
          <div className="space-y-3">
            <div className="border border-[#7F3AED] bg-[#7F3AED]/12 p-3.5">
              <div className="font-display text-xs font-bold uppercase text-white mb-1">
                Local Render • Zero Watermarks
              </div>
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                Encoded locally via WebCodecs (H.264 + AAC) with 12ms audio crossfades at
                every cut.
              </p>
            </div>

            <button
              type="button"
              disabled={exportProgress.active}
              onClick={onExportMp4}
              className="w-full py-3 px-4 bg-[#C6FF34] hover:bg-[#d5ff66] disabled:opacity-50 text-black font-bold text-sm uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {exportProgress.active ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Film className="w-4 h-4 stroke-[2.5]" />
              )}
              {exportProgress.active ? 'Rendering MP4...' : 'Export Edited MP4'}
            </button>

            {exportProgress.active && (
              <div className="space-y-1.5 bg-black p-3 border border-[#222229]">
                <div className="flex justify-between font-mono-tech text-[11px] text-[#C6FF34]">
                  <span>{exportProgress.stage}</span>
                  <span>{exportProgress.percent}%</span>
                </div>
                <div className="h-1.5 w-full bg-[#1C1C22] overflow-hidden">
                  <div
                    className="h-full bg-[#C6FF34] transition-all duration-200"
                    style={{ width: `${Math.max(4, exportProgress.percent)}%` }}
                  />
                </div>
              </div>
            )}

            <div className="pt-2 space-y-2">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-widest text-zinc-400">
                Subtitles &amp; Pro Timelines
              </div>

              <button
                type="button"
                onClick={onExportSrt}
                className="w-full py-2.5 px-3 bg-black hover:border-[#C6FF34] text-white text-xs font-semibold inline-flex items-center justify-between border border-[#222229] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Subtitles className="w-4 h-4 text-[#C6FF34]" />
                  Re-Timed Subtitles (.SRT)
                </span>
                <Download className="w-3.5 h-3.5 text-zinc-400" />
              </button>

              <button
                type="button"
                onClick={onExportFcpxml}
                className="w-full py-2.5 px-3 bg-black hover:border-[#7F3AED] text-white text-xs font-semibold inline-flex items-center justify-between border border-[#222229] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-[#7F3AED]" />
                  DaVinci / Premiere (.FCPXML)
                </span>
                <Download className="w-3.5 h-3.5 text-zinc-400" />
              </button>

              <button
                type="button"
                onClick={onExportTxt}
                className="w-full py-2.5 px-3 bg-black hover:border-white text-white text-xs font-semibold inline-flex items-center justify-between border border-[#222229] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <FileText className="w-4 h-4 text-white" />
                  Clean Transcript (.TXT)
                </span>
                <Download className="w-3.5 h-3.5 text-zinc-400" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
