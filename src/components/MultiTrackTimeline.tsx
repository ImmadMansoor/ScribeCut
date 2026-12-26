import {
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Film,
  Maximize2,
  Music,
  Play,
  Redo2,
  Scissors,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  computeTimelineHighlights,
  getProjectDuration,
  getVideoClipRanges,
  slicePeaksForRange,
  type TimelineMarkerHighlight,
} from '../engine/multiTrack'
import { formatTime } from '../engine/timeline'
import {
  groupKeyframesByTime,
  KEYFRAME_PROPERTY_LABELS,
} from '../engine/transformEngine'
import type {
  AudioClip,
  MediaAsset,
  ProjectSegment,
  SelectedTimelineItem,
  TextOverlayClip,
  VideoClip,
} from '../types/editor'

interface MultiTrackTimelineProps {
  videoClips: VideoClip[]
  audioClips: AudioClip[]
  textOverlays: TextOverlayClip[]
  assetsById: Record<string, MediaAsset>
  segments: ProjectSegment[]
  currentEditedTime: number
  selectedItem: SelectedTimelineItem | null
  panelHeight: number
  canUndo: boolean
  canRedo: boolean
  onSeekEdited: (editedTime: number) => void
  onSelectItem: (item: SelectedTimelineItem | null) => void
  onSplitAtPlayhead: () => void
  onDeleteSelected: () => void
  onMoveVideoClip: (clipId: string, direction: -1 | 1) => void
  onTrimVideoClip: (clipId: string, edge: 'start' | 'end', deltaSec: number) => void
  onMoveAudioClip: (clipId: string, newTimelineStart: number) => void
  onTrimAudioClip: (clipId: string, edge: 'start' | 'end', deltaSec: number) => void
  onMoveTextOverlay: (clipId: string, newStart: number, newEnd: number) => void
  onTrimTextOverlay: (clipId: string, edge: 'start' | 'end', deltaSec: number) => void
  onMoveClipKeyframe?: (
    kind: 'video' | 'text',
    clipId: string,
    oldLocalTime: number,
    newLocalTime: number
  ) => void
  onSelectTransitionCut?: (incomingClipId: string) => void
  onCutHighlightToken: (assetId: string, tokenId: string) => void
  onIgnoreHighlightToken: (assetId: string, tokenId: string) => void
  onPreviewHighlightToken: (highlight: TimelineMarkerHighlight) => void
  onUndo: () => void
  onRedo: () => void
}

const MIN_PX_PER_SEC = 20
const MAX_PX_PER_SEC = 240
const TRACK_LABEL_WIDTH = 72

function computeRulerStep(pxPerSec: number): number {
  if (pxPerSec >= 140) return 0.5
  if (pxPerSec >= 75) return 1
  if (pxPerSec >= 40) return 2
  if (pxPerSec >= 24) return 5
  return 10
}

