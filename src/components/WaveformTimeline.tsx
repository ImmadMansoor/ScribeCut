import { ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import WaveSurfer from 'wavesurfer.js'
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.esm.js'
import { formatTime } from '../engine/timeline'
import type { TranscriptToken } from '../types/editor'

interface WaveformTimelineProps {
  videoUrl: string
  peaks: number[]
  duration: number
  tokens: TranscriptToken[]
  currentSourceTime: number
  onSeekSource: (sourceTime: number) => void
}

export function WaveformTimeline({
  videoUrl,
  peaks,
  duration,
  tokens,
  currentSourceTime,
  onSeekSource,
}: WaveformTimelineProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const wsRef = useRef<WaveSurfer | null>(null)
  const regionsRef = useRef<ReturnType<typeof RegionsPlugin.create> | null>(null)
  const onSeekRef = useRef(onSeekSource)
  const [zoom, setZoom] = useState(0)

  onSeekRef.current = onSeekSource

  useEffect(() => {
    const el = containerRef.current
    if (!el || !videoUrl || duration <= 0) return

    const regions = RegionsPlugin.create()
    regionsRef.current = regions

    const ws = WaveSurfer.create({
      container: el,
      height: 54,
      waveColor: '#52525b',
      progressColor: '#C6FF34',
      cursorColor: '#FFFFFF',
      cursorWidth: 2,
      barWidth: 2,
      barGap: 1,
      barRadius: 0,
      normalize: true,
      interact: true,
      dragToSeek: true,
      url: videoUrl,
      peaks: [peaks],
      duration,
      plugins: [regions],
    })

    ws.setMuted(true)

    ws.on('interaction', (newTime: number) => {
      onSeekRef.current(newTime)
    })

    wsRef.current = ws

    return () => {
      ws.destroy()
      wsRef.current = null
      regionsRef.current = null
    }
  }, [videoUrl, peaks, duration])

  useEffect(() => {
    const regions = regionsRef.current
    if (!regions) return
    regions.clearRegions()

    const cutTokens = tokens.filter((t) => t.deleted && t.end > t.start)
    for (const t of cutTokens) {
      regions.addRegion({
        start: t.start,
        end: t.end,
        color: 'rgba(127, 58, 237, 0.45)',
        drag: false,
        resize: false,
      })
    }
  }, [tokens])

  useEffect(() => {
    const ws = wsRef.current
    if (!ws || duration <= 0) return
    const currentWs = ws.getCurrentTime()
    if (Math.abs(currentWs - currentSourceTime) > 0.04) {
      ws.setTime(Math.max(0, Math.min(duration, currentSourceTime)))
    }
  }, [currentSourceTime, duration])

  useEffect(() => {
    const ws = wsRef.current
    if (!ws) return
    try {
      ws.zoom(zoom)
    } catch {
      // Ignore zoom before decode ready
    }
  }, [zoom])

  return (
    <div className="bg-[#060609] border border-white/15 rounded-[22px_4px_22px_4px] px-4 py-2.5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-3">
          <span className="font-mono-tech text-[11px] font-bold px-1.5 py-0.5 bg-[#7F3AED] text-white">
            04
          </span>
          <span className="font-display font-bold text-xs uppercase tracking-wider text-white">
            Waveform
          </span>
          <span className="font-mono-tech text-[10px] uppercase text-zinc-400 inline-flex items-center gap-1.5">
            <span className="w-2 h-2 bg-[#C6FF34]" /> Kept
          </span>
          <span className="font-mono-tech text-[10px] uppercase text-zinc-400 inline-flex items-center gap-1.5">
            <span className="w-2 h-2 bg-[#7F3AED]" /> Cut
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0, z - 40))}
              title="Zoom out waveform"
              className="p-1 border border-white/15 hover:border-[#C6FF34] text-zinc-400 hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(240, z + 40))}
              title="Zoom in waveform"
              className="p-1 border border-white/15 hover:border-[#C6FF34] text-zinc-400 hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
          <span className="font-mono-tech text-[11px] text-zinc-400">
            SRC <span className="text-[#C6FF34] font-bold">{formatTime(currentSourceTime)}</span> /{' '}
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* Horizon 303 Hairline Ruler Ticks */}
      <div className="h-2.5 w-full ruler-ticks mb-1 opacity-75" />

      <div
        ref={containerRef}
        className="w-full bg-black border border-white/12 px-1 py-0.5 overflow-x-auto"
      />
    </div>
  )
}
