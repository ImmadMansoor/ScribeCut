import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from 'mediabunny'
import type {
  AudioClip,
  CaptionSettings,
  ExportFps,
  ExportProgress,
  ExportResolutionId,
  FramingSettings,
  LutAsset,
  MediaAsset,
  ProjectSegment,
  TextOverlayClip,
  TranscriptToken,
  VideoClip,
} from '../types/editor'
import {
  buildCaptionGroups,
  getExportDimensions,
  renderCompositeFrame,
  renderVideoLayerToCanvas,
  type CaptionGroup,
  type TransitionBlendInput,
} from './captionRenderer'
import {
  editedToProjectPosition,
  getProjectDuration,
  getVideoClipRanges,
} from './multiTrack'
import { mapSegmentEditedOffsetToSource, mapSegmentSourceToEditedOffset } from './speedEngine'
import {
  formatCuesAsSrt,
  formatCuesAsVtt,
  type SubtitleCue,
} from './subtitleEngine'
import { applyTransitionEasing } from './transitionEngine'

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export function buildEditedSubtitleCues(
  segments: ProjectSegment[],
  assets: Record<string, MediaAsset>,
  wordsPerLine: number
): SubtitleCue[] {
  const cues: SubtitleCue[] = []
  for (const seg of segments) {
    // Each occurrence of a source has its own trim, speed and timeline offset.
    const toEdited = (time: number) => Math.min(seg.editedEnd, seg.editedStart +
      mapSegmentSourceToEditedOffset(time, seg.start, seg.end, seg.clipSourceStart,
        seg.clipSourceDuration, seg.speedRate, seg.reverse, seg.rampPoints))
    const words = assets[seg.assetId].tokens
      .filter(t => t.kind === 'word' && !t.deleted && t.end > seg.start && t.start < seg.end)
      .map(t => ({
        ...t,
        start: toEdited(seg.reverse ? t.end : t.start),
        end: toEdited(seg.reverse ? t.start : t.end),
      }))
      .sort((a, b) => a.start - b.start)
    for (const group of buildCaptionGroups(words, wordsPerLine)) {
      if (Math.round(group.end * 1000) <= Math.round(group.start * 1000)) continue
      cues.push({
        id: `edited-cue-${cues.length + 1}`,
        startTime: group.start,
        endTime: group.end,
        text: group.words.map(w => w.text).join(' '),
      })
    }
  }
  return cues
}

export function exportSubtitles(
  format: 'srt' | 'vtt', cues: SubtitleCue[], baseName: string
): void {
  const content = format === 'srt' ? formatCuesAsSrt(cues) : formatCuesAsVtt(cues)
  const type = format === 'srt' ? 'text/plain' : 'text/vtt'
  downloadBlob(new Blob([content], { type: type + ';charset=utf-8' }), `${baseName}-scribecut.${format}`)
}

/**
 * Exports clean edited transcript as plain .TXT.
 */
export function exportCleanTranscript(
  tokens: TranscriptToken[],
  baseName: string
): void {
  const text = tokens
    .filter((t) => t.kind === 'word' && !t.deleted)
    .map((t) => t.text)
    .join(' ')
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
  downloadBlob(blob, `${baseName}-transcript.txt`)
}