export function MultiTrackTimeline({
  videoClips,
  audioClips,
  textOverlays,
  assetsById,
  segments,
  currentEditedTime,
  selectedItem,
  panelHeight,
  canUndo,
  canRedo,
  onSeekEdited,
  onSelectItem,
  onSplitAtPlayhead,
  onDeleteSelected,
  onMoveVideoClip,
  onTrimVideoClip,
  onMoveAudioClip,
  onTrimAudioClip,
  onMoveTextOverlay,
  onTrimTextOverlay,
  onMoveClipKeyframe,
  onSelectTransitionCut,
  onCutHighlightToken,
  onIgnoreHighlightToken,
  onPreviewHighlightToken,
  onUndo,
  onRedo,
}: MultiTrackTimelineProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const tracksAreaRef = useRef<HTMLDivElement>(null)
  const closePopoverTimerRef = useRef<number | null>(null)

  const [pxPerSec, setPxPerSec] = useState(64)
  const [showHighlights, setShowHighlights] = useState(true)
  const [activeHighlight, setActiveHighlight] = useState<{
    item: TimelineMarkerHighlight
    x: number
    locked: boolean
  } | null>(null)

  const totalDuration = useMemo(
    () => getProjectDuration(segments, audioClips),
    [segments, audioClips]
  )

  const displayDuration = Math.max(10, totalDuration + 2)
  const timelineWidth = Math.max(640, Math.ceil(displayDuration * pxPerSec))

  const videoClipRanges = useMemo(
    () => getVideoClipRanges(videoClips, segments),
    [videoClips, segments]
  )

  const highlights = useMemo(
    () =>
      showHighlights
        ? computeTimelineHighlights(videoClips, assetsById, segments).filter(
            (h) => !h.deleted
          )
        : [],
    [showHighlights, videoClips, assetsById, segments]
  )

  const activeHighlightStillExists = useMemo(() => {
    if (!activeHighlight) return null
    const fresh = highlights.find((h) => h.id === activeHighlight.item.id)
    return fresh ? { ...activeHighlight, item: fresh } : null
  }, [activeHighlight, highlights])

  useEffect(() => {
    return () => {
      if (closePopoverTimerRef.current) {
        window.clearTimeout(closePopoverTimerRef.current)
      }
    }
  }, [])

  const scheduleClosePopover = () => {
    if (closePopoverTimerRef.current) {
      window.clearTimeout(closePopoverTimerRef.current)
    }
    closePopoverTimerRef.current = window.setTimeout(() => {
      setActiveHighlight((prev) => (prev && !prev.locked ? null : prev))
    }, 220)
  }

  const cancelClosePopover = () => {
    if (closePopoverTimerRef.current) {
      window.clearTimeout(closePopoverTimerRef.current)
      closePopoverTimerRef.current = null
    }
  }

  const handleFitZoom = () => {
    const viewportW = (scrollContainerRef.current?.clientWidth ?? 800) - 24
    if (totalDuration <= 0.2) {
      setPxPerSec(64)
      return
    }
    const ideal = Math.max(
      MIN_PX_PER_SEC,
      Math.min(MAX_PX_PER_SEC, Math.floor(viewportW / (totalDuration + 1)))
    )
    setPxPerSec(ideal)
  }

  const seekFromClientX = (clientX: number) => {
    const area = tracksAreaRef.current
    if (!area) return
    const rect = area.getBoundingClientRect()
    const x = Math.max(0, clientX - rect.left)
    const time = Math.max(0, Math.min(Math.max(0, totalDuration), x / pxPerSec))
    onSeekEdited(time)
  }

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    setActiveHighlight(null)
    seekFromClientX(e.clientX)

    const onMove = (ev: PointerEvent) => seekFromClientX(ev.clientX)
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startVideoTrimDrag = (
    e: React.PointerEvent,
    clipId: string,
    edge: 'start' | 'end'
  ) => {
    e.stopPropagation()
    e.preventDefault()
    let lastX = e.clientX

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - lastX
      if (Math.abs(dx) < 2) return
      lastX = ev.clientX
      onTrimVideoClip(clipId, edge, dx / pxPerSec)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startAudioMoveDrag = (e: React.PointerEvent, clip: AudioClip) => {
    e.stopPropagation()
    if (e.button !== 0) return
    onSelectItem({ kind: 'audio', id: clip.id })
    const startX = e.clientX
    const origStart = clip.timelineStart

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const nextStart = Math.max(0, origStart + dx / pxPerSec)
      onMoveAudioClip(clip.id, nextStart)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startAudioTrimDrag = (
    e: React.PointerEvent,
    clipId: string,
    edge: 'start' | 'end'
  ) => {
    e.stopPropagation()
    e.preventDefault()
    let lastX = e.clientX

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - lastX
      if (Math.abs(dx) < 2) return
      lastX = ev.clientX
      onTrimAudioClip(clipId, edge, dx / pxPerSec)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startTextMoveDrag = (e: React.PointerEvent, clip: TextOverlayClip) => {
    e.stopPropagation()
    if (e.button !== 0) return
    onSelectItem({ kind: 'text', id: clip.id })
    const startX = e.clientX
    const origStart = clip.timelineStart
    const dur = Math.max(0.25, clip.timelineEnd - clip.timelineStart)

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const nextStart = Math.max(0, origStart + dx / pxPerSec)
      onMoveTextOverlay(clip.id, nextStart, nextStart + dur)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startTextTrimDrag = (
    e: React.PointerEvent,
    clipId: string,
    edge: 'start' | 'end'
  ) => {
    e.stopPropagation()
    e.preventDefault()
    let lastX = e.clientX

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - lastX
      if (Math.abs(dx) < 2) return
      lastX = ev.clientX
      onTrimTextOverlay(clipId, edge, dx / pxPerSec)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const startKeyframeDiamondDrag = (
    e: React.PointerEvent,
    kind: 'video' | 'text',
    clipId: string,
    clipEditedStart: number,
    clipDuration: number,
    kfLocalTime: number
  ) => {
    e.stopPropagation()
    e.preventDefault()
    onSelectItem({ kind, id: clipId })
    onSeekEdited(clipEditedStart + kfLocalTime)

    const startX = e.clientX
    let currentLocalTime = kfLocalTime

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX
      const nextLocal = Math.max(
        0,
        Math.min(clipDuration, Math.round((kfLocalTime + dx / pxPerSec) * 100) / 100)
      )
      if (Math.abs(nextLocal - currentLocalTime) >= 0.01) {
        onMoveClipKeyframe?.(kind, clipId, currentLocalTime, nextLocal)
        currentLocalTime = nextLocal
        onSeekEdited(clipEditedStart + nextLocal)
      }
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const rulerStep = computeRulerStep(pxPerSec)
  const ticks: number[] = []
  for (let t = 0; t <= displayDuration; t += rulerStep) {
    ticks.push(Math.round(t * 10) / 10)
  }

  const selectedVideoIdx =
    selectedItem?.kind === 'video'
      ? videoClips.findIndex((c) => c.id === selectedItem.id)
      : -1

  const playheadX = currentEditedTime * pxPerSec
  const textRowH = 30
  const trackRowH = Math.max(
    34,
    Math.min(62, Math.floor((panelHeight - 66 - textRowH) / 2))
  )

  return (
    <div
      className="bg-[#050507] flex flex-col overflow-hidden select-none relative"
      style={{ height: `${panelHeight}px` }}
      onClick={() => setActiveHighlight(null)}
    >
      {/* Clean CapCut-Style Timeline Toolbar */}
      <div className="h-9 px-3 border-b border-[#1E1E26] bg-black flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono-tech text-[10px] font-bold text-[#7F3AED] mr-0.5">
            04
          </span>
          <span className="font-display font-bold text-[11px] uppercase tracking-wider text-white mr-2 hidden sm:inline">
            Timeline
          </span>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-md border border-[#222229] bg-[#0A0A0E] hover:border-white text-zinc-300 disabled:opacity-30 cursor-pointer transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded-md border border-[#222229] bg-[#0A0A0E] hover:border-white text-zinc-300 disabled:opacity-30 cursor-pointer transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-[#222229] mx-0.5" />

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            disabled={videoClips.length === 0 && audioClips.length === 0}
            title="Split clip at playhead (S)"
            className="px-2 py-1 rounded-md border border-[#2A2A34] bg-[#0D0D12] hover:border-[#C6FF34] text-white disabled:opacity-35 font-mono-tech text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Scissors className="w-3 h-3 text-[#C6FF34]" />
            Split
          </button>

          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={!selectedItem}
            title="Delete selected clip (Del)"
            className="px-2 py-1 rounded-md border border-[#2A2A34] bg-[#0D0D12] hover:border-rose-500 text-zinc-200 hover:text-rose-400 disabled:opacity-35 font-mono-tech text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3 h-3" />
            <span className="hidden md:inline">Delete</span>
          </button>

          {selectedVideoIdx !== -1 && videoClips.length > 1 && (
            <div className="flex items-center gap-0.5 ml-0.5">
              <button
                type="button"
                disabled={selectedVideoIdx === 0}
                onClick={() => onMoveVideoClip(videoClips[selectedVideoIdx].id, -1)}
                title="Move video clip earlier"
                className="p-1 rounded-md border border-[#222229] bg-[#0A0A0E] hover:border-white text-zinc-300 disabled:opacity-30 cursor-pointer"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={selectedVideoIdx === videoClips.length - 1}
                onClick={() => onMoveVideoClip(videoClips[selectedVideoIdx].id, 1)}
                title="Move video clip later"
                className="p-1 rounded-md border border-[#222229] bg-[#0A0A0E] hover:border-white text-zinc-300 disabled:opacity-30 cursor-pointer"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowHighlights((v) => !v)}
            title="Show/hide highlighted filler words & silences on timeline"
            className={`px-2 py-1 rounded-md border font-mono-tech text-[10px] uppercase inline-flex items-center gap-1 transition-colors cursor-pointer ml-1 ${
              showHighlights
                ? 'border-[#7F3AED] bg-[#7F3AED]/20 text-[#C6FF34]'
                : 'border-[#222229] bg-[#0A0A0E] text-zinc-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span className="hidden lg:inline">Fillers</span>
            <span>({highlights.length})</span>
          </button>
        </div>

        {/* Right: Zoom Controls + Timecode */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setPxPerSec((z) => Math.max(MIN_PX_PER_SEC, Math.round(z * 0.78)))
              }
              title="Zoom out timeline"
              className="p-1 rounded-md border border-[#222229] hover:border-white text-zinc-400 hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <input
              type="range"
              min={MIN_PX_PER_SEC}
              max={MAX_PX_PER_SEC}
              value={pxPerSec}
              onChange={(e) => setPxPerSec(Number(e.target.value))}
              className="w-16 sm:w-24 cursor-pointer"
              aria-label="Timeline zoom"
            />
            <button
              type="button"
              onClick={() =>
                setPxPerSec((z) => Math.min(MAX_PX_PER_SEC, Math.round(z * 1.25)))
              }
              title="Zoom in timeline"
              className="p-1 rounded-md border border-[#222229] hover:border-white text-zinc-400 hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleFitZoom}
              title="Fit project to timeline"
              className="p-1 rounded-md border border-[#222229] hover:border-[#C6FF34] text-zinc-400 hover:text-[#C6FF34] cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>

          <span className="font-mono-tech text-[11px] text-zinc-400 hidden sm:inline">
            <span className="text-[#C6FF34] font-bold">
              {formatTime(currentEditedTime)}
            </span>{' '}
            / {formatTime(totalDuration)}
          </span>
        </div>
      </div>

      {/* Tracks Viewport */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Sticky Track Headers */}
        <div
          className="shrink-0 bg-black border-r border-[#1E1E26] flex flex-col"
          style={{ width: `${TRACK_LABEL_WIDTH}px` }}
        >
          <div className="h-6 border-b border-[#1A1A22] px-2 flex items-center font-mono-tech text-[9px] uppercase text-zinc-500">
            TIME
          </div>
          <div
            className="border-b border-[#1A1A22] px-2 flex items-center gap-1.5 font-mono-tech text-[10px] text-amber-300"
            style={{ height: `${textRowH}px` }}
          >
            <Type className="w-3 h-3 text-amber-400 shrink-0" />
            <span>T1</span>
          </div>
          <div
            className="border-b border-[#1A1A22] px-2 flex items-center gap-1.5 font-mono-tech text-[10px] text-zinc-200"
            style={{ height: `${trackRowH}px` }}
          >
            <Film className="w-3.5 h-3.5 text-[#C6FF34] shrink-0" />
            <span>V1</span>
          </div>
          <div
            className="px-2 flex items-center gap-1.5 font-mono-tech text-[10px] text-zinc-300"
            style={{ height: `${trackRowH}px` }}
          >
            <Music className="w-3.5 h-3.5 text-[#7F3AED] shrink-0" />
            <span>A1</span>
          </div>
        </div>

        {/* Scrollable Ruler + Tracks */}
        <div
          ref={scrollContainerRef}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden relative bg-[#07070A]"
        >
          <div
            ref={tracksAreaRef}
            className="relative h-full"
            style={{ width: `${timelineWidth}px` }}
          >
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="h-6 border-b border-[#1E1E26] bg-[#0B0B0F] relative cursor-ew-resize"
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  className="absolute top-0 bottom-0 border-l border-[#24242E] pl-1 flex items-center pointer-events-none"
                  style={{ left: `${t * pxPerSec}px` }}
                >
                  <span className="font-mono-tech text-[9px] text-zinc-500">
                    {formatTime(t)}
                  </span>
                </div>
              ))}
            </div>

            {/* Track T1: Standalone Text Overlays */}
            <div
              className="relative border-b border-[#1A1A22] bg-[#09090D]"
              style={{ height: `${textRowH}px` }}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  seekFromClientX(e.clientX)
                }
              }}
            >
              {textOverlays.length === 0 ? (
                <div className="absolute inset-y-1 left-3 right-3 max-w-md flex items-center px-2 font-mono-tech text-[9px] uppercase tracking-wider text-zinc-600 pointer-events-none">
                  Text Track — Add titles &amp; callouts from the Text tab
                </div>
              ) : (
                textOverlays.map((clip) => {
                  const dur = Math.max(0.25, clip.timelineEnd - clip.timelineStart)
                  const leftPx = clip.timelineStart * pxPerSec
                  const widthPx = Math.max(24, dur * pxPerSec)
                  const isSelected =
                    selectedItem?.kind === 'text' && selectedItem.id === clip.id

                  return (
                    <div
                      key={clip.id}
                      onPointerDown={(e) => startTextMoveDrag(e, clip)}
                      style={{
                        left: `${leftPx}px`,
                        width: `${widthPx}px`,
                      }}
                      className={`absolute top-0.5 bottom-0.5 rounded-md overflow-hidden border transition-colors cursor-grab active:cursor-grabbing flex items-center px-2 ${
                        isSelected
                          ? 'border-[#C6FF34] bg-amber-500/30 z-10 shadow-[0_0_0_1px_rgba(198,255,52,0.35)]'
                          : 'border-amber-500/45 bg-amber-500/15 hover:border-amber-400'
                      }`}
                    >
                      <span className="font-mono-tech text-[9px] font-bold text-amber-100 truncate">
                        {clip.text || 'Text'}
                      </span>

                      {/* Keyframe Diamond Markers on Track T1 */}
                      {groupKeyframesByTime(clip.keyframes).map((kfGroup) => {
                        const kfLeft = Math.max(
                          4,
                          Math.min(widthPx - 6, kfGroup.time * pxPerSec)
                        )
                        const isAtHead =
                          Math.abs(
                            clip.timelineStart + kfGroup.time - currentEditedTime
                          ) <= 0.06
                        return (
                          <button
                            key={kfGroup.time}
                            type="button"
                            onPointerDown={(e) =>
                              startKeyframeDiamondDrag(
                                e,
                                'text',
                                clip.id,
                                clip.timelineStart,
                                dur,
                                kfGroup.time
                              )
                            }
                            style={{ left: `${kfLeft}px` }}
                            title={`Keyframe @ ${formatTime(kfGroup.time)} (${kfGroup.properties
                              .map((p) => KEYFRAME_PROPERTY_LABELS[p])
                              .join(', ')}) — drag to move`}
                            className={`absolute bottom-1 -translate-x-1/2 w-2 h-2 rotate-45 border border-black z-30 cursor-ew-resize transition-transform hover:scale-125 ${
                              isAtHead ? 'bg-[#C6FF34]' : 'bg-amber-300'
                            }`}
                          />
                        )
                      })}

                      <div
                        onPointerDown={(e) => startTextTrimDrag(e, clip.id, 'start')}
                        title="Drag to trim text start"
                        className="absolute inset-y-0 left-0 w-1.5 bg-amber-400/0 hover:bg-[#C6FF34] cursor-ew-resize z-20"
                      />
                      <div
                        onPointerDown={(e) => startTextTrimDrag(e, clip.id, 'end')}
                        title="Drag to trim text end"
                        className="absolute inset-y-0 right-0 w-1.5 bg-amber-400/0 hover:bg-[#C6FF34] cursor-ew-resize z-20"
                      />
                    </div>
                  )
                })
              )}
            </div>

            {/* Track V1: Video Clips + Highlighted Filler / Silence Zones */}
            <div
              className="relative border-b border-[#1A1A22]"
              style={{ height: `${trackRowH}px` }}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  seekFromClientX(e.clientX)
                }
              }}
            >
              {videoClips.length === 0 ? (
                <div className="absolute inset-y-1.5 left-3 right-3 max-w-md rounded-lg border border-dashed border-[#262632] bg-[#0B0B10] flex items-center px-3 font-mono-tech text-[10px] uppercase tracking-wider text-zinc-500 pointer-events-none">
                  Import videos in Media tab or drop clips here to start building your timeline
                </div>
              ) : (
                videoClips.map((clip) => {
                  const range = videoClipRanges.get(clip.id)
                  if (!range || range.duration <= 0) return null
                  const asset = assetsById[clip.assetId]
                  const leftPx = range.editedStart * pxPerSec
                  const widthPx = Math.max(18, range.duration * pxPerSec)
                  const isSelected =
                    selectedItem?.kind === 'video' && selectedItem.id === clip.id
                  const clipPeaks = asset?.analysis
                    ? slicePeaksForRange(
                        asset.analysis.peaks,
                        asset.duration,
                        clip.sourceStart,
                        clip.sourceEnd
                      )
                    : []
                  const barStride = Math.max(1, Math.floor(clipPeaks.length / Math.max(16, Math.floor(widthPx / 4))))

                  return (
                    <div
                      key={clip.id}
                      onClick={(e) => {
                        e.stopPropagation()
                        onSelectItem({ kind: 'video', id: clip.id })
                        seekFromClientX(e.clientX)
                      }}
                      style={{
                        left: `${leftPx}px`,
                        width: `${widthPx}px`,
                      }}
                      className={`absolute top-1 bottom-1 rounded-lg overflow-hidden border transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-[#C6FF34] bg-[#161B12] z-10 shadow-[0_0_0_1px_rgba(198,255,52,0.35)]'
                          : 'border-[#2B3324] bg-[#10130E] hover:border-[#7F3AED]'
                      }`}
                    >
                      {/* Subtle waveform bars behind clip */}
                      {clipPeaks.length > 0 && (
                        <div className="pointer-events-none absolute inset-x-1.5 bottom-0.5 top-4 flex items-end gap-[1px] opacity-45">
                          {clipPeaks
                            .filter((_, i) => i % barStride === 0)
                            .map((p, idx) => (
                              <span
                                key={idx}
                                className="flex-1 rounded-t-[1px] bg-[#C6FF34]"
                                style={{
                                  height: `${Math.max(12, Math.round(p * 100))}%`,
                                }}
                              />
                            ))}
                        </div>
                      )}

                      {/* Clip Header */}
                      <div className="relative z-10 pl-2.5 pr-3 py-0.5 flex items-center justify-between gap-1 bg-black/55">
                        <span className="font-mono-tech text-[10px] font-semibold text-white truncate">
                          {clip.name}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {clip.speed?.reverse && (
                            <span className="px-1 rounded bg-[#7F3AED] text-white font-mono-tech text-[8px] font-bold uppercase">
                              REV
                            </span>
                          )}
                          {clip.speed?.rampPoints && clip.speed.rampPoints.length >= 2 ? (
                            <span className="px-1 rounded bg-amber-400 text-black font-mono-tech text-[8px] font-bold uppercase">
                              RAMP
                            </span>
                          ) : clip.speed && Math.abs(clip.speed.rate - 1) >= 0.02 ? (
                            <span className="px-1 rounded bg-[#C6FF34]/20 border border-[#C6FF34]/60 text-[#C6FF34] font-mono-tech text-[8px] font-bold">
                              {clip.speed.rate}x
                            </span>
                          ) : null}
                          <span className="font-mono-tech text-[9px] text-[#C6FF34]">
                            {range.duration.toFixed(1)}s
                          </span>
                        </div>
                      </div>

                      {/* Keyframe Diamond Markers on Track V1 */}
                      {groupKeyframesByTime(clip.keyframes).map((kfGroup) => {
                        const kfLeft = Math.max(
                          6,
                          Math.min(widthPx - 6, kfGroup.time * pxPerSec)
                        )
                        const isAtHead =
                          Math.abs(
                            range.editedStart + kfGroup.time - currentEditedTime
                          ) <= 0.06
                        return (
                          <button
                            key={kfGroup.time}
                            type="button"
                            onPointerDown={(e) =>
                              startKeyframeDiamondDrag(
                                e,
                                'video',
                                clip.id,
                                range.editedStart,
                                range.duration,
                                kfGroup.time
                              )
                            }
                            style={{ left: `${kfLeft}px` }}
                            title={`Keyframe @ ${formatTime(kfGroup.time)} • ${kfGroup.properties
                              .map((p) => KEYFRAME_PROPERTY_LABELS[p])
                              .join(', ')} (${kfGroup.easing}) — drag to retime`}
                            className={`absolute bottom-1.5 -translate-x-1/2 w-2.5 h-2.5 rotate-45 border border-black z-30 cursor-ew-resize transition-transform hover:scale-125 shadow ${
                              isAtHead
                                ? 'bg-[#C6FF34] ring-1 ring-white'
                                : 'bg-[#A78BFA] hover:bg-[#C6FF34]'
                            }`}
                          />
                        )
                      })}

                      {/* Left & Right Trim Handles */}
                      <div
                        onPointerDown={(e) => startVideoTrimDrag(e, clip.id, 'start')}
                        title="Drag to trim clip start"
                        className="absolute inset-y-0 left-0 w-2 bg-[#C6FF34]/0 hover:bg-[#C6FF34] cursor-ew-resize z-20 transition-colors"
                      />
                      <div
                        onPointerDown={(e) => startVideoTrimDrag(e, clip.id, 'end')}
                        title="Drag to trim clip end"
                        className="absolute inset-y-0 right-0 w-2 bg-[#C6FF34]/0 hover:bg-[#C6FF34] cursor-ew-resize z-20 transition-colors"
                      />
                    </div>
                  )
                })
              )}

              {/* Clickable CapCut-Style Cut Transition Seam Badges between adjacent Video Clips */}
              {videoClips.slice(1).map((clip) => {
                const range = videoClipRanges.get(clip.id)
                if (!range) return null
                const seamX = range.editedStart * pxPerSec
                const hasTrans = Boolean(
                  clip.transitionIn && clip.transitionIn.id !== 'none'
                )
                return (
                  <button
                    key={`trans-${clip.id}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelectItem({ kind: 'video', id: clip.id })
                      onSeekEdited(Math.max(0, range.editedStart - 0.15))
                      onSelectTransitionCut?.(clip.id)
                    }}
                    style={{ left: `${seamX}px` }}
                    title={
                      hasTrans
                        ? `Transition: ${clip.transitionIn?.id} (${clip.transitionIn?.duration.toFixed(2)}s) — click to edit`
                        : 'Click to add a cut transition between clips'
                    }
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-4 h-4 rounded-[3px] rotate-45 border flex items-center justify-center transition-all cursor-pointer ${
                      hasTrans
                        ? 'bg-[#C6FF34] border-black shadow-lg scale-105'
                        : 'bg-black/85 border-[#3A3A48] hover:border-[#C6FF34] hover:bg-[#1C1C26]'
                    }`}
                  >
                    <span
                      className={`-rotate-45 font-mono-tech text-[8px] font-black leading-none ${
                        hasTrans ? 'text-black' : 'text-zinc-400'
                      }`}
                    >
                      {hasTrans ? 'T' : '+'}
                    </span>
                  </button>
                )
              })}

              {/* Clickable / Hoverable Filler Word & Silence Highlight Overlays */}
              {highlights.map((h) => {
                const leftPx = h.editedStart * pxPerSec
                const widthPx = Math.max(10, (h.editedEnd - h.editedStart) * pxPerSec)
                const isFiller = h.kind === 'filler'
                const isHovered = activeHighlightStillExists?.item.id === h.id

                return (
                  <button
                    key={h.id}
                    type="button"
                    onMouseEnter={() => {
                      cancelClosePopover()
                      setActiveHighlight({
                        item: h,
                        x: leftPx + widthPx / 2,
                        locked: false,
                      })
                    }}
                    onMouseLeave={scheduleClosePopover}
                    onClick={(e) => {
                      e.stopPropagation()
                      cancelClosePopover()
                      setActiveHighlight({
                        item: h,
                        x: leftPx + widthPx / 2,
                        locked: true,
                      })
                      onSeekEdited(h.editedStart)
                    }}
                    style={{
                      left: `${leftPx}px`,
                      width: `${widthPx}px`,
                    }}
                    title={
                      isFiller
                        ? `Filler "${h.label}" — hover or click to delete`
                        : `Silence ${h.label} — hover or click to delete`
                    }
                    className={`absolute top-1.5 bottom-1.5 z-20 rounded-md transition-all cursor-pointer border ${
                      isFiller
                        ? isHovered
                          ? 'bg-[#7F3AED]/70 border-[#C6FF34]'
                          : 'bg-[#7F3AED]/45 border-[#9F67FF] hover:bg-[#7F3AED]/70'
                        : isHovered
                          ? 'bg-amber-500/60 border-[#C6FF34]'
                          : 'bg-amber-500/35 border-amber-400/80 hover:bg-amber-500/60'
                    }`}
                  >
                    {widthPx >= 28 && (
                      <span className="block px-1 font-mono-tech text-[9px] font-bold text-white truncate">
                        {h.label}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {/* Track A1: Background Music / Audio Clips */}
            <div
              className="relative"
              style={{ height: `${trackRowH}px` }}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  seekFromClientX(e.clientX)
                }
              }}
            >
              {audioClips.length === 0 ? (
                <div className="absolute inset-y-1.5 left-3 right-3 max-w-md rounded-lg border border-dashed border-[#20202A] bg-[#09090D] flex items-center px-3 font-mono-tech text-[10px] uppercase tracking-wider text-zinc-600 pointer-events-none truncate">
                  Audio Track — Add MP3 / WAV from Audio tab
                </div>
              ) : (
                audioClips.map((clip) => {
                  const asset = assetsById[clip.assetId]
                  const dur = Math.max(0.1, clip.sourceEnd - clip.sourceStart)
                  const leftPx = clip.timelineStart * pxPerSec
                  const widthPx = Math.max(20, dur * pxPerSec)
                  const isSelected =
                    selectedItem?.kind === 'audio' && selectedItem.id === clip.id
                  const clipPeaks = asset?.analysis
                    ? slicePeaksForRange(
                        asset.analysis.peaks,
                        asset.duration,
                        clip.sourceStart,
                        clip.sourceEnd
                      )
                    : []
                  const barStride = Math.max(
                    1,
                    Math.floor(clipPeaks.length / Math.max(16, Math.floor(widthPx / 4)))
                  )

                  return (
                    <div
                      key={clip.id}
                      onPointerDown={(e) => startAudioMoveDrag(e, clip)}
                      style={{
                        left: `${leftPx}px`,
                        width: `${widthPx}px`,
                      }}
                      className={`absolute top-1 bottom-1 rounded-lg overflow-hidden border transition-colors cursor-grab active:cursor-grabbing ${
                        isSelected
                          ? 'border-[#C6FF34] bg-[#1C142B] z-10 shadow-[0_0_0_1px_rgba(198,255,52,0.35)]'
                          : 'border-[#442C6E] bg-[#140E20] hover:border-[#7F3AED]'
                      } ${clip.muted ? 'opacity-45' : ''}`}
                    >
                      {clipPeaks.length > 0 && (
                        <div className="pointer-events-none absolute inset-x-1 bottom-0.5 top-4 flex items-end gap-[1px] opacity-55">
                          {clipPeaks
                            .filter((_, i) => i % barStride === 0)
                            .map((p, idx) => (
                              <span
                                key={idx}
                                className="flex-1 bg-[#A78BFA]"
                                style={{
                                  height: `${Math.max(12, Math.round(p * 100))}%`,
                                }}
                              />
                            ))}
                        </div>
                      )}

                      <div className="relative z-10 px-2 py-0.5 flex items-center justify-between gap-1 bg-black/50">
                        <span className="font-mono-tech text-[10px] font-semibold text-white truncate inline-flex items-center gap-1">
                          {clip.muted && <VolumeX className="w-2.5 h-2.5 text-rose-400" />}
                          {clip.name}
                        </span>
                        <span className="font-mono-tech text-[9px] text-violet-300 shrink-0">
                          {Math.round(clip.volume * 100)}%
                        </span>
                      </div>

                      <div
                        onPointerDown={(e) => startAudioTrimDrag(e, clip.id, 'start')}
                        title="Drag to trim audio start"
                        className="absolute inset-y-0 left-0 w-2 bg-[#7F3AED]/0 hover:bg-[#C6FF34] cursor-ew-resize z-20 transition-colors"
                      />
                      <div
                        onPointerDown={(e) => startAudioTrimDrag(e, clip.id, 'end')}
                        title="Drag to trim audio end"
                        className="absolute inset-y-0 right-0 w-2 bg-[#7F3AED]/0 hover:bg-[#C6FF34] cursor-ew-resize z-20 transition-colors"
                      />
                    </div>
                  )
                })
              )}
            </div>

            {/* Playhead Line */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white z-30"
              style={{ left: `${playheadX}px` }}
            >
              <div className="w-2.5 h-3 rounded-b-sm rounded-t-[2px] bg-[#C6FF34] -ml-[4px] border border-black shadow" />
            </div>

            {/* Floating Hover / Click Popover for Highlighted Filler Word or Silence */}
            {activeHighlightStillExists && (
              <div
                onMouseEnter={cancelClosePopover}
                onMouseLeave={scheduleClosePopover}
                onClick={(e) => e.stopPropagation()}
                style={{
                  left: `${Math.max(
                    8,
                    Math.min(timelineWidth - 220, activeHighlightStillExists.x - 105)
                  )}px`,
                }}
                className="absolute top-1 z-40 rounded-lg bg-black/95 border border-[#C6FF34] shadow-2xl px-2 py-1.5 flex items-center gap-1.5"
              >
                <span
                  className={`rounded font-mono-tech text-[9px] font-bold uppercase px-1.5 py-0.5 ${
                    activeHighlightStillExists.item.kind === 'filler'
                      ? 'bg-[#7F3AED] text-white'
                      : 'bg-amber-500 text-black'
                  }`}
                >
                  {activeHighlightStillExists.item.kind === 'filler'
                    ? `"${activeHighlightStillExists.item.label}"`
                    : `PAUSE ${activeHighlightStillExists.item.label}`}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    onCutHighlightToken(
                      activeHighlightStillExists.item.assetId,
                      activeHighlightStillExists.item.tokenId
                    )
                    setActiveHighlight(null)
                  }}
                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-mono-tech text-[10px] font-bold uppercase inline-flex items-center gap-1 cursor-pointer"
                  title="Delete / cut this section"
                >
                  <Trash2 className="w-3 h-3" />
                  Delete
                </button>

                <button
                  type="button"
                  onClick={() => onPreviewHighlightToken(activeHighlightStillExists.item)}
                  className="p-1 rounded border border-[#2E2E3A] hover:border-[#C6FF34] text-zinc-200 hover:text-[#C6FF34] cursor-pointer"
                  title="Preview this section"
                >
                  <Play className="w-3 h-3 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onIgnoreHighlightToken(
                      activeHighlightStillExists.item.assetId,
                      activeHighlightStillExists.item.tokenId
                    )
                    setActiveHighlight(null)
                  }}
                  className="p-1 rounded border border-[#2E2E3A] hover:border-white text-zinc-400 hover:text-white cursor-pointer"
                  title="Keep & dismiss highlight"
                >
                  <EyeOff className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
