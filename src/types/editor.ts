export type TokenKind = 'word' | 'silence'

export interface TranscriptToken {
  id: string
  kind: TokenKind
  text: string
  start: number // seconds in source media
  end: number // seconds in source media
  deleted: boolean
  isFiller: boolean
  /** User chose to ignore/dismiss this filler or silence highlight on the timeline */
  ignored?: boolean
}

export interface SilenceRange {
  start: number
  end: number
}

export interface AudioAnalysis {
  duration: number
  sampleRate: number
  peaks: number[] // normalized 0..1 waveform bars
  rmsDb: number[] // dB values per 20ms frame for instant silence re-detection
  frameDuration: number // seconds per rmsDb frame (e.g. 0.02s)
  pcm16k: Float32Array // 16kHz mono audio for Whisper
  audioBuffer: AudioBuffer // original decoded audio for clean MP4 export
}

export interface RawWordChunk {
  text: string
  start: number
  end: number
}

export type MediaAssetKind = 'video' | 'audio'

export interface MediaAsset {
  id: string
  kind: MediaAssetKind
  name: string
  file: File
  url: string
  duration: number
  width?: number
  height?: number
  thumbnailUrl?: string
  analysis: AudioAnalysis | null
  analyzing: boolean
  rawWords: RawWordChunk[]
  tokens: TranscriptToken[]
}

export interface VideoClip {
  id: string
  assetId: string
  name: string
  sourceStart: number // trim start inside source asset (seconds)
  sourceEnd: number // trim end inside source asset (seconds)
  volume: number // 0..1.5
  muted: boolean
}

export interface AudioClip {
  id: string
  assetId: string
  name: string
  timelineStart: number // start position on project edited timeline (seconds)
  sourceStart: number // trim start inside source audio asset (seconds)
  sourceEnd: number // trim end inside source audio asset (seconds)
  volume: number // 0..1.5
  fadeIn: number // seconds
  fadeOut: number // seconds
  muted: boolean
}

export interface KeptSegment {
  start: number
  end: number
  editedStart: number
  editedEnd: number
  cutIndex: number
}

export interface ProjectSegment extends KeptSegment {
  id: string
  clipId: string
  assetId: string
  volume: number
  muted: boolean
}

export interface EditStats {
  originalDuration: number
  editedDuration: number
  savedSeconds: number
  savedPercent: number
  totalWords: number
  deletedWords: number
  silenceCount: number
  deletedSilences: number
  fillerCount: number
  deletedFillers: number
}

export type CaptionPresetId =
  | 'hormozi'
  | 'submagic'
  | 'minimal'
  | 'mrbeast'
  | 'cinema'
  | 'neon'

export interface CaptionSettings {
  enabled: boolean
  preset: CaptionPresetId
  fontSize: number // percentage of base scale (60..160)
  wordsPerLine: number // 1..5
  positionY: number // 15..90 (% from top)
  activeColor: string
  uppercase: boolean
  showEmojis: boolean
}

export type AspectRatio = 'original' | '9:16' | '1:1' | '16:9'

export interface FramingSettings {
  aspectRatio: AspectRatio
  panX: number // -50..50 (%)
  autoPunchZoom: boolean
  zoomAmount: number // 1.04..1.18
}

export interface SilenceSettings {
  thresholdDb: number // e.g. -36
  minSilenceSec: number // e.g. 0.45
  paddingMs: number // e.g. 80
}

export type WhisperModelId =
  | 'onnx-community/whisper-base.en_timestamped'
  | 'onnx-community/whisper-small.en_timestamped'
  | 'onnx-community/whisper-base_timestamped'
  | 'onnx-community/whisper-small_timestamped'
  | 'onnx-community/whisper-tiny.en_timestamped'

export type ComputeDevice = 'auto' | 'webgpu' | 'wasm'

export interface GpuAdapterInfo {
  supported: boolean
  available: boolean
  vendor: string
  architecture: string
  description: string
  isIntegratedLikely: boolean
  error?: string
}

export interface TranscriptionProgress {
  status: 'idle' | 'loading-model' | 'transcribing' | 'done' | 'error'
  percent: number
  message: string
  device?: 'webgpu' | 'wasm'
  assetId?: string
  gpuFallbackReason?: string
}

export interface ExportProgress {
  active: boolean
  stage: string
  percent: number
}

export type StudioLeftTab = 'media' | 'audio' | 'transcript'

export interface SelectedTimelineItem {
  kind: 'video' | 'audio'
  id: string
}
