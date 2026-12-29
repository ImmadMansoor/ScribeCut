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

export type KeyframeEasingId =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'
  | 'smooth'
  | 'overshoot'
  | 'hold'
  | 'cubic-bezier'

export type CubicBezierControlPoints = [number, number, number, number]

export type KeyframeProperty =
  | 'positionX'
  | 'positionY'
  | 'scaleX'
  | 'scaleY'
  | 'rotation'
  | 'opacity'

export interface Keyframe {
  id: string
  /** Time relative to the clip's start on the edited timeline (seconds, >= 0) */
  time: number
  property: KeyframeProperty
  value: number
  easing: KeyframeEasingId
  bezier?: CubicBezierControlPoints
}

export type CropAspectPreset =
  | 'free'
  | '16:9'
  | '9:16'
  | '1:1'
  | '4:5'
  | '4:3'
  | '21:9'

export interface ClipCrop {
  /** Normalized inset fractions 0..0.92 from each edge of the source video frame */
  left: number
  top: number
  right: number
  bottom: number
  aspectLock: CropAspectPreset
}

export type VideoFitMode = 'cover' | 'contain' | 'fill'

export interface ClipTransform {
  positionX: number // -100..100 (% of canvas width, 0 = centered)
  positionY: number // -100..100 (% of canvas height, 0 = centered)
  scaleX: number // 10..400 (%, 100 = normal)
  scaleY: number // 10..400 (%, 100 = normal)
  uniformScale: boolean
  rotation: number // -360..360 deg
  opacity: number // 0..100 %
  flipH: boolean
  flipV: boolean
  fitMode: VideoFitMode
}

export type CanvasInteractionMode = 'select' | 'transform' | 'crop' | 'mask'

export interface ColorBasicAdjustments {
  exposure: number // -100..100 (stops * 50)
  brightness: number // -100..100
  contrast: number // -100..100
  highlights: number // -100..100
  shadows: number // -100..100
  whites: number // -100..100
  blacks: number // -100..100
  temperature: number // -100..100 (cool..warm)
  tint: number // -100..100 (green..magenta)
  saturation: number // -100..100
  vibrance: number // -100..100
  sharpen: number // 0..100
  vignette: number // -100..100
  fade: number // 0..100
  grain: number // 0..100
}

export type HslChannelId =
  | 'red'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'cyan'
  | 'blue'
  | 'purple'
  | 'magenta'

export interface HslChannelAdjustment {
  hue: number // -180..180 deg
  saturation: number // -100..100
  luminance: number // -100..100
}

export interface CurvePoint {
  x: number // 0..1
  y: number // 0..1
}

export type CurveChannelId = 'master' | 'red' | 'green' | 'blue'

export interface RgbCurvesAdjustments {
  master: CurvePoint[]
  red: CurvePoint[]
  green: CurvePoint[]
  blue: CurvePoint[]
}

export interface ColorWheelValue {
  /** Chromaticity X shift (-1..1, red-cyan axis) */
  x: number
  /** Chromaticity Y shift (-1..1, yellow-blue / green-magenta axis) */
  y: number
  /** Master luminance offset for this tonal range (-1..1) */
  luma: number
}

export interface ColorWheelsAdjustments {
  lift: ColorWheelValue // Shadows
  gamma: ColorWheelValue // Midtones
  gain: ColorWheelValue // Highlights
  offset: ColorWheelValue // Global offset
}

export interface LutAsset {
  id: string
  name: string
  fileName: string
  size: number
  /** Flattened RGB Float32Array of length size^3 * 3 in R-fastest (.cube) order, values 0..1 */
  data: Float32Array
  domainMin: [number, number, number]
  domainMax: [number, number, number]
  builtIn?: boolean
}

export interface ClipColorGrade {
  enabled: boolean
  basic: ColorBasicAdjustments
  hsl: Record<HslChannelId, HslChannelAdjustment>
  curves: RgbCurvesAdjustments
  wheels: ColorWheelsAdjustments
  lutId: string | null
  lutIntensity: number // 0..100
  activePresetId?: string | null
}

export type ClipMaskShape =
  | 'none'
  | 'linear'
  | 'mirror'
  | 'circle'
  | 'rectangle'
  | 'heart'
  | 'star'

export interface ClipMask {
  shape: ClipMaskShape
  centerX: number // 0..100 (% of canvas width)
  centerY: number // 0..100 (% of canvas height)
  width: number // 5..150 (% of canvas width)
  height: number // 5..150 (% of canvas height)
  rotation: number // -180..180 deg
  feather: number // 0..100 (%)
  cornerRadius: number // 0..50 (% for rectangle)
  invert: boolean
}

