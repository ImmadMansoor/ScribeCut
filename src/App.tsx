import {
  ArrowLeft,
  FileText,
  Film,
  FolderOpen,
  LayoutPanelLeft,
  Loader2,
  Music,
  Save,
  Scissors,
  Settings,
  Type,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AudioBinPanel } from './components/AudioBinPanel'
import { LandingDropzone } from './components/LandingDropzone'
import { MediaBinPanel } from './components/MediaBinPanel'
import { MultiTrackTimeline } from './components/MultiTrackTimeline'
import { RelinkMediaModal } from './components/RelinkMediaModal'
import { ResizeHandle } from './components/ResizeHandle'
import { SettingsModal } from './components/SettingsModal'
import { StyleSidebar } from './components/StyleSidebar'
import { TextStudioPanel } from './components/TextStudioPanel'
import { TranscriptEditor } from './components/TranscriptEditor'
import { VideoPreview } from './components/VideoPreview'
import {
  applyAppPreferencesToDom,
  inspectModelBackendCache,
  loadAppPreferences,
  resolveBackendChoice,
  saveAppPreferences,
  type AppPreferences,
} from './engine/appPreferences'
// Include the worker in the loaded app so a cached model can start after
// the connection drops, even if this tab hasn't transcribed anything yet.
import WhisperWorker from './workers/whisperWorker.ts?worker&inline'
import { probeWebGpuAdapter } from './engine/gpuDiagnostics'
import { analyzeMediaAudio, detectSilences } from './engine/audioAnalyzer'
import { buildCaptionGroups } from './engine/captionRenderer'
import { createDefaultColorGrade } from './engine/colorGradingEngine'
import {
  exportCleanTranscript,
  exportEditedMp4,
  buildEditedSubtitleCues,
  exportSubtitles,
  buildFcpxml,
  downloadBlob,
} from './engine/exporters'
import { loadCustomFontFile } from './engine/fontManager'
import { BUILTIN_LUTS, parseLutFile } from './engine/lutParser'
import { inferMediaKind, probeVideoFile } from './engine/mediaLoader'
import {
  clipSourceToEditedTime,
  computeProjectSegments,
  editedToProjectPosition,
  getProjectDuration,
  getVideoClipRanges,
  splitAudioClipAtTimelineTime,
  splitVideoClipAtEditedTime,
  trimAudioClipEdge,
  trimVideoClipEdge,
  type TimelineMarkerHighlight,
} from './engine/multiTrack'
import { moveKeyframesAtTime } from './engine/transformEngine'
import {
  clearProjectAutosaveDraft,
  deserializeCustomLuts,
  downloadProjectFile,
  loadProjectAutosaveDraft,
  matchFilesToManifests,
  parseProjectJson,
  saveProjectAutosaveDraft,
  serializeProject,
  type ScribeCutProjectFile,
} from './engine/projectStorage'
import { type SpeechBubblePreset } from './engine/speechBubbles'
import {
  cuesToRawWordChunks,
  parseSubtitleCues,
  shiftTranscriptTokens,
} from './engine/subtitleEngine'
import {
  createBaseTextStyle,
  createDefaultCaptionSettings,
  createTextOverlayFromTemplate,
  loadSavedPresets,
  persistSavedPresets,
  type TextOverlayTemplate,
} from './engine/textPresets'
import {
  buildTranscriptTokens,
  computeEditStats,
  computeKeptSegments,
} from './engine/timeline'
import type {
  AudioClip,
  CanvasInteractionMode,
  CaptionSettings,
  ClipColorGrade,
  ClipTransition,
  ComputeDevice,
  CustomFontEntry,
  ExportProgress,
  ExportSettings,
  FramingSettings,
  LutAsset,
  MediaAsset,
  RawWordChunk,
  SavedCaptionPreset,
  SelectedTimelineItem,
  SilenceSettings,
  StudioLeftTab,
  TextOverlayClip,
  TextStyleCore,
  TranscriptionProgress,
  TranscriptToken,
  VideoClip,
  WhisperModelId,
} from './types/editor'

const DEFAULT_CAPTIONS: CaptionSettings = createDefaultCaptionSettings()

const DEFAULT_FRAMING: FramingSettings = {
  aspectRatio: 'original',
  panX: 0,
  autoPunchZoom: true,
  zoomAmount: 1.08,
}

const DEFAULT_SILENCE: SilenceSettings = {
  thresholdDb: -36,
  minSilenceSec: 0.45,
  paddingMs: 80,
  refineCutBoundaries: false,
}

interface WorkspaceLayout {
  leftPct: number
  rightPct: number
  timelineHeight: number
}

const DEFAULT_LAYOUT: WorkspaceLayout = {
  leftPct: 34,
  rightPct: 26,
  timelineHeight: 220,
}

const LAYOUT_STORAGE_KEY = 'scribecut.workspaceLayout.v2'
const MIN_LEFT_PCT = 22
const MIN_CENTER_PCT = 22
const MIN_RIGHT_PCT = 18
const MIN_TIMELINE_PX = 168
const MAX_TIMELINE_PX = 360

interface HistorySnapshot {
  videoClips: VideoClip[]
  audioClips: AudioClip[]
  textOverlays: TextOverlayClip[]
  tokensByAsset: Record<string, TranscriptToken[]>
  silence?: SilenceSettings
}

function clampLayout(raw: Partial<WorkspaceLayout>): WorkspaceLayout {
  let leftPct =
    typeof raw.leftPct === 'number' && Number.isFinite(raw.leftPct)
      ? raw.leftPct
      : DEFAULT_LAYOUT.leftPct
  let rightPct =
    typeof raw.rightPct === 'number' && Number.isFinite(raw.rightPct)
      ? raw.rightPct
      : DEFAULT_LAYOUT.rightPct
  const timelineHeight =
    typeof raw.timelineHeight === 'number' && Number.isFinite(raw.timelineHeight)
      ? Math.max(MIN_TIMELINE_PX, Math.min(MAX_TIMELINE_PX, raw.timelineHeight))
      : DEFAULT_LAYOUT.timelineHeight

  leftPct = Math.max(
    MIN_LEFT_PCT,
    Math.min(100 - MIN_CENTER_PCT - MIN_RIGHT_PCT, leftPct)
  )
  rightPct = Math.max(
    MIN_RIGHT_PCT,
    Math.min(100 - MIN_CENTER_PCT - leftPct, rightPct)
  )
  return { leftPct, rightPct, timelineHeight }
}

function loadSavedLayout(): WorkspaceLayout {
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY)
    if (!raw) return DEFAULT_LAYOUT
    return clampLayout(JSON.parse(raw) as Partial<WorkspaceLayout>)
  } catch {
    return DEFAULT_LAYOUT
  }
}

