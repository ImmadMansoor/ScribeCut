export interface SpeechSpan {
  start: number
  end: number
}

export interface RawWhisperChunk {
  text: string
  timestamp?: [number | null, number | null]
}

export interface TimedWord {
  text: string
  start: number
  end: number
}

const NON_SPEECH_ARTIFACT_RE =
  /^(\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪+|🎵+|music|applause|laughter|silence|blank_audio)$/i

const TRAILING_PUNCT_ONLY_RE = /^[.,!?;:…—–\-)\]"'”’]+$/
const CURRENCY_PREFIX_ONLY_RE = /^[$€£¥₹#]+$/
const CONTRACTION_SUFFIX_RE = /^('s|'t|'m|'re|'ve|'ll|'d|n't|’s|’t|’m|’re|’ve|’ll|’d|n’t)[.,!?;:]*$/i

/**
 * Adaptive energy-based speech segmentation on 16kHz mono PCM.
 * - Computes an adaptive noise floor from the 15th percentile RMS dB so
 *   podcasts with room tone or light background noise still split at pauses.
 * - Never blindly cuts mid-word at a fixed 19s mark: any continuous speech
 *   run > 20s is cut at the quietest 120ms energy valley inside [12s, 22s].
 */
export function extractAdaptiveSpeechSpans(
  pcm: Float32Array,
  sampleRate = 16000
): SpeechSpan[] {
  const duration = pcm.length / sampleRate
  if (duration <= 0.1) return []

  const frameSec = 0.02
  const frameSamples = Math.max(1, Math.floor(sampleRate * frameSec))
  const numFrames = Math.ceil(pcm.length / frameSamples)
  const frameDb = new Float32Array(numFrames)

  for (let i = 0; i < numFrames; i++) {
    const s = i * frameSamples
    const e = Math.min(pcm.length, s + frameSamples)
    let sumSq = 0
    for (let j = s; j < e; j++) {
      const v = pcm[j]
      sumSq += v * v
    }
    const rms = Math.sqrt(sumSq / Math.max(1, e - s))
    frameDb[i] = rms > 1e-7 ? 20 * Math.log10(rms) : -100
  }

  // Adaptive threshold: 15th percentile noise floor + 7 dB, clamped to [-44, -26] dB
  const sortedDb = Array.from(frameDb).sort((a, b) => a - b)
  const noiseFloor = sortedDb[Math.floor(sortedDb.length * 0.15)] ?? -50
  const speechPeak = sortedDb[Math.floor(sortedDb.length * 0.92)] ?? -14
  const dynamicRange = Math.max(6, speechPeak - noiseFloor)
  const thresholdDb = Math.max(
    -44,
    Math.min(-26, noiseFloor + Math.min(8, dynamicRange * 0.28))
  )

  const minSplitSilenceFrames = Math.round(0.55 / frameSec)
  const breaks: { start: number; end: number }[] = []
  let runStart = -1

  for (let i = 0; i < numFrames; i++) {
    if (frameDb[i] < thresholdDb) {
      if (runStart === -1) runStart = i
    } else {
      if (runStart !== -1 && i - runStart >= minSplitSilenceFrames) {
        breaks.push({ start: runStart * frameSec, end: i * frameSec })
      }
      runStart = -1
    }
  }
  if (runStart !== -1 && numFrames - runStart >= minSplitSilenceFrames) {
    breaks.push({ start: runStart * frameSec, end: duration })
  }

  const rawSpans: SpeechSpan[] = []
  let cursor = 0
  for (const b of breaks) {
    if (b.start - cursor > 0.15) {
      rawSpans.push({
        start: Math.max(0, cursor - 0.14),
        end: Math.min(duration, b.start + 0.14),
      })
    }
    cursor = b.end
  }
  if (duration - cursor > 0.15) {
    rawSpans.push({
      start: Math.max(0, cursor - 0.14),
      end: duration,
    })
  }

  if (rawSpans.length === 0) {
    rawSpans.push({ start: 0, end: duration })
  }

  // Merge tiny adjacent spans (< 2.5s) if gap is small and combined <= 18s
  const mergedSpans: SpeechSpan[] = []
  for (const sp of rawSpans) {
    const prev = mergedSpans[mergedSpans.length - 1]
    if (prev && sp.start - prev.end < 0.8 && sp.end - prev.start <= 18) {
      prev.end = Math.max(prev.end, sp.end)
    } else {
      mergedSpans.push({ ...sp })
    }
  }

  // Split any long continuous speech span at its quietest energy valley (never mid-word)
  const finalSpans: SpeechSpan[] = []
  for (const sp of mergedSpans) {
    if (sp.end - sp.start <= 22) {
      finalSpans.push(sp)
      continue
    }

    let c = sp.start
    while (sp.end - c > 22) {
      const cutTime = findQuietestValley(frameDb, frameSec, c + 12, Math.min(sp.end - 4, c + 21))
      finalSpans.push({
        start: Math.max(0, c - (c > sp.start ? 0.12 : 0)),
        end: Math.min(duration, cutTime + 0.12),
      })
      c = cutTime
    }
    if (sp.end - c > 0.15) {
      finalSpans.push({
        start: Math.max(0, c - (c > sp.start ? 0.12 : 0)),
        end: sp.end,
      })
    }
  }

  return finalSpans
}

/**
 * Finds the timestamp with the lowest 120ms moving-average energy inside [searchStart, searchEnd].
 */
export function findQuietestValley(
  frameDb: Float32Array,
  frameSec: number,
  searchStart: number,
  searchEnd: number
): number {
  const startIdx = Math.max(0, Math.floor(searchStart / frameSec))
  const endIdx = Math.min(frameDb.length - 1, Math.floor(searchEnd / frameSec))
  if (endIdx <= startIdx) return searchStart

  const win = 3 // +/- 3 frames (~140ms window)
  let bestIdx = Math.floor((startIdx + endIdx) / 2)
  let bestScore = Infinity

  for (let i = startIdx; i <= endIdx; i++) {
    let sum = 0
    let count = 0
    for (let k = Math.max(0, i - win); k <= Math.min(frameDb.length - 1, i + win); k++) {
      sum += frameDb[k]
      count++
    }
    const avg = sum / Math.max(1, count)
    if (avg < bestScore) {
      bestScore = avg
      bestIdx = i
    }
  }

  return bestIdx * frameSec
}

/**
 * Splits a single speech span in half at its quietest internal energy valley.
 * Used as a fallback if Whisper enters a repetition loop on a dense slice.
 */
export function splitSpanAtValley(
  pcm: Float32Array,
  span: SpeechSpan,
  sampleRate = 16000
): [SpeechSpan, SpeechSpan] | null {
  const dur = span.end - span.start
  if (dur < 4) return null

  const frameSec = 0.02
  const startSample = Math.max(0, Math.floor(span.start * sampleRate))
  const endSample = Math.min(pcm.length, Math.ceil(span.end * sampleRate))
  const sub = pcm.subarray(startSample, endSample)
  const frameSamples = Math.max(1, Math.floor(sampleRate * frameSec))
  const numFrames = Math.ceil(sub.length / frameSamples)
  const frameDb = new Float32Array(numFrames)

  for (let i = 0; i < numFrames; i++) {
    const s = i * frameSamples
    const e = Math.min(sub.length, s + frameSamples)
    let sumSq = 0
    for (let j = s; j < e; j++) {
      const v = sub[j]
      sumSq += v * v
    }
    const rms = Math.sqrt(sumSq / Math.max(1, e - s))
    frameDb[i] = rms > 1e-7 ? 20 * Math.log10(rms) : -100
  }

  const relCut = findQuietestValley(frameDb, frameSec, dur * 0.35, dur * 0.65)
  const absCut = span.start + relCut
  return [
    { start: span.start, end: Math.min(span.end, absCut + 0.1) },
    { start: Math.max(span.start, absCut - 0.1), end: span.end },
  ]
}

function isArtifactToken(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return true
  if (NON_SPEECH_ARTIFACT_RE.test(trimmed)) return true
  if (CURRENCY_PREFIX_ONLY_RE.test(trimmed)) return false
  // Pure symbol noise like "..." or "---" or "♪"
  if (!/[a-zA-Z0-9\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF]/.test(trimmed)) {
    return !TRAILING_PUNCT_ONLY_RE.test(trimmed)
  }
  return false
}

/**
 * Converts Whisper chunks from one slice into clean TimedWords:
 * - Preserves BPE leading-whitespace semantics so split contractions ("'t", "'s")
 *   and standalone punctuation (".", ",", "?") attach cleanly to the previous word.
 * - Filters out non-speech artifacts like [BLANK_AUDIO] / (music).
 */
export function extractTimedWordsFromChunks(
  rawChunks: RawWhisperChunk[],
  fallbackText: string | undefined,
  span: SpeechSpan,
  sliceDuration: number,
  isWordLevel: boolean,
  onEstimate?: () => void
): TimedWord[] {
  const words: TimedWord[] = []

  const distributeText = (text: string, start: number, end: number) => {
    const parts = text
      .trim()
      .split(/\s+/)
      .filter((p) => p && !NON_SPEECH_ARTIFACT_RE.test(p))
    if (parts.length === 0) return
    onEstimate?.()
    const totalChars = parts.reduce((acc, p) => acc + Math.max(1, p.length), 0)
    const dur = Math.max(0.08, end - start)
    let cursor = start
    for (const p of parts) {
      const share = (Math.max(1, p.length) / totalChars) * dur
      words.push({ text: p, start: cursor, end: cursor + share })
      cursor += share
    }
  }

  if (rawChunks.length === 0) {
    if (fallbackText?.trim()) {
      distributeText(fallbackText, span.start, span.end)
    }
    return words
  }

  const validTimestamps = rawChunks.every((c) => {
    const s = c.timestamp?.[0]
    return typeof s === 'number' && Number.isFinite(s) && s >= -0.05 && s <= sliceDuration + 0.8
  })

  if (!validTimestamps) {
    const joined = rawChunks.map((c) => c.text).join('').trim()
    distributeText(joined, span.start, span.end)
    return words
  }

  for (let i = 0; i < rawChunks.length; i++) {
    const chunk = rawChunks[i]
    const rawText = chunk.text ?? ''
    const trimmed = rawText.trim()
    if (!trimmed) continue
    if (NON_SPEECH_ARTIFACT_RE.test(trimmed)) continue

    const relStart = typeof chunk.timestamp?.[0] === 'number' ? Math.max(0, chunk.timestamp[0]) : 0
    const rawEnd = chunk.timestamp?.[1]
    if (typeof rawEnd !== 'number' || !Number.isFinite(rawEnd) || rawEnd <= relStart) {
      onEstimate?.()
    }
    const nextRelStart =
      typeof rawChunks[i + 1]?.timestamp?.[0] === 'number'
        ? Math.max(relStart, rawChunks[i + 1].timestamp![0] as number)
        : sliceDuration
    const relEnd =
      typeof chunk.timestamp?.[1] === 'number' && Number.isFinite(chunk.timestamp[1])
        ? Math.max(relStart + 0.04, Math.min(sliceDuration, chunk.timestamp[1]))
        : Math.min(sliceDuration, Math.max(relStart + 0.14, nextRelStart))

    const absStart = Math.min(span.end, span.start + relStart)
    const absEnd = Math.min(span.end, Math.max(absStart + 0.04, span.start + relEnd))

    const hasLeadingSpace = /^\s/.test(rawText)
    const prev = words[words.length - 1]

    // Attach orphan trailing punctuation, split BPE numbers (",000", ".5", ":30", "%"),
    // split currency prefixes ("$" + "4,000"), and split contractions/suffixes onto previous word
    const isSplitNumberContinuation =
      prev !== undefined &&
      /\d$/.test(prev.text) &&
      /^([.,:]\d+|%)[.,!?;:]*$/.test(trimmed)

    if (
      isWordLevel &&
      prev &&
      (TRAILING_PUNCT_ONLY_RE.test(trimmed) ||
        CONTRACTION_SUFFIX_RE.test(trimmed) ||
        CURRENCY_PREFIX_ONLY_RE.test(prev.text) ||
        isSplitNumberContinuation ||
        (!hasLeadingSpace && absStart - prev.end < 0.6))
    ) {
      prev.text = `${prev.text}${trimmed}`
      prev.end = Math.max(prev.end, absEnd)
      continue
    }

    if (isArtifactToken(trimmed) || TRAILING_PUNCT_ONLY_RE.test(trimmed)) {
      continue
    }

    const parts = isWordLevel ? [trimmed] : trimmed.split(/\s+/).filter(Boolean)
    if (parts.length === 1) {
      words.push({ text: parts[0], start: absStart, end: absEnd })
    } else {
      distributeText(trimmed, absStart, absEnd)
    }
  }

  return words
}

function normalizeTokenForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9']+/g, '')
    .trim()
}

