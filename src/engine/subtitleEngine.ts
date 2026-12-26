/**
 * ScribeCut Subtitle Engine (.SRT / .VTT / .SBV Import, Export & Resegmentation)
 *
 * Ported & extended from Augani/openreel-video (MIT):
 * `packages/core/src/text/subtitle-engine.ts`
 *
 * Adds YouTube .SBV parsing, WebVTT (.vtt) export, proportional word timing
 * generation for ScribeCut's transcript editor, and timing shift utilities.
 */

import type { RawWordChunk, TranscriptToken } from '../types/editor'

export interface SubtitleCue {
  id: string
  text: string
  startTime: number // seconds
  endTime: number // seconds
}

export interface SubtitleParseError {
  line: number
  message: string
  segment?: number
}

export interface SubtitleParseResult {
  success: boolean
  format: 'srt' | 'vtt' | 'sbv' | 'unknown'
  cues: SubtitleCue[]
  errors: SubtitleParseError[]
}

/**
 * Parses SRT (HH:MM:SS,mmm), WebVTT (HH:MM:SS.mmm or MM:SS.mmm), and YouTube SBV
 * (H:MM:SS.mmm) timestamp formats. Returns null if invalid or out of range.
 */
export function parseSubtitleTimestamp(timestamp: string): number | null {
  const match = timestamp
    .trim()
    .match(/^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})$/)
  if (!match) return null

  const hours = match[1] ? parseInt(match[1], 10) : 0
  const minutes = parseInt(match[2], 10)
  const seconds = parseInt(match[3], 10)
  const milliseconds = parseInt(match[4].padEnd(3, '0'), 10)

  if (minutes >= 60 || seconds >= 60) return null
  return hours * 3600 + minutes * 60 + seconds + milliseconds / 1000
}

/** Strips HTML/WebVTT markup tags and decodes common HTML entities. */
export function subtitleMarkupToText(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .trim()
}

export function formatSrtTimestamp(seconds: number): string {
  const safe = !Number.isFinite(seconds) || seconds < 0 ? 0 : seconds
  const totalMs = Math.round(safe * 1000)
  const hours = Math.floor(totalMs / 3600000)
  const minutes = Math.floor((totalMs % 3600000) / 60000)
  const secs = Math.floor((totalMs % 60000) / 1000)
  const ms = totalMs % 1000
  return `${hours.toString().padStart(2, '0')}:${minutes
    .toString()
    .padStart(2, '0')}:${secs.toString().padStart(2, '0')},${ms
    .toString()
    .padStart(3, '0')}`
}

export function formatVttTimestamp(seconds: number): string {
  return formatSrtTimestamp(seconds).replace(',', '.')
}

/**
 * Parses .SRT, .VTT (WebVTT), or .SBV (YouTube SubViewer) subtitle files into
 * clean, validated SubtitleCue objects.
 */
export function parseSubtitleCues(content: string): SubtitleParseResult {
  const cues: SubtitleCue[] = []
  const errors: SubtitleParseError[] = []

  const normalized = content
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')

  const trimmedStart = normalized.trimStart()
  const isWebVTT = /^WEBVTT(?:\s|$)/i.test(trimmedStart)
  const blocks = normalized.split(/\n\n+/).filter((b) => b.trim())

  let detectedFormat: SubtitleParseResult['format'] = isWebVTT ? 'vtt' : 'unknown'
  let lineNumber = 1

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i].trim()
    const lines = block.split('\n')

    if (/^(WEBVTT(?:\s|$)|NOTE(?:\s|$)|STYLE\s*$|REGION\s*$)/i.test(lines[0].trim())) {
      lineNumber += lines.length + 1
      continue
    }

    // Check for SRT/VTT arrow line (`-->`) OR YouTube SBV comma line (`0:00:01.000,0:00:03.500`)
    let tsIdx = lines.findIndex((l) => l.includes('-->'))
    let isSbvBlock = false

    if (tsIdx < 0) {
      tsIdx = lines.findIndex((l) =>
        /^\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}\s*,\s*\d{1,2}:\d{2}:\d{2}[.,]\d{1,3}$/.test(
          l.trim()
        )
      )
      if (tsIdx >= 0) {
        isSbvBlock = true
        if (detectedFormat === 'unknown') detectedFormat = 'sbv'
      }
    } else if (detectedFormat === 'unknown') {
      detectedFormat = 'srt'
    }

    if (tsIdx < 0) {
      errors.push({
        line: lineNumber,
        message: 'Missing subtitle timestamp',
        segment: i + 1,
      })
      lineNumber += lines.length + 1
      continue
    }

    const tsLine = lines[tsIdx].trim()
    let startStr = ''
    let endStr = ''

    if (isSbvBlock) {
      const parts = tsLine.split(',')
      startStr = parts[0] ?? ''
      endStr = parts[1] ?? ''
    } else {
      const m = tsLine.match(/^(.+?)\s*-->\s*(.+?)(?:\s+.*)?$/)
      if (!m) {
        errors.push({
          line: lineNumber + tsIdx,
          message: `Invalid timestamp format: "${tsLine}"`,
          segment: i + 1,
        })
        lineNumber += lines.length + 1
        continue
      }
      startStr = m[1]
      endStr = m[2]
    }

    const startTime = parseSubtitleTimestamp(startStr)
    const endTime = parseSubtitleTimestamp(endStr)

    if (startTime === null || endTime === null) {
      errors.push({
        line: lineNumber + tsIdx,
        message: `Invalid timestamp values: "${tsLine}"`,
        segment: i + 1,
      })
      lineNumber += lines.length + 1
      continue
    }

    if (endTime <= startTime) {
      errors.push({
        line: lineNumber + tsIdx,
        message: 'End time must be greater than start time',
        segment: i + 1,
      })
      lineNumber += lines.length + 1
      continue
    }

    const text = subtitleMarkupToText(lines.slice(tsIdx + 1).join('\n'))
    if (!text) {
      errors.push({
        line: lineNumber + tsIdx + 1,
        message: 'Empty subtitle text',
        segment: i + 1,
      })
      lineNumber += lines.length + 1
      continue
    }

    cues.push({
      id: `cue-${i + 1}-${Math.round(startTime * 1000)}`,
      text,
      startTime,
      endTime,
    })

    lineNumber += lines.length + 1
  }

  return {
    success: cues.length > 0 && errors.length === 0,
    format: detectedFormat,
    cues,
    errors,
  }
}

