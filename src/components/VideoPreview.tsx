import {
  Camera,
  Check,
  Crop,
  Film,
  Maximize2,
  Minimize2,
  MousePointer2,
  Move,
  Music2,
  Pause,
  Play,
  PlaySquare,
  Scan,
  ScanSearch,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildCaptionGroups,
  getOutputDimensions,
  renderCompositeFrame,
  renderVideoLayerToCanvas,
  type CaptionGroup,
  type TransitionBlendInput,
} from '../engine/captionRenderer'
import {
  editedToProjectPosition,
  getProjectDuration,
  getVideoClipRanges,
} from '../engine/multiTrack'
import { mapSegmentSourceToEditedOffset } from '../engine/speedEngine'
import { formatTime } from '../engine/timeline'
import { applyTransitionEasing } from '../engine/transitionEngine'
import type {
  AspectRatio,
  AudioClip,
  CanvasInteractionMode,
  CaptionSettings,
  FramingSettings,
  LutAsset,
  MediaAsset,
  PreviewQuality,
  ProjectSegment,
  SocialPreviewPlatform,
  TextOverlayClip,
  TextStyleCore,
  VideoClip,
} from '../types/editor'
import { CanvasMaskOverlay } from './CanvasMaskOverlay'
import { CanvasTransformOverlay } from './CanvasTransformOverlay'
import { SocialSafeZoneOverlay } from './SocialSafeZoneOverlay'

const PREVIEW_QUALITY_OPTIONS: {
  id: PreviewQuality
  shortLabel: string
  label: string
  desc: string
  maxDim: number
}[] = [
  {
    id: 'full',
    shortLabel: 'Full',
    label: 'Full quality',
    desc: 'Highest preview detail, export unchanged',
    maxDim: 1080,
  },
  {
    id: 'high',
    shortLabel: 'High',
    label: 'High quality',
    desc: 'Smooth playback, no impact on exported video',
    maxDim: 720,
  },
  {
    id: 'medium',
    shortLabel: 'Med',
    label: 'Medium quality',
    desc: 'Smoother playback, no impact on exported video',
    maxDim: 480,
  },
  {
    id: 'low',
    shortLabel: 'Low',
    label: 'Low quality',
    desc: 'Smoothest playback, no impact on exported video',
    maxDim: 360,
  },
]

const RATIO_GROUPS: {
  id: AspectRatio
  label: string
  rectW: number
  rectH: number
}[][] = [
  [{ id: 'original', label: 'Original', rectW: 0, rectH: 0 }],
  [
    { id: '16:9', label: '16:9', rectW: 16, rectH: 9 },
    { id: '4:3', label: '4:3', rectW: 13, rectH: 10 },
    { id: '2.35:1', label: '2.35:1', rectW: 16, rectH: 7 },
    { id: '2:1', label: '2:1', rectW: 16, rectH: 8 },
    { id: '1.85:1', label: '1.85:1', rectW: 15, rectH: 8 },
  ],
  [
    { id: '9:16', label: '9:16', rectW: 9, rectH: 16 },
    { id: '3:4', label: '3:4', rectW: 10, rectH: 13 },
    { id: '4:5', label: '4:5', rectW: 11, rectH: 14 },
    { id: '1:1', label: '1:1', rectW: 12, rectH: 12 },
  ],
]

const SOCIAL_PREVIEW_OPTIONS: {
  id: SocialPreviewPlatform
  label: string
  icon: typeof Music2
}[] = [
  { id: 'tiktok', label: 'TikTok', icon: Music2 },
  { id: 'shorts', label: 'YouTube Shorts', icon: PlaySquare },
  { id: 'reels', label: 'Instagram Reels', icon: Camera },
]

interface VideoPreviewProps {
  assetsById: Record<string, MediaAsset>
  videoClips: VideoClip[]
  segments: ProjectSegment[]
  audioClips: AudioClip[]
  textOverlays: TextOverlayClip[]
  lutsById: Record<string, LutAsset>
  colorCompareMode: 'graded' | 'original' | 'split'
  selectedTextOverlayId: string | null
  captions: CaptionSettings
  hoverPreviewStyle: TextStyleCore | null
  framing: FramingSettings
  canvasMode: CanvasInteractionMode
  seekRequest: { editedTime: number; nonce: number } | null
  isPlaying: boolean
  onCanvasModeChange: (mode: CanvasInteractionMode) => void
  onUpdateVideoClip: (clipId: string, patch: Partial<VideoClip>) => void
  onPlayingChange: (playing: boolean) => void
  onTimeUpdate: (
    editedTime: number,
    sourceTime: number,
    activeAssetId: string | null,
    activeClipId: string | null
  ) => void
  onAspectRatioChange: (ratio: AspectRatio) => void
  onMoveCaptionPosition: (posX: number, posY: number) => void
  onMoveTextOverlayPosition: (clipId: string, posX: number, posY: number) => void
}

