import type {
  AspectRatio,
  CaptionPresetId,
  CaptionSettings,
  FramingSettings,
  KeptSegment,
  TranscriptToken,
} from '../types/editor'

export interface CaptionPresetMeta {
  id: CaptionPresetId
  name: string
  tagline: string
  defaultActiveColor: string
  defaultUppercase: boolean
  previewBg: string
}

export const CAPTION_PRESETS: CaptionPresetMeta[] = [
  {
    id: 'hormozi',
    name: 'Hormozi Bold',
    tagline: 'Heavy stroke + yellow active pop',
    defaultActiveColor: '#facc15',
    defaultUppercase: true,
    previewBg: 'from-amber-500/20 to-yellow-500/5',
  },
  {
    id: 'submagic',
    name: 'Submagic Glow',
    tagline: 'Emerald highlight pill + pop',
    defaultActiveColor: '#34d399',
    defaultUppercase: true,
    previewBg: 'from-emerald-500/20 to-teal-500/5',
  },
  {
    id: 'mrbeast',
    name: 'MrBeast Punch',
    tagline: 'Comic display impact + bounce',
    defaultActiveColor: '#fb923c',
    defaultUppercase: true,
    previewBg: 'from-orange-500/20 to-red-500/5',
  },
  {
    id: 'minimal',
    name: 'Clean Glass',
    tagline: 'Sleek pill for tutorials & tech',
    defaultActiveColor: '#818cf8',
    defaultUppercase: false,
    previewBg: 'from-indigo-500/20 to-slate-500/5',
  },
  {
    id: 'cinema',
    name: 'Cinema Serif',
    tagline: 'Editorial documentary elegance',
    defaultActiveColor: '#fde68a',
    defaultUppercase: false,
    previewBg: 'from-stone-500/20 to-zinc-500/5',
  },
  {
    id: 'neon',
    name: 'Neon Cyber',
    tagline: 'Electric glow active word',
    defaultActiveColor: '#22d3ee',
    defaultUppercase: true,
    previewBg: 'from-cyan-500/20 to-fuchsia-500/5',
  },
]

const KEYWORD_EMOJIS: Record<string, string> = {
  video: '🎬',
  videos: '🎬',
  money: '💸',
  free: '✨',
  fast: '⚡',
  seconds: '⏱️',
  fire: '🔥',
  viral: '🚀',
  secret: '🤫',
  stop: '🛑',
  cut: '✂️',
  cuts: '✂️',
  magic: '✨',
  ai: '🤖',
  brain: '🧠',
  love: '❤️',
  amazing: '🤯',
  crazy: '🤯',
  subscribe: '🔔',
  like: '👍',
  captions: '💬',
  caption: '💬',
  youtube: '▶️',
  tiktok: '🎵',
  reels: '📱',
  shorts: '📱',
  privacy: '🔒',
  offline: '💻',
  browser: '🌐',
  perfect: '🎯',
  mistake: '❌',
  mistakes: '❌',
  clean: '✨',
  pro: '🏆',
  export: '📦',
}

export function getOutputDimensions(
  sourceWidth: number,
  sourceHeight: number,
  aspectRatio: AspectRatio,
  maxDimension = 1080
): { width: number; height: number } {
  const sw = Math.max(2, sourceWidth || 1280)
  const sh = Math.max(2, sourceHeight || 720)

  let targetW = sw
  let targetH = sh

  if (aspectRatio === '9:16') {
    targetW = 1080
    targetH = 1920
  } else if (aspectRatio === '1:1') {
    targetW = 1080
    targetH = 1080
  } else if (aspectRatio === '16:9') {
    targetW = 1920
    targetH = 1080
  }

  // Fit inside maxDimension while keeping dimensions even (required for H.264!)
  const scale = Math.min(1, maxDimension / Math.max(targetW, targetH))
  const width = Math.max(2, Math.floor((targetW * scale) / 2) * 2)
  const height = Math.max(2, Math.floor((targetH * scale) / 2) * 2)
  return { width, height }
}

export interface CaptionGroup {
  words: TranscriptToken[]
  start: number
  end: number
}