export type TransitionId =
  | 'none'
  | 'crossfade'
  | 'dip-black'
  | 'dip-white'
  | 'zoom-in'
  | 'zoom-out'
  | 'blur-dissolve'
  | 'glitch-cut'
  | 'push-left'
  | 'push-right'
  | 'push-up'
  | 'push-down'
  | 'flip-h'
  | 'flip-v'
  | 'barn-door'
  | 'quad-split'
  | 'spin-zoom'
  | 'wipe-left'
  | 'wipe-right'
  | 'clock-wipe'
  | 'radial-wipe'
  | 'band-wipe'
  | 'venetian-blind'
  | 'circle-iris'
  | 'diamond-iris'
  | 'eye-iris'

export type TransitionEasingId =
  | 'linear'
  | 'ease-in'
  | 'ease-out'
  | 'ease-in-out'

export interface ClipTransition {
  id: TransitionId
  duration: number // seconds (0.15..2.0)
  easing: TransitionEasingId
}

export interface SpeedRampPoint {
  /** Normalized progress across clip source duration (0..1) */
  t: number
  /** Speed multiplier at this point (0.1..8.0) */
  speed: number
}

export interface ClipSpeedConfig {
  rate: number // constant speed multiplier (0.25..8.0)
  reverse: boolean
  preservePitch: boolean
  /** Optional variable speed curve points (empty = constant rate) */
  rampPoints?: SpeedRampPoint[]
  rampPresetId?: string | null
}

export interface VideoClip {
  id: string
  assetId: string
  name: string
  sourceStart: number // trim start inside source asset (seconds)
  sourceEnd: number // trim end inside source asset (seconds)
  volume: number // 0..1.5
  muted: boolean
  transform?: ClipTransform
  crop?: ClipCrop
  keyframes?: Keyframe[]
  colorGrade?: ClipColorGrade
  mask?: ClipMask
  transitionIn?: ClipTransition
  speed?: ClipSpeedConfig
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
  speedRate: number
  reverse: boolean
  preservePitch: boolean
  rampPoints?: SpeedRampPoint[]
  /** Offset of this segment inside its parent clip's source span (seconds) */
  clipSourceStart: number
  clipSourceDuration: number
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
  | 'poster'
  | 'outline-pill'
  | 'gold-luxury'
  | 'comic-pop'
  | 'retro-box'
  | 'clean-shadow'

export type TextCaseMode = 'none' | 'upper' | 'lower' | 'title'
export type TextAlignMode = 'left' | 'center' | 'right'
export type FontWeightMode = 'normal' | 'bold' | 'black'

export type BlendModeId =
  | 'normal'
  | 'darken'
  | 'multiply'
  | 'color-burn'
  | 'lighten'
  | 'screen'
  | 'color-dodge'
  | 'linear-dodge'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'

export type CaptionAnimationId =
  | 'pop'
  | 'bounce'
  | 'slide-up'
  | 'fade'
  | 'zoom'
  | 'typewriter'
  | 'karaoke-pill'
  | 'glow-pulse'
  | 'elastic'
  | 'wave'
  | 'glitch'
  | 'none'

export type InAnimationId =
  | 'none'
  | 'fade-in'
  | 'pop-in'
  | 'bounce-in'
  | 'slide-in-up'
  | 'slide-in-down'
  | 'slide-in-left'
  | 'slide-in-right'
  | 'zoom-in'
  | 'spin-in'
  | 'rise-blur'
  | 'elastic-in'
  | 'flip-in'
  | 'drop-in'

export type OutAnimationId =
  | 'none'
  | 'fade-out'
  | 'pop-out'
  | 'zoom-out'
  | 'slide-out-up'
  | 'slide-out-down'
  | 'slide-out-left'
  | 'slide-out-right'

export type LoopAnimationId =
  | 'none'
  | 'pulse'
  | 'shake'
  | 'wobble'
  | 'wave'
  | 'flash'
  | 'float-drift'
  | 'rainbow'

export type SpeechBubbleId =
  | 'none'
  | 'classic-speech'
  | 'speech-right'
  | 'thought-cloud'
  | 'shout-burst'
  | 'chat-pill'
  | 'tape-strip'
  | 'cyber-hud'
  | 'ribbon-banner'
  | 'sticky-note'
  | 'quote-bracket'
  | 'pixel-dialog'

export interface TextBubbleStyle {
  id: SpeechBubbleId
  fillColor: string
  strokeColor: string
  strokeWidth: number // 0..10
  opacity: number // 0..100
  padX: number // 10..64
  padY: number // 8..48
  flipX: boolean
}

export interface TextMotionConfig {
  inPreset: InAnimationId
  outPreset: OutAnimationId
  loopPreset: LoopAnimationId
  inDuration: number // 0.1..1.5 seconds
  outDuration: number // 0.1..1.5 seconds
  loopSpeed: number // 0.5..3.0 multiplier
}

export interface TextStrokeStyle {
  enabled: boolean
  color: string
  width: number // 0..24
}

export interface TextBackgroundStyle {
  enabled: boolean
  mode: 'box' | 'pill'
  color: string
  opacity: number // 0..100
  radius: number // 0..48
  padX: number // 0..48
  padY: number // 0..32
  offsetX: number // -24..24
  offsetY: number // -24..24
}

export interface TextGlowStyle {
  enabled: boolean
  color: string
  intensity: number // 0..100
  range: number // 0..60
}

export interface TextShadowStyle {
  enabled: boolean
  color: string
  opacity: number // 0..100
  blur: number // 0..40
  distance: number // 0..30
  angle: number // -180..180 deg
}

export interface TextCurveStyle {
  enabled: boolean
  strength: number // -100..100
}

/**
 * Shared typography + styling properties used by both Auto Captions and standalone Text Overlays.
 */
export interface TextStyleCore {
  fontFamily: string
  fontSize: number // percentage of base scale (50..180)
  fontWeight: FontWeightMode
  italic: boolean
  underline: boolean
  textCase: TextCaseMode
  letterSpacing: number // -4..20
  lineHeight: number // 0.9..2.0
  textAlign: TextAlignMode
  color: string
  activeColor: string
  opacity: number // 0..100
  blendMode?: BlendModeId
  positionX: number // 10..90 (% from left)
  positionY: number // 10..90 (% from top)
  rotation: number // -180..180 deg
  animation: CaptionAnimationId
  motion?: TextMotionConfig
  bubble?: TextBubbleStyle
  stroke: TextStrokeStyle
  background: TextBackgroundStyle
  glow: TextGlowStyle
  shadow: TextShadowStyle
  curve: TextCurveStyle
}

export interface CaptionSettings extends TextStyleCore {
  enabled: boolean
  preset: CaptionPresetId
  wordsPerLine: number // 1..6
  /** Kept in sync with textCase === 'upper' for legacy callers */
  uppercase: boolean
  showEmojis: boolean
  /** When true, styling edits apply to all captions; when false, edits target the selected caption block */
  applyToAll: boolean
  /** Per-caption-block style overrides keyed by the block's first token id */
  groupOverrides: Record<string, Partial<TextStyleCore>>
}

export interface TextOverlayClip {
  id: string
  text: string
  timelineStart: number // seconds on edited timeline
  timelineEnd: number // seconds on edited timeline
  style: TextStyleCore
  keyframes?: Keyframe[]
}

export interface SavedCaptionPreset {
  id: string
  name: string
  createdAt: number
  style: TextStyleCore
}

export interface CustomFontEntry {
  id: string
  name: string
  family: string
  fileName: string
}

export type AspectRatio =
  | 'original'
  | '16:9'
  | '4:3'
  | '2.35:1'
  | '2:1'
  | '1.85:1'
  | '9:16'
  | '3:4'
  | '4:5'
  | '1:1'

export type PreviewQuality = 'full' | 'high' | 'medium' | 'low'

export type SocialPreviewPlatform = 'none' | 'tiktok' | 'shorts' | 'reels'

export type ExportResolutionId =
  | 'source'
  | '480p'
  | '720p'
  | '960p'
  | '1080p'
  | '1200p'
  | '1440p'
  | '3k'
  | '4k'

export type ExportFps = 24 | 30 | 60

export interface ExportSettings {
  resolution: ExportResolutionId
  fps: ExportFps
}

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
  /** Experimental (default off): derive tighter cut edges from padded detected silences without mutating raw timestamps. */
  refineCutBoundaries?: boolean
}

