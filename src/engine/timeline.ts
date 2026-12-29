import type {
  EditStats,
  KeptSegment,
  SilenceRange,
  TranscriptToken,
} from '../types/editor'

const STRICT_VOCAL_FILLERS = new Set([
  'um',
  'uh',
  'uhh',
  'uhhh',
  'umm',
  'ummm',
  'erm',
  'err',
  'hmm',
  'hm',
  'ah',
  'ahh',
])

const CONTEXTUAL_FILLERS = new Set([
  'basically',
  'actually',
  'literally',
])

const LIKE_PRECEDING_GRAMMAR = new Set([
  'seems',
  'seem',
  'seemed',
  'looks',
  'look',
  'looked',
  'feels',
  'feel',
  'felt',
  'sounds',
  'sound',
  'sounded',
  'more',
  'just',
  'would',
  'id',
  "i'd",
  'i',
  'you',
  'we',
  'they',
  'dont',
  "don't",
  'didnt',
  "didn't",
  'really',
  'be',
  'was',
  'were',
  'is',
  'are',
  'something',
  'anything',
  'nothing',
  'things',
  'stuff',
  'of',
  'acted',
  'acting',
  'acts',
  'treated',
])

const TWO_WORD_FILLERS = new Set([
  'you know',
  'i mean',
  'sort of',
  'kind of',
])

export function cleanWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^[^a-z0-9']+|[^a-z0-9']+$/gi, '')
    .trim()
}

export function isSingleFillerWord(raw: string): boolean {
  const w = cleanWord(raw)
  return STRICT_VOCAL_FILLERS.has(w) || CONTEXTUAL_FILLERS.has(w)
}

export interface RawWordChunk {
  text: string
  start: number
  end: number
}

/**
 * Merges transcribed words with detected audio silences into a clean,
 * editable token stream (words + pause pills).
 */