/**
 * Detects whether Whisper fell into a repetition / hallucination loop on a slice.
 * Catches loops like "I remember that. I remember that. I remember that." x25,
 * or pathological high-rate gibberish bursts.
 */
export function detectHallucinationLoop(words: TimedWord[], sliceDuration: number): boolean {
  if (words.length < 6) return false

  const norms = words.map((w) => normalizeTokenForCompare(w.text)).filter(Boolean)
  if (norms.length < 6) return false

  // 1. Check consecutive repeated n-grams (n = 1..8 words)
  for (let n = 1; n <= 8; n++) {
    if (norms.length < n * 3) continue
    let i = 0
    while (i <= norms.length - n * 3) {
      let repeats = 1
      while (i + (repeats + 1) * n <= norms.length) {
        let match = true
        for (let k = 0; k < n; k++) {
          if (norms[i + k] !== norms[i + repeats * n + k]) {
            match = false
            break
          }
        }
        if (!match) break
        repeats++
      }
      // 4+ consecutive repeats of a single word or 3+ consecutive repeats of a 2..8 word phrase
      if ((n === 1 && repeats >= 4) || (n >= 2 && repeats >= 3)) {
        return true
      }
      i++
    }
  }

  // 2. Abnormal word density + very low lexical diversity (classic Whisper token dump)
  const wordsPerSec = norms.length / Math.max(1, sliceDuration)
  const uniqueRatio = new Set(norms).size / norms.length
  if (sliceDuration >= 3 && norms.length >= 24 && wordsPerSec > 6.0 && uniqueRatio < 0.35) {
    return true
  }

  // 3. Collapsed/stacked timestamps at the very end of a slice (e.g. 12+ words inside last 0.5s)
  const lastTime = words[words.length - 1].end
  const bunchedAtEnd = words.filter((w) => lastTime - w.start < 0.4).length
  if (bunchedAtEnd >= 10) {
    return true
  }

  return false
}

