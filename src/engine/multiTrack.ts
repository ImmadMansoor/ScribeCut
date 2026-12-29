import type {
  AudioClip,
  MediaAsset,
  ProjectSegment,
  SilenceSettings,
  TranscriptToken,
  VideoClip,
} from '../types/editor'
import { detectSilences } from './audioAnalyzer'
import {
  clampSpeedRate,
  computeEffectiveSpanDuration,
  mapSegmentEditedOffsetToSource,
  mapSegmentSourceToEditedOffset,
} from './speedEngine'
import { resolveDeletionRanges } from './timeline'
import { splitKeyframesAtTime } from './transformEngine'

export const MIN_CLIP_DURATION = 0.15

/**
 * Computes contiguous playable segments across all ordered video clips on track V1,
 * subtracting any deleted transcript tokens belonging to each clip's source asset.
 */
export function computeProjectSegments(
  videoClips: VideoClip[],
  assetsById: Record<string, MediaAsset>,
  silenceSettings?: SilenceSettings
): ProjectSegment[] {
  const segments: ProjectSegment[] = []
  let editedCursor = 0
  let cutIndex = 0
  const silencesByAsset = new Map<string, ReturnType<typeof detectSilences>>()

  for (const clip of videoClips) {
    const asset = assetsById[clip.assetId]
    const clipStart = Math.max(0, clip.sourceStart)
    const clipEnd = asset
      ? Math.min(asset.duration, clip.sourceEnd)
      : clip.sourceEnd
    if (clipEnd - clipStart <= 0.04) continue

    const tokens = asset?.tokens ?? []
    let rawCuts: { start: number; end: number }[]
    if (silenceSettings?.refineCutBoundaries && asset?.analysis) {
      let silences = silencesByAsset.get(asset.id)
      if (!silences) {
        silences = detectSilences(
          asset.analysis.rmsDb,
          asset.analysis.frameDuration,
          asset.analysis.duration,
          silenceSettings
        )
        silencesByAsset.set(asset.id, silences)
      }
      rawCuts = resolveDeletionRanges(tokens, asset.duration, {
        enabled: true,
        silences,
        rmsDb: asset.analysis.rmsDb,
        frameDuration: asset.analysis.frameDuration,
        clipBounds: { start: clipStart, end: clipEnd },
      })
    } else {
      rawCuts = resolveDeletionRanges(tokens, asset?.duration ?? clipEnd)
    }

    const cuts = rawCuts
      .filter((c) => c.end > clipStart && c.start < clipEnd && c.end > c.start)
      .map((c) => ({
        start: Math.max(clipStart, c.start),
        end: Math.min(clipEnd, c.end),
      }))
      .sort((a, b) => a.start - b.start)

    // Merge overlapping or near-adjacent cuts within 60ms
    const mergedCuts: { start: number; end: number }[] = []
    for (const c of cuts) {
      const prev = mergedCuts[mergedCuts.length - 1]
      if (prev && c.start <= prev.end + 0.06) {
        prev.end = Math.max(prev.end, c.end)
      } else {
        mergedCuts.push({ ...c })
      }
    }

    const speedRate = clampSpeedRate(clip.speed?.rate ?? 1)
    const reverse = Boolean(clip.speed?.reverse)
    const preservePitch = clip.speed?.preservePitch ?? true
    const rampPoints =
      clip.speed?.rampPoints && clip.speed.rampPoints.length >= 2
        ? clip.speed.rampPoints
        : undefined
    const clipSourceDuration = Math.max(0.04, clipEnd - clipStart)

    const keptRanges: { start: number; end: number }[] = []
    let cursor = clipStart
    for (const cut of mergedCuts) {
      if (cut.start > cursor + 0.04) {
        keptRanges.push({ start: cursor, end: cut.start })
      }
      cursor = Math.max(cursor, cut.end)
    }
    if (clipEnd - cursor > 0.04) {
      keptRanges.push({ start: cursor, end: clipEnd })
    }

    const orderedRanges = reverse ? [...keptRanges].reverse() : keptRanges
    for (const r of orderedRanges) {
      const editedLen = Math.max(
        0.04,
        computeEffectiveSpanDuration(
          r.start,
          r.end,
          clipStart,
          clipSourceDuration,
          speedRate,
          rampPoints
        )
      )
      segments.push({
        id: `${clip.id}-seg-${cutIndex}`,
        clipId: clip.id,
        assetId: clip.assetId,
        start: r.start,
        end: r.end,
        editedStart: editedCursor,
        editedEnd: editedCursor + editedLen,
        cutIndex,
        volume: clip.volume,
        muted: clip.muted,
        speedRate,
        reverse,
        preservePitch,
        rampPoints,
        clipSourceStart: clipStart,
        clipSourceDuration,
      })
      editedCursor += editedLen
      cutIndex++
    }
  }

  return segments
}