export function buildTranscriptTokens(
  rawWords: RawWordChunk[],
  silences: SilenceRange[],
  totalDuration: number,
  minGapAsSilenceSec = 0.45
): TranscriptToken[] {
  const words: TranscriptToken[] = rawWords
    .map((w, idx) => {
      const start = Math.max(0, Math.min(totalDuration, w.start))
      const end = Math.max(start + 0.04, Math.min(totalDuration, w.end))
      return {
        id: `w-${idx}-${Math.round(start * 1000)}`,
        kind: 'word' as const,
        text: w.text.trim(),
        start,
        end,
        deleted: false,
        isFiller: isSingleFillerWord(w.text),
      }
    })
    .filter((w) => w.text.length > 0)

  // Flag two-word fillers ("you know", "i mean") and standalone filler "like"
  // without breaking real phrases ("seems like", "more like", "would like", "I like")
  for (let i = 0; i < words.length; i++) {
    const currClean = cleanWord(words[i].text)
    if (currClean === 'like') {
      const prevRaw = i > 0 ? words[i - 1].text : ''
      const prevClean = cleanWord(prevRaw)
      const isGrammaticalLike =
        prevClean.length > 0 &&
        !/[,.!?]$/.test(prevRaw) &&
        LIKE_PRECEDING_GRAMMAR.has(prevClean)
      if (!isGrammaticalLike && (/[,]$/.test(words[i].text) || /[,]$/.test(prevRaw))) {
        words[i].isFiller = true
      }
    }

    if (i < words.length - 1) {
      const pair = `${currClean} ${cleanWord(words[i + 1].text)}`
      if (TWO_WORD_FILLERS.has(pair)) {
        words[i].isFiller = true
        words[i + 1].isFiller = true
      }
    }
  }

  // If no words exist yet (silence-only mode before transcription), return audio silences + speech blocks
  if (words.length === 0) {
    const tokens: TranscriptToken[] = []
    let cursor = 0
    let idx = 0
    for (const s of silences) {
      if (s.start > cursor + 0.05) {
        tokens.push({
          id: `seg-${idx++}`,
          kind: 'word',
          text: `[Speech ${formatShortTime(cursor)}–${formatShortTime(s.start)}]`,
          start: cursor,
          end: s.start,
          deleted: false,
          isFiller: false,
        })
      }
      tokens.push({
        id: `sil-${idx++}`,
        kind: 'silence',
        text: `${(s.end - s.start).toFixed(1)}s`,
        start: s.start,
        end: s.end,
        deleted: false,
        isFiller: false,
      })
      cursor = s.end
    }
    if (cursor < totalDuration - 0.05) {
      tokens.push({
        id: `seg-${idx++}`,
        kind: 'word',
        text: `[Speech ${formatShortTime(cursor)}–${formatShortTime(totalDuration)}]`,
        start: cursor,
        end: totalDuration,
        deleted: false,
        isFiller: false,
      })
    }
    return tokens
  }

  // Interleave silence pills between words where audio silences or large speech gaps occur
  const result: TranscriptToken[] = []
  let silenceIdx = 0

  const addSilenceBetween = (gapStart: number, gapEnd: number) => {
    const gap = gapEnd - gapStart
    if (gap < 0.25) return

    // Check if an audio-detected silence overlaps this gap
    const matching = silences.find(
      (s) => Math.min(s.end, gapEnd) - Math.max(s.start, gapStart) >= 0.2
    )

    if (matching) {
      const sStart = Math.max(gapStart, matching.start)
      const sEnd = Math.min(gapEnd, matching.end)
      if (sEnd - sStart >= 0.22) {
        result.push({
          id: `sil-${silenceIdx++}-${Math.round(sStart * 1000)}`,
          kind: 'silence',
          text: `${(sEnd - sStart).toFixed(1)}s`,
          start: sStart,
          end: sEnd,
          deleted: false,
          isFiller: false,
        })
        return
      }
    }

    if (gap >= minGapAsSilenceSec) {
      const pad = Math.min(0.08, gap * 0.15)
      const sStart = gapStart + pad
      const sEnd = gapEnd - pad
      if (sEnd - sStart >= 0.22) {
        result.push({
          id: `sil-${silenceIdx++}-${Math.round(sStart * 1000)}`,
          kind: 'silence',
          text: `${(sEnd - sStart).toFixed(1)}s`,
          start: sStart,
          end: sEnd,
          deleted: false,
          isFiller: false,
        })
      }
    }
  }

  // Leading silence
  if (words[0].start >= minGapAsSilenceSec) {
    addSilenceBetween(0, words[0].start)
  }

  for (let i = 0; i < words.length; i++) {
    result.push(words[i])
    if (i < words.length - 1) {
      addSilenceBetween(words[i].end, words[i + 1].start)
    }
  }

  // Trailing silence
  const last = words[words.length - 1]
  if (totalDuration - last.end >= minGapAsSilenceSec) {
    addSilenceBetween(last.end, totalDuration)
  }

  return result
}

export interface CutBoundaryRefinement {
  enabled: boolean
  silences: SilenceRange[]
  /** Optional per-frame RMS dB envelope used to protect retained word endings from quiet consonant clipping. */
  rmsDb?: number[]
  /** Duration (sec) of each RMS frame in `rmsDb` (e.g., 0.02). */
  frameDuration?: number
  /** Peak dB threshold above which overlapping RMS frames block trimming a deleted pause into a retained word. */
  retainedWordGuardDb?: number
  /** Max unowned gap (sec) between a padded silence end and a deleted word's start. */
  maxOnsetSnapSec?: number
  /** Max sustained silence (sec) trimmed backward past a preceding word's end. */
  maxTailTrimSec?: number
  /** Optional clip source span: only deleted tokens whose raw range overlaps this span apply. */
  clipBounds?: { start: number; end: number }
}

function hasRmsAboveThreshold(
  rmsDb: number[],
  frameDuration: number,
  startSec: number,
  endSec: number,
  thresholdDb: number
): boolean {
  if (rmsDb.length === 0 || frameDuration <= 0 || endSec <= startSec + 1e-6) return false
  const firstFrame = Math.max(0, Math.floor((startSec + 1e-6) / frameDuration))
  const lastFrame = Math.min(
    rmsDb.length - 1,
    Math.ceil((endSec - 1e-6) / frameDuration) - 1
  )
  for (let idx = firstFrame; idx <= lastFrame; idx++) {
    if (rmsDb[idx] > thresholdDb) return true
  }
  return false
}

