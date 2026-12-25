import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
} from 'mediabunny'
import type {
  CaptionSettings,
  ExportProgress,
  FramingSettings,
  KeptSegment,
  TranscriptToken,
} from '../types/editor'
import {
  buildCaptionGroups,
  getOutputDimensions,
  renderCompositeFrame,
} from './captionRenderer'
import { editedToSourceTime, sourceToEditedTime } from './timeline'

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

function formatSrtTime(sec: number): string {
  const safe = Math.max(0, sec)
  const h = Math.floor(safe / 3600)
  const m = Math.floor((safe % 3600) / 60)
  const s = Math.floor(safe % 60)
  const ms = Math.round((safe % 1) * 1000)
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s
    .toString()
    .padStart(2, '0')},${Math.min(999, ms).toString().padStart(3, '0')}`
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
  const groups = buildCaptionGroups(tokens, wordsPerLine)
  const lines: string[] = []
  let idx = 1

  for (const g of groups) {
    const start = sourceToEditedTime(g.start, segments)
    const end = Math.max(start + 0.15, sourceToEditedTime(g.end, segments))
    const text = g.words.map((w) => w.text).join(' ')
    lines.push(`${idx++}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${text}\n`)
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
  downloadBlob(blob, `${baseName}-scribecut.srt`)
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
 * Builds a single contiguous Web Audio AudioBuffer of only the kept segments,
 * applying 12ms micro-fades at every cut boundary to prevent audio clicks/pops.
 */
function buildStitchedAudioBuffer(
  sourceBuffer: AudioBuffer,
  segments: KeptSegment[]
): AudioBuffer {
  const sampleRate = sourceBuffer.sampleRate
  const numChannels = Math.min(2, sourceBuffer.numberOfChannels)
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.012), 512)

  let totalFrames = 0
  const slices = segments.map((seg) => {
    const startSample = Math.max(0, Math.floor(seg.start * sampleRate))
    const endSample = Math.min(sourceBuffer.length, Math.floor(seg.end * sampleRate))
    const len = Math.max(0, endSample - startSample)
    totalFrames += len
    return { startSample, len }
  })

  const outBuffer = new AudioBuffer({
    numberOfChannels: numChannels,
    length: Math.max(1, totalFrames),
    sampleRate,
  })

  for (let ch = 0; ch < numChannels; ch++) {
    const src = sourceBuffer.getChannelData(ch)
    const dst = outBuffer.getChannelData(ch)
    let writeOffset = 0

    for (const slice of slices) {
      if (slice.len <= 0) continue
      const fade = Math.min(fadeSamples, Math.floor(slice.len / 4))
      for (let i = 0; i < slice.len; i++) {
        let sample = src[slice.startSample + i]
        if (i < fade) {
          sample *= i / fade
        } else if (i >= slice.len - fade) {
          sample *= (slice.len - 1 - i) / fade
        }
        dst[writeOffset + i] = sample
      }
      writeOffset += slice.len
    }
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

/**
 * Exports a crisp, frame-accurate H.264 + AAC .MP4 completely locally in the browser
 * powered by Mediabunny (https://github.com/Vanilagy/mediabunny) + WebCodecs.
 */
export async function exportEditedMp4(params: {
  videoUrl: string
  audioBuffer: AudioBuffer
  tokens: TranscriptToken[]
  segments: KeptSegment[]
  captions: CaptionSettings
  framing: FramingSettings
  baseName: string
  fps?: number
  onProgress: (progress: ExportProgress) => void
}): Promise<void> {
  const {
    videoUrl,
    audioBuffer,
    tokens,
    segments,
    captions,
    framing,
    baseName,
    fps = 30,
    onProgress,
  } = params

  if (segments.length === 0) {
    throw new Error('Nothing left to export. Restore at least one word or segment.')
  }

  const totalEditedDuration = segments[segments.length - 1].editedEnd
  if (totalEditedDuration <= 0.05) {
    throw new Error('Edited video is too short to export.')
  }

  onProgress({ active: true, stage: 'Preparing Mediabunny MP4 engine...', percent: 3 })

  const video = document.createElement('video')
  video.src = videoUrl
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'

  await new Promise<void>((resolve, reject) => {
    video.onloadeddata = () => resolve()
    video.onerror = () => reject(new Error('Failed to load video for export.'))
    video.load()
  })

  const { width, height } = getOutputDimensions(
    video.videoWidth,
    video.videoHeight,
    framing.aspectRatio,
    1080
  )

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable.')

  const captionGroups = buildCaptionGroups(tokens, captions.wordsPerLine)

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
    bitrate: 128_000,
  })
  output.addAudioTrack(audioSource)

  await output.start()

  // 1. Encode cut-smoothed stitched audio buffer via Mediabunny
  onProgress({ active: true, stage: 'Encoding cut-smoothed audio...', percent: 10 })
  const stitchedAudio = buildStitchedAudioBuffer(audioBuffer, segments)
  await audioSource.add(stitchedAudio)
  audioSource.close()

  // 2. Render & encode frames across kept segments via Mediabunny CanvasSource
  const totalFrames = Math.max(1, Math.ceil(totalEditedDuration * fps))
  const frameDuration = 1 / fps

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    const editedTime = frameIdx * frameDuration
    const { sourceTime, segment } = editedToSourceTime(editedTime, segments)

    await seekVideo(video, sourceTime)
    renderCompositeFrame(ctx, video, sourceTime, segment, captionGroups, captions, framing)

    await videoSource.add(editedTime, frameDuration, {
      keyFrame: frameIdx % (fps * 2) === 0,
    })

    if (frameIdx % 5 === 0 || frameIdx === totalFrames - 1) {
      const pct = 15 + Math.round(((frameIdx + 1) / totalFrames) * 80)
      onProgress({
        active: true,
        stage: `Rendering frame ${frameIdx + 1} / ${totalFrames}...`,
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

  const blob = new Blob([target.buffer], { type: 'video/mp4' })
  downloadBlob(blob, `${baseName}-scribecut.mp4`)

  onProgress({ active: false, stage: 'Done', percent: 100 })
}