export function getProjectDuration(
  segments: ProjectSegment[],
  audioClips: AudioClip[] = []
): number {
  const videoEnd =
    segments.length > 0 ? segments[segments.length - 1].editedEnd : 0
  let audioEnd = 0
  for (const clip of audioClips) {
    const dur = Math.max(0, clip.sourceEnd - clip.sourceStart)
    const end = clip.timelineStart + dur
    if (end > audioEnd) audioEnd = end
  }
  return Math.max(videoEnd, audioEnd)
}

export function editedToProjectPosition(
  editedTime: number,
  segments: ProjectSegment[]
): {
  segment: ProjectSegment | null
  sourceTime: number
  assetId: string | null
  clipId: string | null
  instantSpeed: number
} {
  if (segments.length === 0) {
    return {
      segment: null,
      sourceTime: 0,
      assetId: null,
      clipId: null,
      instantSpeed: 1,
    }
  }
  const clamped = Math.max(0, editedTime)
  for (const seg of segments) {
    if (clamped >= seg.editedStart - 0.0005 && clamped <= seg.editedEnd + 0.0005) {
      const offsetEd = Math.max(0, Math.min(seg.editedEnd - seg.editedStart, clamped - seg.editedStart))
      const mapped = mapSegmentEditedOffsetToSource(
        offsetEd,
        seg.start,
        seg.end,
        seg.clipSourceStart,
        seg.clipSourceDuration,
        seg.speedRate,
        seg.reverse,
        seg.rampPoints
      )
      return {
        segment: seg,
        sourceTime: mapped.sourceTime,
        assetId: seg.assetId,
        clipId: seg.clipId,
        instantSpeed: mapped.instantSpeed,
      }
    }
  }
  const last = segments[segments.length - 1]
  return {
    segment: last,
    sourceTime: last.reverse ? last.start : last.end,
    assetId: last.assetId,
    clipId: last.clipId,
    instantSpeed: last.speedRate,
  }
}

export function clipSourceToEditedTime(
  clipId: string,
  sourceTime: number,
  segments: ProjectSegment[]
): number | null {
  const clipSegs = segments.filter((s) => s.clipId === clipId)
  if (clipSegs.length === 0) return null
  for (const seg of clipSegs) {
    if (sourceTime >= seg.start && sourceTime <= seg.end) {
      const offsetEd = mapSegmentSourceToEditedOffset(
        sourceTime,
        seg.start,
        seg.end,
        seg.clipSourceStart,
        seg.clipSourceDuration,
        seg.speedRate,
        seg.reverse,
        seg.rampPoints
      )
      return seg.editedStart + offsetEd
    }
  }
  if (!clipSegs[0].reverse && sourceTime < clipSegs[0].start) {
    return clipSegs[0].editedStart
  }
  return clipSegs[clipSegs.length - 1].editedEnd
}

export interface ClipTimelineRange {
  clipId: string
  editedStart: number
  editedEnd: number
  duration: number
}

/**
 * Returns the visual start/end span of each VideoClip on the edited timeline.
 */
export function getVideoClipRanges(
  videoClips: VideoClip[],
  segments: ProjectSegment[]
): Map<string, ClipTimelineRange> {
  const map = new Map<string, ClipTimelineRange>()
  for (const clip of videoClips) {
    const clipSegs = segments.filter((s) => s.clipId === clip.id)
    if (clipSegs.length > 0) {
      const editedStart = clipSegs[0].editedStart
      const editedEnd = clipSegs[clipSegs.length - 1].editedEnd
      map.set(clip.id, {
        clipId: clip.id,
        editedStart,
        editedEnd,
        duration: Math.max(0, editedEnd - editedStart),
      })
    }
  }
  return map
}