/**
 * Safety-net post-processor: collapses any remaining consecutive 1..8 word
 * repetition loops (>= 3 consecutive repeats for phrases, >= 4 for single words)
 * down to a single natural occurrence.
 */
export function collapseRepetitionLoops(words: TimedWord[]): TimedWord[] {
  if (words.length < 4) return words

  let current = [...words]

  for (let n = 8; n >= 1; n--) {
    const minRepeats = n === 1 ? 4 : 3
    const out: TimedWord[] = []
    let i = 0

    while (i < current.length) {
      let repeats = 1
      while (i + (repeats + 1) * n <= current.length) {
        let match = true
        for (let k = 0; k < n; k++) {
          const a = normalizeTokenForCompare(current[i + k].text)
          const b = normalizeTokenForCompare(current[i + repeats * n + k].text)
          if (!a || a !== b) {
            match = false
            break
          }
        }
        if (!match) break
        repeats++
      }

      if (repeats >= minRepeats) {
        // Keep only the first occurrence and drop the hallucinated copies
        for (let k = 0; k < n; k++) {
          out.push(current[i + k])
        }
        i += repeats * n
      } else {
        out.push(current[i])
        i++
      }
    }

    current = out
  }

  return current
}

/**
 * Deduplicates slight boundary overlaps between adjacent spans and enforces
 * clean, strictly monotonic, non-overlapping timestamps across the full transcript.
 */