/**
 * Converts subtitle cues into proportional word-level RawWordChunks by character
 * length so imported .SRT / .VTT / .SBV files power word-level highlighting & cuts.
 */
export function cuesToRawWordChunks(cues: readonly SubtitleCue[]): RawWordChunk[] {
  const words: RawWordChunk[] = []
  const sorted = [...cues].sort((a, b) => a.startTime - b.startTime)

  for (const cue of sorted) {
    const tokens = cue.text.replace(/\n+/g, ' ').split(/\s+/).filter(Boolean)
    if (tokens.length === 0) continue

    const totalChars = tokens.reduce((acc, w) => acc + Math.max(1, w.length), 0)
    const dur = Math.max(0.05, cue.endTime - cue.startTime)
    let cursor = cue.startTime

    for (const token of tokens) {
      const share = (Math.max(1, token.length) / totalChars) * dur
      words.push({
        text: token,
        start: cursor,
        end: cursor + share,
      })
      cursor += share
    }
  }

  return words
}

/** Rewrap caption text cleanly by max words per line (ported from openreel-video). */
export function reflowCaptionText(value: string, maxWordsPerLine: number): string {
  const maxWords = Math.max(1, Math.floor(maxWordsPerLine))
  const words = value.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  for (let i = 0; i < words.length; i += maxWords) {
    lines.push(words.slice(i, i + maxWords).join(' '))
  }
  return lines.join('\n')
}

/**
 * Splits a multi-word cue into contiguous single-line cues proportionally
 * (ported from openreel-video).
 */
export function splitCaptionIntoSingleLineCues(
  value: string,
  startTime: number,
  endTime: number,
  maxWordsPerCue: number
): SubtitleCue[] {
  const maxWords = Math.max(1, Math.floor(maxWordsPerCue))
  const words = value.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []

  const safeStart = Math.max(0, startTime)
  const safeEnd = Math.max(safeStart + 0.1, endTime)
  const duration = safeEnd - safeStart
  const out: SubtitleCue[] = []

  for (let i = 0; i < words.length; i += maxWords) {
    const chunk = words.slice(i, i + maxWords)
    const cueStart = safeStart + duration * (i / words.length)
    const cueEnd = safeStart + duration * ((i + chunk.length) / words.length)
    out.push({
      id: `cue-split-${i}-${Math.round(cueStart * 1000)}`,
      text: chunk.join(' '),
      startTime: cueStart,
      endTime: cueEnd,
    })
  }
  return out
}

/** Serializes cues to standard .SRT format. */
export function formatCuesAsSrt(cues: readonly SubtitleCue[]): string {
  const sorted = [...cues].sort((a, b) => a.startTime - b.startTime)
  return sorted
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startTime)} --> ${formatSrtTimestamp(
          cue.endTime
        )}\n${cue.text}`
    )
    .join('\n\n')
}

/** Serializes cues to standard WebVTT (.vtt) format. */
export function formatCuesAsVtt(cues: readonly SubtitleCue[]): string {
  const sorted = [...cues].sort((a, b) => a.startTime - b.startTime)
  const body = sorted
    .map(
      (cue) =>
        `${formatVttTimestamp(cue.startTime)} --> ${formatVttTimestamp(cue.endTime)}\n${cue.text}`
    )
    .join('\n\n')
  return body ? `WEBVTT\n\n${body}\n` : 'WEBVTT\n'
}

/**
 * Shifts all word/silence token timestamps by `offsetSec` (clamped safely to [0, maxDuration]).
 * Useful when an imported .SRT/.VTT is slightly ahead or behind the speaker.
 */
export function shiftTranscriptTokens(
  tokens: readonly TranscriptToken[],
  offsetSec: number,
  maxDuration?: number
): TranscriptToken[] {
  if (Math.abs(offsetSec) < 0.0001) return [...tokens]
  return tokens.map((tok) => {
    const dur = Math.max(0.02, tok.end - tok.start)
    let nextStart = Math.max(0, tok.start + offsetSec)
    let nextEnd = nextStart + dur
    if (typeof maxDuration === 'number' && maxDuration > 0) {
      nextEnd = Math.min(maxDuration, nextEnd)
      nextStart = Math.min(nextStart, Math.max(0, nextEnd - 0.02))
    }
    return { ...tok, start: nextStart, end: nextEnd }
  })
}