/**
 * Resolves derived deletion ranges from tokens without mutating raw timestamps.
 * When `refinement.enabled` is false (default), returns exact deleted token spans.
 * When enabled:
 * - A deleted phrase-leading word absorbs bounded unowned post-silence onset [s.end, word.start]
 *   using the nearest preceding eligible silence (greatest s.end).
 * - A deleted silence pill trims sustained trailing silence back to s.start without crossing the prior word,
 *   and refuses to trim into a retained preceding word when any overlapping RMS frame exceeds `retainedWordGuardDb` (-48 dB).
 * - When `clipBounds` is provided, deleted tokens whose raw range does not overlap the clip are skipped
 *   so inferred onset/tail extensions never alter an unrelated trimmed clip.
 */
export function resolveDeletionRanges(
  tokens: TranscriptToken[],
  duration: number,
  refinement?: CutBoundaryRefinement
): { start: number; end: number }[] {
  if (duration <= 0) return []
  const ordered = [...tokens].sort((a, b) => a.start - b.start)
  const useRefinement = Boolean(refinement?.enabled && refinement.silences.length > 0)
  const silences = useRefinement ? refinement!.silences : []
  const rmsDb = refinement?.rmsDb
  const frameDuration = refinement?.frameDuration ?? 0
  const retainedWordGuardDb = refinement?.retainedWordGuardDb ?? -48
  const maxOnsetSnapSec = refinement?.maxOnsetSnapSec ?? 0.6
  const maxTailTrimSec = refinement?.maxTailTrimSec ?? 0.8
  const clipBounds = refinement?.clipBounds

  const cuts: { start: number; end: number }[] = []

  for (let i = 0; i < ordered.length; i++) {
    const t = ordered[i]
    if (!t.deleted || t.end <= t.start) continue

    const rawStart = Math.max(0, t.start)
    const rawEnd = Math.min(duration, t.end)
    if (clipBounds && (rawEnd <= clipBounds.start || rawStart >= clipBounds.end)) {
      continue
    }

    let start = rawStart
    const end = rawEnd

    if (useRefinement) {
      let prevWord: TranscriptToken | null = null
      for (let j = i - 1; j >= 0; j--) {
        if (ordered[j].kind === 'word') {
          prevWord = ordered[j]
          break
        }
      }

      if (t.kind === 'word') {
        // Choose the nearest preceding eligible silence (greatest s.end) so we never jump across a more recent pause
        let precedingSilence: SilenceRange | null = null
        for (const s of silences) {
          if (
            s.end <= t.start + 0.001 &&
            t.start - s.end <= maxOnsetSnapSec &&
            (!prevWord || s.end >= prevWord.end - 0.02)
          ) {
            if (!precedingSilence || s.end > precedingSilence.end) {
              precedingSilence = s
            }
          }
        }
        if (precedingSilence) {
          start = Math.min(start, Math.max(0, precedingSilence.end))
        }
      } else if (t.kind === 'silence') {
        let overlapping: SilenceRange | null = null
        let bestOverlap = 0
        for (const s of silences) {
          const ov = Math.min(s.end, t.end) - Math.max(s.start, t.start)
          if (ov >= 0.12 && ov > bestOverlap) {
            bestOverlap = ov
            overlapping = s
          }
        }
        if (overlapping && overlapping.start < start && start - overlapping.start <= maxTailTrimSec) {
          const minAllowed = prevWord ? prevWord.start + 0.08 : 0
          let candidateStart = Math.min(start, Math.max(minAllowed, overlapping.start))
          if (
            prevWord &&
            !prevWord.deleted &&
            candidateStart < prevWord.end &&
            rmsDb &&
            rmsDb.length > 0 &&
            frameDuration > 0
          ) {
            const extraEnd = Math.min(start, prevWord.end)
            if (hasRmsAboveThreshold(rmsDb, frameDuration, candidateStart, extraEnd, retainedWordGuardDb)) {
              candidateStart = Math.min(start, Math.max(candidateStart, prevWord.end))
            }
          }
          start = candidateStart
        }
      }
    }

    if (end > start) {
      cuts.push({ start, end })
    }
  }

  return cuts.sort((a, b) => a.start - b.start)
}