export interface TimelineMarkerHighlight {
  id: string
  tokenId: string
  assetId: string
  clipId: string
  kind: 'filler' | 'silence'
  label: string
  sourceStart: number
  sourceEnd: number
  editedStart: number
  editedEnd: number
  deleted: boolean
}

/**
 * Projects active (non-ignored) filler words & silences onto the edited timeline
 * so users can hover or click highlighted zones directly on the video track.
 */
export function computeTimelineHighlights(
  videoClips: VideoClip[],
  assetsById: Record<string, MediaAsset>,
  segments: ProjectSegment[]
): TimelineMarkerHighlight[] {
  const highlights: TimelineMarkerHighlight[] = []

  for (const clip of videoClips) {
    const asset = assetsById[clip.assetId]
    if (!asset) continue
    const clipSegs = segments.filter((s) => s.clipId === clip.id)
    if (clipSegs.length === 0) continue

    for (const token of asset.tokens) {
      if (token.ignored) continue
      const isHighlight = token.kind === 'silence' || token.isFiller
      if (!isHighlight) continue
      if (token.end <= clip.sourceStart || token.start >= clip.sourceEnd) continue

      const clampedStart = Math.max(clip.sourceStart, token.start)
      const clampedEnd = Math.min(clip.sourceEnd, token.end)
      if (clampedEnd - clampedStart < 0.04) continue

      // Map to edited timeline coordinates (if already deleted, place a slim marker at the cut point)
      const editedStart = clipSourceToEditedTime(clip.id, clampedStart, clipSegs)
      const editedEnd = clipSourceToEditedTime(clip.id, clampedEnd, clipSegs)
      if (editedStart === null || editedEnd === null) continue

      highlights.push({
        id: `${clip.id}:${token.id}`,
        tokenId: token.id,
        assetId: clip.assetId,
        clipId: clip.id,
        kind: token.kind === 'silence' ? 'silence' : 'filler',
        label: token.text,
        sourceStart: clampedStart,
        sourceEnd: clampedEnd,
        editedStart,
        editedEnd: token.deleted ? editedStart : Math.max(editedStart + 0.04, editedEnd),
        deleted: token.deleted,
      })
    }
  }

  return highlights
}

/**
 * Splits a VideoClip at a specific edited timeline time into two adjacent clips.
 */
export function splitVideoClipAtEditedTime(
  videoClips: VideoClip[],
  clipId: string,
  editedTime: number,
  segments: ProjectSegment[]
): { nextClips: VideoClip[]; newRightClipId: string } | null {
  const idx = videoClips.findIndex((c) => c.id === clipId)
  if (idx === -1) return null
  const clip = videoClips[idx]

  const clipSegs = segments.filter((s) => s.clipId === clipId)
  const hitSeg = clipSegs.find(
    (s) => editedTime > s.editedStart + 0.05 && editedTime < s.editedEnd - 0.05
  )
  if (!hitSeg) return null

  const mapped = mapSegmentEditedOffsetToSource(
    editedTime - hitSeg.editedStart,
    hitSeg.start,
    hitSeg.end,
    hitSeg.clipSourceStart,
    hitSeg.clipSourceDuration,
    hitSeg.speedRate,
    hitSeg.reverse,
    hitSeg.rampPoints
  )
  const splitSource = mapped.sourceTime
  if (
    splitSource - clip.sourceStart < MIN_CLIP_DURATION ||
    clip.sourceEnd - splitSource < MIN_CLIP_DURATION
  ) {
    return null
  }

  const clipEditedStart = clipSegs[0].editedStart
  const splitLocalTime = Math.max(0, editedTime - clipEditedStart)
  const splitKfs = splitKeyframesAtTime(clip.keyframes, splitLocalTime)

  const leftClip: VideoClip = {
    ...clip,
    sourceEnd: splitSource,
    keyframes: splitKfs.left.length > 0 ? splitKfs.left : undefined,
  }
  const newRightClipId = `vclip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const rightClip: VideoClip = {
    ...clip,
    id: newRightClipId,
    sourceStart: splitSource,
    keyframes: splitKfs.right.length > 0 ? splitKfs.right : undefined,
  }

  const nextClips = [...videoClips]
  nextClips.splice(idx, 1, leftClip, rightClip)
  return { nextClips, newRightClipId }
}

/**
 * Splits an AudioClip at a specific edited timeline time into two clips.
 */
export function splitAudioClipAtTimelineTime(
  audioClips: AudioClip[],
  clipId: string,
  timelineTime: number
): { nextClips: AudioClip[]; newRightClipId: string } | null {
  const idx = audioClips.findIndex((c) => c.id === clipId)
  if (idx === -1) return null
  const clip = audioClips[idx]
  const dur = clip.sourceEnd - clip.sourceStart
  const clipEnd = clip.timelineStart + dur

  if (
    timelineTime <= clip.timelineStart + MIN_CLIP_DURATION ||
    timelineTime >= clipEnd - MIN_CLIP_DURATION
  ) {
    return null
  }

  const offset = timelineTime - clip.timelineStart
  const splitSource = clip.sourceStart + offset
  const leftClip: AudioClip = {
    ...clip,
    sourceEnd: splitSource,
    fadeOut: Math.min(clip.fadeOut, Math.max(0, offset * 0.25)),
  }
  const newRightClipId = `aclip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  const rightClip: AudioClip = {
    ...clip,
    id: newRightClipId,
    timelineStart: timelineTime,
    sourceStart: splitSource,
    fadeIn: Math.min(clip.fadeIn, Math.max(0, (clipEnd - timelineTime) * 0.25)),
  }

  const nextClips = [...audioClips]
  nextClips.splice(idx, 1, leftClip, rightClip)
  return { nextClips, newRightClipId }
}

