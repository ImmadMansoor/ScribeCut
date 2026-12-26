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
  KeptSegment,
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
import { mapSegmentEditedOffsetToSource } from './speedEngine'
import {
  formatCuesAsSrt,
  formatCuesAsVtt,
  type SubtitleCue,
} from './subtitleEngine'
import { sourceToEditedTime } from './timeline'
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

function buildEditedSubtitleCues(
  tokens: TranscriptToken[],
  segments: KeptSegment[],
  wordsPerLine: number
): SubtitleCue[] {
  const groups = buildCaptionGroups(tokens, wordsPerLine)
  return groups.map((g, idx) => {
    const startTime = sourceToEditedTime(g.start, segments)
    const endTime = Math.max(startTime + 0.15, sourceToEditedTime(g.end, segments))
    return {
      id: `edited-cue-${idx + 1}`,
      startTime,
      endTime,
      text: g.words.map((w) => w.text).join(' '),
    }
  })
}

/**
 * Exports re-timed .SRT subtitles aligned to the edited (cut) video timeline.
 */
export function exportEditedSrt(
  tokens: TranscriptToken[],
  segments: KeptSegment[],
  wordsPerLine: number,
  baseName: string
): void {
  const cues = buildEditedSubtitleCues(tokens, segments, wordsPerLine)
  const content = formatCuesAsSrt(cues)
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  downloadBlob(blob, `${baseName}-scribecut.srt`)
}

/**
 * Exports re-timed WebVTT (.vtt) subtitles aligned to the edited (cut) video timeline.
 */
export function exportEditedVtt(
  tokens: TranscriptToken[],
  segments: KeptSegment[],
  wordsPerLine: number,
  baseName: string
): void {
  const cues = buildEditedSubtitleCues(tokens, segments, wordsPerLine)
  const content = formatCuesAsVtt(cues)
  const blob = new Blob([content], { type: 'text/vtt;charset=utf-8' })
  downloadBlob(blob, `${baseName}-scribecut.vtt`)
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

/**
 * Exports DaVinci Resolve / Premiere Pro / Final Cut Pro FCPXML 1.9 timeline
 * containing exact kept clip segments.
 */
export function exportFcpxml(
  segments: KeptSegment[],
  originalDuration: number,
  sourceFilename: string,
  fps = 30
): void {
  const toFrames = (sec: number) => `${Math.max(1, Math.round(sec * fps))}/${fps}s`
  const editedTotal =
    segments.length > 0 ? segments[segments.length - 1].editedEnd : originalDuration

  const safeName = sourceFilename.replace(/[<>&"']/g, '_')
  const clipNodes = segments
    .map(
      (seg, i) =>
        `            <asset-clip name="${safeName} #${i + 1}" ref="r2" offset="${toFrames(
          seg.editedStart
        )}" start="${toFrames(seg.start)}" duration="${toFrames(seg.end - seg.start)}" />`
    )
    .join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r1" name="FFVideoFormat1080p${fps}" frameDuration="1/${fps}s" width="1920" height="1080" />
    <asset id="r2" name="${safeName}" src="file://./${safeName}" start="0s" duration="${toFrames(
    originalDuration
  )}" hasVideo="1" hasAudio="1" format="r1" />
  </resources>
  <library>
    <event name="ScribeCut Export">
      <project name="${safeName} (ScribeCut)">
        <sequence format="r1" duration="${toFrames(editedTotal)}" tcStart="0s" tcFormat="NDF">
          <spine>
${clipNodes}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>`

  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' })
  const baseName = sourceFilename.replace(/\.[^.]+$/, '')
  downloadBlob(blob, `${baseName}-scribecut.fcpxml`)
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

  // Use the highest short-edge resolution among all timeline clips as source max,
  // while preserving the primary clip's native aspect ratio when set to 'original'.
  let maxSourceShort = Math.min(
    firstVideo.videoWidth || 1920,
    firstVideo.videoHeight || 1080
  )
  videoEls.forEach((v) => {
    const s = Math.min(v.videoWidth || 0, v.videoHeight || 0)
    if (s > maxSourceShort) maxSourceShort = s
  })
  const firstRatio =
    (firstVideo.videoWidth || 1920) / Math.max(1, firstVideo.videoHeight || 1080)
  const effectiveSourceW =
    firstRatio >= 1 ? Math.round(maxSourceShort * firstRatio) : maxSourceShort
  const effectiveSourceH =
    firstRatio >= 1 ? maxSourceShort : Math.round(maxSourceShort / firstRatio)

  const { width, height, effectiveResolution } = getExportDimensions(
    effectiveSourceW,
    effectiveSourceH,
    framing.aspectRatio,
    resolution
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