/**
 * Computes contiguous kept segments by subtracting all deleted tokens from [0, duration].
 */
export function computeKeptSegments(
  tokens: TranscriptToken[],
  duration: number,
  refinement?: CutBoundaryRefinement
): KeptSegment[] {
  if (duration <= 0) return []

  const cuts = resolveDeletionRanges(tokens, duration, refinement)

  // Merge overlapping or adjacent cuts (within 60ms)
  const mergedCuts: { start: number; end: number }[] = []
  for (const c of cuts) {
    const prev = mergedCuts[mergedCuts.length - 1]
    if (prev && c.start <= prev.end + 0.06) {
      prev.end = Math.max(prev.end, c.end)
    } else {
      mergedCuts.push({ ...c })
    }
  }

  const rawKept: { start: number; end: number }[] = []
  let cursor = 0
  for (const cut of mergedCuts) {
    if (cut.start > cursor + 0.04) {
      rawKept.push({ start: cursor, end: cut.start })
    }
    cursor = Math.max(cursor, cut.end)
  }
  if (duration - cursor > 0.04) {
    rawKept.push({ start: cursor, end: duration })
  }

  // Build edited timeline coordinates
  const segments: KeptSegment[] = []
  let editedCursor = 0
  rawKept.forEach((seg, idx) => {
    const len = seg.end - seg.start
    segments.push({
      start: seg.start,
      end: seg.end,
      editedStart: editedCursor,
      editedEnd: editedCursor + len,
      cutIndex: idx,
    })
    editedCursor += len
  })

  return segments
}

export function sourceToEditedTime(
  sourceTime: number,
  segments: KeptSegment[]
): number {
  for (const seg of segments) {
    if (sourceTime < seg.start) {
      return seg.editedStart
    }
    if (sourceTime >= seg.start && sourceTime <= seg.end) {
      return seg.editedStart + (sourceTime - seg.start)
    }
  }
  return segments.length > 0 ? segments[segments.length - 1].editedEnd : 0
}

export function editedToSourceTime(
  editedTime: number,
  segments: KeptSegment[]
): { sourceTime: number; segment: KeptSegment | null } {
  for (const seg of segments) {
    if (editedTime >= seg.editedStart && editedTime <= seg.editedEnd) {
      return {
        sourceTime: seg.start + (editedTime - seg.editedStart),
        segment: seg,
      }
    }
  }
  const last = segments[segments.length - 1] ?? null
  return {
    sourceTime: last ? last.end : 0,
    segment: last,
  }
}

export function computeEditStats(
  tokens: TranscriptToken[],
  segments: KeptSegment[],
  originalDuration: number
): EditStats {
  const editedDuration =
    segments.length > 0 ? segments[segments.length - 1].editedEnd : 0
  const savedSeconds = Math.max(0, originalDuration - editedDuration)
  const savedPercent =
    originalDuration > 0 ? (savedSeconds / originalDuration) * 100 : 0

  let totalWords = 0
  let deletedWords = 0
  let silenceCount = 0
  let deletedSilences = 0
  let fillerCount = 0
  let deletedFillers = 0

  for (const t of tokens) {
    if (t.kind === 'silence') {
      silenceCount++
      if (t.deleted) deletedSilences++
    } else {
      totalWords++
      if (t.deleted) deletedWords++
      if (t.isFiller) {
        fillerCount++
        if (t.deleted) deletedFillers++
      }
    }
  }

  return {
    originalDuration,
    editedDuration,
    savedSeconds,
    savedPercent,
    totalWords,
    deletedWords,
    silenceCount,
    deletedSilences,
    fillerCount,
    deletedFillers,
  }
}

export function formatTime(sec: number): string {
  const safe = Math.max(0, sec)
  const m = Math.floor(safe / 60)
  const s = Math.floor(safe % 60)
  const tenths = Math.floor((safe % 1) * 10)
  return `${m}:${s.toString().padStart(2, '0')}.${tenths}`
}

export function formatShortTime(sec: number): string {
  const safe = Math.max(0, sec)
  const m = Math.floor(safe / 60)
  const s = Math.floor(safe % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}