function xmlAttribute(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

function projectDimensions(
  sizes: { width?: number; height?: number }[],
  aspect: FramingSettings['aspectRatio'],
  resolution: ExportResolutionId
) {
  const ratio = (sizes[0].width || 1920) / (sizes[0].height || 1080)
  const short = Math.max(...sizes.map(s => Math.min(s.width || 1920, s.height || 1080)))
  return getExportDimensions(
    ratio >= 1 ? Math.round(short * ratio) : short,
    ratio >= 1 ? short : Math.round(short / ratio),
    aspect, resolution
  )
}

// FCPXML time maps use clip-local time and source media values. Sample nonlinear
// ramps at output frame boundaries, using the same inverse map as playback.
function timeMap(seg: ProjectSegment, frames: number, fps: number): string {
  const points: string[] = []
  const step = seg.rampPoints ? 1 : frames
  for (let i = 0; i <= frames; i += step) {
    const offset = (seg.editedEnd - seg.editedStart) * i / frames
    const { sourceTime } = mapSegmentEditedOffsetToSource(
      offset, seg.start, seg.end, seg.clipSourceStart, seg.clipSourceDuration,
      seg.speedRate, seg.reverse, seg.rampPoints
    )
    const value = i === frames ? (seg.reverse ? seg.start : seg.end) : sourceTime
    points.push(`<timept time="${i}/${fps}s" value="${Math.round(value * 1000000)}/1000000s" interp="linear" />`)
  }
  return `<timeMap>${points.join('')}</timeMap>`
}

export function buildFcpxml(
  segments: ProjectSegment[], assets: Record<string, MediaAsset>,
  fps: ExportFps, aspect: FramingSettings['aspectRatio'], resolution: ExportResolutionId
): string {
  if (!segments.length) throw new Error('No video segments to export.')
  const ids = [...new Set(segments.map(seg => seg.assetId))]
  const refs = new Map(ids.map((id, i) => [id, `r${i + 2}`]))
  const { width, height } = projectDimensions(ids.map(id => assets[id]), aspect, resolution)
  const time = (frame: number) => `${frame}/${fps}s`
  const resources = ids.map((id, i) => {
    const a = assets[id]
    const format = `f${i}`
    // Browsers expose filenames only. Editors can relink these placeholders.
    return `    <format id="${format}" frameDuration="1/${fps}s" width="${a.width || width}" height="${a.height || height}" />
    <asset id="${refs.get(id)}" name="${xmlAttribute(a.name)}" start="0s" duration="${time(Math.ceil(a.duration * fps))}" hasVideo="1" hasAudio="1" format="${format}">
      <media-rep kind="original-media" src="file:///${encodeURIComponent(a.name)}" />
    </asset>`
  })
  let cursor = 0
  const spine = segments.map((seg, i) => {
    // Round absolute boundaries, never individual lengths. Adjacent cuts share a frame.
    const end = Math.round(seg.editedEnd * fps)
    const frames = end - cursor
    if (frames <= 0) return ''
    const retimed = seg.reverse || seg.rampPoints || seg.speedRate !== 1
    const start = retimed ? 0 : Math.round(seg.start * fps)
    const node = `          <asset-clip name="${xmlAttribute(assets[seg.assetId].name)} #${i + 1}" ref="${refs.get(seg.assetId)}" offset="${time(cursor)}" start="${time(start)}" duration="${time(frames)}">${retimed ? timeMap(seg, frames, fps) : ''}</asset-clip>`
    cursor = end
    return node
  }).filter(Boolean)
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r1" frameDuration="1/${fps}s" width="${width}" height="${height}" />
${resources.join('\n')}
  </resources>
  <library>
    <event name="ScribeCut Export">
      <project name="${xmlAttribute(assets[ids[0]].name)} (ScribeCut)">
        <sequence format="r1" duration="${time(cursor)}" tcStart="0s" tcFormat="NDF">
          <spine>
${spine.join('\n')}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>`
}

/**
 * Builds a single stereo AudioBuffer mixing all multi-clip video audio segments
 * (with 12ms cut micro-fades) plus all layered AudioClip tracks (with volume + fade-in/out).
 */
function buildMixedProjectAudioBuffer(
  segments: ProjectSegment[],
  audioClips: AudioClip[],
  assetsById: Record<string, MediaAsset>,
  totalDuration: number
): AudioBuffer {
  const sampleRate = 48000
  const numChannels = 2
  const totalFrames = Math.max(1, Math.ceil(totalDuration * sampleRate))
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.012), 512)

  const outBuffer = new AudioBuffer({
    numberOfChannels: numChannels,
    length: totalFrames,
    sampleRate,
  })
  const dstL = outBuffer.getChannelData(0)
  const dstR = outBuffer.getChannelData(1)

  // 1. Mix video clip segments (resampling linearly if source sampleRate differs)
  for (const seg of segments) {
    if (seg.muted || seg.volume <= 0.001) continue
    const asset = assetsById[seg.assetId]
    const srcBuf = asset?.analysis?.audioBuffer
    if (!srcBuf) continue

    const srcRate = srcBuf.sampleRate
    const srcL = srcBuf.getChannelData(0)
    const srcR =
      srcBuf.numberOfChannels > 1 ? srcBuf.getChannelData(1) : srcBuf.getChannelData(0)

    const outStart = Math.max(0, Math.floor(seg.editedStart * sampleRate))
    const outEnd = Math.min(totalFrames, Math.ceil(seg.editedEnd * sampleRate))
    const len = outEnd - outStart
    if (len <= 0) continue

    const fade = Math.min(fadeSamples, Math.floor(len / 4))
    const vol = Math.max(0, Math.min(1.5, seg.volume))

    const hasRamp = Boolean(seg.rampPoints && seg.rampPoints.length >= 2)
    for (let i = 0; i < len; i++) {
      let srcTime: number
      if (!hasRamp && !seg.reverse && Math.abs(seg.speedRate - 1) < 0.005) {
        srcTime = seg.start + i / sampleRate
      } else {
        const mapped = mapSegmentEditedOffsetToSource(
          i / sampleRate,
          seg.start,
          seg.end,
          seg.clipSourceStart,
          seg.clipSourceDuration,
          seg.speedRate,
          seg.reverse,
          seg.rampPoints
        )
        srcTime = mapped.sourceTime
      }
      const srcIdx = Math.min(srcBuf.length - 1, Math.max(0, Math.floor(srcTime * srcRate)))

      let env = vol
      if (fade > 0 && i < fade) {
        env *= i / fade
      } else if (fade > 0 && i >= len - fade) {
        env *= (len - 1 - i) / fade
      }

      dstL[outStart + i] += srcL[srcIdx] * env
      dstR[outStart + i] += srcR[srcIdx] * env
    }
  }

  // 2. Mix independent Audio Track clips (music / voiceover / SFX)
  for (const clip of audioClips) {
    if (clip.muted || clip.volume <= 0.001) continue
    const asset = assetsById[clip.assetId]
    const srcBuf = asset?.analysis?.audioBuffer
    if (!srcBuf) continue

    const clipDur = Math.max(0, clip.sourceEnd - clip.sourceStart)
    if (clipDur <= 0.02) continue

    const srcRate = srcBuf.sampleRate
    const srcL = srcBuf.getChannelData(0)
    const srcR =
      srcBuf.numberOfChannels > 1 ? srcBuf.getChannelData(1) : srcBuf.getChannelData(0)

    const outStart = Math.max(0, Math.floor(clip.timelineStart * sampleRate))
    const outEnd = Math.min(
      totalFrames,
      Math.ceil((clip.timelineStart + clipDur) * sampleRate)
    )
    const len = outEnd - outStart
    if (len <= 0) continue

    const fadeInSamples = Math.min(Math.floor(clip.fadeIn * sampleRate), Math.floor(len * 0.45))
    const fadeOutSamples = Math.min(Math.floor(clip.fadeOut * sampleRate), Math.floor(len * 0.45))
    const vol = Math.max(0, Math.min(1.5, clip.volume))

    for (let i = 0; i < len; i++) {
      const srcTime = clip.sourceStart + i / sampleRate
      const srcIdx = Math.min(srcBuf.length - 1, Math.max(0, Math.floor(srcTime * srcRate)))

      let env = vol
      if (fadeInSamples > 0 && i < fadeInSamples) {
        env *= i / fadeInSamples
      }
      if (fadeOutSamples > 0 && i >= len - fadeOutSamples) {
        env *= (len - 1 - i) / fadeOutSamples
      }

      dstL[outStart + i] += srcL[srcIdx] * env
      dstR[outStart + i] += srcR[srcIdx] * env
    }
  }

  // 3. Soft-limit combined mix so layered music + speech never digitally clips
  for (let i = 0; i < totalFrames; i++) {
    if (Math.abs(dstL[i]) > 0.95) dstL[i] = Math.tanh(dstL[i])
    if (Math.abs(dstR[i]) > 0.95) dstR[i] = Math.tanh(dstR[i])
  }

  return outBuffer
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(video.currentTime - time) < 0.008 && video.readyState >= 2) {
      resolve()
      return
    }
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked)
      resolve()
    }
    video.addEventListener('seeked', onSeeked, { once: true })
    video.currentTime = Math.max(0, Math.min(video.duration || time, time))
  })
}

async function loadVideoElement(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video')
  video.src = url
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'

  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve()
    video.onerror = () => reject(new Error('Failed to load video asset for export.'))
    video.load()
  })

  return video
}

/**
 * Exports a crisp, frame-accurate H.264 + AAC .MP4 completely locally in the browser
 * powered by Mediabunny (https://github.com/Vanilagy/mediabunny) + WebCodecs,
 * supporting multi-clip video timelines + mixed audio/music tracks.
 */
export async function exportEditedMp4(params: {
  assetsById: Record<string, MediaAsset>
  videoClips?: VideoClip[]
  segments: ProjectSegment[]
  audioClips: AudioClip[]
  textOverlays?: TextOverlayClip[]
  lutsById?: Record<string, LutAsset>
  captions: CaptionSettings
  framing: FramingSettings
  baseName: string
  resolution?: ExportResolutionId
  fps?: ExportFps
  onProgress: (progress: ExportProgress) => void
}): Promise<void> {
  const {
    assetsById,
    videoClips = [],
    segments,
    audioClips,
    textOverlays = [],
    lutsById,
    captions,
    framing,
    baseName,
    resolution = 'source',
    fps = 30,
    onProgress,
  } = params

  if (segments.length === 0) {
    throw new Error('Add at least one video clip to the timeline before exporting.')
  }

  const totalEditedDuration = getProjectDuration(segments, audioClips)
  if (totalEditedDuration <= 0.05) {
    throw new Error('Edited timeline is too short to export.')
  }

  onProgress({ active: true, stage: 'Preparing Mediabunny MP4 engine...', percent: 3 })

  // Load each unique video asset once
  const videoEls = new Map<string, HTMLVideoElement>()
  const captionGroupsByAsset = new Map<string, CaptionGroup[]>()

  for (const seg of segments) {
    if (!videoEls.has(seg.assetId)) {
      const asset = assetsById[seg.assetId]
      if (!asset) continue
      const vid = await loadVideoElement(asset.url)
      videoEls.set(seg.assetId, vid)
      captionGroupsByAsset.set(
        seg.assetId,
        buildCaptionGroups(asset.tokens, captions.wordsPerLine)
      )
    }
  }

  const firstVideo = videoEls.get(segments[0].assetId)
  if (!firstVideo) {
    throw new Error('Could not initialize primary video asset for export.')
  }

  const { width, height, effectiveResolution } = projectDimensions(
    Array.from(videoEls.values(), v => ({ width: v.videoWidth, height: v.videoHeight })),
    framing.aspectRatio, resolution
  )

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable.')

  const target = new BufferTarget()
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  })

  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    quality: QUALITY_HIGH,
  })
  output.addVideoTrack(videoSource)

  const audioSource = new AudioBufferSource({
    codec: 'aac',
    bitrate: 160_000,
  })
  output.addAudioTrack(audioSource)

  await output.start()

  // 1. Mix & encode multi-clip + music audio tracks via Mediabunny
  onProgress({ active: true, stage: 'Mixing video + music audio tracks...', percent: 10 })
  const mixedAudio = buildMixedProjectAudioBuffer(
    segments,
    audioClips,
    assetsById,
    totalEditedDuration
  )
  await audioSource.add(mixedAudio)
  audioSource.close()

  // 2. Render & encode frames across all clips via Mediabunny CanvasSource
  const totalFrames = Math.max(1, Math.ceil(totalEditedDuration * fps))
  const frameDuration = 1 / fps
  const videoEnd = segments[segments.length - 1].editedEnd
  const videoClipsById = new Map(videoClips.map((c) => [c.id, c]))
  const clipOrderIndex = new Map(videoClips.map((c, idx) => [c.id, idx]))
  const clipRanges = getVideoClipRanges(videoClips, segments)

  const transOutCanvas = document.createElement('canvas')
  transOutCanvas.width = width
  transOutCanvas.height = height
  const transOutCtx = transOutCanvas.getContext('2d')

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    const editedTime = frameIdx * frameDuration

    if (editedTime <= videoEnd) {
      const pos = editedToProjectPosition(editedTime, segments)
      const vid = pos.assetId ? videoEls.get(pos.assetId) : undefined
      if (vid && pos.segment && pos.assetId) {
        const groups = captionGroupsByAsset.get(pos.assetId) ?? []
        const activeClip = pos.clipId ? videoClipsById.get(pos.clipId) ?? null : null
        const activeRange = pos.clipId ? clipRanges.get(pos.clipId) : undefined
        const clipStart = activeRange?.editedStart ?? 0
        const clipLocalTime = Math.max(0, editedTime - clipStart)

        let transitionBlend: TransitionBlendInput | null = null
        if (
          activeClip?.transitionIn &&
          activeClip.transitionIn.id !== 'none' &&
          transOutCtx
        ) {
          const idx = clipOrderIndex.get(activeClip.id) ?? 0
          const prevClip = idx > 0 ? videoClips[idx - 1] : null
          const maxTransDur = Math.min(
            activeClip.transitionIn.duration,
            (activeRange?.duration ?? 1) * 0.8
          )
          if (prevClip && clipLocalTime < maxTransDur && maxTransDur > 0.05) {
            const prevRange = clipRanges.get(prevClip.id)
            const prevEndEdited = Math.max(0, (prevRange?.editedEnd ?? clipStart) - 0.02)
            const prevPos = editedToProjectPosition(prevEndEdited, segments)
            const prevVid = prevPos.assetId ? videoEls.get(prevPos.assetId) : undefined
            if (prevVid && prevPos.segment) {
              await seekVideo(prevVid, prevPos.sourceTime)
              renderVideoLayerToCanvas(
                transOutCtx,
                prevVid,
                prevPos.segment,
                framing,
                prevEndEdited,
                prevClip,
                Math.max(0, prevEndEdited - (prevRange?.editedStart ?? 0)),
                lutsById,
                'graded'
              )
              const rawP = Math.max(0, Math.min(1, clipLocalTime / maxTransDur))
              transitionBlend = {
                fromFrame: transOutCanvas,
                transitionId: activeClip.transitionIn.id,
                progress: applyTransitionEasing(rawP, activeClip.transitionIn.easing),
              }
            }
          }
        }

        await seekVideo(vid, pos.sourceTime)
        renderCompositeFrame(
          ctx,
          vid,
          pos.sourceTime,
          pos.segment,
          groups,
          captions,
          framing,
          editedTime,
          textOverlays,
          undefined,
          activeClip,
          clipLocalTime,
          false,
          lutsById,
          'graded',
          transitionBlend
        )
      }
    } else {
      // Tail audio past final video clip renders clean black frames
      ctx.fillStyle = '#050608'
      ctx.fillRect(0, 0, width, height)
    }

    await videoSource.add(editedTime, frameDuration, {
      keyFrame: frameIdx % (fps * 2) === 0,
    })

    if (frameIdx % 5 === 0 || frameIdx === totalFrames - 1) {
      const pct = 15 + Math.round(((frameIdx + 1) / totalFrames) * 80)
      onProgress({
        active: true,
        stage: `Rendering ${width}×${height} (${frameIdx + 1} / ${totalFrames})...`,
        percent: Math.min(96, pct),
      })
    }
  }

  videoSource.close()

  onProgress({ active: true, stage: 'Finalizing MP4 via Mediabunny...', percent: 98 })
  await output.finalize()

  if (!target.buffer) {
    throw new Error('Mediabunny finished without producing an MP4 buffer.')
  }

  const resSlug =
    effectiveResolution === 'source'
      ? `${Math.min(width, height)}p`
      : effectiveResolution
  const blob = new Blob([target.buffer], { type: 'video/mp4' })
  downloadBlob(blob, `${baseName}-${resSlug}-scribecut.mp4`)

  onProgress({ active: false, stage: 'Done', percent: 100 })
}
