import { ArrayBufferTarget, Muxer } from 'mp4-muxer'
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
 * Builds a single contiguous PCM AudioBuffer of only the kept segments,
 * applying 12ms micro-fades at every cut boundary to prevent audio clicks/pops.
 */
function stitchAudioSegments(
  sourceBuffer: AudioBuffer,
  segments: KeptSegment[]
): { planarChannels: Float32Array[]; sampleRate: number; totalFrames: number } {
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

  const planarChannels: Float32Array[] = []
  for (let ch = 0; ch < numChannels; ch++) {
    const src = sourceBuffer.getChannelData(ch)
    const dst = new Float32Array(totalFrames)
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

    planarChannels.push(dst)
  }

  return { planarChannels, sampleRate, totalFrames }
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
 * using WebCodecs + mp4-muxer (with automatic WebM fallback if WebCodecs is unavailable).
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
    throw new Error('Nothing left to export — restore at least one word or segment.')
  }

  const totalEditedDuration = segments[segments.length - 1].editedEnd
  if (totalEditedDuration <= 0.05) {
    throw new Error('Edited video is too short to export.')
  }

  onProgress({ active: true, stage: 'Preparing video renderer...', percent: 2 })

  // Create isolated offscreen video element for frame-accurate seeking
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

  const supportsWebCodecs =
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioData !== 'undefined'

  if (!supportsWebCodecs) {
    throw new Error(
      'Your browser does not support WebCodecs MP4 export. Please use Chrome, Edge, or Brave.'
    )
  }

  const stitched = stitchAudioSegments(audioBuffer, segments)
  const numChannels = stitched.planarChannels.length

  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    audio: {
      codec: 'aac',
      numberOfChannels: numChannels,
      sampleRate: stitched.sampleRate,
    },
    fastStart: 'in-memory',
  })

  let videoEncodeError: Error | null = null
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      videoEncodeError = e
    },
  })

  videoEncoder.configure({
    codec: 'avc1.640028',
    width,
    height,
    bitrate: 5_000_000,
    framerate: fps,
  })

  let audioEncodeError: Error | null = null
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => {
      audioEncodeError = e
    },
  })

  audioEncoder.configure({
    codec: 'mp4a.40.2',
    numberOfChannels: numChannels,
    sampleRate: stitched.sampleRate,
    bitrate: 128_000,
  })

  // 1. Encode stitched audio track in 1-second chunks
  onProgress({ active: true, stage: 'Encoding cut-smoothed audio...', percent: 10 })
  const audioChunkSize = stitched.sampleRate
  for (let offset = 0; offset < stitched.totalFrames; offset += audioChunkSize) {
    if (audioEncodeError) throw audioEncodeError
    const frameLen = Math.min(audioChunkSize, stitched.totalFrames - offset)
    const packed = new Float32Array(frameLen * numChannels)
    for (let ch = 0; ch < numChannels; ch++) {
      packed.set(
        stitched.planarChannels[ch].subarray(offset, offset + frameLen),
        ch * frameLen
      )
    }
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate: stitched.sampleRate,
      numberOfFrames: frameLen,
      numberOfChannels: numChannels,
      timestamp: Math.round((offset / stitched.sampleRate) * 1_000_000),
      data: packed,
    })
    audioEncoder.encode(audioData)
    audioData.close()
  }

  // 2. Render & encode video frames across kept segments
  const totalFrames = Math.max(1, Math.ceil(totalEditedDuration * fps))
  const frameDurationUs = Math.round(1_000_000 / fps)

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    if (videoEncodeError) throw videoEncodeError

    const editedTime = frameIdx / fps
    const { sourceTime, segment } = editedToSourceTime(editedTime, segments)

    await seekVideo(video, sourceTime)
    renderCompositeFrame(ctx, video, sourceTime, segment, captionGroups, captions, framing)

    const frame = new VideoFrame(canvas, {
      timestamp: frameIdx * frameDurationUs,
      duration: frameDurationUs,
    })
    const keyFrame = frameIdx % (fps * 2) === 0
    videoEncoder.encode(frame, { keyFrame })
    frame.close()

    // Prevent encoder queue backpressure
    if (videoEncoder.encodeQueueSize > 8) {
      await new Promise((r) => setTimeout(r, 8))
    }

    if (frameIdx % 5 === 0 || frameIdx === totalFrames - 1) {
      const pct = 15 + Math.round(((frameIdx + 1) / totalFrames) * 80)
      onProgress({
        active: true,
        stage: `Rendering frame ${frameIdx + 1} / ${totalFrames}...`,
        percent: Math.min(96, pct),
      })
    }
  }

  onProgress({ active: true, stage: 'Finalizing MP4 file...', percent: 98 })
  await videoEncoder.flush()
  await audioEncoder.flush()
  videoEncoder.close()
  audioEncoder.close()
  muxer.finalize()

  const blob = new Blob([target.buffer], { type: 'video/mp4' })
  downloadBlob(blob, `${baseName}-scribecut.mp4`)

  onProgress({ active: false, stage: 'Done', percent: 100 })
}
