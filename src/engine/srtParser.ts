import type { RawWordChunk } from './timeline'

function parseTimestamp(ts: string): number {
  const cleaned = ts.trim().replace(',', '.')
  const parts = cleaned.split(':').map(Number)
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2]
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1]
  }
  return Number(cleaned) || 0
}

/**
 * Parses SRT or VTT files into word-level timestamp chunks by proportionally
 * distributing word durations by character length across each cue.
 */
export function parseSubtitleFile(content: string): RawWordChunk[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/, '')
  const blocks = normalized.split(/\n{2,}/)
  const words: RawWordChunk[] = []

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.length < 2) continue

    const timeLineIdx = lines.findIndex((l) => l.includes('-->'))
    if (timeLineIdx === -1) continue

    const [startStr, endStr] = lines[timeLineIdx].split('-->')
    const start = parseTimestamp(startStr)
    const end = parseTimestamp(endStr.split(' ')[0])
    if (end <= start) continue

    const text = lines
      .slice(timeLineIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .trim()

    const tokens = text.split(/\s+/).filter(Boolean)
    if (tokens.length === 0) continue

    const totalChars = tokens.reduce((acc, t) => acc + Math.max(1, t.length), 0)
    const cueDur = end - start
    let cursor = start

    for (const token of tokens) {
      const share = (Math.max(1, token.length) / totalChars) * cueDur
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