export default function App() {
  const [inStudio, setInStudio] = useState(false)
  const [leftTab, setLeftTab] = useState<StudioLeftTab>('media')

  const [assetsById, setAssetsById] = useState<Record<string, MediaAsset>>({})
  const [assetOrder, setAssetOrder] = useState<string[]>([])
  const [videoClips, setVideoClips] = useState<VideoClip[]>([])
  const [audioClips, setAudioClips] = useState<AudioClip[]>([])
  const [textOverlays, setTextOverlays] = useState<TextOverlayClip[]>([])
  const [customFonts, setCustomFonts] = useState<CustomFontEntry[]>([])
  const [savedPresets, setSavedPresets] = useState<SavedCaptionPreset[]>(loadSavedPresets)
  const [selectedCaptionGroupId, setSelectedCaptionGroupId] = useState<string | null>(null)
  const [hoverPreviewStyle, setHoverPreviewStyle] = useState<TextStyleCore | null>(null)
  const [activeTranscriptAssetId, setActiveTranscriptAssetId] = useState<string | null>(
    null
  )

  const [selectedTimelineItem, setSelectedTimelineItem] =
    useState<SelectedTimelineItem | null>(null)
  const [selectedWordId, setSelectedWordId] = useState<string | null>(null)

  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([])
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([])

  const [captions, setCaptions] = useState<CaptionSettings>(DEFAULT_CAPTIONS)
  const [framing, setFraming] = useState<FramingSettings>(DEFAULT_FRAMING)
  const [silence, setSilence] = useState<SilenceSettings>(DEFAULT_SILENCE)
  const [canvasMode, setCanvasMode] = useState<CanvasInteractionMode>('select')
  const [customLuts, setCustomLuts] = useState<LutAsset[]>([])
  const [colorCompareMode, setColorCompareMode] = useState<
    'graded' | 'original' | 'split'
  >('graded')
  const [focusTabSignal, setFocusTabSignal] = useState<{
    tab: 'captions' | 'transform' | 'color' | 'cuts' | 'export'
    nonce: number
  } | null>(null)
  const [pendingProjectLoad, setPendingProjectLoad] = useState<{
    project: ScribeCutProjectFile
    linkedFiles: Record<string, File>
  } | null>(null)
  const [timelineExport, setTimelineExport] = useState(true)
  const [autosaveDraft, setAutosaveDraft] = useState<ScribeCutProjectFile | null>(null)
  const [sessionDraftSavedAt, setSessionDraftSavedAt] = useState<number | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    loadProjectAutosaveDraft().then(
      (draft) => { if (active) setAutosaveDraft(draft) },
      () => { if (active) setDraftError('Cannot read local drafts') }
    )
    return () => { active = false }
  }, [])

  const projectFileInputRef = useRef<HTMLInputElement>(null)

  const availableLuts = useMemo(
    () => [...customLuts, ...BUILTIN_LUTS],
    [customLuts]
  )

  const lutsById = useMemo(() => {
    const map: Record<string, LutAsset> = {}
    for (const lut of availableLuts) map[lut.id] = lut
    return map
  }, [availableLuts])

  const [preferences, setPreferences] = useState<AppPreferences>(() =>
    loadAppPreferences()
  )
  const [settingsOpen, setSettingsOpen] = useState(false)

  const [modelId, setModelId] = useState<WhisperModelId>(
    () => loadAppPreferences().defaultModelId
  )
  const [computeDevice, setComputeDevice] = useState<ComputeDevice>(
    () => loadAppPreferences().defaultComputeDevice
  )
  const [transcription, setTranscription] = useState<TranscriptionProgress>({
    status: 'idle',
    percent: 0,
    message: '',
  })
  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    active: false,
    stage: '',
    percent: 0,
  })
  const [exportSettings, setExportSettings] = useState<ExportSettings>(() => {
    const p = loadAppPreferences()
    return {
      resolution: p.defaultExportResolution,
      fps: p.defaultExportFps,
    }
  })

  useEffect(() => {
    applyAppPreferencesToDom(preferences)
    saveAppPreferences(preferences)
  }, [preferences])

  const handlePreferencesChange = useCallback((next: AppPreferences) => {
    setPreferences((prev) => {
      if (next.defaultModelId !== prev.defaultModelId) {
        setModelId(next.defaultModelId)
      }
      if (next.defaultComputeDevice !== prev.defaultComputeDevice) {
        setComputeDevice(next.defaultComputeDevice)
      }
      if (
        next.defaultExportResolution !== prev.defaultExportResolution ||
        next.defaultExportFps !== prev.defaultExportFps
      ) {
        setExportSettings({
          resolution: next.defaultExportResolution,
          fps: next.defaultExportFps,
        })
      }
      return next
    })
  }, [])

  const pendingDraft = useRef<(() => ScribeCutProjectFile) | null>(null)
  const handleClearAutosaveDraft = useCallback(async () => {
    pendingDraft.current = null
    try {
      await clearProjectAutosaveDraft()
      setAutosaveDraft(null)
      setSessionDraftSavedAt(null)
      setDraftError(null)
      return true
    } catch {
      setDraftError('Cannot clear local draft')
      return false
    }
  }, [])

  const persistDraft = useCallback(async (project: ScribeCutProjectFile) => {
    try {
      await saveProjectAutosaveDraft(project)
      setAutosaveDraft(project)
      setSessionDraftSavedAt(project.savedAt)
      setDraftError(null)
    } catch {
      setDraftError('Autosave failed')
    }
  }, [])
  const [toast, setToast] = useState<string | null>(null)

  const [isPlaying, setIsPlaying] = useState(false)
  const [currentEditedTime, setCurrentEditedTime] = useState(0)
  const [currentSourceTime, setCurrentSourceTime] = useState(0)
  const [seekRequest, setSeekRequest] = useState<{
    editedTime: number
    nonce: number
  } | null>(null)

  const [layout, setLayout] = useState<WorkspaceLayout>(loadSavedLayout)
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  )

  const workerRef = useRef<Worker | null>(null)
  // Only a fully prepared or successfully completed session can be reused.
  const warmModelRef = useRef<WhisperModelId | null>(null)
  const warmModeRef = useRef<ComputeDevice | null>(null)
  const warmAdapterLabelRef = useRef<string | null>(null)
  const preparationRef = useRef<{
    done: Promise<
      | { ok: true; device: 'webgpu' | 'wasm'; adapterLabel: string | null }
      | {
          ok: false
          device: 'webgpu' | 'wasm'
          reason: 'cancelled' | 'device-error' | 'cache-miss' | 'timeout' | 'other'
          stage?: TranscriptionProgress['failureStage']
          message?: string
        }
    >
    cancel: () => void
    promote: () => void
    device: 'webgpu' | 'wasm'
  } | null>(null)
  const workerDeviceRef = useRef<'webgpu' | 'wasm' | null>(null)
  const jobIdRef = useRef(0)
  const workspaceColRef = useRef<HTMLDivElement>(null)
  const workspaceRowRef = useRef<HTMLDivElement>(null)
  const assetsRef = useRef(assetsById)
  const videoClipsRef = useRef(videoClips)
  const audioClipsRef = useRef(audioClips)
  const textOverlaysRef = useRef(textOverlays)
  const silenceRef = useRef(silence)

  useEffect(() => {
    assetsRef.current = assetsById
  }, [assetsById])
  useEffect(() => {
    videoClipsRef.current = videoClips
  }, [videoClips])
  useEffect(() => {
    audioClipsRef.current = audioClips
  }, [audioClips])
  useEffect(() => {
    textOverlaysRef.current = textOverlays
  }, [textOverlays])
  useEffect(() => {
    silenceRef.current = silence
  }, [silence])

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const sync = () => setIsDesktop(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout))
    } catch {
      // Ignore storage errors
    }
  }, [layout])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 3500)
  }, [])

  const terminateWorker = useCallback(() => {
    preparationRef.current?.cancel()
    workerRef.current?.terminate()
    workerRef.current = null
    warmModelRef.current = null
    warmModeRef.current = null
    warmAdapterLabelRef.current = null
    workerDeviceRef.current = null
  }, [])

  useEffect(() => {
    return () => {
      terminateWorker()
      Object.values(assetsRef.current).forEach((a) => URL.revokeObjectURL(a.url))
    }
  }, [terminateWorker])

  // Snapshot current editable state for Undo/Redo
  const pushHistory = useCallback(() => {
    const tokensByAsset: Record<string, TranscriptToken[]> = {}
    for (const [id, asset] of Object.entries(assetsRef.current)) {
      tokensByAsset[id] = asset.tokens
    }
    const snap: HistorySnapshot = {
      videoClips: videoClipsRef.current,
      audioClips: audioClipsRef.current,
      textOverlays: textOverlaysRef.current,
      tokensByAsset,
      silence: silenceRef.current,
    }
    setUndoStack((u) => [...u.slice(-29), snap])
    setRedoStack([])
  }, [])

  const applySnapshot = useCallback((snap: HistorySnapshot) => {
    setVideoClips(snap.videoClips)
    setAudioClips(snap.audioClips)
    setTextOverlays(snap.textOverlays)
    if (snap.silence) setSilence(snap.silence)
    setAssetsById((prev) => {
      const next = { ...prev }
      for (const [id, toks] of Object.entries(snap.tokensByAsset)) {
        if (next[id]) {
          next[id] = { ...next[id], tokens: toks }
        }
      }
      return next
    })
  }, [])

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u
      const prevSnap = u[u.length - 1]
      const currTokens: Record<string, TranscriptToken[]> = {}
      for (const [id, asset] of Object.entries(assetsRef.current)) {
        currTokens[id] = asset.tokens
      }
      setRedoStack((r) => [
        ...r,
        {
          videoClips: videoClipsRef.current,
          audioClips: audioClipsRef.current,
          textOverlays: textOverlaysRef.current,
          tokensByAsset: currTokens,
          silence: silenceRef.current,
        },
      ])
      applySnapshot(prevSnap)
      return u.slice(0, -1)
    })
  }, [applySnapshot])

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r
      const nextSnap = r[r.length - 1]
      const currTokens: Record<string, TranscriptToken[]> = {}
      for (const [id, asset] of Object.entries(assetsRef.current)) {
        currTokens[id] = asset.tokens
      }
      setUndoStack((u) => [
        ...u,
        {
          videoClips: videoClipsRef.current,
          audioClips: audioClipsRef.current,
          textOverlays: textOverlaysRef.current,
          tokensByAsset: currTokens,
          silence: silenceRef.current,
        },
      ])
      applySnapshot(nextSnap)
      return r.slice(0, -1)
    })
  }, [applySnapshot])

  // Resize handlers
  const handleDragLeftDivider = useCallback((deltaPx: number) => {
    const rowWidth = workspaceRowRef.current?.clientWidth ?? 0
    if (rowWidth <= 0) return
    const deltaPct = (deltaPx / rowWidth) * 100
    setLayout((prev) => {
      const maxLeft = 100 - prev.rightPct - MIN_CENTER_PCT
      const nextLeft = Math.max(MIN_LEFT_PCT, Math.min(maxLeft, prev.leftPct + deltaPct))
      return { ...prev, leftPct: nextLeft }
    })
  }, [])

  const handleDragRightDivider = useCallback((deltaPx: number) => {
    const rowWidth = workspaceRowRef.current?.clientWidth ?? 0
    if (rowWidth <= 0) return
    const deltaPct = (deltaPx / rowWidth) * 100
    setLayout((prev) => {
      const maxRight = 100 - prev.leftPct - MIN_CENTER_PCT
      const nextRight = Math.max(
        MIN_RIGHT_PCT,
        Math.min(maxRight, prev.rightPct - deltaPct)
      )
      return { ...prev, rightPct: nextRight }
    })
  }, [])

  const handleDragTimelineDivider = useCallback((deltaPx: number) => {
    const colHeight = workspaceColRef.current?.clientHeight ?? 800
    const maxH = Math.max(
      MIN_TIMELINE_PX,
      Math.min(MAX_TIMELINE_PX, Math.floor(colHeight * 0.48))
    )
    setLayout((prev) => ({
      ...prev,
      timelineHeight: Math.max(
        MIN_TIMELINE_PX,
        Math.min(maxH, prev.timelineHeight - deltaPx)
      ),
    }))
  }, [])

  const isCustomLayout =
    Math.abs(layout.leftPct - DEFAULT_LAYOUT.leftPct) > 0.5 ||
    Math.abs(layout.rightPct - DEFAULT_LAYOUT.rightPct) > 0.5 ||
    Math.abs(layout.timelineHeight - DEFAULT_LAYOUT.timelineHeight) > 2

  // Derived lists & unified project segments
  const videoAssets = useMemo(
    () =>
      assetOrder
        .map((id) => assetsById[id])
        .filter((a): a is MediaAsset => Boolean(a && a.kind === 'video')),
    [assetOrder, assetsById]
  )

  const audioAssets = useMemo(
    () =>
      assetOrder
        .map((id) => assetsById[id])
        .filter((a): a is MediaAsset => Boolean(a && a.kind === 'audio')),
    [assetOrder, assetsById]
  )

  const addedVideoAssetIds = useMemo(
    () => new Set(videoClips.map((c) => c.assetId)),
    [videoClips]
  )

  const addedAudioAssetIds = useMemo(
    () => new Set(audioClips.map((c) => c.assetId)),
    [audioClips]
  )

  const segments = useMemo(
    () => computeProjectSegments(videoClips, assetsById, silence),
    [videoClips, assetsById, silence]
  )

  const totalDuration = useMemo(
    () => getProjectDuration(segments, audioClips),
    [segments, audioClips]
  )

  // Ensure activeTranscriptAssetId stays valid
  const resolvedTranscriptAssetId = useMemo(() => {
    if (activeTranscriptAssetId && assetsById[activeTranscriptAssetId]?.kind === 'video') {
      return activeTranscriptAssetId
    }
    return videoAssets[0]?.id ?? null
  }, [activeTranscriptAssetId, assetsById, videoAssets])

  const activeTranscriptAsset = resolvedTranscriptAssetId
    ? assetsById[resolvedTranscriptAssetId] ?? null
    : null

  const activeAssetStats = useMemo(() => {
    if (!activeTranscriptAsset) {
      return computeEditStats([], [], 0)
    }
    const refinement =
      silence.refineCutBoundaries && activeTranscriptAsset.analysis
        ? {
            enabled: true,
            silences: detectSilences(
              activeTranscriptAsset.analysis.rmsDb,
              activeTranscriptAsset.analysis.frameDuration,
              activeTranscriptAsset.analysis.duration,
              silence
            ),
            rmsDb: activeTranscriptAsset.analysis.rmsDb,
            frameDuration: activeTranscriptAsset.analysis.frameDuration,
          }
        : undefined
    const assetSegs = computeKeptSegments(
      activeTranscriptAsset.tokens,
      activeTranscriptAsset.duration,
      refinement
    )
    return computeEditStats(
      activeTranscriptAsset.tokens,
      assetSegs,
      activeTranscriptAsset.duration
    )
  }, [activeTranscriptAsset, silence])

  // Import one or multiple video/audio files cleanly
  const importMediaFiles = useCallback(
    async (files: File[], autoAddToTimeline = false) => {
      if (files.length === 0) return
      setInStudio(true)

      for (const file of files) {
        const kind = inferMediaKind(file)
        const id = `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        const url = URL.createObjectURL(file)

        const placeholder: MediaAsset = {
          id,
          kind,
          name: file.name,
          file,
          url,
          duration: 0,
          analysis: null,
          analyzing: true,
          rawWords: [],
          tokens: [],
        }

        setAssetsById((prev) => ({ ...prev, [id]: placeholder }))
        setAssetOrder((prev) => [...prev, id])

        try {
          const [videoMeta, audio] = await Promise.all([
            kind === 'video' ? probeVideoFile(url) : Promise.resolve(null),
            analyzeMediaAudio(file).catch(() => null),
          ])

          const duration = audio?.duration || videoMeta?.duration || 0
          const silences = audio
            ? detectSilences(audio.rmsDb, audio.frameDuration, duration, silence)
            : []
          const initialTokens =
            kind === 'video' && audio
              ? buildTranscriptTokens([], silences, duration, silence.minSilenceSec)
              : []

          setAssetsById((prev) => {
            const existing = prev[id]
            if (!existing) return prev
            return {
              ...prev,
              [id]: {
                ...existing,
                duration,
                width: videoMeta?.width,
                height: videoMeta?.height,
                thumbnailUrl: videoMeta?.thumbnailUrl,
                analysis: audio,
                analyzing: false,
                tokens: initialTokens,
              },
            }
          })

          if (autoAddToTimeline && duration > 0.05) {
            if (kind === 'video') {
              const clipId = `vclip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
              setVideoClips((prev) => [
                ...prev,
                {
                  id: clipId,
                  assetId: id,
                  name: file.name,
                  sourceStart: 0,
                  sourceEnd: duration,
                  volume: 1,
                  muted: false,
                },
              ])
              setActiveTranscriptAssetId((curr) => curr ?? id)
              setSelectedTimelineItem({ kind: 'video', id: clipId })
            } else {
              const clipId = `aclip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
              setAudioClips((prev) => [
                ...prev,
                {
                  id: clipId,
                  assetId: id,
                  name: file.name,
                  timelineStart: 0,
                  sourceStart: 0,
                  sourceEnd: duration,
                  volume: 0.55,
                  fadeIn: 0.3,
                  fadeOut: 0.5,
                  muted: false,
                },
              ])
              setSelectedTimelineItem({ kind: 'audio', id: clipId })
            }
          } else if (duration > 0.05) {
            if (kind === 'video') {
              setActiveTranscriptAssetId((curr) => curr ?? id)
            }
            showToast(`Imported "${file.name}" — click + to add to track`)
          }
        } catch (err) {
          setAssetsById((prev) => {
            const existing = prev[id]
            if (!existing) return prev
            return {
              ...prev,
              [id]: { ...existing, analyzing: false },
            }
          })
          showToast(
            err instanceof Error
              ? `Could not decode ${file.name}: ${err.message}`
              : `Could not decode ${file.name}`
          )
        }
      }
    },
    [silence, showToast]
  )

  const handleAddVideoAssetToTimeline = useCallback(
    (assetId: string) => {
      const asset = assetsById[assetId]
      if (!asset || asset.duration <= 0.05) return
      pushHistory()
      const clipId = `vclip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      setVideoClips((prev) => [
        ...prev,
        {
          id: clipId,
          assetId,
          name: asset.name,
          sourceStart: 0,
          sourceEnd: asset.duration,
          volume: 1,
          muted: false,
        },
      ])
      setActiveTranscriptAssetId((curr) => curr ?? assetId)
      setSelectedTimelineItem({ kind: 'video', id: clipId })
      showToast(`Added "${asset.name}" to Video Track`)
    },
    [assetsById, pushHistory, showToast]
  )

  const handleAddAudioAssetToTimeline = useCallback(
    (assetId: string) => {
      const asset = assetsById[assetId]
      if (!asset || asset.duration <= 0.05) return
      pushHistory()
      const clipId = `aclip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      setAudioClips((prev) => [
        ...prev,
        {
          id: clipId,
          assetId,
          name: asset.name,
          timelineStart: currentEditedTime,
          sourceStart: 0,
          sourceEnd: asset.duration,
          volume: 0.55,
          fadeIn: 0.3,
          fadeOut: 0.5,
          muted: false,
        },
      ])
      setSelectedTimelineItem({ kind: 'audio', id: clipId })
      showToast(`Added "${asset.name}" to Audio Track`)
    },
    [assetsById, currentEditedTime, pushHistory, showToast]
  )

  const handleRemoveAsset = useCallback(
    (assetId: string) => {
      const asset = assetsById[assetId]
      if (!asset) return
      pushHistory()
      URL.revokeObjectURL(asset.url)
      setVideoClips((prev) => prev.filter((c) => c.assetId !== assetId))
      setAudioClips((prev) => prev.filter((c) => c.assetId !== assetId))
      setAssetOrder((prev) => prev.filter((id) => id !== assetId))
      setAssetsById((prev) => {
        const next = { ...prev }
        delete next[assetId]
        return next
      })
      if (activeTranscriptAssetId === assetId) {
        setActiveTranscriptAssetId(null)
      }
      showToast(`Removed "${asset.name}"`)
    },
    [assetsById, activeTranscriptAssetId, pushHistory, showToast]
  )

  // Update transcript tokens for a specific asset
  const updateAssetTokens = useCallback(
    (assetId: string, updater: (prev: TranscriptToken[]) => TranscriptToken[]) => {
      pushHistory()
      setAssetsById((prev) => {
        const asset = prev[assetId]
        if (!asset) return prev
        return {
          ...prev,
          [assetId]: { ...asset, tokens: updater(asset.tokens) },
        }
      })
    },
    [pushHistory]
  )

  // Release job handlers (and their audio buffers) while keeping only the loaded model.
  const keepWarm = useCallback(
    (worker: Worker, model: WhisperModelId, mode: ComputeDevice, adapterLabel?: string | null) => {
      warmModelRef.current = model
      warmModeRef.current = mode
      warmAdapterLabelRef.current = adapterLabel ?? null
      const discard = () => { if (workerRef.current === worker) terminateWorker() }
      worker.onmessage = ({ data }) => { if (data.type === 'device-lost') discard() }
      worker.onerror = discard
    },
    [terminateWorker]
  )

  // Hide cached model startup behind time spent in Script. Do not download
  // weights, process audio, or replace a working session in the background.
  const canPrepare = inStudio && leftTab === 'transcript' && Boolean(activeTranscriptAsset?.analysis)
  useEffect(() => {
    if (!canPrepare || workerRef.current) return
    const generation = jobIdRef.current
    let cancelled = false
    let release: (() => void) | undefined

    const runPrepareAttempt = async (
      device: 'webgpu' | 'wasm',
      allowCpuFallback: boolean,
      wasmOfflineReady: boolean
    ) => {
      if (cancelled || generation !== jobIdRef.current || workerRef.current) return
      const worker = new WhisperWorker()
      workerRef.current = worker
      workerDeviceRef.current = device
      let promoted = false
      // Once claimed by a transcription job the worker belongs to that job.
      release = () => {
        if (workerRef.current === worker && jobIdRef.current === generation) terminateWorker()
      }
      type PrepOutcome =
        | { ok: true; device: 'webgpu' | 'wasm'; adapterLabel: string | null }
        | {
            ok: false
            device: 'webgpu' | 'wasm'
            reason: 'cancelled' | 'device-error' | 'cache-miss' | 'timeout' | 'other'
            stage?: TranscriptionProgress['failureStage']
            message?: string
          }
      let resolve: (outcome: PrepOutcome) => void
      const done = new Promise<PrepOutcome>((r) => { resolve = r })
      let speculativeTimer: number | null = window.setTimeout(
        () => finish({ ok: false, device, reason: 'timeout', stage: 'timeout', message: 'Preparation timed out' }),
        12000
      )
      let foregroundTimer: number | null = null
      const clearTimers = () => {
        if (speculativeTimer !== null) {
          window.clearTimeout(speculativeTimer)
          speculativeTimer = null
        }
        if (foregroundTimer !== null) {
          window.clearTimeout(foregroundTimer)
          foregroundTimer = null
        }
      }
      const finish = (outcome: PrepOutcome) => {
        if (preparationRef.current?.done !== done) return
        clearTimers()
        preparationRef.current = null
        if (outcome.ok) {
          keepWarm(worker, modelId, computeDevice, outcome.adapterLabel)
        } else {
          worker.terminate()
          if (workerRef.current === worker) {
            workerRef.current = null
            workerDeviceRef.current = null
          }
        }
        resolve(outcome)
      }
      const promote = () => {
        if (promoted || preparationRef.current?.done !== done) return
        promoted = true
        if (speculativeTimer !== null) {
          window.clearTimeout(speculativeTimer)
          speculativeTimer = null
        }
        foregroundTimer = window.setTimeout(
          () => finish({ ok: false, device, reason: 'timeout', stage: 'timeout', message: 'Model load timed out' }),
          60000
        )
      }
      preparationRef.current = {
        done,
        cancel: () => finish({ ok: false, device, reason: 'cancelled' }),
        promote,
        device,
      }
      worker.onerror = (ev) => {
        const shouldRetryCpu =
          allowCpuFallback &&
          device === 'webgpu' &&
          wasmOfflineReady &&
          !cancelled &&
          generation === jobIdRef.current
        finish({
          ok: false,
          device,
          reason: 'device-error',
          stage: 'worker-error',
          message: ev.message || 'WebGPU worker crashed during preparation',
        })
        if (shouldRetryCpu && !cancelled && generation === jobIdRef.current && !workerRef.current) {
          void runPrepareAttempt('wasm', false, wasmOfflineReady)
        }
      }
      worker.onmessage = ({ data }) => {
        if (data.type === 'prepared') {
          finish({
            ok: true,
            device,
            adapterLabel: typeof data.adapterLabel === 'string' ? data.adapterLabel : null,
          })
          return
        }
        if (data.type === 'prepare-failed' || data.type === 'device-lost') {
          const reason: 'device-error' | 'cache-miss' | 'timeout' | 'other' =
            data.type === 'device-lost'
              ? 'device-error'
              : data.reason === 'cache-miss' || data.reason === 'timeout' || data.reason === 'other'
                ? data.reason
                : 'device-error'
          const shouldRetryCpu =
            allowCpuFallback &&
            device === 'webgpu' &&
            reason !== 'cache-miss' &&
            wasmOfflineReady &&
            !cancelled &&
            generation === jobIdRef.current
          finish({
            ok: false,
            device,
            reason,
            stage: data.stage || (data.type === 'device-lost' ? 'session-create' : undefined),
            message: typeof data.message === 'string' ? data.message : undefined,
          })
          if (shouldRetryCpu && !cancelled && generation === jobIdRef.current && !workerRef.current) {
            void runPrepareAttempt('wasm', false, wasmOfflineReady)
          }
        }
      }
      try {
        worker.postMessage({ type: 'prepare', modelId, device })
      } catch {
        finish({ ok: false, device, reason: 'other', stage: 'worker-error' })
      }
    }

    const prepare = async () => {
      const cache = await inspectModelBackendCache(modelId)
      if (cancelled || generation !== jobIdRef.current || workerRef.current) return
      let gpuAvailable = false
      let gpuError: string | undefined
      if (computeDevice !== 'wasm') {
        const probe = await probeWebGpuAdapter()
        if (cancelled || generation !== jobIdRef.current || workerRef.current) return
        gpuAvailable = probe.available && !probe.isFallbackAdapter
        gpuError = probe.error
      }
      const choice = resolveBackendChoice({
        requested: computeDevice,
        cache,
        gpuAvailable,
        gpuError,
        isOnline: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
      })
      if (choice.offlineError) return
      // Require weights, metadata, AND exact ORT runtime URLs before speculative prepare
      const targetOfflineReady =
        choice.device === 'webgpu' ? cache.offlineReadyWebgpu : cache.offlineReadyWasm
      if (!targetOfflineReady) return
      await runPrepareAttempt(choice.device, computeDevice === 'auto', cache.offlineReadyWasm)
    }

    // Preparation is optional. If worker creation fails, ordinary startup
    // handles the error when the user actually requests transcription.
    const timer = window.setTimeout(() => { void prepare().catch(() => release?.()) }, 300)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      release?.()
    }
  }, [canPrepare, modelId, computeDevice, terminateWorker, keepWarm])

  // Whisper Transcription with automatic WebGPU -> CPU fallback & diagnostics
  const handleCancelTranscribe = useCallback(() => {
    jobIdRef.current++
    terminateWorker()
    setTranscription({ status: 'idle', percent: 0, message: '' })
    showToast('Transcription stopped')
  }, [terminateWorker, showToast])

  const runWhisperTranscription = useCallback(
    async function runWhisper(
      assetId: string,
      selectedModel: WhisperModelId,
      selectedDevice: ComputeDevice,
      options?: {
        forceBackend?: 'webgpu' | 'wasm'
        gpuFallbackReason?: string
        failureStage?: TranscriptionProgress['failureStage']
        recoveryNotice?: string
        cacheNotice?: string
        startSliceIndex?: number
        priorWords?: RawWordChunk[]
        priorApproximate?: boolean
        midRunGpuRetried?: boolean
      }
    ) {
      const asset = assetsRef.current[assetId]
      if (!asset?.analysis) {
        showToast('Audio not ready for transcription yet.')
        return
      }
      const currentAnalysis = asset.analysis
      const currentJobId = ++jobIdRef.current
      const startSliceIndex = options?.startSliceIndex ?? 0
      const priorWords = options?.priorWords ?? []

      let resolvedDevice: 'webgpu' | 'wasm'
      let gpuFallbackReason = options?.gpuFallbackReason
      let failureStage = options?.failureStage
      const recoveryNotice = options?.recoveryNotice
      let cacheNotice = options?.cacheNotice
      let forcedFallbackFromPrepare: 'wasm' | undefined

      const pendingPrep = preparationRef.current
      if (pendingPrep) {
        pendingPrep.promote()
        setTranscription({
          status: 'loading-model',
          percent: 12,
          assetId,
          requestedDevice: selectedDevice,
          device: pendingPrep.device,
          message: `Preparing ${pendingPrep.device === 'webgpu' ? 'WebGPU' : 'CPU'}…`,
        })
        const prepOutcome = await pendingPrep.done
        if (jobIdRef.current !== currentJobId) return
        if (
          !prepOutcome.ok &&
          prepOutcome.reason === 'cache-miss' &&
          typeof navigator !== 'undefined' &&
          navigator.onLine === false
        ) {
          setTranscription({
            status: 'error',
            percent: 0,
            requestedDevice: selectedDevice,
            device: prepOutcome.device,
            failureStage: 'model-download',
            assetId,
            message:
              'Offline and a cached model file could not be read locally. Reconnect once to finish caching.',
          })
          return
        }
        if (
          !prepOutcome.ok &&
          prepOutcome.device === 'webgpu' &&
          (prepOutcome.reason === 'device-error' || prepOutcome.reason === 'timeout') &&
          selectedDevice === 'auto' &&
          !options?.forceBackend
        ) {
          forcedFallbackFromPrepare = 'wasm'
          gpuFallbackReason =
            prepOutcome.message ||
            (prepOutcome.reason === 'timeout'
              ? 'WebGPU preparation timed out'
              : 'WebGPU session failed during preparation')
          failureStage = prepOutcome.stage || 'session-create'
        }
      } else {
        setTranscription({
          status: 'loading-model',
          percent: 1,
          assetId,
          requestedDevice: selectedDevice,
          message: 'Checking local transcriber…',
        })
      }
      if (jobIdRef.current !== currentJobId) return

      const warmDevice = workerDeviceRef.current
      const requested = options?.forceBackend ?? forcedFallbackFromPrepare ?? selectedDevice
      const compatible = requested === warmDevice ||
        (requested === 'auto' && (warmDevice === 'webgpu' || warmModeRef.current === 'auto'))
      const canReuseWorker = !!workerRef.current && warmModelRef.current === selectedModel &&
        !!warmDevice && compatible && startSliceIndex === 0

      if (canReuseWorker) {
        resolvedDevice = warmDevice
        if (selectedDevice === 'auto' && warmDevice === 'wasm') {
          cacheNotice = 'Using the loaded CPU model to avoid another startup.'
        }
      } else {
        terminateWorker()
        const cacheStatus = await inspectModelBackendCache(selectedModel)
        if (jobIdRef.current !== currentJobId) return
        let gpuAvailable = false
        let gpuError: string | undefined
        const effectiveForceBackend = options?.forceBackend ?? forcedFallbackFromPrepare
        if (!effectiveForceBackend && selectedDevice !== 'wasm') {
          const gpuProbe = await probeWebGpuAdapter()
          if (jobIdRef.current !== currentJobId) return
          gpuAvailable = gpuProbe.available && !gpuProbe.isFallbackAdapter
          gpuError = gpuProbe.error
        }
        const choice = resolveBackendChoice({
          requested: selectedDevice,
          forceBackend: effectiveForceBackend,
          cache: cacheStatus,
          gpuAvailable,
          gpuError,
          isOnline: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
        })
        if (choice.offlineError) {
          setTranscription({
            status: 'error',
            percent: 0,
            requestedDevice: selectedDevice,
            device: choice.device,
            failureStage: 'model-download',
            gpuFallbackReason,
            assetId,
            message: choice.offlineError,
          })
          return
        }
        resolvedDevice = choice.device
        if (choice.gpuFallbackReason) gpuFallbackReason = choice.gpuFallbackReason
        if (choice.failureStage) failureStage = choice.failureStage
        if (choice.cacheNotice) cacheNotice = choice.cacheNotice
      }

      setTranscription({
        status: 'loading-model',
        percent: canReuseWorker ? 35 : 4,
        requestedDevice: selectedDevice,
        device: resolvedDevice,
        adapterLabel: canReuseWorker ? warmAdapterLabelRef.current : null,
        workerReused: canReuseWorker,
        assetId,
        gpuFallbackReason,
        failureStage,
        recoveryNotice,
        cacheNotice,
        message: canReuseWorker
          ? 'Reusing warm transcriber session…'
          : 'Preparing Scribe Transcriber…',
      })

      let worker: Worker
      if (canReuseWorker && workerRef.current) {
        worker = workerRef.current
      } else {
        try {
          worker = new WhisperWorker()
        } catch (err) {
          setTranscription({
            status: 'error',
            percent: 0,
            requestedDevice: selectedDevice,
            device: resolvedDevice,
            failureStage: 'worker-error',
            assetId,
            message:
              err instanceof Error ? err.message : 'Failed to start Web Worker',
          })
          return
        }
        workerRef.current = worker
        workerDeviceRef.current = resolvedDevice
      }

      warmModelRef.current = null
      let priorApproximate = Boolean(options?.priorApproximate)
      const fallbackToWasm = async (
        reason: string,
        stage: TranscriptionProgress['failureStage'],
        resumeSlice: number,
        resumeWords: RawWordChunk[]
      ) => {
        terminateWorker()
        const latestCache = await inspectModelBackendCache(selectedModel)
        if (jobIdRef.current !== currentJobId) return
        if (
          typeof navigator !== 'undefined' &&
          navigator.onLine === false &&
          !latestCache.offlineReadyWasm
        ) {
          const missingRuntime = latestCache.wasmCached && !latestCache.runtimeCached
          setTranscription({
            status: 'error',
            percent: 0,
            requestedDevice: selectedDevice,
            device: 'webgpu',
            gpuFallbackReason: reason,
            failureStage: stage,
            assetId,
            message: missingRuntime
              ? `WebGPU failed (${reason}) and ONNX Runtime files for this build are missing offline. Model weights are preserved — reconnect once to finish setup.`
              : `WebGPU failed (${reason}) and CPU fallback weights are unavailable offline.`,
          })
          return
        }
        const downloadNote = latestCache.wasmCached
          ? undefined
          : 'Downloading CPU (WASM) weights for fallback…'
        showToast(
          latestCache.wasmCached
            ? 'WebGPU unavailable — retrying cleanly on cached CPU (WASM)'
            : 'WebGPU unavailable — downloading CPU (WASM) weights for fallback…'
        )
        void runWhisper(assetId, selectedModel, selectedDevice, {
          forceBackend: 'wasm',
          gpuFallbackReason: reason,
          failureStage: stage,
          cacheNotice: downloadNote,
          startSliceIndex: resumeSlice,
          priorWords: resumeWords,
          priorApproximate,
          midRunGpuRetried: true,
        })
      }

      let workerBooted = canReuseWorker
      const bootTimer = canReuseWorker
        ? null
        : window.setTimeout(() => {
            if (!workerBooted && jobIdRef.current === currentJobId) {
              if (resolvedDevice === 'webgpu') {
                void fallbackToWasm(
                  'WebGPU worker timed out while starting',
                  'timeout',
                  startSliceIndex,
                  priorWords
                )
                return
              }
              terminateWorker()
              setTranscription({
                status: 'error',
                percent: 0,
                requestedDevice: selectedDevice,
                device: resolvedDevice,
                failureStage: 'timeout',
                assetId,
                message:
                  'Transcriber timed out while starting. Click Transcribe AI to retry.',
              })
            }
          }, 12000)

      const clearBootTimer = () => {
        if (bootTimer !== null) window.clearTimeout(bootTimer)
      }

      worker.onerror = (ev) => {
        clearBootTimer()
        if (jobIdRef.current !== currentJobId || workerRef.current !== worker) return
        if (resolvedDevice === 'webgpu') {
          void fallbackToWasm(
            ev.message || 'WebGPU worker crashed',
            'worker-error',
            startSliceIndex,
            priorWords
          )
          return
        }
        terminateWorker()
        setTranscription({
          status: 'error',
          percent: 0,
          requestedDevice: selectedDevice,
          device: resolvedDevice,
          failureStage: 'worker-error',
          assetId,
          message:
            ev.message || 'Transcriber stopped unexpectedly while loading.',
        })
      }

      const startInference = () => {
        worker.postMessage({
          type: 'transcribe',
          jobId: currentJobId,
          audio: currentAnalysis.pcm16k,
          modelId: selectedModel,
          device: resolvedDevice,
          startSliceIndex,
          priorWords,
          priorApproximate,
        })
      }

      worker.onmessage = (event: MessageEvent) => {
        if (jobIdRef.current !== currentJobId || workerRef.current !== worker) return
        const data = event.data

        if (data.type === 'ready') {
          workerBooted = true
          clearBootTimer()
          startInference()
          return
        }

        if (typeof data.jobId === 'number' && data.jobId !== currentJobId) {
          return
        }

        if (data.type === 'progress') {
          workerBooted = true
          clearBootTimer()
          setTranscription((prev) => ({
            ...prev,
            status: data.status,
            percent: data.percent,
            message: data.message,
            requestedDevice: selectedDevice,
            device: data.device,
            adapterLabel: data.adapterLabel ?? prev.adapterLabel,
            workerReused: Boolean(data.workerReused),
            assetId,
            gpuFallbackReason,
            failureStage,
            recoveryNotice,
            cacheNotice,
          }))
        } else if (data.type === 'complete') {
          clearBootTimer()
          keepWarm(worker, selectedModel, selectedDevice, data.adapterLabel ?? null)
          const words: RawWordChunk[] = data.words
          const silences = detectSilences(
            currentAnalysis.rmsDb,
            currentAnalysis.frameDuration,
            currentAnalysis.duration,
            silence
          )
          const merged = buildTranscriptTokens(
            words,
            silences,
            currentAnalysis.duration,
            silence.minSilenceSec
          )
          setAssetsById((prev) => {
            const target = prev[assetId]
            if (!target) return prev
            return {
              ...prev,
              [assetId]: { ...target, rawWords: words, tokens: merged },
            }
          })
          const timestampWarning = data.usedApproximateTimestamps
            ? 'Some word timings were estimated. Preview cuts before exporting.'
            : undefined
          setTranscription({
            status: 'done',
            percent: 100,
            message: `Transcribed ${words.length} words locally`,
            requestedDevice: selectedDevice,
            device: data.device,
            adapterLabel: data.adapterLabel ?? null,
            workerReused: Boolean(data.workerReused),
            assetId,
            gpuFallbackReason,
            failureStage,
            recoveryNotice,
            timestampWarning,
            cacheNotice,
          })
          showToast(`Transcribed ${words.length} words offline!`)
        } else if (data.type === 'error') {
          clearBootTimer()
          const errStage: TranscriptionProgress['failureStage'] =
            data.stage || 'inference'
          const errMsg: string = data.message || 'Transcription failed'
          const completedSlices: number =
            typeof data.completedSlices === 'number'
              ? data.completedSlices
              : startSliceIndex
          const partialWords: RawWordChunk[] = Array.isArray(data.partialWords)
            ? data.partialWords
            : priorWords

          priorApproximate ||= Boolean(data.usedApproximateTimestamps)

          // Never mislabel model download / network errors as GPU failures
          if (data.isNetworkError || errStage === 'model-download') {
            terminateWorker()
            setTranscription({
              status: 'error',
              percent: 0,
              requestedDevice: selectedDevice,
              device: resolvedDevice,
              failureStage: 'model-download',
              assetId,
              message: `Model download failed: ${errMsg}`,
            })
            return
          }

          if (resolvedDevice === 'webgpu' && errStage !== 'post-process' && data.isGpuError !== false) {
            // Allow at most 1 fresh-worker WebGPU retry only for mid-run loss after completed slices
            const isMidRunLoss =
              completedSlices > startSliceIndex &&
              Boolean(data.deviceLostReason) &&
              data.deviceLostReason !== 'destroyed' &&
              !options?.midRunGpuRetried &&
              errStage !== 'adapter-probe' &&
              errStage !== 'session-create' &&
              errStage !== 'first-inference'
            if (isMidRunLoss) {
              terminateWorker()
              showToast('WebGPU interrupted mid-run — retrying once on a fresh GPU worker…')
              void runWhisper(assetId, selectedModel, selectedDevice, {
                forceBackend: 'webgpu',
                recoveryNotice: `WebGPU restarted mid-run (${errMsg}) and resumed from slice ${completedSlices + 1}.`,
                startSliceIndex: completedSlices,
                priorWords: partialWords,
                priorApproximate,
                midRunGpuRetried: true,
              })
              return
            }

            void fallbackToWasm(errMsg, errStage, completedSlices, partialWords)
            return
          }

          terminateWorker()
          setTranscription({
            status: 'error',
            percent: 0,
            requestedDevice: selectedDevice,
            device: resolvedDevice,
            failureStage: errStage,
            assetId,
            message: errMsg,
          })
        }
      }

      if (canReuseWorker) startInference()
    },
    [silence, terminateWorker, showToast, keepWarm]
  )

  const handleSilenceChange = useCallback(
    (nextSilence: SilenceSettings) => {
      const prev = silenceRef.current
      const detectorChanged =
        nextSilence.thresholdDb !== prev.thresholdDb ||
        nextSilence.minSilenceSec !== prev.minSilenceSec ||
        nextSilence.paddingMs !== prev.paddingMs
      if (!detectorChanged && Boolean(nextSilence.refineCutBoundaries) !== Boolean(prev.refineCutBoundaries)) {
        pushHistory()
        setSilence(nextSilence)
        return
      }
      setSilence(nextSilence)
      setAssetsById((prevAssets) => {
        const next = { ...prevAssets }
        for (const [id, asset] of Object.entries(prevAssets)) {
          if (asset.kind !== 'video' || !asset.analysis) continue
          const silences = detectSilences(
            asset.analysis.rmsDb,
            asset.analysis.frameDuration,
            asset.analysis.duration,
            nextSilence
          )
          const deletedWordIds = new Set(
            asset.tokens.filter((t) => t.kind === 'word' && t.deleted).map((t) => t.id)
          )
          const ignoredIds = new Set(
            asset.tokens.filter((t) => t.ignored).map((t) => t.id)
          )
          const hadSilencesCut =
            asset.tokens.some((t) => t.kind === 'silence') &&
            asset.tokens
              .filter((t) => t.kind === 'silence')
              .every((t) => t.deleted)
          const rebuilt = buildTranscriptTokens(
            asset.rawWords,
            silences,
            asset.analysis.duration,
            nextSilence.minSilenceSec
          )
          next[id] = {
            ...asset,
            tokens: rebuilt.map((t) => ({
              ...t,
              deleted:
                t.kind === 'silence' ? hadSilencesCut : deletedWordIds.has(t.id),
              ignored: ignoredIds.has(t.id),
            })),
          }
        }
        return next
      })
    },
    [pushHistory]
  )

  // Timeline clip operations
  const handleSplitAtPlayhead = useCallback(() => {
    if (selectedTimelineItem?.kind === 'audio') {
      const res = splitAudioClipAtTimelineTime(
        audioClips,
        selectedTimelineItem.id,
        currentEditedTime
      )
      if (res) {
        pushHistory()
        setAudioClips(res.nextClips)
        setSelectedTimelineItem({ kind: 'audio', id: res.newRightClipId })
        showToast('Split audio clip at playhead')
        return
      }
    }

    // Find video clip at playhead (prefer selected video clip if playhead is inside it)
    const hitSeg = segments.find(
      (s) =>
        currentEditedTime > s.editedStart + 0.05 &&
        currentEditedTime < s.editedEnd - 0.05
    )
    if (!hitSeg) {
      showToast('Move playhead inside a clip to split')
      return
    }
    const res = splitVideoClipAtEditedTime(
      videoClips,
      hitSeg.clipId,
      currentEditedTime,
      segments
    )
    if (!res) {
      showToast('Playhead is too close to the clip edge to split')
      return
    }
    pushHistory()
    setVideoClips(res.nextClips)
    setSelectedTimelineItem({ kind: 'video', id: res.newRightClipId })
    showToast('Split video clip at playhead')
  }, [selectedTimelineItem, audioClips, videoClips, segments, currentEditedTime, pushHistory, showToast])

  const handleDeleteSelectedClip = useCallback(() => {
    if (!selectedTimelineItem) return
    pushHistory()
    if (selectedTimelineItem.kind === 'video') {
      setVideoClips((prev) => prev.filter((c) => c.id !== selectedTimelineItem.id))
      showToast('Deleted video clip from timeline')
    } else if (selectedTimelineItem.kind === 'audio') {
      setAudioClips((prev) => prev.filter((c) => c.id !== selectedTimelineItem.id))
      showToast('Deleted audio clip from timeline')
    } else {
      setTextOverlays((prev) => prev.filter((c) => c.id !== selectedTimelineItem.id))
      showToast('Deleted text overlay from timeline')
    }
    setSelectedTimelineItem(null)
  }, [selectedTimelineItem, pushHistory, showToast])

  // Text Overlay & Custom Font & Saved Preset handlers
  const handleAddTextOverlay = useCallback(
    (template: TextOverlayTemplate) => {
      const start = Math.max(0, currentEditedTime)
      const dur = Math.min(4, Math.max(1.8, (totalDuration || 10) - start))
      const nextClip = createTextOverlayFromTemplate(template, start, dur)
      pushHistory()
      setTextOverlays((prev) => [...prev, nextClip])
      setSelectedTimelineItem({ kind: 'text', id: nextClip.id })
      showToast(`Added "${template.name}" to Track T1`)
    },
    [currentEditedTime, totalDuration, pushHistory, showToast]
  )

  const handleUpdateTextOverlay = useCallback(
    (clipId: string, patch: Partial<TextOverlayClip>) => {
      setTextOverlays((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
      )
    },
    []
  )

  const handleMoveTextOverlay = useCallback(
    (clipId: string, newStart: number, newEnd: number) => {
      setTextOverlays((prev) =>
        prev.map((c) =>
          c.id === clipId
            ? {
                ...c,
                timelineStart: Math.max(0, newStart),
                timelineEnd: Math.max(Math.max(0, newStart) + 0.25, newEnd),
              }
            : c
        )
      )
    },
    []
  )

  const handleTrimTextOverlay = useCallback(
    (clipId: string, edge: 'start' | 'end', deltaSec: number) => {
      setTextOverlays((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c
          if (edge === 'start') {
            const nextStart = Math.max(0, Math.min(c.timelineEnd - 0.25, c.timelineStart + deltaSec))
            return { ...c, timelineStart: nextStart }
          }
          const nextEnd = Math.max(c.timelineStart + 0.25, c.timelineEnd + deltaSec)
          return { ...c, timelineEnd: nextEnd }
        })
      )
    },
    []
  )

  const handleUploadCustomFont = useCallback(
    async (file: File) => {
      try {
        const entry = await loadCustomFontFile(file)
        setCustomFonts((prev) => [entry, ...prev])
        // Immediately apply the uploaded font to selected text overlay or captions
        if (selectedTimelineItem?.kind === 'text') {
          setTextOverlays((prev) =>
            prev.map((c) =>
              c.id === selectedTimelineItem.id
                ? { ...c, style: { ...c.style, fontFamily: entry.family } }
                : c
            )
          )
        } else {
          setCaptions((prev) => ({ ...prev, fontFamily: entry.family }))
        }
        showToast(`Loaded custom font "${entry.name}" locally!`)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to load font file')
      }
    },
    [selectedTimelineItem, showToast]
  )

  const handleSaveCustomPreset = useCallback(
    (name: string, style: TextStyleCore) => {
      const entry: SavedCaptionPreset = {
        id: `preset-${Date.now()}`,
        name,
        createdAt: Date.now(),
        style,
      }
      setSavedPresets((prev) => {
        const next = [entry, ...prev]
        persistSavedPresets(next)
        return next
      })
      showToast(`Saved preset "${name}"`)
    },
    [showToast]
  )

  const handleDeleteSavedPreset = useCallback((presetId: string) => {
    setSavedPresets((prev) => {
      const next = prev.filter((p) => p.id !== presetId)
      persistSavedPresets(next)
      return next
    })
  }, [])

  const handleMoveVideoClip = useCallback(
    (clipId: string, direction: -1 | 1) => {
      const idx = videoClips.findIndex((c) => c.id === clipId)
      const targetIdx = idx + direction
      if (idx === -1 || targetIdx < 0 || targetIdx >= videoClips.length) return
      pushHistory()
      const next = [...videoClips]
      const [moved] = next.splice(idx, 1)
      next.splice(targetIdx, 0, moved)
      setVideoClips(next)
    },
    [videoClips, pushHistory]
  )

  const handleTrimVideoClip = useCallback(
    (clipId: string, edge: 'start' | 'end', deltaSec: number) => {
      setVideoClips((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c
          const asset = assetsRef.current[c.assetId]
          return trimVideoClipEdge(c, edge, deltaSec, asset?.duration ?? c.sourceEnd)
        })
      )
    },
    []
  )

  const handleMoveAudioClip = useCallback((clipId: string, newTimelineStart: number) => {
    setAudioClips((prev) =>
      prev.map((c) =>
        c.id === clipId ? { ...c, timelineStart: Math.max(0, newTimelineStart) } : c
      )
    )
  }, [])

  const handleTrimAudioClip = useCallback(
    (clipId: string, edge: 'start' | 'end', deltaSec: number) => {
      setAudioClips((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c
          const asset = assetsRef.current[c.assetId]
          return trimAudioClipEdge(c, edge, deltaSec, asset?.duration ?? c.sourceEnd)
        })
      )
    },
    []
  )

  const handleUpdateVideoClip = useCallback(
    (clipId: string, patch: Partial<VideoClip>) => {
      setVideoClips((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
      )
    },
    []
  )

  const handleUpdateAudioClip = useCallback(
    (clipId: string, patch: Partial<AudioClip>) => {
      setAudioClips((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c))
      )
    },
    []
  )

  const handlePreviewHighlight = useCallback(
    (highlight: TimelineMarkerHighlight) => {
      setSeekRequest({
        editedTime: Math.max(0, highlight.editedStart - 0.15),
        nonce: Date.now(),
      })
      setIsPlaying(true)
    },
    []
  )

  const handleImportSrt = useCallback(
    async (srtFile: File) => {
      if (!activeTranscriptAsset) {
        showToast('Import a video clip first before loading subtitles.')
        return
      }
      const text = await srtFile.text()
      const parsed = parseSubtitleCues(text)
      const words = cuesToRawWordChunks(parsed.cues)
      if (words.length === 0) {
        showToast('Could not parse any cues from that subtitle file (.SRT / .VTT / .SBV).')
        return
      }
      const silences = activeTranscriptAsset.analysis
        ? detectSilences(
            activeTranscriptAsset.analysis.rmsDb,
            activeTranscriptAsset.analysis.frameDuration,
            activeTranscriptAsset.analysis.duration,
            silence
          )
        : []
      const duration =
        activeTranscriptAsset.analysis?.duration ||
        activeTranscriptAsset.duration ||
        words[words.length - 1].end
      const built = buildTranscriptTokens(
        words,
        silences,
        duration,
        silence.minSilenceSec
      )
      pushHistory()
      setAssetsById((prev) => {
        const target = prev[activeTranscriptAsset.id]
        if (!target) return prev
        return {
          ...prev,
          [activeTranscriptAsset.id]: { ...target, rawWords: words, tokens: built },
        }
      })
      showToast(
        `Imported ${parsed.cues.length} cues (${words.length} words) from ${srtFile.name}`
      )
    },
    [activeTranscriptAsset, silence, pushHistory, showToast]
  )

  const handleShiftCaptionTiming = useCallback(
    (offsetSec: number) => {
      if (!resolvedTranscriptAssetId) return
      const asset = assetsRef.current[resolvedTranscriptAssetId]
      if (!asset) return
      updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
        shiftTranscriptTokens(prev, offsetSec, asset.duration || undefined)
      )
      showToast(
        `Shifted captions ${offsetSec > 0 ? '+' : ''}${offsetSec.toFixed(2)}s`
      )
    },
    [resolvedTranscriptAssetId, updateAssetTokens, showToast]
  )

  const handleApplySpeechBubble = useCallback(
    (preset: SpeechBubblePreset, asNewOverlay: boolean) => {
      if (asNewOverlay) {
        const start = Math.max(0, currentEditedTime)
        const dur = Math.min(4, Math.max(1.8, (totalDuration || 10) - start))
        const tpl: TextOverlayTemplate = {
          id: `bubble-${preset.id}`,
          name: preset.name,
          category: 'Bubble',
          sampleText: preset.name.toUpperCase(),
          style: createBaseTextStyle({
            fontFamily: `'Montserrat', 'Inter', sans-serif`,
            fontSize: 88,
            fontWeight: 'black',
            color: preset.suggestedTextColor,
            activeColor: preset.suggestedActiveColor,
            positionY: 28,
            animation: 'none',
            motion: {
              inPreset: 'pop-in',
              outPreset: 'pop-out',
              loopPreset: 'none',
              inDuration: 0.35,
              outDuration: 0.25,
              loopSpeed: 1,
            },
            bubble: preset.defaultStyle,
            stroke: { enabled: false, color: '#000000', width: 0 },
            shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
          }),
        }
        const nextClip = createTextOverlayFromTemplate(tpl, start, dur)
        pushHistory()
        setTextOverlays((prev) => [...prev, nextClip])
        setSelectedTimelineItem({ kind: 'text', id: nextClip.id })
        showToast(`Added "${preset.name}" bubble to Track T1`)
        return
      }

      if (selectedTimelineItem?.kind === 'text') {
        setTextOverlays((prev) =>
          prev.map((c) =>
            c.id === selectedTimelineItem.id
              ? {
                  ...c,
                  style: {
                    ...c.style,
                    bubble: structuredClone(preset.defaultStyle),
                    color:
                      preset.id === 'none'
                        ? c.style.color
                        : preset.suggestedTextColor,
                    curve:
                      preset.id !== 'none'
                        ? { ...c.style.curve, enabled: false }
                        : c.style.curve,
                  },
                }
              : c
          )
        )
        showToast(
          preset.id === 'none'
            ? 'Removed speech bubble'
            : `Applied "${preset.name}" to text layer`
        )
      } else {
        setCaptions((prev) => ({
          ...prev,
          enabled: true,
          bubble: structuredClone(preset.defaultStyle),
          color: preset.id === 'none' ? prev.color : preset.suggestedTextColor,
          activeColor:
            preset.id === 'none' ? prev.activeColor : preset.suggestedActiveColor,
          curve:
            preset.id !== 'none'
              ? { ...prev.curve, enabled: false }
              : prev.curve,
        }))
        showToast(
          preset.id === 'none'
            ? 'Removed speech bubble from captions'
            : `Applied "${preset.name}" to captions`
        )
      }
    },
    [currentEditedTime, totalDuration, selectedTimelineItem, pushHistory, showToast]
  )

  const sourceVideoDimensions = useMemo(() => {
    if (videoClips.length === 0) return null
    const firstAsset = assetsById[videoClips[0].assetId]
    const firstW = firstAsset?.width ?? 0
    const firstH = firstAsset?.height ?? 0
    if (firstW <= 0 || firstH <= 0) return null

    let maxShort = Math.min(firstW, firstH)
    for (const clip of videoClips) {
      const a = assetsById[clip.assetId]
      if (a?.width && a?.height) {
        const s = Math.min(a.width, a.height)
        if (s > maxShort) maxShort = s
      }
    }

    const ratio = firstW / firstH
    const width =
      ratio >= 1
        ? Math.max(2, Math.round((maxShort * ratio) / 2) * 2)
        : Math.max(2, Math.round(maxShort / 2) * 2)
    const height =
      ratio >= 1
        ? Math.max(2, Math.round(maxShort / 2) * 2)
        : Math.max(2, Math.round((maxShort / ratio) / 2) * 2)
    return { width, height }
  }, [videoClips, assetsById])

  const handleExportMp4 = useCallback(async () => {
    if (segments.length === 0) {
      showToast('Add at least one video clip to export.')
      return
    }
    setIsPlaying(false)
    const firstAsset = assetsById[segments[0].assetId]
    const baseName = (firstAsset?.name ?? 'timeline').replace(/\.[^.]+$/, '')
    try {
      await exportEditedMp4({
        assetsById,
        videoClips,
        segments,
        audioClips,
        textOverlays,
        lutsById,
        captions,
        framing,
        baseName,
        resolution: exportSettings.resolution,
        fps: exportSettings.fps,
        onProgress: setExportProgress,
      })
      showToast('Exported clean MP4 with zero watermarks!')
    } catch (err) {
      setExportProgress({ active: false, stage: '', percent: 0 })
      showToast(err instanceof Error ? err.message : 'MP4 export failed')
    }
  }, [
    assetsById,
    videoClips,
    segments,
    audioClips,
    textOverlays,
    lutsById,
    captions,
    framing,
    exportSettings,
    showToast,
  ])

  // Global keyboard shortcuts
  useEffect(() => {
    if (!inStudio) return
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.key === 'Escape' && canvasMode !== 'select') {
        e.preventDefault()
        setCanvasMode('select')
      } else if (e.code === 'Space') {
        e.preventDefault()
        setIsPlaying((p) => !p)
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) handleRedo()
        else handleUndo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        handleRedo()
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        handleSplitAtPlayhead()
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        if (selectedWordId && resolvedTranscriptAssetId && leftTab === 'transcript') {
          e.preventDefault()
          updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
            prev.map((t) =>
              t.id === selectedWordId ? { ...t, deleted: !t.deleted } : t
            )
          )
        } else if (selectedTimelineItem) {
          e.preventDefault()
          handleDeleteSelectedClip()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    inStudio,
    canvasMode,
    leftTab,
    selectedWordId,
    resolvedTranscriptAssetId,
    selectedTimelineItem,
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleDeleteSelectedClip,
    updateAssetTokens,
  ])

  const selectedVideoClip =
    selectedTimelineItem?.kind === 'video'
      ? videoClips.find((c) => c.id === selectedTimelineItem.id) ?? null
      : null

  const videoClipRanges = useMemo(
    () => getVideoClipRanges(videoClips, segments),
    [videoClips, segments]
  )

  const playheadVideoClip = useMemo(() => {
    const pos = editedToProjectPosition(currentEditedTime, segments)
    if (pos.clipId) {
      return videoClips.find((c) => c.id === pos.clipId) ?? null
    }
    return videoClips[0] ?? null
  }, [currentEditedTime, segments, videoClips])

  const activeVideoClip = selectedVideoClip ?? playheadVideoClip
  const activeVideoClipIndex = activeVideoClip
    ? videoClips.findIndex((c) => c.id === activeVideoClip.id)
    : -1
  const activeVideoAsset = activeVideoClip
    ? assetsById[activeVideoClip.assetId] ?? null
    : null
  const activeClipRange = activeVideoClip
    ? videoClipRanges.get(activeVideoClip.id)
    : undefined
  const activeClipEditedStart = activeClipRange?.editedStart ?? 0
  const activeClipDuration =
    activeClipRange?.duration ??
    (activeVideoClip
      ? Math.max(0.2, activeVideoClip.sourceEnd - activeVideoClip.sourceStart)
      : 0)

  const handleMoveClipKeyframe = useCallback(
    (
      kind: 'video' | 'text',
      clipId: string,
      oldLocalTime: number,
      newLocalTime: number
    ) => {
      if (kind === 'video') {
        const dur = videoClipRanges.get(clipId)?.duration
        setVideoClips((prev) =>
          prev.map((c) =>
            c.id === clipId
              ? {
                  ...c,
                  keyframes: moveKeyframesAtTime(
                    c.keyframes,
                    oldLocalTime,
                    newLocalTime,
                    dur
                  ),
                }
              : c
          )
        )
      } else {
        setTextOverlays((prev) =>
          prev.map((c) => {
            if (c.id !== clipId) return c
            const dur = Math.max(0.25, c.timelineEnd - c.timelineStart)
            return {
              ...c,
              keyframes: moveKeyframesAtTime(
                c.keyframes,
                oldLocalTime,
                newLocalTime,
                dur
              ),
            }
          })
        )
      }
    },
    [videoClipRanges]
  )

  const handleUploadLutFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text()
        const lut = parseLutFile(text, file.name)
        setCustomLuts((prev) => [lut, ...prev])
        const targetClip = activeVideoClip ?? videoClipsRef.current[0]
        if (targetClip) {
          setVideoClips((prev) =>
            prev.map((c) =>
              c.id === targetClip.id
                ? {
                    ...c,
                    colorGrade: {
                      ...(c.colorGrade ?? createDefaultColorGrade()),
                      enabled: true,
                      lutId: lut.id,
                      lutIntensity: 90,
                    },
                  }
                : c
            )
          )
        }
        showToast(`Loaded LUT "${lut.name}" (${lut.size}³)`)
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Failed to parse LUT file'
        )
      }
    },
    [activeVideoClip, showToast]
  )

  const handleApplyGradeToAllClips = useCallback(
    (grade: ClipColorGrade) => {
      setVideoClips((prev) =>
        prev.map((c) => ({ ...c, colorGrade: structuredClone(grade) }))
      )
      showToast('Applied color grade to all clips on Track V1')
    },
    [showToast]
  )

  const handleApplyTransitionToAllCuts = useCallback(
    (transition: ClipTransition | undefined) => {
      setVideoClips((prev) =>
        prev.map((c, idx) =>
          idx === 0
            ? c
            : {
                ...c,
                transitionIn: transition ? structuredClone(transition) : undefined,
              }
        )
      )
      showToast(
        transition
          ? `Applied ${transition.id} transition to all cuts`
          : 'Cleared transitions from all cuts'
      )
    },
    [showToast]
  )

  const buildCurrentProjectSnapshot = useCallback((): ScribeCutProjectFile => {
    const firstName =
      activeTranscriptAsset?.name ??
      videoAssets[0]?.name ??
      'ScribeCut-Project'
    return serializeProject({
      name: firstName.replace(/\.[^.]+$/, ''),
      assetsById,
      assetOrder,
      videoClips,
      audioClips,
      textOverlays,
      captions,
      framing,
      silence,
      savedPresets,
      customLuts,
    })
  }, [
    activeTranscriptAsset,
    videoAssets,
    assetsById,
    assetOrder,
    videoClips,
    audioClips,
    textOverlays,
    captions,
    framing,
    silence,
    savedPresets,
    customLuts,
  ])

  const handleSaveProjectFile = useCallback(() => {
    if (videoClips.length === 0 && audioClips.length === 0) {
      showToast('Add at least one clip before saving a project.')
      return
    }
    const project = buildCurrentProjectSnapshot()
    downloadProjectFile(project)
    pendingDraft.current = null
    if (preferences.autoSaveDrafts) void persistDraft(project)
    showToast(`Saved ${project.name}.scribecut`)
  }, [videoClips.length, audioClips.length, buildCurrentProjectSnapshot, showToast, preferences.autoSaveDrafts, persistDraft])

  // Keep the latest snapshot builder. Continuous edits must not postpone a save forever.
  useEffect(() => {
    pendingDraft.current = inStudio && preferences.autoSaveDrafts &&
      (videoClips.length > 0 || audioClips.length > 0) ? buildCurrentProjectSnapshot : null
  }, [inStudio, preferences.autoSaveDrafts, videoClips.length, audioClips.length, buildCurrentProjectSnapshot])

  const flushDraft = useCallback(() => {
    const snapshot = pendingDraft.current
    if (!snapshot) return
    pendingDraft.current = null
    void persistDraft(snapshot())
  }, [persistDraft])

  useEffect(() => {
    if (!inStudio || !preferences.autoSaveDrafts) return
    const onVisibility = () => { if (document.hidden) flushDraft() }
    const timer = window.setInterval(flushDraft, 3500)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', flushDraft)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', flushDraft)
    }
  }, [inStudio, preferences.autoSaveDrafts, flushDraft])

  const finalizeLoadedProject = useCallback(
    async (project: ScribeCutProjectFile, linkedFiles: Record<string, File>) => {
      setIsPlaying(false)
      jobIdRef.current++
      terminateWorker()

      const nextAssets: Record<string, MediaAsset> = {}
      for (const m of project.mediaManifests) {
        const existing = assetsRef.current[m.id]
        const file = linkedFiles[m.id] ?? existing?.file
        if (!file) continue

        const url = existing?.file === file ? existing.url : URL.createObjectURL(file)
        let width = m.width
        let height = m.height
        let duration = m.duration
        let thumbnailUrl = existing?.thumbnailUrl

        if (m.kind === 'video' && (!thumbnailUrl || existing?.file !== file)) {
          try {
            const probed = await probeVideoFile(url)
            duration = probed.duration || duration
            width = probed.width || width
            height = probed.height || height
            thumbnailUrl = probed.thumbnailUrl
          } catch {
            // Keep manifest metadata fallback
          }
        }

        let analysis = existing?.file === file ? existing.analysis : null
        if (!analysis) {
          try {
            analysis = await analyzeMediaAudio(file)
            if (analysis.duration > 0) duration = analysis.duration
          } catch {
            analysis = null
          }
        }

        nextAssets[m.id] = {
          id: m.id,
          kind: m.kind,
          name: m.name,
          file,
          url,
          duration,
          width,
          height,
          thumbnailUrl,
          analysis,
          analyzing: false,
          rawWords: m.rawWords ?? [],
          tokens: m.tokens ?? [],
        }
      }

      const restoredLuts = deserializeCustomLuts(project.customLuts)
      setAssetsById(nextAssets)
      setAssetOrder(project.assetOrder.filter((id) => Boolean(nextAssets[id])))
      setVideoClips(project.videoClips ?? [])
      setAudioClips(project.audioClips ?? [])
      setTextOverlays(project.textOverlays ?? [])
      if (project.captions) setCaptions(project.captions)
      if (project.framing) setFraming(project.framing)
      if (project.silence) setSilence(project.silence)
      if (project.savedPresets?.length) {
        setSavedPresets(project.savedPresets)
        persistSavedPresets(project.savedPresets)
      }
      setCustomLuts(restoredLuts)

      const firstVidId =
        project.assetOrder.find((id) => nextAssets[id]?.kind === 'video') ?? null
      setActiveTranscriptAssetId(firstVidId)
      setSelectedTimelineItem(
        project.videoClips[0]
          ? { kind: 'video', id: project.videoClips[0].id }
          : null
      )
      setSeekRequest({ editedTime: 0, nonce: Date.now() })
      setPendingProjectLoad(null)
      setInStudio(true)
      showToast(`Opened project "${project.name}"`)
    },
    [terminateWorker, showToast]
  )

  const beginLoadProject = useCallback(
    (project: ScribeCutProjectFile) => {
      // Auto-link any manifests already loaded in memory
      const preLinked: Record<string, File> = {}
      const loadedFiles = Object.values(assetsRef.current).map((a) => a.file)
      const matched = matchFilesToManifests(loadedFiles, project.mediaManifests)
      for (const m of project.mediaManifests) {
        if (assetsRef.current[m.id]?.file) {
          preLinked[m.id] = assetsRef.current[m.id].file
        } else if (matched.has(m.id)) {
          preLinked[m.id] = matched.get(m.id)!
        }
      }

      const missing = project.mediaManifests.filter((m) => !preLinked[m.id])
      if (missing.length === 0) {
        void finalizeLoadedProject(project, preLinked)
      } else {
        setPendingProjectLoad({ project, linkedFiles: preLinked })
      }
    },
    [finalizeLoadedProject]
  )

  const handleLoadProjectFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text()
        const project = parseProjectJson(text)
        beginLoadProject(project)
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Failed to open .scribecut file'
        )
      }
    },
    [beginLoadProject, showToast]
  )

  // Ctrl+S / Cmd+S shortcut to save .scribecut project
  useEffect(() => {
    if (!inStudio) return
    const onSaveKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        handleSaveProjectFile()
      }
    }
    window.addEventListener('keydown', onSaveKey)
    return () => window.removeEventListener('keydown', onSaveKey)
  }, [inStudio, handleSaveProjectFile])

  const selectedAudioClip =
    selectedTimelineItem?.kind === 'audio'
      ? audioClips.find((c) => c.id === selectedTimelineItem.id) ?? null
      : null

  const selectedTextOverlay =
    selectedTimelineItem?.kind === 'text'
      ? textOverlays.find((c) => c.id === selectedTimelineItem.id) ?? null
      : null

  const activeCaptionGroups = useMemo(
    () =>
      activeTranscriptAsset
        ? buildCaptionGroups(activeTranscriptAsset.tokens, captions.wordsPerLine)
        : [],
    [activeTranscriptAsset, captions.wordsPerLine]
  )

  if (!inStudio) {
    return (
      <>
        {draftError && <div role="alert" className="fixed top-2 left-2 z-50 bg-amber-200 text-black p-2 text-xs">{draftError}</div>}
        <LandingDropzone
          onSelectFiles={(files) => {
            setSessionDraftSavedAt(null)
            setLeftTab('media')
            void importMediaFiles(files, false)
          }}
          onNewTimeline={() => {
            setSessionDraftSavedAt(null)
            setLeftTab('media')
            setInStudio(true)
          }}
          onLoadProjectFile={(file) => void handleLoadProjectFile(file)}
          autosaveDraftName={autosaveDraft?.name ?? null}
          onResumeAutosave={
            autosaveDraft ? () => beginLoadProject(autosaveDraft) : undefined
          }
          onOpenSettings={() => setSettingsOpen(true)}
        />
        {settingsOpen && (
          <SettingsModal
            preferences={preferences}
            autosaveDraftName={autosaveDraft?.name ?? null}
            onChangePreferences={handlePreferencesChange}
            onClearAutosaveDraft={handleClearAutosaveDraft}
            onNotify={showToast}
            onClose={() => setSettingsOpen(false)}
          />
        )}
        {pendingProjectLoad && (
          <RelinkMediaModal
            project={pendingProjectLoad.project}
            linkedFilesByManifestId={pendingProjectLoad.linkedFiles}
            onProvideFiles={(files) => {
              setPendingProjectLoad((prev) => {
                if (!prev) return null
                const unmatched = prev.project.mediaManifests.filter(
                  (m) => !prev.linkedFiles[m.id]
                )
                const matched = matchFilesToManifests(files, unmatched)
                const nextLinked = { ...prev.linkedFiles }
                matched.forEach((f, id) => {
                  nextLinked[id] = f
                })
                return { ...prev, linkedFiles: nextLinked }
              })
            }}
            onConfirmLoad={() =>
              void finalizeLoadedProject(
                pendingProjectLoad.project,
                pendingProjectLoad.linkedFiles
              )
            }
            onCancel={() => setPendingProjectLoad(null)}
          />
        )}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-[#C6FF34] text-black border-2 border-black font-mono-tech text-xs font-bold uppercase tracking-wide shadow-2xl">
            {toast}
          </div>
        )}
      </>
    )
  }

  const baseName = (
    activeTranscriptAsset?.name ??
    videoAssets[0]?.name ??
    'timeline'
  ).replace(/\.[^.]+$/, '')

  const exportScopeControl = (
    <label className="flex items-center justify-between text-xs text-zinc-300">
      Export scope
      <select className="rounded bg-zinc-900 p-1 text-white"
        value={timelineExport ? 'timeline' : 'source'}
        onChange={e => setTimelineExport(e.target.value === 'timeline')}>
        <option value="timeline">Edited timeline</option>
        <option value="source">Current source</option>
      </select>
    </label>
  )
  const exportSelection = () => {
    if (timelineExport) return segments
    if (!activeTranscriptAsset) return []
    const { id, duration, name } = activeTranscriptAsset
    return computeProjectSegments([{
      id: 'source', assetId: id, name, sourceStart: 0, sourceEnd: duration,
      muted: false, volume: 1,
    }], assetsById, silence)
  }
  const exportName = timelineExport ? 'timeline' : baseName
  const handleSubtitleExport = (format: 'srt' | 'vtt') => {
    const cues = buildEditedSubtitleCues(exportSelection(), assetsById, captions.wordsPerLine)
    if (!cues.length) return showToast('No subtitles in this selection.')
    exportSubtitles(format, cues, exportName)
    showToast(`Exported ${cues.length} ${format.toUpperCase()} cues`)
  }
  const handleXmlExport = () => {
    const selection = exportSelection()
    if (!selection.length) return showToast('No video in this selection.')
    const xml = buildFcpxml(selection, assetsById, exportSettings.fps,
      framing.aspectRatio, exportSettings.resolution)
    downloadBlob(new Blob([xml], { type: 'application/xml;charset=utf-8' }),
      `${exportName}-scribecut.fcpxml`)
    showToast('Exported FCPXML. Relink original media in your editor.')
  }

  return (
    <div className="h-screen flex flex-col bg-black text-white overflow-hidden">
      {draftError && (
        <div role="alert" className="bg-amber-200 text-black text-center text-xs py-1 shrink-0">
          {draftError} · <button type="button" onClick={handleSaveProjectFile} className="underline">
            Download a .scribecut backup
          </button>
        </div>
      )}
      {/* Studio Top Bar */}
      <header className="relative h-14 px-4 border-b border-[#222229] bg-black flex items-center justify-between gap-3 shrink-0 overflow-hidden">
        <img
          src="./header-strip.jpg"
          alt=""
          className="sc-studio-header-img pointer-events-none absolute inset-0 w-full h-full object-cover opacity-80"
        />

        <div className="relative z-10 flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              jobIdRef.current++
              terminateWorker()
              setIsPlaying(false)
              flushDraft()
              setSessionDraftSavedAt(null)
              setInStudio(false)
            }}
            className="p-2 rounded-md border border-[#2A2A34] bg-black/70 hover:border-white text-zinc-300 hover:text-white transition-colors cursor-pointer"
            title="Back to Home"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-md bg-[#C6FF34] text-black flex items-center justify-center">
              <Scissors className="w-4 h-4 stroke-[2.5]" />
            </div>
            <span className="font-display font-bold text-base uppercase tracking-tight text-white">
              ScribeCut
            </span>
          </div>

          <span className="text-[#3A3A46]">/</span>
          <span className="font-mono-tech text-xs text-zinc-200 truncate max-w-[180px] sm:max-w-xs">
            Timeline 01 ({videoClips.length}V • {audioClips.length}A)
            {preferences.autoSaveDrafts && sessionDraftSavedAt !== null && !draftError && (
              <span className="block text-[10px] text-zinc-400">
                Last draft {new Date(sessionDraftSavedAt).toLocaleTimeString()}
              </span>
            )}
          </span>
        </div>

        <div className="relative z-10 flex items-center gap-2">
          <button
            type="button"
            onClick={handleSaveProjectFile}
            disabled={videoClips.length === 0 && audioClips.length === 0}
            title="Save .scribecut project (Ctrl+S)"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-md font-mono-tech text-[10px] font-bold uppercase tracking-wider text-zinc-200 hover:text-[#C6FF34] disabled:opacity-35 bg-black/75 border border-[#2A2A34] hover:border-[#C6FF34] px-2.5 py-1.5 transition-colors cursor-pointer"
          >
            <Save className="w-3 h-3" />
            Save
          </button>
          <button
            type="button"
            onClick={() => projectFileInputRef.current?.click()}
            title="Open a .scribecut project file"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-md font-mono-tech text-[10px] font-bold uppercase tracking-wider text-zinc-200 hover:text-white bg-black/75 border border-[#2A2A34] hover:border-[#7F3AED] px-2.5 py-1.5 transition-colors cursor-pointer"
          >
            <FolderOpen className="w-3 h-3 text-[#7F3AED]" />
            Open
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Studio Settings (Dark/Light Mode, Rounded/Boxy UI, Defaults)"
            aria-label="Open Studio Settings"
            className="inline-flex items-center gap-1.5 rounded-md font-mono-tech text-[10px] font-bold uppercase tracking-wider text-zinc-200 hover:text-[#C6FF34] bg-black/75 border border-[#2A2A34] hover:border-[#C6FF34] p-1.5 sm:px-2.5 transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Settings</span>
          </button>
          <input
            ref={projectFileInputRef}
            type="file"
            accept=".scribecut,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void handleLoadProjectFile(f)
              e.target.value = ''
            }}
          />
          {isCustomLayout && (
            <button
              type="button"
              onClick={() => {
                setLayout(DEFAULT_LAYOUT)
                showToast('Reset workspace panel proportions')
              }}
              title="Reset panel sizes to default proportions"
              className="hidden lg:inline-flex items-center gap-1.5 rounded-md font-mono-tech text-[10px] uppercase tracking-wider text-zinc-300 hover:text-[#C6FF34] bg-black/70 border border-[#2A2A34] hover:border-[#C6FF34] px-2.5 py-1 transition-colors cursor-pointer"
            >
              <LayoutPanelLeft className="w-3 h-3" />
              Reset Layout
            </button>
          )}
          <span className="hidden md:inline-block rounded-md font-mono-tech text-[10px] uppercase tracking-widest text-zinc-300 bg-black/70 border border-[#2A2A34] px-2.5 py-1">
            {transcription.device === 'webgpu'
              ? `WEBGPU${transcription.adapterLabel && transcription.adapterLabel !== 'unknown' ? ` · ${transcription.adapterLabel}` : ''}`
              : transcription.device === 'wasm'
                ? 'CPU WASM'
                : computeDevice === 'auto'
                  ? 'AUTO'
                  : computeDevice === 'webgpu'
                    ? 'GPU PREFERRED'
                    : 'CPU'}
          </span>
          <button
            type="button"
            disabled={exportProgress.active || segments.length === 0}
            onClick={handleExportMp4}
            className="px-4 py-2 rounded-md bg-[#C6FF34] hover:bg-white disabled:opacity-50 text-black font-display font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {exportProgress.active ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Film className="w-3.5 h-3.5 stroke-[2.5]" />
            )}
            {exportProgress.active
              ? `Rendering ${exportProgress.percent}%`
              : 'Export MP4'}
          </button>
        </div>
      </header>

      {/* Main Proportional Resizable Studio Workspace */}
      <div
        ref={workspaceColRef}
        className="flex-1 min-h-0 flex flex-col bg-black overflow-hidden"
      >
        <div
          ref={workspaceRowRef}
          className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden"
        >
          {/* 01 / Left Modular Studio Panel (Media | Audio | Transcript) */}
          <div
            className="min-h-0 min-w-0 shrink-0 flex flex-col bg-[#060608] overflow-hidden"
            style={isDesktop ? { width: `${layout.leftPct}%` } : undefined}
          >
            {/* CapCut-Inspired Clean Tab Rail */}
            <div className="border-b border-[#222229] bg-black grid grid-cols-4 shrink-0">
              {[
                {
                  id: 'media' as const,
                  label: 'Media',
                  count: videoAssets.length,
                  icon: Film,
                },
                {
                  id: 'audio' as const,
                  label: 'Audio',
                  count: audioAssets.length,
                  icon: Music,
                },
                {
                  id: 'text' as const,
                  label: 'Text',
                  count: textOverlays.length,
                  icon: Type,
                },
                {
                  id: 'transcript' as const,
                  label: 'Script',
                  count: activeAssetStats.totalWords,
                  icon: FileText,
                },
              ].map((t) => {
                const active = leftTab === t.id
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setLeftTab(t.id)}
                    className={`py-2.5 px-1.5 font-mono-tech text-[10px] font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 border-b-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#C6FF34] text-[#C6FF34] bg-[#0D0D12]'
                        : 'border-transparent text-zinc-400 hover:text-white'
                    }`}
                  >
                    <t.icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{t.label}</span>
                    {t.count > 0 && (
                      <span className="text-[9px] px-1 rounded bg-[#1C1C24] text-zinc-300 hidden xl:inline">
                        {t.count}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {leftTab === 'media' && (
              <MediaBinPanel
                videoAssets={videoAssets}
                addedAssetIds={addedVideoAssetIds}
                onImportFiles={(files) => void importMediaFiles(files, false)}
                onAddToTimeline={handleAddVideoAssetToTimeline}
                onRemoveAsset={handleRemoveAsset}
              />
            )}

            {leftTab === 'audio' && (
              <AudioBinPanel
                audioAssets={audioAssets}
                audioClips={audioClips}
                addedAudioAssetIds={addedAudioAssetIds}
                selectedAudioClipId={
                  selectedTimelineItem?.kind === 'audio'
                    ? selectedTimelineItem.id
                    : null
                }
                onImportAudioFiles={(files) => void importMediaFiles(files, false)}
                onAddAudioToTimeline={handleAddAudioAssetToTimeline}
                onRemoveAudioAsset={handleRemoveAsset}
                onSelectAudioClip={(clipId) =>
                  setSelectedTimelineItem({ kind: 'audio', id: clipId })
                }
                onUpdateAudioClip={handleUpdateAudioClip}
                onDeleteAudioClip={(clipId) => {
                  pushHistory()
                  setAudioClips((prev) => prev.filter((c) => c.id !== clipId))
                  if (selectedTimelineItem?.id === clipId) {
                    setSelectedTimelineItem(null)
                  }
                }}
              />
            )}

            {leftTab === 'text' && (
              <TextStudioPanel
                textOverlays={textOverlays}
                selectedTextOverlayId={selectedTextOverlay?.id ?? null}
                captionGroups={activeCaptionGroups}
                selectedCaptionGroupId={selectedCaptionGroupId}
                captionGroupOverrides={captions.groupOverrides}
                activeFontFamily={
                  selectedTextOverlay
                    ? selectedTextOverlay.style.fontFamily
                    : captions.fontFamily
                }
                activeBubbleId={
                  selectedTextOverlay
                    ? selectedTextOverlay.style.bubble?.id ?? 'none'
                    : captions.bubble?.id ?? 'none'
                }
                activeStyleForPreview={
                  selectedTextOverlay ? selectedTextOverlay.style : captions
                }
                customFonts={customFonts}
                hasActiveVideo={Boolean(activeTranscriptAsset)}
                onAddTextOverlay={handleAddTextOverlay}
                onSelectTextOverlay={(id) => {
                  setSelectedTimelineItem({ kind: 'text', id })
                  const clip = textOverlays.find((c) => c.id === id)
                  if (clip) {
                    setSeekRequest({
                      editedTime: clip.timelineStart + 0.05,
                      nonce: Date.now(),
                    })
                  }
                }}
                onUpdateTextOverlay={handleUpdateTextOverlay}
                onDeleteTextOverlay={(id) => {
                  pushHistory()
                  setTextOverlays((prev) => prev.filter((c) => c.id !== id))
                  if (selectedTimelineItem?.id === id) {
                    setSelectedTimelineItem(null)
                  }
                }}
                onApplySpeechBubble={handleApplySpeechBubble}
                onHoverPreviewStyle={setHoverPreviewStyle}
                onSelectFont={(fontFamily) => {
                  if (selectedTextOverlay) {
                    handleUpdateTextOverlay(selectedTextOverlay.id, {
                      style: { ...selectedTextOverlay.style, fontFamily },
                    })
                  } else {
                    setCaptions((prev) => ({ ...prev, fontFamily }))
                  }
                }}
                onUploadFontFile={(file) => void handleUploadCustomFont(file)}
                onSelectCaptionGroup={(group) => {
                  setSelectedCaptionGroupId(group.id)
                  if (selectedTimelineItem?.kind === 'text') {
                    setSelectedTimelineItem(null)
                  }
                  if (!resolvedTranscriptAssetId) return
                  const firstClip = videoClips.find(
                    (c) =>
                      c.assetId === resolvedTranscriptAssetId &&
                      group.start >= c.sourceStart &&
                      group.start <= c.sourceEnd
                  )
                  if (firstClip) {
                    const ed = clipSourceToEditedTime(
                      firstClip.id,
                      group.start + 0.02,
                      segments
                    )
                    if (ed !== null) {
                      setSeekRequest({ editedTime: ed, nonce: Date.now() })
                    }
                  }
                }}
                onEditCaptionWord={(tokenId, newText) => {
                  if (!resolvedTranscriptAssetId) return
                  updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
                    prev.map((t) => (t.id === tokenId ? { ...t, text: newText } : t))
                  )
                  showToast(`Updated caption word to "${newText}"`)
                }}
                onClearCaptionGroupOverride={(groupId) => {
                  setCaptions((prev) => {
                    const nextOv = { ...prev.groupOverrides }
                    delete nextOv[groupId]
                    return { ...prev, groupOverrides: nextOv }
                  })
                  showToast('Reset caption block to global style')
                }}
                onImportSubtitleFile={(file) => void handleImportSrt(file)}
                exportScopeControl={exportScopeControl}
                onExportSrt={() => handleSubtitleExport('srt')}
                onExportVtt={() => handleSubtitleExport('vtt')}
                onShiftCaptionTiming={handleShiftCaptionTiming}
              />
            )}

            {leftTab === 'transcript' && (
              <TranscriptEditor
                videoAssets={videoAssets}
                activeAssetId={resolvedTranscriptAssetId}
                onSelectActiveAsset={setActiveTranscriptAssetId}
                tokens={activeTranscriptAsset?.tokens ?? []}
                stats={activeAssetStats}
                currentSourceTime={currentSourceTime}
                selectedId={selectedWordId}
                transcription={transcription}
                modelId={modelId}
                computeDevice={computeDevice}
                onModelChange={setModelId}
                onComputeDeviceChange={setComputeDevice}
                onSwitchToAuto={() => {
                  setComputeDevice('auto')
                  handlePreferencesChange({
                    ...preferences,
                    defaultComputeDevice: 'auto',
                  })
                  showToast('Switched compute engine to Auto (WebGPU preferred)')
                }}
                onUseWebGpuNow={() => {
                  if (resolvedTranscriptAssetId) {
                    void runWhisperTranscription(
                      resolvedTranscriptAssetId,
                      modelId,
                      computeDevice,
                      { forceBackend: 'webgpu' }
                    )
                  }
                }}
                onStartTranscribe={() => {
                  if (resolvedTranscriptAssetId) {
                    void runWhisperTranscription(
                      resolvedTranscriptAssetId,
                      modelId,
                      computeDevice
                    )
                  }
                }}
                onCancelTranscribe={handleCancelTranscribe}
                onImportSrt={handleImportSrt}
                onSelectToken={(tok) => {
                  setSelectedWordId(tok.id)
                  if (!resolvedTranscriptAssetId) return
                  const firstClip = videoClips.find(
                    (c) =>
                      c.assetId === resolvedTranscriptAssetId &&
                      tok.start >= c.sourceStart &&
                      tok.start <= c.sourceEnd
                  )
                  if (firstClip) {
                    const ed = clipSourceToEditedTime(firstClip.id, tok.start, segments)
                    if (ed !== null) {
                      setSeekRequest({ editedTime: ed, nonce: Date.now() })
                    }
                  }
                }}
                onPreviewToken={(tok) => {
                  if (!resolvedTranscriptAssetId) return
                  const firstClip = videoClips.find(
                    (c) =>
                      c.assetId === resolvedTranscriptAssetId &&
                      tok.start >= c.sourceStart &&
                      tok.start <= c.sourceEnd
                  )
                  if (firstClip) {
                    const ed = clipSourceToEditedTime(firstClip.id, tok.start, segments)
                    if (ed !== null) {
                      setSeekRequest({
                        editedTime: Math.max(0, ed - 0.12),
                        nonce: Date.now(),
                      })
                      setIsPlaying(true)
                    }
                  }
                }}
                onToggleDeleteToken={(tokenId) => {
                  if (!resolvedTranscriptAssetId) return
                  updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
                    prev.map((t) =>
                      t.id === tokenId ? { ...t, deleted: !t.deleted } : t
                    )
                  )
                }}
                onIgnoreTokenHighlight={(tokenId) => {
                  if (!resolvedTranscriptAssetId) return
                  updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
                    prev.map((t) =>
                      t.id === tokenId ? { ...t, ignored: true } : t
                    )
                  )
                }}
                onEditWordText={(tokenId, newText) => {
                  if (!resolvedTranscriptAssetId) return
                  updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
                    prev.map((t) => (t.id === tokenId ? { ...t, text: newText } : t))
                  )
                }}
                onRemoveAllSilences={() => {
                  if (!resolvedTranscriptAssetId) return
                  const allCut =
                    activeAssetStats.silenceCount > 0 &&
                    activeAssetStats.deletedSilences === activeAssetStats.silenceCount
                  updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
                    prev.map((t) =>
                      t.kind === 'silence' ? { ...t, deleted: !allCut } : t
                    )
                  )
                  showToast(
                    allCut
                      ? 'Restored all silences'
                      : `Cut ${activeAssetStats.silenceCount} silences!`
                  )
                }}
                onRemoveAllFillers={() => {
                  if (!resolvedTranscriptAssetId) return
                  const allCut =
                    activeAssetStats.fillerCount > 0 &&
                    activeAssetStats.deletedFillers === activeAssetStats.fillerCount
                  updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
                    prev.map((t) => (t.isFiller ? { ...t, deleted: !allCut } : t))
                  )
                  showToast(
                    allCut
                      ? 'Restored filler words'
                      : `Cut ${activeAssetStats.fillerCount} filler words!`
                  )
                }}
                onRestoreAll={() => {
                  if (!resolvedTranscriptAssetId) return
                  updateAssetTokens(resolvedTranscriptAssetId, (prev) =>
                    prev.map((t) => ({ ...t, deleted: false, ignored: false }))
                  )
                  showToast('Restored all transcript cuts')
                }}
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
              />
            )}
          </div>

          {isDesktop && (
            <ResizeHandle
              orientation="vertical"
              ariaLabel="Resize studio panel and monitor"
              onDrag={handleDragLeftDivider}
              onReset={() => {
                setLayout((prev) => ({
                  ...prev,
                  leftPct: DEFAULT_LAYOUT.leftPct,
                  rightPct: DEFAULT_LAYOUT.rightPct,
                }))
                showToast('Reset column proportions')
              }}
            />
          )}

          {/* 02 / Monitor */}
          <div className="flex-1 min-h-0 min-w-0">
            <VideoPreview
              assetsById={assetsById}
              videoClips={videoClips}
              segments={segments}
              audioClips={audioClips}
              textOverlays={textOverlays}
              lutsById={lutsById}
              colorCompareMode={colorCompareMode}
              selectedTextOverlayId={selectedTextOverlay?.id ?? null}
              captions={captions}
              hoverPreviewStyle={hoverPreviewStyle}
              framing={framing}
              canvasMode={canvasMode}
              seekRequest={seekRequest}
              isPlaying={isPlaying}
              onCanvasModeChange={setCanvasMode}
              onUpdateVideoClip={handleUpdateVideoClip}
              onPlayingChange={setIsPlaying}
              onTimeUpdate={(ed, src, assetId) => {
                setCurrentEditedTime(ed)
                setCurrentSourceTime(src)
                if (assetId && assetId !== activeTranscriptAssetId && !activeTranscriptAssetId) {
                  setActiveTranscriptAssetId(assetId)
                }
              }}
              onAspectRatioChange={(aspectRatio) =>
                setFraming((f) => ({ ...f, aspectRatio }))
              }
              onMoveCaptionPosition={(positionX, positionY) =>
                setCaptions((prev) => ({ ...prev, positionX, positionY }))
              }
              onMoveTextOverlayPosition={(clipId, positionX, positionY) =>
                setTextOverlays((prev) =>
                  prev.map((c) =>
                    c.id === clipId
                      ? { ...c, style: { ...c.style, positionX, positionY } }
                      : c
                  )
                )
              }
            />
          </div>

          {isDesktop && (
            <ResizeHandle
              orientation="vertical"
              ariaLabel="Resize monitor and inspector"
              onDrag={handleDragRightDivider}
              onReset={() => {
                setLayout((prev) => ({
                  ...prev,
                  leftPct: DEFAULT_LAYOUT.leftPct,
                  rightPct: DEFAULT_LAYOUT.rightPct,
                }))
                showToast('Reset column proportions')
              }}
            />
          )}

          {/* 03 / Inspector */}
          <div
            className="min-h-0 min-w-0 shrink-0"
            style={isDesktop ? { width: `${layout.rightPct}%` } : undefined}
          >
            <StyleSidebar
              captions={captions}
              framing={framing}
              silence={silence}
              exportProgress={exportProgress}
              exportSettings={exportSettings}
              sourceVideoDimensions={sourceVideoDimensions}
              selectedVideoClip={selectedVideoClip}
              activeVideoClip={activeVideoClip}
              activeVideoClipIndex={activeVideoClipIndex}
              activeVideoAsset={activeVideoAsset}
              activeClipEditedStart={activeClipEditedStart}
              activeClipDuration={activeClipDuration}
              currentEditedTime={currentEditedTime}
              canvasMode={canvasMode}
              availableLuts={availableLuts}
              colorCompareMode={colorCompareMode}
              focusTabSignal={focusTabSignal}
              selectedAudioClip={selectedAudioClip}
              selectedTextOverlay={selectedTextOverlay}
              selectedCaptionGroupId={selectedCaptionGroupId}
              customFonts={customFonts}
              savedPresets={savedPresets}
              totalDuration={totalDuration}
              videoClipCount={videoClips.length}
              audioClipCount={audioClips.length}
              onCanvasModeChange={setCanvasMode}
              onColorCompareModeChange={setColorCompareMode}
              onApplyGradeToAllClips={handleApplyGradeToAllClips}
              onApplyTransitionToAllCuts={handleApplyTransitionToAllCuts}
              onUploadLutFile={(file) => void handleUploadLutFile(file)}
              onSaveProject={handleSaveProjectFile}
              onLoadProjectFile={(file) => void handleLoadProjectFile(file)}
              onSeekEdited={(editedTime) =>
                setSeekRequest({ editedTime, nonce: Date.now() })
              }
              onPushHistory={pushHistory}
              onUpdateVideoClip={handleUpdateVideoClip}
              onUpdateAudioClip={handleUpdateAudioClip}
              onUpdateTextOverlay={handleUpdateTextOverlay}
              onClearSelectedTextOverlay={() => {
                if (selectedTimelineItem?.kind === 'text') {
                  setSelectedTimelineItem(null)
                }
              }}
              onCaptionsChange={setCaptions}
              onHoverPreviewStyle={setHoverPreviewStyle}
              onSaveCustomPreset={handleSaveCustomPreset}
              onDeleteSavedPreset={handleDeleteSavedPreset}
              onOpenFontsTab={() => setLeftTab('text')}
              onFramingChange={setFraming}
              onSilenceChange={handleSilenceChange}
              onExportSettingsChange={setExportSettings}
              onExportMp4={handleExportMp4}
              exportScopeControl={exportScopeControl}
              onExportSrt={() => handleSubtitleExport('srt')}
              onExportVtt={() => handleSubtitleExport('vtt')}
              onExportFcpxml={handleXmlExport}
              onExportTxt={() => {
                if (!activeTranscriptAsset) return
                exportCleanTranscript(activeTranscriptAsset.tokens, baseName)
                showToast('Exported clean transcript .TXT!')
              }}
            />
          </div>
        </div>

        <ResizeHandle
          orientation="horizontal"
          ariaLabel="Resize multi-track timeline height"
          onDrag={handleDragTimelineDivider}
          onReset={() => {
            setLayout((prev) => ({
              ...prev,
              timelineHeight: DEFAULT_LAYOUT.timelineHeight,
            }))
            showToast('Reset timeline height')
          }}
        />

        {/* 04 / Multi-Track Timeline */}
        <div className="shrink-0">
          <MultiTrackTimeline
            videoClips={videoClips}
            audioClips={audioClips}
            textOverlays={textOverlays}
            assetsById={assetsById}
            segments={segments}
            currentEditedTime={currentEditedTime}
            selectedItem={selectedTimelineItem}
            panelHeight={layout.timelineHeight}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            onSeekEdited={(editedTime) =>
              setSeekRequest({ editedTime, nonce: Date.now() })
            }
            onSelectItem={setSelectedTimelineItem}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onDeleteSelected={handleDeleteSelectedClip}
            onMoveVideoClip={handleMoveVideoClip}
            onTrimVideoClip={handleTrimVideoClip}
            onMoveAudioClip={handleMoveAudioClip}
            onTrimAudioClip={handleTrimAudioClip}
            onMoveTextOverlay={handleMoveTextOverlay}
            onTrimTextOverlay={handleTrimTextOverlay}
            onMoveClipKeyframe={handleMoveClipKeyframe}
            onSelectTransitionCut={() =>
              setFocusTabSignal({ tab: 'cuts', nonce: Date.now() })
            }
            onCutHighlightToken={(assetId, tokenId) => {
              updateAssetTokens(assetId, (prev) =>
                prev.map((t) => (t.id === tokenId ? { ...t, deleted: true } : t))
              )
              showToast('Cut highlighted filler/silence')
            }}
            onIgnoreHighlightToken={(assetId, tokenId) => {
              updateAssetTokens(assetId, (prev) =>
                prev.map((t) => (t.id === tokenId ? { ...t, ignored: true } : t))
              )
            }}
            onPreviewHighlightToken={handlePreviewHighlight}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />
        </div>
      </div>

      {/* Media Relink Modal for .scribecut project loading */}
      {pendingProjectLoad && (
        <RelinkMediaModal
          project={pendingProjectLoad.project}
          linkedFilesByManifestId={pendingProjectLoad.linkedFiles}
          onProvideFiles={(files) => {
            setPendingProjectLoad((prev) => {
              if (!prev) return null
              const unmatched = prev.project.mediaManifests.filter(
                (m) => !prev.linkedFiles[m.id]
              )
              const matched = matchFilesToManifests(files, unmatched)
              const nextLinked = { ...prev.linkedFiles }
              matched.forEach((f, id) => {
                nextLinked[id] = f
              })
              return { ...prev, linkedFiles: nextLinked }
            })
          }}
          onConfirmLoad={() =>
            void finalizeLoadedProject(
              pendingProjectLoad.project,
              pendingProjectLoad.linkedFiles
            )
          }
          onCancel={() => setPendingProjectLoad(null)}
        />
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          preferences={preferences}
          autosaveDraftName={autosaveDraft?.name ?? null}
          onChangePreferences={handlePreferencesChange}
          onClearAutosaveDraft={handleClearAutosaveDraft}
          onNotify={showToast}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* High-Contrast Studio Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-[#C6FF34] text-black border-2 border-black font-mono-tech text-xs font-bold uppercase tracking-wide shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  )
}