/**
 * Groups kept words into visual caption chunks of N words, breaking on
 * sentence punctuation or long pauses (>0.45s).
 */
export function buildCaptionGroups(
  tokens: TranscriptToken[],
  wordsPerLine: number
): CaptionGroup[] {
  const keptWords = tokens.filter(
    (t) => t.kind === 'word' && !t.deleted && !t.text.startsWith('[Speech ')
  )
  const groups: CaptionGroup[] = []
  let current: TranscriptToken[] = []

  for (let i = 0; i < keptWords.length; i++) {
    const word = keptWords[i]
    const prev = current[current.length - 1]
    const gap = prev ? word.start - prev.end : 0

    if (current.length > 0 && (current.length >= wordsPerLine || gap > 0.45)) {
      groups.push({
        words: current,
        start: current[0].start,
        end: current[current.length - 1].end,
      })
      current = []
    }

    current.push(word)

    if (/[.!?]$/.test(word.text) && current.length >= Math.min(2, wordsPerLine)) {
      groups.push({
        words: current,
        start: current[0].start,
        end: current[current.length - 1].end,
      })
      current = []
    }
  }

  if (current.length > 0) {
    groups.push({
      words: current,
      start: current[0].start,
      end: current[current.length - 1].end,
    })
  }

  return groups
}

/**
 * Renders one video frame + crop + auto punch-in zoom + animated word-by-word captions
 * onto any 2D Canvas (shared by live preview and MP4 exporter for 100% WYSIWYG output).
 */
export function renderCompositeFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  sourceTime: number,
  activeSegment: KeptSegment | null,
  captionGroups: CaptionGroup[],
  captions: CaptionSettings,
  framing: FramingSettings
): void {
  const cw = ctx.canvas.width
  const ch = ctx.canvas.height

  // Background fill
  ctx.fillStyle = '#050608'
  ctx.fillRect(0, 0, cw, ch)

  const vw = video.videoWidth || 1280
  const vh = video.videoHeight || 720

  // Compute cover-fit crop rectangle for target aspect ratio
  const videoRatio = vw / vh
  const canvasRatio = cw / ch

  let cropW = vw
  let cropH = vh
  if (videoRatio > canvasRatio) {
    cropW = vh * canvasRatio
  } else {
    cropH = vw / canvasRatio
  }

  // Pan X (-50..50 maps across available horizontal slack)
  const maxShiftX = Math.max(0, vw - cropW)
  const panFraction = (framing.panX + 50) / 100 // 0..1
  const sxBase = maxShiftX * panFraction
  const syBase = Math.max(0, (vh - cropH) / 2)

  // Alternating auto punch-in zoom on odd jump-cut segments
  const shouldZoom =
    framing.autoPunchZoom && activeSegment !== null && activeSegment.cutIndex % 2 === 1
  const zoom = shouldZoom ? framing.zoomAmount : 1

  const zoomedW = cropW / zoom
  const zoomedH = cropH / zoom
  const sx = sxBase + (cropW - zoomedW) / 2
  const sy = syBase + (cropH - zoomedH) / 2

  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(video, sx, sy, zoomedW, zoomedH, 0, 0, cw, ch)
  ctx.restore()

  if (!captions.enabled) return

  // Find active caption group at current sourceTime without overlapping into the next group
  let activeGroup: CaptionGroup | undefined
  for (let i = 0; i < captionGroups.length; i++) {
    const g = captionGroups[i]
    const next = captionGroups[i + 1]
    const effectiveStart = g.start - 0.03
    const effectiveEnd = next
      ? Math.min(g.end + 0.14, next.start - 0.01)
      : g.end + 0.14
    if (sourceTime >= effectiveStart && sourceTime <= effectiveEnd) {
      activeGroup = g
      break
    }
  }
  if (!activeGroup) return

  drawCaptionGroup(ctx, activeGroup, sourceTime, captions)
}

