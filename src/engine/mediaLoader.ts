import type { MediaAssetKind } from '../types/editor'

const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac', 'opus', 'weba'])

export function inferMediaKind(file: File): MediaAssetKind {
  if (file.type.startsWith('audio/')) return 'audio'
  if (file.type.startsWith('video/')) return 'video'
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return AUDIO_EXTENSIONS.has(ext) ? 'audio' : 'video'
}

export interface VideoProbeMeta {
  duration: number
  width: number
  height: number
  thumbnailUrl?: string
}

/**
 * Probes video dimensions, duration, and generates a lightweight JPEG poster thumbnail.
 */
export function probeVideoFile(url: string): Promise<VideoProbeMeta> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    video.src = url
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'

    let settled = false
    const finish = (meta: VideoProbeMeta) => {
      if (settled) return
      settled = true
      video.pause()
      video.removeAttribute('src')
      video.load()
      resolve(meta)
    }

    const timeout = window.setTimeout(() => {
      finish({
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        width: video.videoWidth || 1280,
        height: video.videoHeight || 720,
      })
    }, 6000)

    const isMostlyBlack = (ctx: CanvasRenderingContext2D, w: number, h: number): boolean => {
      try {
        const data = ctx.getImageData(0, 0, w, h).data
        let sum = 0
        let count = 0
        for (let i = 0; i < data.length; i += 40) {
          sum += data[i] + data[i + 1] + data[i + 2]
          count++
        }
        return count > 0 && sum / (count * 3) < 6
      } catch {
        return false
      }
    }

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0
      const width = video.videoWidth || 1280
      const height = video.videoHeight || 720
      const targetSeek = duration > 0.6 ? Math.min(1.0, duration * 0.15) : 0
      let retriedNonBlack = false

      const captureFrame = () => {
        const thumbW = 240
        const thumbH = Math.max(90, Math.round((height / Math.max(1, width)) * thumbW))
        let thumbnailUrl: string | undefined
        try {
          const canvas = document.createElement('canvas')
          canvas.width = thumbW
          canvas.height = thumbH
          const ctx = canvas.getContext('2d')
          if (ctx) {
            ctx.drawImage(video, 0, 0, thumbW, thumbH)
            if (!retriedNonBlack && duration > 2.5 && isMostlyBlack(ctx, thumbW, thumbH)) {
              retriedNonBlack = true
              video.onseeked = captureFrame
              video.currentTime = Math.min(duration * 0.35, 3.0)
              return
            }
            thumbnailUrl = canvas.toDataURL('image/jpeg', 0.78)
          }
        } catch {
          // Ignore tainted/unsupported frame capture
        }
        window.clearTimeout(timeout)
        finish({ duration, width, height, thumbnailUrl })
      }

      if (targetSeek > 0) {
        video.onseeked = captureFrame
        video.currentTime = targetSeek
      } else {
        video.onloadeddata = captureFrame
      }
    }

    video.onerror = () => {
      window.clearTimeout(timeout)
      finish({ duration: 0, width: 1280, height: 720 })
    }
  })
}
