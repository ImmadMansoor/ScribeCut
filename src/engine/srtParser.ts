import type { RawWordChunk } from './timeline'
import { cuesToRawWordChunks, parseSubtitleCues } from './subtitleEngine'

/**
 * Parses .SRT, .VTT (WebVTT), or .SBV (YouTube) subtitle files into word-level
 * timestamp chunks using the ported openreel-video subtitle engine.
 */
export function parseSubtitleFile(content: string): RawWordChunk[] {
  const { cues } = parseSubtitleCues(content)
  return cuesToRawWordChunks(cues)
}