function drawCaptionGroup(
  ctx: CanvasRenderingContext2D,
  group: CaptionGroup,
  sourceTime: number,
  settings: CaptionSettings
): void {
  const cw = ctx.canvas.width
  const ch = ctx.canvas.height
  const minDim = Math.min(cw, ch)
  const basePx = minDim * 0.068 * (settings.fontSize / 100)

  let fontFamily = `'Montserrat', 'Inter', sans-serif`
  let fontWeight = '900'
  let fontStyle = 'normal'

  if (settings.preset === 'mrbeast') {
    fontFamily = `'Bangers', 'Montserrat', sans-serif`
    fontWeight = '400'
  } else if (settings.preset === 'minimal') {
    fontFamily = `'Inter', sans-serif`
    fontWeight = '700'
  } else if (settings.preset === 'cinema') {
    fontFamily = `'Playfair Display', Georgia, serif`
    fontWeight = '700'
    fontStyle = 'italic'
  }

  const fontSize =
    settings.preset === 'mrbeast' ? basePx * 1.24 : settings.preset === 'minimal' ? basePx * 0.78 : basePx

  ctx.save()
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'

  // Determine active word index
  let activeIdx = group.words.findIndex(
    (w) => sourceTime >= w.start - 0.02 && sourceTime <= w.end + 0.04
  )
  if (activeIdx === -1) {
    // Pick last spoken word in group
    for (let i = group.words.length - 1; i >= 0; i--) {
      if (sourceTime >= group.words[i].start) {
        activeIdx = i
        break
      }
    }
    if (activeIdx === -1) activeIdx = 0
  }

  // Optional smart emoji above active caption group
  let matchedEmoji = ''
  if (settings.showEmojis) {
    for (const w of group.words) {
      const clean = w.text.toLowerCase().replace(/[^a-z]/g, '')
      if (KEYWORD_EMOJIS[clean]) {
        matchedEmoji = KEYWORD_EMOJIS[clean]
        break
      }
    }
  }

  // Format displayed word strings
  const labels = group.words.map((w) =>
    settings.uppercase ? w.text.toUpperCase() : w.text
  )

  const maxLineW = cw * 0.84
  let effectiveFontSize = fontSize
  ctx.font = `${fontStyle} ${fontWeight} ${effectiveFontSize}px ${fontFamily}`
  const widestWord = Math.max(
    1,
    ...labels.map((label) => ctx.measureText(label).width * 1.06)
  )
  if (widestWord > maxLineW) {
    effectiveFontSize = Math.max(14, effectiveFontSize * (maxLineW / widestWord))
    ctx.font = `${fontStyle} ${fontWeight} ${effectiveFontSize}px ${fontFamily}`
  }

  const spaceW = Math.max(ctx.measureText(' ').width * 1.5, effectiveFontSize * 0.36)
  const wordWidths = labels.map((label) => ctx.measureText(label).width * 1.06)

  // Wrap into 1 or 2 lines if total width exceeds 84% of canvas
  const lines: number[][] = [[]]
  let currentLineW = 0

  for (let i = 0; i < labels.length; i++) {
    const w = wordWidths[i]
    if (lines[lines.length - 1].length > 0 && currentLineW + spaceW + w > maxLineW) {
      lines.push([i])
      currentLineW = w
    } else {
      lines[lines.length - 1].push(i)
      currentLineW += (lines[lines.length - 1].length > 1 ? spaceW : 0) + w
    }
  }

  const lineHeight = effectiveFontSize * 1.28
  const totalBlockH = lines.length * lineHeight
  const centerY = (settings.positionY / 100) * ch
  const startY = centerY - totalBlockH / 2 + lineHeight / 2

  // Draw optional emoji above block
  if (matchedEmoji) {
    ctx.save()
    ctx.font = `${Math.round(effectiveFontSize * 1.05)}px 'Segoe UI Emoji', 'Apple Color Emoji', sans-serif`
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 12
    ctx.fillText(matchedEmoji, cw / 2, startY - lineHeight * 0.95)
    ctx.restore()
  }

  // For 'minimal' preset, draw clean frosted pill behind each line
  if (settings.preset === 'minimal') {
    lines.forEach((lineIndices, lineIdx) => {
      const lineW =
        lineIndices.reduce((acc, idx) => acc + wordWidths[idx], 0) +
        Math.max(0, lineIndices.length - 1) * spaceW
      const y = startY + lineIdx * lineHeight
      const padX = effectiveFontSize * 0.55
      const padY = effectiveFontSize * 0.34
      ctx.save()
      ctx.fillStyle = 'rgba(10, 12, 18, 0.78)'
      roundRect(
        ctx,
        cw / 2 - lineW / 2 - padX,
        y - effectiveFontSize / 2 - padY / 2,
        lineW + padX * 2,
        effectiveFontSize + padY,
        effectiveFontSize * 0.35
      )
      ctx.fill()
      ctx.restore()
    })
  }

  // Draw words with per-preset highlight & pop animation
  lines.forEach((lineIndices, lineIdx) => {
    const lineW =
      lineIndices.reduce((acc, idx) => acc + wordWidths[idx], 0) +
      Math.max(0, lineIndices.length - 1) * spaceW
    let x = cw / 2 - lineW / 2
    const y = startY + lineIdx * lineHeight

    for (const idx of lineIndices) {
      const label = labels[idx]
      const w = wordWidths[idx]
      const wordCenterX = x + w / 2
      const isActive = idx === activeIdx
      const token = group.words[idx]

      // Smooth spring pop on word entry (first 120ms of active word)
      const elapsed = Math.max(0, sourceTime - token.start)
      const popScale =
        isActive && settings.preset !== 'cinema'
          ? 1 + 0.14 * Math.exp(-elapsed * 14) + 0.06
          : 1

      ctx.save()
      ctx.translate(wordCenterX, y)
      ctx.scale(popScale, popScale)
      ctx.font = `${fontStyle} ${fontWeight} ${effectiveFontSize}px ${fontFamily}`

      if (settings.preset === 'submagic' && isActive) {
        const px = effectiveFontSize * 0.24
        const py = effectiveFontSize * 0.18
        ctx.fillStyle = settings.activeColor
        ctx.shadowColor = settings.activeColor
        ctx.shadowBlur = 18
        roundRect(ctx, -w / 2 - px, -effectiveFontSize / 2 - py / 2, w + px * 2, effectiveFontSize + py, effectiveFontSize * 0.24)
        ctx.fill()
        ctx.shadowBlur = 0
        ctx.fillStyle = '#090a0f'
        ctx.fillText(label, 0, 0)
      } else if (settings.preset === 'neon') {
        ctx.shadowColor = isActive ? settings.activeColor : 'rgba(0,0,0,0.85)'
        ctx.shadowBlur = isActive ? 24 : 10
        ctx.lineJoin = 'round'
        ctx.lineWidth = Math.max(3, effectiveFontSize * 0.12)
        ctx.strokeStyle = 'rgba(5, 7, 15, 0.92)'
        ctx.strokeText(label, 0, 0)
        ctx.fillStyle = isActive ? settings.activeColor : '#ffffff'
        ctx.fillText(label, 0, 0)
      } else if (settings.preset === 'minimal') {
        ctx.fillStyle = isActive ? settings.activeColor : '#f4f4f5'
        ctx.fillText(label, 0, 0)
      } else if (settings.preset === 'cinema') {
        ctx.shadowColor = 'rgba(0,0,0,0.9)'
        ctx.shadowBlur = 14
        ctx.shadowOffsetY = 3
        ctx.fillStyle = isActive ? settings.activeColor : 'rgba(255,255,255,0.92)'
        ctx.fillText(label, 0, 0)
      } else {
        // Hormozi & MrBeast heavy stroke + crisp shadow
        ctx.lineJoin = 'round'
        ctx.miterLimit = 2
        ctx.shadowColor = 'rgba(0,0,0,0.88)'
        ctx.shadowBlur = 10
        ctx.shadowOffsetY = effectiveFontSize * 0.08
        ctx.lineWidth = Math.max(5, effectiveFontSize * (settings.preset === 'mrbeast' ? 0.2 : 0.18))
        ctx.strokeStyle = '#000000'
        ctx.strokeText(label, 0, 0)
        ctx.shadowBlur = 0
        ctx.shadowOffsetY = 0
        ctx.fillStyle = isActive ? settings.activeColor : '#ffffff'
        ctx.fillText(label, 0, 0)
      }

      ctx.restore()
      x += w + spaceW
    }
  })

  ctx.restore()
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}