export function normalizeAndDeduplicateWords(
  words: TimedWord[],
  totalDuration: number
): TimedWord[] {
  if (words.length === 0) return []

  const sorted = [...words].sort((a, b) => a.start - b.start)
  const deduped: TimedWord[] = []

  for (const w of sorted) {
    const text = w.text.trim()
    if (!text) continue

    const prev = deduped[deduped.length - 1]
    if (prev) {
      const sameWord =
        normalizeTokenForCompare(prev.text) === normalizeTokenForCompare(text)
      // Drop duplicate word emitted in the 0.12s overlap pad between adjacent spans
      if (sameWord && Math.abs(w.start - prev.start) < 0.32) {
        prev.end = Math.max(prev.end, w.end)
        continue
      }
    }

    const start = Math.max(0, Math.min(totalDuration, w.start))
    const end = Math.max(start + 0.04, Math.min(totalDuration, w.end))
    deduped.push({ text, start, end })
  }

  // Enforce clean non-overlapping monotonic timestamps
  for (let i = 1; i < deduped.length; i++) {
    const prev = deduped[i - 1]
    const curr = deduped[i]
    if (curr.start < prev.end) {
      if (curr.start > prev.start + 0.04) {
        prev.end = curr.start
      } else {
        curr.start = Math.min(totalDuration, prev.end)
        curr.end = Math.max(curr.start + 0.04, Math.min(totalDuration, curr.end))
      }
    }
  }

  return collapseRepetitionLoops(deduped)
}