/**
 * Trims a VideoClip's start or end edge safely within [0, assetDuration].
 */
export function trimVideoClipEdge(
  clip: VideoClip,
  edge: 'start' | 'end',
  deltaSec: number,
  assetDuration: number
): VideoClip {
  if (edge === 'start') {
    const nextStart = Math.max(
      0,
      Math.min(clip.sourceEnd - MIN_CLIP_DURATION, clip.sourceStart + deltaSec)
    )
    return { ...clip, sourceStart: nextStart }
  }
  const nextEnd = Math.max(
    clip.sourceStart + MIN_CLIP_DURATION,
    Math.min(assetDuration, clip.sourceEnd + deltaSec)
  )
  return { ...clip, sourceEnd: nextEnd }
}

/**
 * Trims an AudioClip's start or end edge safely, shifting timelineStart on left trim.
 */
export function trimAudioClipEdge(
  clip: AudioClip,
  edge: 'start' | 'end',
  deltaSec: number,
  assetDuration: number
): AudioClip {
  if (edge === 'start') {
    const maxDelta = clip.sourceEnd - clip.sourceStart - MIN_CLIP_DURATION
    const minDelta = Math.max(-clip.sourceStart, -clip.timelineStart)
    const clampedDelta = Math.max(minDelta, Math.min(maxDelta, deltaSec))
    return {
      ...clip,
      timelineStart: Math.max(0, clip.timelineStart + clampedDelta),
      sourceStart: Math.max(0, clip.sourceStart + clampedDelta),
    }
  }
  const nextEnd = Math.max(
    clip.sourceStart + MIN_CLIP_DURATION,
    Math.min(assetDuration, clip.sourceEnd + deltaSec)
  )
  return { ...clip, sourceEnd: nextEnd }
}

/**
 * Extracts a slice of normalized waveform peaks corresponding to [sourceStart, sourceEnd].
 */
export function slicePeaksForRange(
  peaks: number[],
  assetDuration: number,
  sourceStart: number,
  sourceEnd: number
): number[] {
  if (peaks.length === 0 || assetDuration <= 0) return []
  const startIdx = Math.max(0, Math.floor((sourceStart / assetDuration) * peaks.length))
  const endIdx = Math.min(
    peaks.length,
    Math.max(startIdx + 1, Math.ceil((sourceEnd / assetDuration) * peaks.length))
  )
  return peaks.slice(startIdx, endIdx)
}

/**
 * Finds the active transcript token at the current source time for an asset.
 */
export function findActiveToken(
  tokens: TranscriptToken[],
  sourceTime: number
): TranscriptToken | null {
  return (
    tokens.find(
      (t) => !t.deleted && sourceTime >= t.start - 0.03 && sourceTime <= t.end + 0.03
    ) ?? null
  )
}