export type WhisperModelId =
  | 'onnx-community/whisper-base.en_timestamped'
  | 'onnx-community/whisper-small.en_timestamped'
  | 'onnx-community/whisper-base_timestamped'
  | 'onnx-community/whisper-small_timestamped'
  | 'onnx-community/whisper-tiny.en_timestamped'

export type ComputeDevice = 'auto' | 'webgpu' | 'wasm'

export type TranscriptionFailureStage =
  | 'adapter-probe'
  | 'model-download'
  | 'session-create'
  | 'first-inference'
  | 'inference'
  | 'post-process'
  | 'timeout'
  | 'worker-error'

export interface GpuAdapterInfo {
  supported: boolean
  available: boolean
  vendor: string
  architecture: string
  description: string
  isFallbackAdapter: boolean
  isIntegratedLikely: boolean
  error?: string
}

export interface TranscriptionProgress {
  status: 'idle' | 'loading-model' | 'transcribing' | 'done' | 'error'
  percent: number
  message: string
  requestedDevice?: ComputeDevice
  device?: 'webgpu' | 'wasm'
  adapterLabel?: string | null
  workerReused?: boolean
  assetId?: string
  gpuFallbackReason?: string
  failureStage?: TranscriptionFailureStage
  recoveryNotice?: string
  timestampWarning?: string
  cacheNotice?: string
}

export interface ExportProgress {
  active: boolean
  stage: string
  percent: number
}

export type StudioLeftTab = 'media' | 'audio' | 'text' | 'transcript'

export interface SelectedTimelineItem {
  kind: 'video' | 'audio' | 'text'
  id: string
}
