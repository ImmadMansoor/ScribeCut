import {
  Film,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildCaptionGroups,
  getOutputDimensions,
  renderCompositeFrame,
  type CaptionGroup,
} from '../engine/captionRenderer'
import {
  editedToProjectPosition,
  getProjectDuration,
} from '../engine/multiTrack'
import { formatTime } from '../engine/timeline'
import type {
  AspectRatio,
  AudioClip,
  CaptionSettings,
  FramingSettings,
  MediaAsset,
  ProjectSegment,
} from '../types/editor'

interface VideoPreviewProps {
  assetsById: Record<string, MediaAsset>
  segments: ProjectSegment[]
  audioClips: AudioClip[]
  captions: CaptionSettings
  framing: FramingSettings
  seekRequest: { editedTime: number; nonce: number } | null
  isPlaying: boolean
  onPlayingChange: (playing: boolean) => void
  onTimeUpdate: (
    editedTime: number,
    sourceTime: number,
    activeAssetId: string | null,
    activeClipId: string | null
  ) => void
  onAspectRatioChange: (ratio: AspectRatio) => void
}

export function VideoPreview({
  assetsById,
  segments,
  audioClips,
  captions,
  framing,
  seekRequest,
  isPlaying,
  onPlayingChange,
  onTimeUpdate,
  onAspectRatioChange,
}: VideoPreviewProps) {
  const videoPoolRef = useRef<Map<string, HTMLVideoElement>>(new Map())
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const activeAudioNodesRef = useRef<AudioBufferSourceNode[]>([])
  const editedTimeRef = useRef(0)
  const playingAssetIdRef = useRef<string | null>(null)
  const lastWallClockRef = useRef<number>(0)

  const [muted, setMuted] = useState(false)
  const [editedTime, setEditedTime] = useState(0)
  const [videoMeta, setVideoMeta] = useState({ width: 1280, height: 720 })

  const totalDuration = useMemo(
    () => getProjectDuration(segments, audioClips),
    [segments, audioClips]
  )

  const uniqueVideoAssets = useMemo(() => {
    const seen = new Set<string>()
    const list: MediaAsset[] = []
    for (const seg of segments) {
      if (!seen.has(seg.assetId) && assetsById[seg.assetId]) {
        seen.add(seg.assetId)
        list.push(assetsById[seg.assetId])
      }
    }
    return list
  }, [segments, assetsById])

  const captionGroupsByAsset = useMemo(() => {
    const map = new Map<string, CaptionGroup[]>()
    for (const asset of uniqueVideoAssets) {
      map.set(asset.id, buildCaptionGroups(asset.tokens, captions.wordsPerLine))
    }
    return map
  }, [uniqueVideoAssets, captions.wordsPerLine])

  const previewDims = useMemo(
    () =>
      getOutputDimensions(
        videoMeta.width,
        videoMeta.height,
        framing.aspectRatio,
        720
      ),
    [videoMeta.width, videoMeta.height, framing.aspectRatio]
  )

  const stopAllAudioTrackNodes = useCallback(() => {
    for (const node of activeAudioNodesRef.current) {
      try {
        node.stop()
        node.disconnect()
      } catch {
        // Ignore already stopped nodes
      }
    }
    activeAudioNodesRef.current = []
  }, [])

  const startAudioTrackNodesFrom = useCallback(
    (fromEditedTime: number) => {
      stopAllAudioTrackNodes()
      if (muted || audioClips.length === 0) return

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx()
      }
      const ctx = audioCtxRef.current
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {})
      }

      const now = ctx.currentTime

      for (const clip of audioClips) {
        if (clip.muted || clip.volume <= 0.001) continue
        const asset = assetsById[clip.assetId]
        const buf = asset?.analysis?.audioBuffer
        if (!buf) continue

        const clipDur = Math.max(0, clip.sourceEnd - clip.sourceStart)
        if (clipDur <= 0.02) continue
        const clipEnd = clip.timelineStart + clipDur
        if (clipEnd <= fromEditedTime + 0.01) continue

        const delaySec = Math.max(0, clip.timelineStart - fromEditedTime)
        const skipIntoClip = Math.max(0, fromEditedTime - clip.timelineStart)
        const offsetInSource = clip.sourceStart + skipIntoClip
        const playDur = Math.max(0, clipDur - skipIntoClip)
        if (playDur <= 0.02) continue

        const src = ctx.createBufferSource()
        src.buffer = buf

        const gain = ctx.createGain()
        const targetVol = Math.max(0, Math.min(1.5, clip.volume))
        const startAt = now + delaySec
        const endAt = startAt + playDur

        // Apply fade-in / fade-out envelope cleanly
        const fadeIn = Math.min(clip.fadeIn, clipDur * 0.45)
        const fadeOut = Math.min(clip.fadeOut, clipDur * 0.45)

        if (fadeIn > 0.02 && skipIntoClip < fadeIn) {
          const initialRatio = skipIntoClip / fadeIn
          gain.gain.setValueAtTime(targetVol * initialRatio, startAt)
          gain.gain.linearRampToValueAtTime(
            targetVol,
            startAt + (fadeIn - skipIntoClip)
          )
        } else {
          gain.gain.setValueAtTime(targetVol, startAt)
        }

        if (fadeOut > 0.02 && endAt - fadeOut > startAt) {
          gain.gain.setValueAtTime(targetVol, endAt - fadeOut)
          gain.gain.linearRampToValueAtTime(0.0001, endAt)
        }

        src.connect(gain)
        gain.connect(ctx.destination)
        src.start(startAt, offsetInSource, playDur)
        activeAudioNodesRef.current.push(src)
      }
    },
    [audioClips, assetsById, muted, stopAllAudioTrackNodes]
  )

  const pauseAllVideos = useCallback(() => {
    videoPoolRef.current.forEach((v) => {
      if (!v.paused) v.pause()
    })
    playingAssetIdRef.current = null
  }, [])

  // Cleanup audio context on unmount
  useEffect(() => {
    return () => {
      stopAllAudioTrackNodes()
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {})
      }
    }
  }, [stopAllAudioTrackNodes])

  // Sync mute & volume on all pooled videos
  useEffect(() => {
    videoPoolRef.current.forEach((v) => {
      v.muted = muted
    })
    if (isPlaying) {
      startAudioTrackNodesFrom(editedTimeRef.current)
    }
  }, [muted, isPlaying, startAudioTrackNodesFrom])

  // Handle explicit seek requests
  useEffect(() => {
    if (!seekRequest) return
    const clamped = Math.max(0, Math.min(totalDuration, seekRequest.editedTime))
    editedTimeRef.current = clamped
    setEditedTime(clamped)

    const pos = editedToProjectPosition(clamped, segments)
    if (pos.assetId) {
      const video = videoPoolRef.current.get(pos.assetId)
      if (video) {
        video.currentTime = Math.max(
          0,
          Math.min(video.duration || pos.sourceTime, pos.sourceTime)
        )
      }
    }
    if (isPlaying) {
      startAudioTrackNodesFrom(clamped)
    }
    onTimeUpdate(clamped, pos.sourceTime, pos.assetId, pos.clipId)
  }, [seekRequest, totalDuration, segments, isPlaying, startAudioTrackNodesFrom, onTimeUpdate])

  // Handle play / pause transitions
  useEffect(() => {
    if (!isPlaying) {
      pauseAllVideos()
      stopAllAudioTrackNodes()
      return
    }

    if (totalDuration <= 0.05) {
      onPlayingChange(false)
      return
    }

    if (editedTimeRef.current >= totalDuration - 0.05) {
      editedTimeRef.current = 0
      setEditedTime(0)
    }

    lastWallClockRef.current = performance.now()
    startAudioTrackNodesFrom(editedTimeRef.current)

    const pos = editedToProjectPosition(editedTimeRef.current, segments)
    if (pos.assetId && pos.segment) {
      const v = videoPoolRef.current.get(pos.assetId)
      if (v) {
        v.muted = muted || pos.segment.muted
        v.volume = Math.max(0, Math.min(1, pos.segment.volume))
        v.currentTime = pos.sourceTime
        playingAssetIdRef.current = pos.assetId
        v.play().catch(() => {})
      }
    }
  }, [
    isPlaying,
    totalDuration,
    segments,
    muted,
    pauseAllVideos,
    stopAllAudioTrackNodes,
    startAudioTrackNodesFrom,
    onPlayingChange,
  ])

  // Main render & timeline playback loop
  useEffect(() => {
    let rafId = 0

    const tick = (now: number) => {
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')

      if (segments.length === 0) {
        // Audio-only playback if audioClips exist without video
        if (isPlaying && totalDuration > 0) {
          const dt = Math.min(0.1, (now - (lastWallClockRef.current || now)) / 1000)
          lastWallClockRef.current = now
          const nextEd = editedTimeRef.current + dt
          if (nextEd >= totalDuration) {
            editedTimeRef.current = totalDuration
            setEditedTime(totalDuration)
            onPlayingChange(false)
          } else {
            editedTimeRef.current = nextEd
            setEditedTime(nextEd)
            onTimeUpdate(nextEd, 0, null, null)
          }
        }
        rafId = requestAnimationFrame(tick)
        return
      }

      const videoEnd = segments[segments.length - 1].editedEnd
      let currentEd = editedTimeRef.current

      if (isPlaying) {
        const currentPos = editedToProjectPosition(currentEd, segments)
        const seg = currentPos.segment

        if (seg && currentEd < videoEnd - 0.01) {
          const activeVideo = videoPoolRef.current.get(seg.assetId)

          // Switch active video element if needed
          if (playingAssetIdRef.current !== seg.assetId) {
            pauseAllVideos()
            if (activeVideo) {
              activeVideo.muted = muted || seg.muted
              activeVideo.volume = Math.max(0, Math.min(1, seg.volume))
              activeVideo.currentTime = currentPos.sourceTime
              playingAssetIdRef.current = seg.assetId
              activeVideo.play().catch(() => {})
            }
          }

          if (activeVideo && !activeVideo.paused && activeVideo.readyState >= 2) {
            activeVideo.muted = muted || seg.muted
            activeVideo.volume = Math.max(0, Math.min(1, seg.volume))
            const srcT = activeVideo.currentTime

            if (srcT >= seg.end - 0.025) {
              // Advance to next segment seamlessly
              const nextSegIdx = segments.findIndex((s) => s.id === seg.id) + 1
              if (nextSegIdx < segments.length) {
                const nextSeg = segments[nextSegIdx]
                currentEd = nextSeg.editedStart
                editedTimeRef.current = currentEd
                if (nextSeg.assetId === seg.assetId) {
                  activeVideo.currentTime = nextSeg.start
                } else {
                  pauseAllVideos()
                  const nextVid = videoPoolRef.current.get(nextSeg.assetId)
                  if (nextVid) {
                    nextVid.muted = muted || nextSeg.muted
                    nextVid.volume = Math.max(0, Math.min(1, nextSeg.volume))
                    nextVid.currentTime = nextSeg.start
                    playingAssetIdRef.current = nextSeg.assetId
                    nextVid.play().catch(() => {})
                  }
                }
              } else if (totalDuration > videoEnd + 0.05) {
                pauseAllVideos()
                currentEd = videoEnd
                editedTimeRef.current = currentEd
                lastWallClockRef.current = now
              } else {
                pauseAllVideos()
                stopAllAudioTrackNodes()
                editedTimeRef.current = totalDuration
                setEditedTime(totalDuration)
                onPlayingChange(false)
                rafId = requestAnimationFrame(tick)
                return
              }
            } else if (srcT >= seg.start - 0.05) {
              currentEd = seg.editedStart + Math.max(0, srcT - seg.start)
              editedTimeRef.current = currentEd
            }
          } else {
            // Fallback wall-clock advance while video buffers
            const dt = Math.min(0.05, (now - (lastWallClockRef.current || now)) / 1000)
            currentEd = Math.min(totalDuration, currentEd + dt)
            editedTimeRef.current = currentEd
          }
          lastWallClockRef.current = now
        } else {
          // Past video end, still playing tail audio
          pauseAllVideos()
          const dt = Math.min(0.1, (now - (lastWallClockRef.current || now)) / 1000)
          lastWallClockRef.current = now
          currentEd += dt
          if (currentEd >= totalDuration) {
            editedTimeRef.current = totalDuration
            setEditedTime(totalDuration)
            stopAllAudioTrackNodes()
            onPlayingChange(false)
            rafId = requestAnimationFrame(tick)
            return
          }
          editedTimeRef.current = currentEd
        }
      }

      // Draw frame for currentEd
      const drawPos = editedToProjectPosition(currentEd, segments)
      if (canvas && ctx && drawPos.assetId && drawPos.segment) {
        if (
          canvas.width !== previewDims.width ||
          canvas.height !== previewDims.height
        ) {
          canvas.width = previewDims.width
          canvas.height = previewDims.height
        }
        const vid = videoPoolRef.current.get(drawPos.assetId)
        if (vid && vid.readyState >= 2) {
          const groups = captionGroupsByAsset.get(drawPos.assetId) ?? []
          renderCompositeFrame(
            ctx,
            vid,
            drawPos.sourceTime,
            drawPos.segment,
            groups,
            captions,
            framing
          )
        }
      }

      setEditedTime(currentEd)
      onTimeUpdate(currentEd, drawPos.sourceTime, drawPos.assetId, drawPos.clipId)
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [
    segments,
    totalDuration,
    isPlaying,
    muted,
    previewDims,
    captionGroupsByAsset,
    captions,
    framing,
    pauseAllVideos,
    stopAllAudioTrackNodes,
    onPlayingChange,
    onTimeUpdate,
  ])

  const jumpBySeconds = (delta: number) => {
    const nextEd = Math.max(0, Math.min(totalDuration, editedTimeRef.current + delta))
    editedTimeRef.current = nextEd
    setEditedTime(nextEd)
    const pos = editedToProjectPosition(nextEd, segments)
    if (pos.assetId) {
      const v = videoPoolRef.current.get(pos.assetId)
      if (v) v.currentTime = pos.sourceTime
    }
    if (isPlaying) startAudioTrackNodesFrom(nextEd)
    onTimeUpdate(nextEd, pos.sourceTime, pos.assetId, pos.clipId)
  }

  return (
    <div className="flex flex-col h-full bg-[#060608] overflow-hidden">
      {/* Module Header */}
      <div className="px-4 py-2.5 border-b border-[#222229] bg-black flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="font-mono-tech text-[11px] font-bold text-[#7F3AED]">
            02
          </span>
          <h2 className="font-display font-bold text-sm uppercase tracking-wider text-white">
            Player — Timeline 01
          </h2>
        </div>

        <div className="flex items-center border border-[#222229] bg-[#0A0A0D]">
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

      {/* Hidden Pooled Video Elements for Seamless Multi-Clip Playback */}
      <div className="hidden">
        {uniqueVideoAssets.map((asset) => (
          <video
            key={asset.id}
            ref={(el) => {
              if (el) videoPoolRef.current.set(asset.id, el)
              else videoPoolRef.current.delete(asset.id)
            }}
            src={asset.url}
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget
              if (
                uniqueVideoAssets[0]?.id === asset.id &&
                v.videoWidth > 0 &&
                v.videoHeight > 0
              ) {
                setVideoMeta({
                  width: v.videoWidth,
                  height: v.videoHeight,
                })
              }
            }}
          />
        ))}
      </div>

      {/* Pitch Black Canvas Stage */}
      <div
        onClick={() => {
          if (totalDuration > 0.05) onPlayingChange(!isPlaying)
        }}
        className="flex-1 min-h-0 flex items-center justify-center bg-black p-3 cursor-pointer relative overflow-hidden"
      >
        {segments.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-10 border border-[#1E1E26] bg-[#07070A] max-w-sm w-full">
            <Film className="w-8 h-8 text-[#7F3AED] mb-3" />
            <div className="font-display font-bold text-sm uppercase tracking-wider text-white">
              Empty Timeline
            </div>
            <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
              Import videos in the <strong className="text-[#C6FF34]">Media</strong> tab
              or drop MP3/WAV tracks in <strong className="text-[#C6FF34]">Audio</strong>{' '}
              to start editing.
            </p>
          </div>
        ) : (
          <>
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-full w-auto h-auto border border-[#262630] object-contain"
              style={{
                aspectRatio: `${previewDims.width} / ${previewDims.height}`,
              }}
            />
            {!isPlaying && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-14 h-14 bg-[#C6FF34] text-black flex items-center justify-center border-2 border-black shadow-xl">
                  <Play className="w-6 h-6 ml-0.5 fill-black" />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Transport Deck */}
      <div className="px-4 py-3 border-t border-[#222229] bg-black space-y-2.5">
        <input
          type="range"
          min={0}
          max={Math.max(0.1, totalDuration)}
          step={0.05}
          value={Math.min(editedTime, totalDuration)}
          disabled={totalDuration <= 0.05}
          onChange={(e) => {
            const nextEd = Number(e.target.value)
            editedTimeRef.current = nextEd
            setEditedTime(nextEd)
            const pos = editedToProjectPosition(nextEd, segments)
            if (pos.assetId) {
              const v = videoPoolRef.current.get(pos.assetId)
              if (v) v.currentTime = pos.sourceTime
            }
            if (isPlaying) startAudioTrackNodesFrom(nextEd)
            onTimeUpdate(nextEd, pos.sourceTime, pos.assetId, pos.clipId)
          }}
          className="w-full h-1 bg-[#222229] cursor-pointer disabled:opacity-40"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={totalDuration <= 0.05}
              onClick={() => jumpBySeconds(-3)}
              title="Back 3s"
              className="p-2 border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={totalDuration <= 0.05}
              onClick={() => onPlayingChange(!isPlaying)}
              title="Play / Pause (Space)"
              className="w-10 h-9 bg-[#C6FF34] hover:bg-white disabled:opacity-40 text-black flex items-center justify-center transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-black" />
              ) : (
                <Play className="w-4 h-4 fill-black ml-0.5" />
              )}
            </button>
            <button
              type="button"
              disabled={totalDuration <= 0.05}
              onClick={() => jumpBySeconds(3)}
              title="Forward 3s"
              className="p-2 border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white disabled:opacity-35 transition-colors cursor-pointer"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? 'Unmute' : 'Mute'}
              className="p-2 border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white transition-colors ml-1 cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 text-[#7F3AED]" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          <div className="font-mono-tech text-xs px-2.5 py-1 border border-[#222229] bg-[#0A0A0D]">
            <span className="text-[#C6FF34] font-bold">
              {formatTime(editedTime)}
            </span>
            <span className="text-zinc-500"> / {formatTime(totalDuration)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