export function VideoPreview({
  assetsById,
  videoClips,
  segments,
  audioClips,
  textOverlays,
  lutsById,
  colorCompareMode,
  selectedTextOverlayId,
  captions,
  hoverPreviewStyle,
  framing,
  canvasMode,
  seekRequest,
  isPlaying,
  onCanvasModeChange,
  onUpdateVideoClip,
  onPlayingChange,
  onTimeUpdate,
  onAspectRatioChange,
  onMoveCaptionPosition,
  onMoveTextOverlayPosition,
}: VideoPreviewProps) {
  const videoPoolRef = useRef<Map<string, HTMLVideoElement>>(new Map())
  const stageContainerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const activeAudioNodesRef = useRef<AudioBufferSourceNode[]>([])
  const editedTimeRef = useRef(0)
  const playingAssetIdRef = useRef<string | null>(null)
  const lastWallClockRef = useRef<number>(0)
  const hoverStartMsRef = useRef<number | null>(null)
  const lastHandledSeekNonceRef = useRef<number | null>(null)
  const lastReportedTimeRef = useRef<number>(-1)
  const onTimeUpdateRef = useRef(onTimeUpdate)
  const onPlayingChangeRef = useRef(onPlayingChange)
  const transOutCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const transOutCapturedForClipRef = useRef<string | null>(null)

  useEffect(() => {
    onTimeUpdateRef.current = onTimeUpdate
  }, [onTimeUpdate])

  useEffect(() => {
    onPlayingChangeRef.current = onPlayingChange
  }, [onPlayingChange])

  useEffect(() => {
    hoverStartMsRef.current = hoverPreviewStyle ? performance.now() : null
  }, [hoverPreviewStyle])

  const [muted, setMuted] = useState(false)
  const [editedTime, setEditedTime] = useState(0)
  const [videoMeta, setVideoMeta] = useState({ width: 1280, height: 720 })
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [previewQuality, setPreviewQuality] = useState<PreviewQuality>('full')
  const [previewZoom, setPreviewZoom] = useState(1)
  const [socialPreview, setSocialPreview] = useState<SocialPreviewPlatform>('none')
  const [openPopover, setOpenPopover] = useState<
    'none' | 'social' | 'quality' | 'zoom' | 'ratio'
  >('none')
  const popoverBarRef = useRef<HTMLDivElement>(null)
  const [canvasRect, setCanvasRect] = useState({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  })
  const [dragSnap, setDragSnap] = useState<{
    active: boolean
    snapX: boolean
    snapY: boolean
    label: string
  }>({ active: false, snapX: false, snapY: false, label: '' })

  const videoClipsById = useMemo(
    () => new Map(videoClips.map((c) => [c.id, c])),
    [videoClips]
  )

  const clipOrderIndex = useMemo(
    () => new Map(videoClips.map((c, idx) => [c.id, idx])),
    [videoClips]
  )

  const videoClipRanges = useMemo(
    () => getVideoClipRanges(videoClips, segments),
    [videoClips, segments]
  )

  const activeDrawPosition = useMemo(
    () => editedToProjectPosition(editedTime, segments),
    [editedTime, segments]
  )

  const activeClipAtPlayhead = useMemo(
    () =>
      activeDrawPosition.clipId
        ? videoClipsById.get(activeDrawPosition.clipId) ?? null
        : null,
    [activeDrawPosition.clipId, videoClipsById]
  )

  const activeClipLocalTime = useMemo(() => {
    if (!activeDrawPosition.clipId) return 0
    const start = videoClipRanges.get(activeDrawPosition.clipId)?.editedStart ?? 0
    return Math.max(0, editedTime - start)
  }, [activeDrawPosition.clipId, videoClipRanges, editedTime])

  const activeAssetDims = useMemo(() => {
    if (activeDrawPosition.assetId) {
      const a = assetsById[activeDrawPosition.assetId]
      if (a?.width && a?.height) return { width: a.width, height: a.height }
    }
    return videoMeta
  }, [activeDrawPosition.assetId, assetsById, videoMeta])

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

  const primaryAssetDims = useMemo(() => {
    const first = uniqueVideoAssets[0]
    if (first?.width && first?.height) {
      return { width: first.width, height: first.height }
    }
    return videoMeta
  }, [uniqueVideoAssets, videoMeta])

  const activeQualityMeta = useMemo(
    () =>
      PREVIEW_QUALITY_OPTIONS.find((q) => q.id === previewQuality) ??
      PREVIEW_QUALITY_OPTIONS[0],
    [previewQuality]
  )

  const previewDims = useMemo(
    () =>
      getOutputDimensions(
        primaryAssetDims.width,
        primaryAssetDims.height,
        framing.aspectRatio,
        activeQualityMeta.maxDim
      ),
    [
      primaryAssetDims.width,
      primaryAssetDims.height,
      framing.aspectRatio,
      activeQualityMeta.maxDim,
    ]
  )

  // Close compact player popovers on outside click or Escape
  useEffect(() => {
    if (openPopover === 'none') return
    const onDown = (ev: MouseEvent) => {
      if (
        popoverBarRef.current &&
        !popoverBarRef.current.contains(ev.target as Node)
      ) {
        setOpenPopover('none')
      }
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpenPopover('none')
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [openPopover])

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

  // Track exact rendered canvas pixel box for Transform & Crop overlays
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const syncRect = () => {
      setCanvasRect({
        left: canvas.offsetLeft,
        top: canvas.offsetTop,
        width: canvas.clientWidth,
        height: canvas.clientHeight,
      })
    }
    syncRect()
    const ro = new ResizeObserver(syncRect)
    ro.observe(canvas)
    if (canvas.parentElement) ro.observe(canvas.parentElement)
    window.addEventListener('resize', syncRect)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', syncRect)
    }
  }, [previewDims.width, previewDims.height, segments.length, isFullscreen])

  // Sync fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const toggleFullscreen = useCallback(() => {
    const el = stageContainerRef.current
    if (!el) return
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      el.requestFullscreen().catch(() => {})
    }
  }, [])

  // Merge live hover preview style (when hovering Aa swatches / animations)
  const effectiveCaptions = useMemo<CaptionSettings>(() => {
    if (!hoverPreviewStyle || selectedTextOverlayId) return captions
    return {
      ...captions,
      ...hoverPreviewStyle,
      positionX: captions.positionX,
      positionY: captions.positionY,
      enabled: true,
    }
  }, [captions, hoverPreviewStyle, selectedTextOverlayId])

  const effectiveTextOverlays = useMemo<TextOverlayClip[]>(() => {
    if (!hoverPreviewStyle || !selectedTextOverlayId) return textOverlays
    return textOverlays.map((ov) =>
      ov.id === selectedTextOverlayId
        ? {
            ...ov,
            style: {
              ...hoverPreviewStyle,
              positionX: ov.style.positionX,
              positionY: ov.style.positionY,
            },
          }
        : ov
    )
  }, [textOverlays, hoverPreviewStyle, selectedTextOverlayId])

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

  // Handle explicit seek requests — run strictly ONCE per unique seekRequest.nonce
  useEffect(() => {
    if (!seekRequest) return
    if (lastHandledSeekNonceRef.current === seekRequest.nonce) return
    lastHandledSeekNonceRef.current = seekRequest.nonce

    const clamped = Math.max(0, Math.min(totalDuration, seekRequest.editedTime))
    editedTimeRef.current = clamped
    lastReportedTimeRef.current = -1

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
    onTimeUpdateRef.current(clamped, pos.sourceTime, pos.assetId, pos.clipId)
  }, [seekRequest, totalDuration, segments, isPlaying, startAudioTrackNodesFrom])

  // Handle play / pause transitions
  useEffect(() => {
    if (!isPlaying) {
      pauseAllVideos()
      stopAllAudioTrackNodes()
      return
    }

    if (totalDuration <= 0.05) {
      onPlayingChangeRef.current(false)
      return
    }

    if (editedTimeRef.current >= totalDuration - 0.05) {
      editedTimeRef.current = 0
      lastReportedTimeRef.current = -1
    }

    lastWallClockRef.current = performance.now()
    startAudioTrackNodesFrom(editedTimeRef.current)

    const pos = editedToProjectPosition(editedTimeRef.current, segments)
    if (pos.assetId && pos.segment && !pos.segment.reverse) {
      const v = videoPoolRef.current.get(pos.assetId)
      if (v) {
        v.muted = muted || pos.segment.muted
        v.volume = Math.max(0, Math.min(1, pos.segment.volume))
        v.playbackRate = Math.max(0.15, Math.min(8, pos.instantSpeed))
        if ('preservesPitch' in v) {
          v.preservesPitch = pos.segment.preservePitch
        }
        if (Math.abs(v.currentTime - pos.sourceTime) > 0.08) {
          v.currentTime = pos.sourceTime
        }
        playingAssetIdRef.current = pos.assetId
        v.play().catch(() => {})
      }
    } else if (pos.segment?.reverse) {
      pauseAllVideos()
    }
  }, [
    isPlaying,
    totalDuration,
    segments,
    muted,
    pauseAllVideos,
    stopAllAudioTrackNodes,
    startAudioTrackNodesFrom,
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
            lastReportedTimeRef.current = totalDuration
            setEditedTime(totalDuration)
            onPlayingChangeRef.current(false)
          } else {
            editedTimeRef.current = nextEd
            if (Math.abs(nextEd - lastReportedTimeRef.current) >= 0.03) {
              lastReportedTimeRef.current = nextEd
              setEditedTime(nextEd)
              onTimeUpdateRef.current(nextEd, 0, null, null)
            }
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
          const hasRamp = Boolean(seg.rampPoints && seg.rampPoints.length >= 2)
          const targetRate = Math.max(0.15, Math.min(8, currentPos.instantSpeed))

          if (seg.reverse) {
            // Reverse playback steps cleanly via wall-clock and seeks backward
            if (activeVideo && !activeVideo.paused) activeVideo.pause()
            playingAssetIdRef.current = null
            const dt = Math.min(0.06, (now - (lastWallClockRef.current || now)) / 1000)
            const nextEd = Math.min(totalDuration, currentEd + dt)
            if (nextEd >= totalDuration - 0.005) {
              pauseAllVideos()
              stopAllAudioTrackNodes()
              editedTimeRef.current = totalDuration
              lastReportedTimeRef.current = totalDuration
              setEditedTime(totalDuration)
              onPlayingChangeRef.current(false)
              rafId = requestAnimationFrame(tick)
              return
            }
            // Capture outgoing tail frame if crossing a reverse clip boundary into a transition
            const nextPos = editedToProjectPosition(nextEd, segments)
            if (
              activeVideo &&
              nextPos.clipId &&
              nextPos.clipId !== seg.clipId
            ) {
              const nextClip = videoClipsById.get(nextPos.clipId)
              if (nextClip?.transitionIn && nextClip.transitionIn.id !== 'none') {
                if (!transOutCanvasRef.current) {
                  transOutCanvasRef.current = document.createElement('canvas')
                }
                const tc = transOutCanvasRef.current
                tc.width = previewDims.width
                tc.height = previewDims.height
                const tctx = tc.getContext('2d')
                const prevClip = videoClipsById.get(seg.clipId) ?? null
                if (tctx) {
                  const prevStart = videoClipRanges.get(seg.clipId)?.editedStart ?? 0
                  renderVideoLayerToCanvas(
                    tctx,
                    activeVideo,
                    seg,
                    framing,
                    currentEd,
                    prevClip,
                    Math.max(0, currentEd - prevStart),
                    lutsById,
                    colorCompareMode
                  )
                  transOutCapturedForClipRef.current = nextPos.clipId
                }
              }
            }
            currentEd = nextEd
            editedTimeRef.current = currentEd
            if (activeVideo && nextPos.assetId === seg.assetId) {
              if (Math.abs(activeVideo.currentTime - nextPos.sourceTime) > 0.015) {
                activeVideo.currentTime = Math.max(
                  0,
                  Math.min(activeVideo.duration || nextPos.sourceTime, nextPos.sourceTime)
                )
              }
            }
          } else {
            // Switch active video element if needed
            if (playingAssetIdRef.current !== seg.assetId) {
              pauseAllVideos()
              if (activeVideo) {
                activeVideo.muted = muted || seg.muted
                activeVideo.volume = Math.max(0, Math.min(1, seg.volume))
                activeVideo.playbackRate = targetRate
                if ('preservesPitch' in activeVideo) {
                  activeVideo.preservesPitch = seg.preservePitch
                }
                activeVideo.currentTime = currentPos.sourceTime
                playingAssetIdRef.current = seg.assetId
                activeVideo.play().catch(() => {})
              }
            }

            if (activeVideo && !activeVideo.paused && activeVideo.readyState >= 2) {
              activeVideo.muted = muted || seg.muted
              activeVideo.volume = Math.max(0, Math.min(1, seg.volume))
              if (Math.abs(activeVideo.playbackRate - targetRate) > 0.03) {
                activeVideo.playbackRate = targetRate
              }
              if ('preservesPitch' in activeVideo && activeVideo.preservesPitch !== seg.preservePitch) {
                activeVideo.preservesPitch = seg.preservePitch
              }
              const srcT = activeVideo.currentTime

              if (srcT >= seg.end - 0.025 * Math.max(1, targetRate)) {
                // Capture outgoing clip's tail frame right before crossing a cut with a transition
                const nextSegIdx = segments.findIndex((s) => s.id === seg.id) + 1
                if (nextSegIdx < segments.length) {
                  const nextSeg = segments[nextSegIdx]
                  const nextClip = videoClipsById.get(nextSeg.clipId)
                  if (
                    nextSeg.clipId !== seg.clipId &&
                    nextClip?.transitionIn &&
                    nextClip.transitionIn.id !== 'none'
                  ) {
                    if (!transOutCanvasRef.current) {
                      transOutCanvasRef.current = document.createElement('canvas')
                    }
                    const tc = transOutCanvasRef.current
                    tc.width = previewDims.width
                    tc.height = previewDims.height
                    const tctx = tc.getContext('2d')
                    const prevClip = videoClipsById.get(seg.clipId) ?? null
                    if (tctx) {
                      const prevStart = videoClipRanges.get(seg.clipId)?.editedStart ?? 0
                      renderVideoLayerToCanvas(
                        tctx,
                        activeVideo,
                        seg,
                        framing,
                        currentEd,
                        prevClip,
                        Math.max(0, currentEd - prevStart),
                        lutsById,
                        colorCompareMode
                      )
                      transOutCapturedForClipRef.current = nextSeg.clipId
                    }
                  }

                  currentEd = nextSeg.editedStart
                  editedTimeRef.current = currentEd
                  if (nextSeg.assetId === seg.assetId && !nextSeg.reverse) {
                    activeVideo.currentTime = nextSeg.start
                    activeVideo.playbackRate = Math.max(0.15, Math.min(8, nextSeg.speedRate))
                  } else {
                    pauseAllVideos()
                    if (!nextSeg.reverse) {
                      const nextVid = videoPoolRef.current.get(nextSeg.assetId)
                      if (nextVid) {
                        nextVid.muted = muted || nextSeg.muted
                        nextVid.volume = Math.max(0, Math.min(1, nextSeg.volume))
                        nextVid.playbackRate = Math.max(0.15, Math.min(8, nextSeg.speedRate))
                        nextVid.currentTime = nextSeg.start
                        playingAssetIdRef.current = nextSeg.assetId
                        nextVid.play().catch(() => {})
                      }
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
                  lastReportedTimeRef.current = totalDuration
                  setEditedTime(totalDuration)
                  onPlayingChangeRef.current(false)
                  rafId = requestAnimationFrame(tick)
                  return
                }
              } else if (srcT >= seg.start - 0.05) {
                if (!hasRamp && Math.abs(seg.speedRate - 1) < 0.005) {
                  currentEd = seg.editedStart + Math.max(0, srcT - seg.start)
                } else {
                  const edOff = mapSegmentSourceToEditedOffset(
                    srcT,
                    seg.start,
                    seg.end,
                    seg.clipSourceStart,
                    seg.clipSourceDuration,
                    seg.speedRate,
                    false,
                    seg.rampPoints
                  )
                  currentEd = seg.editedStart + edOff
                }
                editedTimeRef.current = currentEd
              }
            } else {
              // Fallback wall-clock advance while video buffers
              const dt = Math.min(0.05, (now - (lastWallClockRef.current || now)) / 1000)
              currentEd = Math.min(totalDuration, currentEd + dt)
              editedTimeRef.current = currentEd
            }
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
            lastReportedTimeRef.current = totalDuration
            setEditedTime(totalDuration)
            stopAllAudioTrackNodes()
            onPlayingChangeRef.current(false)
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
          const activeClip = drawPos.clipId
            ? videoClipsById.get(drawPos.clipId) ?? null
            : null
          const activeRange = drawPos.clipId
            ? videoClipRanges.get(drawPos.clipId)
            : undefined
          const clipStart = activeRange?.editedStart ?? 0
          const clipLocalTime = Math.max(0, currentEd - clipStart)

          // Live A -> B transition blending when inside incoming clip's transition window
          let transitionBlend: TransitionBlendInput | null = null
          if (
            activeClip?.transitionIn &&
            activeClip.transitionIn.id !== 'none' &&
            canvasMode !== 'crop'
          ) {
            const cIdx = clipOrderIndex.get(activeClip.id) ?? 0
            const prevClip = cIdx > 0 ? videoClips[cIdx - 1] : null
            const maxTransDur = Math.min(
              activeClip.transitionIn.duration,
              (activeRange?.duration ?? 1) * 0.8
            )
            if (prevClip && clipLocalTime < maxTransDur && maxTransDur > 0.05) {
              let fromFrame: CanvasImageSource | null = null
              // If previous clip uses a different video asset, render its live video element;
              // otherwise use the captured outgoing tail frame from crossing the cut.
              if (prevClip.assetId !== activeClip.assetId) {
                const prevVid = videoPoolRef.current.get(prevClip.assetId)
                if (prevVid && prevVid.readyState >= 2) {
                  if (!transOutCanvasRef.current) {
                    transOutCanvasRef.current = document.createElement('canvas')
                  }
                  const tc = transOutCanvasRef.current
                  if (tc.width !== previewDims.width || tc.height !== previewDims.height) {
                    tc.width = previewDims.width
                    tc.height = previewDims.height
                  }
                  const tctx = tc.getContext('2d')
                  if (tctx) {
                    renderVideoLayerToCanvas(
                      tctx,
                      prevVid,
                      null,
                      framing,
                      currentEd,
                      prevClip,
                      0,
                      lutsById,
                      colorCompareMode
                    )
                    fromFrame = tc
                  }
                }
              } else if (
                transOutCanvasRef.current &&
                transOutCapturedForClipRef.current === activeClip.id
              ) {
                fromFrame = transOutCanvasRef.current
              }

              if (fromFrame) {
                const rawP = Math.max(0, Math.min(1, clipLocalTime / maxTransDur))
                transitionBlend = {
                  fromFrame,
                  transitionId: activeClip.transitionIn.id,
                  progress: applyTransitionEasing(rawP, activeClip.transitionIn.easing),
                }
              }
            }
          }

          const hoverElapsed =
            hoverPreviewStyle && hoverStartMsRef.current !== null && !isPlaying
              ? ((now - hoverStartMsRef.current) / 1000) % 1.6
              : undefined
          renderCompositeFrame(
            ctx,
            vid,
            drawPos.sourceTime,
            drawPos.segment,
            groups,
            effectiveCaptions,
            framing,
            currentEd,
            effectiveTextOverlays,
            hoverElapsed,
            activeClip,
            clipLocalTime,
            canvasMode === 'crop',
            lutsById,
            colorCompareMode,
            transitionBlend
          )
        }
      }

      // Only push React state updates when time actually changes (avoids 60fps wasted re-renders)
      if (Math.abs(currentEd - lastReportedTimeRef.current) >= 0.025) {
        lastReportedTimeRef.current = currentEd
        setEditedTime(currentEd)
        onTimeUpdateRef.current(
          currentEd,
          drawPos.sourceTime,
          drawPos.assetId,
          drawPos.clipId
        )
      }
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
    effectiveCaptions,
    effectiveTextOverlays,
    hoverPreviewStyle,
    framing,
    canvasMode,
    lutsById,
    colorCompareMode,
    videoClips,
    videoClipsById,
    clipOrderIndex,
    videoClipRanges,
    pauseAllVideos,
    stopAllAudioTrackNodes,
  ])

  const hasVisibleCaptionAtTime = useCallback(
    (editedT: number): boolean => {
      if (!captions.enabled || segments.length === 0) return false
      const pos = editedToProjectPosition(editedT, segments)
      if (!pos.assetId) return false
      const groups = captionGroupsByAsset.get(pos.assetId)
      if (!groups || groups.length === 0) return false
      const sourceTime = pos.sourceTime
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i]
        const next = groups[i + 1]
        const effectiveStart = g.start - 0.03
        const effectiveEnd = next
          ? Math.min(g.end + 0.14, next.start - 0.01)
          : g.end + 0.14
        if (sourceTime >= effectiveStart && sourceTime <= effectiveEnd) {
          return true
        }
      }
      return false
    },
    [captions.enabled, segments, captionGroupsByAsset]
  )

  const canDragTextOnCanvas = useMemo(() => {
    if (segments.length === 0 || canvasMode !== 'select') return false
    const hasSelectedOverlay = Boolean(
      selectedTextOverlayId &&
        textOverlays.some(
          (ov) =>
            ov.id === selectedTextOverlayId &&
            editedTime >= ov.timelineStart &&
            editedTime <= ov.timelineEnd
        )
    )
    return hasSelectedOverlay || hasVisibleCaptionAtTime(editedTime)
  }, [
    segments.length,
    canvasMode,
    selectedTextOverlayId,
    textOverlays,
    editedTime,
    hasVisibleCaptionAtTime,
  ])

  // Drag-to-position directly on the canvas (single click still toggles Play/Pause)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || segments.length === 0) return
    e.stopPropagation()

    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    // Determine whether we're dragging the selected active Text Overlay or visible Auto Captions
    const activeOverlay = selectedTextOverlayId
      ? textOverlays.find(
          (ov) =>
            ov.id === selectedTextOverlayId &&
            editedTimeRef.current >= ov.timelineStart &&
            editedTimeRef.current <= ov.timelineEnd
        ) ?? null
      : null

    const canDragCaptions =
      !activeOverlay && hasVisibleCaptionAtTime(editedTimeRef.current)

    // If neither a text overlay nor a caption is visible right now, only handle click Play/Pause
    if (!activeOverlay && !canDragCaptions) {
      if (totalDuration > 0.05) {
        onPlayingChange(!isPlaying)
      }
      return
    }

    const startClientX = e.clientX
    const startClientY = e.clientY
    let didDrag = false

    const updateFromPointer = (clientX: number, clientY: number) => {
      let pctX = ((clientX - rect.left) / rect.width) * 100
      let pctY = ((clientY - rect.top) / rect.height) * 100
      pctX = Math.max(10, Math.min(90, pctX))
      pctY = Math.max(10, Math.min(90, pctY))

      const snapX = Math.abs(pctX - 50) < 2.2
      const snapY = Math.abs(pctY - 50) < 2.2
      if (snapX) pctX = 50
      if (snapY) pctY = 50

      setDragSnap({
        active: true,
        snapX,
        snapY,
        label: activeOverlay ? 'Moving Text Overlay' : 'Moving Captions',
      })

      if (activeOverlay) {
        onMoveTextOverlayPosition(activeOverlay.id, Math.round(pctX), Math.round(pctY))
      } else if (canDragCaptions) {
        onMoveCaptionPosition(Math.round(pctX), Math.round(pctY))
      }
    }

    const onMove = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY)
      if (!didDrag && dist > 4) {
        didDrag = true
      }
      if (didDrag) {
        updateFromPointer(ev.clientX, ev.clientY)
      }
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setDragSnap({ active: false, snapX: false, snapY: false, label: '' })
      if (!didDrag && totalDuration > 0.05) {
        onPlayingChange(!isPlaying)
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const jumpBySeconds = (delta: number) => {
    const nextEd = Math.max(0, Math.min(totalDuration, editedTimeRef.current + delta))
    editedTimeRef.current = nextEd
    lastReportedTimeRef.current = nextEd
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
      {/* Clean Minimal Module Header */}
      <div className="px-4 py-2 border-b border-[#222229] bg-black flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono-tech text-[11px] font-bold text-[#7F3AED]">
            02
          </span>
          <h2 className="font-display font-bold text-sm uppercase tracking-wider text-white truncate">
            Player — Timeline 01
          </h2>
        </div>

        {/* Compact Interactive Canvas Mode Pill */}
        <div className="flex items-center rounded-md overflow-hidden border border-[#222229] bg-[#0A0A0D] p-0.5 gap-0.5 shrink-0">
          {(
            [
              { id: 'select' as const, label: 'Select', icon: MousePointer2 },
              { id: 'transform' as const, label: 'Transform', icon: Move },
              { id: 'crop' as const, label: 'Crop', icon: Crop },
              { id: 'mask' as const, label: 'Mask', icon: Scan },
            ] as const
          ).map((m) => {
            const maskDisabled =
              m.id === 'mask' &&
              (!activeClipAtPlayhead?.mask ||
                activeClipAtPlayhead.mask.shape === 'none')
            return (
              <button
                key={m.id}
                type="button"
                disabled={
                  (segments.length === 0 && m.id !== 'select') || maskDisabled
                }
                onClick={() => onCanvasModeChange(m.id)}
                title={
                  maskDisabled
                    ? 'Pick a mask shape in Color → Mask first'
                    : `${m.label} mode`
                }
                aria-label={`${m.label} mode`}
                className={`px-2 py-1 rounded font-mono-tech text-[10px] font-bold uppercase inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-35 ${
                  canvasMode === m.id
                    ? m.id === 'crop'
                      ? 'bg-[#7F3AED] text-white'
                      : 'bg-[#C6FF34] text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <m.icon className="w-3.5 h-3.5" />
                <span className="hidden 2xl:inline">{m.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Offscreen Pooled Video Elements (kept mounted & non-display:none so Chromium decodes 4K smoothly) */}
      <div
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 w-px h-px opacity-0 pointer-events-none overflow-hidden"
      >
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

      {/* Pitch Black Canvas Stage (Fullscreen-capable — always dark for accurate video colors) */}
      <div
        ref={stageContainerRef}
        onClick={() => {
          if (totalDuration > 0.05) onPlayingChange(!isPlaying)
        }}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault()
            setPreviewZoom((z) =>
              Math.max(0.5, Math.min(3, Number((z + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2))))
            )
          }
        }}
        className="sc-preserve-dark flex-1 min-h-0 flex items-center justify-center bg-black p-3 cursor-pointer relative overflow-hidden"
      >
        {segments.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-10 rounded-xl border border-[#1E1E26] bg-[#07070A] max-w-sm w-full">
            <Film className="w-8 h-8 text-[#7F3AED] mb-3" />
            <div className="font-display font-bold text-sm uppercase tracking-wider text-white">
              Empty Timeline
            </div>
            <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
              Import media in the <strong className="text-[#C6FF34]">Media</strong> tab,
              then click the <strong className="text-[#C6FF34]">+</strong> button on a
              clip to add it to the timeline.
            </p>
          </div>
        ) : (
          <>
            <div
              className="relative flex items-center justify-center w-full h-full min-h-0 min-w-0 transition-transform duration-150 ease-out"
              style={{
                transform: previewZoom !== 1 ? `scale(${previewZoom})` : undefined,
                transformOrigin: 'center center',
              }}
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                title={
                  canDragTextOnCanvas
                    ? 'Click to play/pause • Drag to reposition captions or text'
                    : 'Click to play/pause'
                }
                className={`max-w-full max-h-full w-auto h-auto rounded-lg border border-[#262630] object-contain ${
                  canDragTextOnCanvas ? 'cursor-move' : 'cursor-pointer'
                }`}
                style={{
                  aspectRatio: `${previewDims.width} / ${previewDims.height}`,
                }}
              />

              {/* Non-destructive Social Media Safe-Zone Overlay */}
              {socialPreview !== 'none' && canvasRect.width > 0 && canvasRect.height > 0 && (
                <div
                  className="pointer-events-none absolute overflow-hidden rounded-lg"
                  style={{
                    left: canvasRect.left,
                    top: canvasRect.top,
                    width: canvasRect.width,
                    height: canvasRect.height,
                  }}
                >
                  <SocialSafeZoneOverlay platform={socialPreview} />
                </div>
              )}

              {/* Interactive Transform & Crop Gizmos */}
              {(canvasMode === 'transform' || canvasMode === 'crop') &&
                activeClipAtPlayhead && (
                  <CanvasTransformOverlay
                    mode={canvasMode}
                    canvasRect={canvasRect}
                    canvasWidth={previewDims.width}
                    canvasHeight={previewDims.height}
                    sourceWidth={activeAssetDims.width}
                    sourceHeight={activeAssetDims.height}
                    activeClip={activeClipAtPlayhead}
                    activeSegment={activeDrawPosition.segment}
                    clipLocalTime={activeClipLocalTime}
                    framing={framing}
                    onUpdateVideoClip={onUpdateVideoClip}
                    onExitMode={() => onCanvasModeChange('select')}
                  />
                )}

              {/* Interactive Mask Gizmo */}
              {canvasMode === 'mask' && activeClipAtPlayhead && (
                <CanvasMaskOverlay
                  canvasRect={canvasRect}
                  activeClip={activeClipAtPlayhead}
                  onUpdateVideoClip={onUpdateVideoClip}
                  onExitMode={() => onCanvasModeChange('select')}
                />
              )}

              {/* Subtle center alignment snap guides while dragging */}
              {dragSnap.active && (
                <div className="pointer-events-none absolute inset-0">
                  {dragSnap.snapX && (
                    <div className="absolute top-0 bottom-0 left-1/2 w-px bg-[#C6FF34]/80" />
                  )}
                  {dragSnap.snapY && (
                    <div className="absolute left-0 right-0 top-1/2 h-px bg-[#C6FF34]/80" />
                  )}
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/85 border border-[#C6FF34] font-mono-tech text-[9px] uppercase text-[#C6FF34] inline-flex items-center gap-1">
                    <Move className="w-3 h-3" />
                    {dragSnap.label}
                  </div>
                </div>
              )}
            </div>

            {previewZoom !== 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setPreviewZoom(1)
                }}
                title="Reset player zoom to 100%"
                className="absolute top-3 right-3 px-2 py-1 rounded-md bg-black/80 border border-white/20 hover:border-[#C6FF34] font-mono-tech text-[10px] text-[#C6FF34] cursor-pointer"
              >
                {Math.round(previewZoom * 100)}% • Reset
              </button>
            )}

            {!isPlaying && !dragSnap.active && canvasMode === 'select' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-[#C6FF34] text-black flex items-center justify-center border-2 border-black shadow-xl">
                  <Play className="w-6 h-6 ml-0.5 fill-black" />
                </div>
              </div>
            )}

            {/* Floating Fullscreen Exit / Play Bar */}
            {isFullscreen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-5 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-2 rounded-xl bg-black/90 border border-[#2A2A34] shadow-2xl"
              >
                <button
                  type="button"
                  onClick={() => onPlayingChange(!isPlaying)}
                  className="px-3 py-1 rounded-md bg-[#C6FF34] text-black font-mono-tech text-xs font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5 fill-black" /> : <Play className="w-3.5 h-3.5 fill-black" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <span className="font-mono-tech text-xs text-zinc-300 px-1">
                  {formatTime(editedTime)} / {formatTime(totalDuration)}
                </span>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="p-1.5 rounded-md border border-[#2A2A34] hover:border-[#C6FF34] text-zinc-200 cursor-pointer"
                  title="Exit fullscreen (Esc)"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Compact Single-Row Transport Deck */}
      <div className="px-3 py-2 border-t border-[#222229] bg-black space-y-2 shrink-0">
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
            lastReportedTimeRef.current = nextEd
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

        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={totalDuration <= 0.05}
              onClick={() => jumpBySeconds(-3)}
              title="Back 3s"
              className="h-7 w-7 rounded-md border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white disabled:opacity-35 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <SkipBack className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={totalDuration <= 0.05}
              onClick={() => onPlayingChange(!isPlaying)}
              title="Play / Pause (Space)"
              className="h-7 w-8 rounded-md bg-[#C6FF34] hover:bg-white disabled:opacity-40 text-black flex items-center justify-center transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-black" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
              )}
            </button>
            <button
              type="button"
              disabled={totalDuration <= 0.05}
              onClick={() => jumpBySeconds(3)}
              title="Forward 3s"
              className="h-7 w-7 rounded-md border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white disabled:opacity-35 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <SkipForward className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? 'Unmute' : 'Mute'}
              className="h-7 w-7 rounded-md border border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-3 h-3 text-[#7F3AED]" />
              ) : (
                <Volume2 className="w-3 h-3" />
              )}
            </button>
            <div className="font-mono-tech text-[10px] pl-1 whitespace-nowrap">
              <span className="text-[#C6FF34] font-bold">
                {formatTime(editedTime)}
              </span>
              <span className="text-zinc-500"> / {formatTime(totalDuration)}</span>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* CapCut-Style Compact Player Utility Strip with Popovers */}
            <div
              ref={popoverBarRef}
              className="relative flex items-center gap-1"
            >
              {/* 1. Social Media Safe-Zone Preview (TikTok / Shorts / Reels) */}
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((p) => (p === 'social' ? 'none' : 'social'))
                }
                title="Preview safe zones for social media"
                aria-label="Social media preview"
                className={`relative h-7 w-7 rounded-md border inline-flex items-center justify-center transition-colors cursor-pointer ${
                  openPopover === 'social' || socialPreview !== 'none'
                    ? 'border-[#C6FF34] bg-[#C6FF34]/12 text-[#C6FF34]'
                    : 'border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white'
                }`}
              >
                <Music2 className="w-3.5 h-3.5" />
                {socialPreview !== 'none' && (
                  <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#C6FF34] border border-black" />
                )}
              </button>

              {/* 2. Preview Quality Dropdown Trigger */}
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((p) => (p === 'quality' ? 'none' : 'quality'))
                }
                title={`Preview quality: ${activeQualityMeta.label}`}
                className={`h-7 px-2 rounded-md border font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
                  openPopover === 'quality'
                    ? 'border-[#C6FF34] bg-[#C6FF34]/12 text-[#C6FF34]'
                    : 'border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-200 hover:text-white'
                }`}
              >
                {activeQualityMeta.shortLabel}
              </button>

              {/* 3. Player Canvas Zoom Trigger */}
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((p) => (p === 'zoom' ? 'none' : 'zoom'))
                }
                title={`Player zoom (${Math.round(previewZoom * 100)}%)`}
                aria-label="Player zoom"
                className={`h-7 w-7 rounded-md border inline-flex items-center justify-center transition-colors cursor-pointer ${
                  openPopover === 'zoom' || previewZoom !== 1
                    ? 'border-[#C6FF34] bg-[#C6FF34]/12 text-[#C6FF34]'
                    : 'border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-300 hover:text-white'
                }`}
              >
                <ScanSearch className="w-3.5 h-3.5" />
              </button>

              {/* 4. Compact Aspect Ratio Trigger */}
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((p) => (p === 'ratio' ? 'none' : 'ratio'))
                }
                title="Canvas aspect ratio"
                className={`h-7 px-2 rounded-md border font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
                  openPopover === 'ratio'
                    ? 'border-[#C6FF34] bg-[#C6FF34]/12 text-[#C6FF34]'
                    : 'border-[#222229] bg-[#0A0A0D] hover:border-white text-zinc-200 hover:text-white'
                }`}
              >
                {framing.aspectRatio === 'original' ? 'Ratio' : framing.aspectRatio}
              </button>

              {/* 5. Fullscreen Toggle */}
              <button
                type="button"
                disabled={segments.length === 0}
                onClick={toggleFullscreen}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
                className="h-7 w-7 rounded-md border border-[#222229] bg-[#0A0A0D] hover:border-[#C6FF34] text-zinc-300 hover:text-[#C6FF34] disabled:opacity-35 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>

              {/* Shared Right-Anchored Popovers (stay cleanly inside the Player bounds at any width) */}
              {openPopover === 'social' && (
                <div className="absolute bottom-full right-0 mb-2 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-[#2A2A34] bg-[#14141B] shadow-2xl p-1.5 z-40">
                  <div className="px-2.5 pt-1.5 pb-1">
                    <div className="text-xs font-semibold text-white">
                      Preview your video for social media
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Overlay only — never baked into export
                    </div>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    {SOCIAL_PREVIEW_OPTIONS.map((opt) => {
                      const active = socialPreview === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSocialPreview(opt.id)
                            setOpenPopover('none')
                          }}
                          className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#C6FF34]/15 text-[#C6FF34]'
                              : 'text-zinc-200 hover:bg-[#1E1E28]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <opt.icon className="w-3.5 h-3.5" />
                            {opt.label}
                          </span>
                          {active && <Check className="w-3.5 h-3.5" />}
                        </button>
                      )
                    })}
                  </div>
                  <div className="my-1 border-t border-[#22222B]" />
                  <button
                    type="button"
                    onClick={() => {
                      setSocialPreview('none')
                      setOpenPopover('none')
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-xs transition-colors cursor-pointer ${
                      socialPreview === 'none'
                        ? 'text-[#C6FF34]'
                        : 'text-zinc-300 hover:bg-[#1E1E28]'
                    }`}
                  >
                    <span>None</span>
                    {socialPreview === 'none' && <Check className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}

              {openPopover === 'quality' && (
                <div className="absolute bottom-full right-0 mb-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-[#2A2A34] bg-[#14141B] shadow-2xl p-1.5 z-40 space-y-0.5">
                  {PREVIEW_QUALITY_OPTIONS.map((q) => {
                    const active = previewQuality === q.id
                    const size = getOutputDimensions(
                      primaryAssetDims.width, primaryAssetDims.height, framing.aspectRatio, q.maxDim
                    )
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setPreviewQuality(q.id)
                          setOpenPopover('none')
                        }}
                        className={`w-full px-2.5 py-2 rounded-lg flex items-start gap-2 text-left transition-colors cursor-pointer ${
                          active ? 'bg-[#C6FF34]/12' : 'hover:bg-[#1E1E28]'
                        }`}
                      >
                        <span className="w-3.5 pt-0.5 shrink-0 text-[#C6FF34]">
                          {active && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-white">
                            {q.label} · {size.width} × {size.height}
                          </span>
                          <span className="block text-[10px] text-zinc-400 leading-snug">
                            {q.desc}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}

              {openPopover === 'zoom' && (
                <div className="absolute bottom-full right-0 mb-2 w-56 max-w-[calc(100vw-2rem)] rounded-xl border border-[#2A2A34] bg-[#14141B] shadow-2xl px-3 py-2.5 z-40 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))
                    }
                    title="Zoom out"
                    className="p-1 text-zinc-300 hover:text-[#C6FF34] cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="range"
                    min={0.5}
                    max={3}
                    step={0.05}
                    value={previewZoom}
                    onChange={(e) => setPreviewZoom(Number(e.target.value))}
                    className="flex-1 h-1 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))
                    }
                    title="Zoom in"
                    className="p-1 text-zinc-300 hover:text-[#C6FF34] cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewZoom(1)}
                    title="Reset to 100%"
                    className="font-mono-tech text-[10px] text-zinc-300 hover:text-[#C6FF34] w-9 text-right cursor-pointer"
                  >
                    {Math.round(previewZoom * 100)}%
                  </button>
                </div>
              )}

              {openPopover === 'ratio' && (
                <div className="absolute bottom-full right-0 mb-2 w-44 rounded-xl border border-[#2A2A34] bg-[#14141B] shadow-2xl p-1.5 z-40">
                  {RATIO_GROUPS.map((group, gIdx) => (
                    <div key={gIdx}>
                      {gIdx > 0 && (
                        <div className="my-1 border-t border-[#22222B]" />
                      )}
                      {group.map((r) => {
                        const active = framing.aspectRatio === r.id
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              onAspectRatioChange(r.id)
                              setOpenPopover('none')
                            }}
                            className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#C6FF34]/15 text-[#C6FF34]'
                                : 'text-zinc-200 hover:bg-[#1E1E28]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2">
                              <span className="w-3 inline-flex justify-center">
                                {active && <Check className="w-3 h-3" />}
                              </span>
                              {r.label}
                            </span>
                            {r.rectW > 0 && (
                              <span
                                className={`border rounded-[2px] ${
                                  active ? 'border-[#C6FF34]' : 'border-zinc-500'
                                }`}
                                style={{
                                  width: `${r.rectW}px`,
                                  height: `${r.rectH}px`,
                                }}
                              />
                            )}
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
