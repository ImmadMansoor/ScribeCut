import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildCaptionGroups,
  getOutputDimensions,
  renderCompositeFrame,
} from '../engine/captionRenderer'
import {
  editedToSourceTime,
  formatTime,
  sourceToEditedTime,
} from '../engine/timeline'
import type {
  AspectRatio,
  CaptionSettings,
  FramingSettings,
  KeptSegment,
  TranscriptToken,
} from '../types/editor'

interface VideoPreviewProps {
  videoUrl: string
  tokens: TranscriptToken[]
  segments: KeptSegment[]
  captions: CaptionSettings
  framing: FramingSettings
  seekRequest: { sourceTime: number; nonce: number } | null
  isPlaying: boolean
  onPlayingChange: (playing: boolean) => void
  onTimeUpdate: (sourceTime: number, editedTime: number) => void
  onAspectRatioChange: (ratio: AspectRatio) => void
}

export function VideoPreview({
  videoUrl,
  tokens,
  segments,
  captions,
  framing,
  seekRequest,
  isPlaying,
  onPlayingChange,
  onTimeUpdate,
  onAspectRatioChange,
}: VideoPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [muted, setMuted] = useState(false)
  const [editedTime, setEditedTime] = useState(0)
  const [videoMeta, setVideoMeta] = useState({ width: 1280, height: 720 })

  const totalEditedDuration =
    segments.length > 0 ? segments[segments.length - 1].editedEnd : 0

  const captionGroups = useMemo(
    () => buildCaptionGroups(tokens, captions.wordsPerLine),
    [tokens, captions.wordsPerLine]
  )

  const previewDims = useMemo(
    () => getOutputDimensions(videoMeta.width, videoMeta.height, framing.aspectRatio, 720),
    [videoMeta.width, videoMeta.height, framing.aspectRatio]
  )

  useEffect(() => {
    const video = videoRef.current
    if (!video || !seekRequest) return
    video.currentTime = Math.max(
      0,
      Math.min(video.duration || seekRequest.sourceTime, seekRequest.sourceTime)
    )
    const ed = sourceToEditedTime(seekRequest.sourceTime, segments)
    setEditedTime(ed)
    onTimeUpdate(seekRequest.sourceTime, ed)
  }, [seekRequest, segments, onTimeUpdate])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (isPlaying) {
      if (segments.length > 0) {
        const lastEnd = segments[segments.length - 1].end
        if (video.currentTime >= lastEnd - 0.05 || video.currentTime < segments[0].start) {
          video.currentTime = segments[0].start
        }
      }
      video.play().catch(() => onPlayingChange(false))
    } else {
      video.pause()
    }
  }, [isPlaying, segments, onPlayingChange])

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted
    }
  }, [muted])

  useEffect(() => {
    let rafId = 0

    const tick = () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (video && canvas && video.readyState >= 2) {
        if (canvas.width !== previewDims.width || canvas.height !== previewDims.height) {
          canvas.width = previewDims.width
          canvas.height = previewDims.height
        }

        let t = video.currentTime
        let activeSeg: KeptSegment | null = null

        if (segments.length > 0) {
          activeSeg =
            segments.find((s) => t >= s.start - 0.02 && t <= s.end + 0.02) ?? null

          if (!activeSeg && !video.paused) {
            const nextSeg = segments.find((s) => s.start > t)
            if (nextSeg) {
              video.currentTime = nextSeg.start
              t = nextSeg.start
              activeSeg = nextSeg
            } else {
              video.pause()
              onPlayingChange(false)
              activeSeg = segments[segments.length - 1]
            }
          }
        }

        const ctx = canvas.getContext('2d')
        if (ctx) {
          renderCompositeFrame(ctx, video, t, activeSeg, captionGroups, captions, framing)
        }

        const ed = sourceToEditedTime(t, segments)
        setEditedTime(ed)
        onTimeUpdate(t, ed)
      }
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [segments, captionGroups, captions, framing, previewDims, onPlayingChange, onTimeUpdate])

  const jumpByEditedSeconds = (delta: number) => {
    const video = videoRef.current
    if (!video || segments.length === 0) return
    const nextEd = Math.max(0, Math.min(totalEditedDuration, editedTime + delta))
    const { sourceTime } = editedToSourceTime(nextEd, segments)
    video.currentTime = sourceTime
    setEditedTime(nextEd)
    onTimeUpdate(sourceTime, nextEd)
  }

  return (
    <div className="flex flex-col h-full bg-[#060609] asymm-panel border border-white/15 overflow-hidden relative">
      {/* Module Header */}
      <div className="px-4 py-2.5 border-b border-white/12 bg-black/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="font-mono-tech text-[11px] font-bold px-1.5 py-0.5 bg-[#7F3AED] text-white">
            02
          </span>
          <h2 className="font-display font-bold text-sm uppercase tracking-wider text-white">
            Monitor
          </h2>
        </div>

        <div className="flex items-center border border-white/15 bg-black p-0.5 gap-0.5">
          {(['original', '9:16', '1:1', '16:9'] as AspectRatio[]).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => onAspectRatioChange(ratio)}
              className={`px-2.5 py-1 font-mono-tech text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                framing.aspectRatio === ratio
                  ? 'bg-[#C6FF34] text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {ratio === 'original' ? 'AUTO' : ratio}
            </button>
          ))}
        </div>
      </div>

      {/* Stage with subtle halftone corners */}
      <div
        onClick={() => onPlayingChange(!isPlaying)}
        className="flex-1 min-h-[240px] flex items-center justify-center bg-black p-4 cursor-pointer relative overflow-hidden"
      >
        <div className="pointer-events-none absolute inset-0 halftone-dots opacity-[0.07]" />
        <video
          ref={videoRef}
          src={videoUrl}
          playsInline
          preload="auto"
          className="hidden"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            setVideoMeta({
              width: v.videoWidth || 1280,
              height: v.videoHeight || 720,
            })
          }}
        />
        <canvas
          ref={canvasRef}
          className="relative z-10 max-w-full max-h-full border border-white/20 object-contain shadow-2xl shadow-black"
          style={{
            aspectRatio: `${previewDims.width} / ${previewDims.height}`,
          }}
        />
        {!isPlaying && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <div className="w-14 h-14 asymm-pill bg-[#C6FF34] text-black flex items-center justify-center border-2 border-black shadow-[0_0_28px_rgba(198,255,52,0.5)]">
              <Play className="w-6 h-6 ml-0.5 fill-black" />
            </div>
          </div>
        )}
      </div>

      {/* Transport Deck */}
      <div className="px-4 py-3 border-t border-white/12 bg-black space-y-2.5">
        <input
          type="range"
          min={0}
          max={Math.max(0.1, totalEditedDuration)}
          step={0.05}
          value={Math.min(editedTime, totalEditedDuration)}
          onChange={(e) => {
            const nextEd = Number(e.target.value)
            const { sourceTime } = editedToSourceTime(nextEd, segments)
            if (videoRef.current) {
              videoRef.current.currentTime = sourceTime
            }
            setEditedTime(nextEd)
            onTimeUpdate(sourceTime, nextEd)
          }}
          className="w-full h-1 bg-white/15 cursor-pointer"
        />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => jumpByEditedSeconds(-3)}
              title="Back 3s"
              className="p-2 border border-white/15 bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onPlayingChange(!isPlaying)}
              title="Play / Pause (Space)"
              className="w-11 h-9 asymm-pill bg-[#C6FF34] hover:bg-white text-black flex items-center justify-center transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-black" />
              ) : (
                <Play className="w-4 h-4 fill-black ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => jumpByEditedSeconds(3)}
              title="Forward 3s"
              className="p-2 border border-white/15 bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? 'Unmute' : 'Mute'}
              className="p-2 border border-white/15 bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white transition-colors ml-1 cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 text-[#7F3AED]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="font-mono-tech text-xs px-3 py-1 asymm-pill border border-white/15 bg-[#0A0A0D]">
            <span className="text-[#C6FF34] font-bold">{formatTime(editedTime)}</span>
            <span className="text-zinc-500"> / {formatTime(totalEditedDuration)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
