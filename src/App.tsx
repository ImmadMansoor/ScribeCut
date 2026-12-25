import { ArrowLeft, Film, Loader2, Scissors } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LandingDropzone } from './components/LandingDropzone'
import { StyleSidebar } from './components/StyleSidebar'
import { TranscriptEditor } from './components/TranscriptEditor'
import { VideoPreview } from './components/VideoPreview'
import { WaveformTimeline } from './components/WaveformTimeline'
import { analyzeMediaAudio, detectSilences } from './engine/audioAnalyzer'
import {
  exportCleanTranscript,
  exportEditedMp4,
  exportEditedSrt,
  exportFcpxml,
} from './engine/exporters'
import { parseSubtitleFile } from './engine/srtParser'
import {
  buildTranscriptTokens,
  computeEditStats,
  computeKeptSegments,
  type RawWordChunk,
} from './engine/timeline'
import type {
  AudioAnalysis,
  CaptionSettings,
  ExportProgress,
  FramingSettings,
  SilenceSettings,
  TranscriptionProgress,
  TranscriptToken,
  WhisperModelId,
} from './types/editor'

const DEFAULT_CAPTIONS: CaptionSettings = {
  enabled: true,
  preset: 'hormozi',
  fontSize: 100,
  wordsPerLine: 3,
  positionY: 78,
  activeColor: '#C6FF34',
  uppercase: true,
  showEmojis: true,
}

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
}

export default function App() {
  const [file, setFile] = useState<File | null>(null)
  const [videoUrl, setVideoUrl] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<AudioAnalysis | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [loadingDemo, setLoadingDemo] = useState(false)

  const [rawWords, setRawWords] = useState<RawWordChunk[]>([])
  const [tokens, setTokens] = useState<TranscriptToken[]>([])
  const [undoStack, setUndoStack] = useState<TranscriptToken[][]>([])
  const [redoStack, setRedoStack] = useState<TranscriptToken[][]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [captions, setCaptions] = useState<CaptionSettings>(DEFAULT_CAPTIONS)
  const [framing, setFraming] = useState<FramingSettings>(DEFAULT_FRAMING)
  const [silence, setSilence] = useState<SilenceSettings>(DEFAULT_SILENCE)

  const [modelId, setModelId] = useState<WhisperModelId>(
    'onnx-community/whisper-tiny.en_timestamped'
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
  const [toast, setToast] = useState<string | null>(null)

  const [isPlaying, setIsPlaying] = useState(false)
  const [currentSourceTime, setCurrentSourceTime] = useState(0)
  const [seekRequest, setSeekRequest] = useState<{
    sourceTime: number
    nonce: number
  } | null>(null)

  const workerRef = useRef<Worker | null>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev))
    }, 3500)
  }, [])

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl)
      workerRef.current?.terminate()
    }
  }, [videoUrl])

  const commitTokens = useCallback(
    (updater: (prev: TranscriptToken[]) => TranscriptToken[]) => {
      setTokens((prev) => {
        const next = updater(prev)
        setUndoStack((u) => [...u.slice(-29), prev])
        setRedoStack([])
        return next
      })
    },
    []
  )

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u
      const previous = u[u.length - 1]
      setTokens((curr) => {
        setRedoStack((r) => [...r, curr])
        return previous
      })
      return u.slice(0, -1)
    })
  }, [])

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r
      const next = r[r.length - 1]
      setTokens((curr) => {
        setUndoStack((u) => [...u, curr])
        return next
      })
      return r.slice(0, -1)
    })
  }, [])

  const runWhisperTranscription = useCallback(
    (
      pcm16k: Float32Array,
      selectedModel: WhisperModelId,
      currentAnalysis: AudioAnalysis,
      currentSilence: SilenceSettings
    ) => {
      if (!workerRef.current) {
        workerRef.current = new Worker(
          new URL('./workers/whisperWorker.ts', import.meta.url),
          { type: 'module' }
        )
      }
      const worker = workerRef.current

      setTranscription({
        status: 'loading-model',
        percent: 5,
        message: 'Preparing local Whisper engine...',
      })

      worker.onmessage = (event: MessageEvent) => {
        const data = event.data
        if (data.type === 'progress') {
          setTranscription({
            status: data.status,
            percent: data.percent,
            message: data.message,
            device: data.device,
          })
        } else if (data.type === 'complete') {
          const words: RawWordChunk[] = data.words
          setRawWords(words)
          const silences = detectSilences(
            currentAnalysis.rmsDb,
            currentAnalysis.frameDuration,
            currentAnalysis.duration,
            currentSilence
          )
          const merged = buildTranscriptTokens(
            words,
            silences,
            currentAnalysis.duration,
            currentSilence.minSilenceSec
          )
          setTokens(merged)
          setUndoStack([])
          setRedoStack([])
          setTranscription({
            status: 'done',
            percent: 100,
            message: `Transcribed ${words.length} words locally`,
            device: data.device,
          })
          showToast(`Transcribed ${words.length} words offline!`)
        } else if (data.type === 'error') {
          setTranscription({
            status: 'error',
            percent: 0,
            message: data.message || 'Transcription failed',
          })
        }
      }

      worker.postMessage({
        type: 'transcribe',
        audio: pcm16k,
        modelId: selectedModel,
      })
    },
    [showToast]
  )

  const loadMediaFile = useCallback(
    async (selectedFile: File, autoTranscribe = false) => {
      setAnalyzing(true)
      setIsPlaying(false)
      setSelectedId(null)
      setRawWords([])
      setUndoStack([])
      setRedoStack([])
      setTranscription({ status: 'idle', percent: 0, message: '' })

      if (videoUrl) URL.revokeObjectURL(videoUrl)
      const nextUrl = URL.createObjectURL(selectedFile)
      setFile(selectedFile)
      setVideoUrl(nextUrl)

      try {
        const audio = await analyzeMediaAudio(selectedFile)
        setAnalysis(audio)
        const silences = detectSilences(
          audio.rmsDb,
          audio.frameDuration,
          audio.duration,
          silence
        )
        const initialTokens = buildTranscriptTokens(
          [],
          silences,
          audio.duration,
          silence.minSilenceSec
        )
        setTokens(initialTokens)
        setCurrentSourceTime(0)

        if (autoTranscribe) {
          runWhisperTranscription(audio.pcm16k, modelId, audio, silence)
        }
      } catch (err) {
        showToast(
          err instanceof Error
            ? `Audio error: ${err.message}`
            : 'Could not read audio track from file.'
        )
      } finally {
        setAnalyzing(false)
      }
    },
    [videoUrl, silence, modelId, runWhisperTranscription, showToast]
  )

  const handleLoadDemo = useCallback(async () => {
    setLoadingDemo(true)
    try {
      const resp = await fetch('./demo.mp4')
      if (!resp.ok) throw new Error('Sample video not found')
      const blob = await resp.blob()
      const demoFile = new File([blob], 'scribecut-demo.mp4', { type: 'video/mp4' })
      await loadMediaFile(demoFile, true)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load sample video')
    } finally {
      setLoadingDemo(false)
    }
  }, [loadMediaFile, showToast])

  const handleSilenceChange = useCallback(
    (nextSilence: SilenceSettings) => {
      setSilence(nextSilence)
      if (!analysis) return
      const silences = detectSilences(
        analysis.rmsDb,
        analysis.frameDuration,
        analysis.duration,
        nextSilence
      )
      setTokens((prev) => {
        const deletedWordIds = new Set(
          prev.filter((t) => t.kind === 'word' && t.deleted).map((t) => t.id)
        )
        const hadSilencesCut =
          prev.some((t) => t.kind === 'silence') &&
          prev.filter((t) => t.kind === 'silence').every((t) => t.deleted)
        const rebuilt = buildTranscriptTokens(
          rawWords,
          silences,
          analysis.duration,
          nextSilence.minSilenceSec
        )
        return rebuilt.map((t) => ({
          ...t,
          deleted: t.kind === 'silence' ? hadSilencesCut : deletedWordIds.has(t.id),
        }))
      })
    },
    [analysis, rawWords]
  )

  const segments = useMemo(
    () => computeKeptSegments(tokens, analysis?.duration ?? 0),
    [tokens, analysis?.duration]
  )

  const stats = useMemo(
    () => computeEditStats(tokens, segments, analysis?.duration ?? 0),
    [tokens, segments, analysis?.duration]
  )

  const handleToggleDelete = useCallback(
    (id: string) => {
      commitTokens((prev) =>
        prev.map((t) => (t.id === id ? { ...t, deleted: !t.deleted } : t))
      )
    },
    [commitTokens]
  )

  const handleRemoveAllSilences = useCallback(() => {
    const allCut =
      stats.silenceCount > 0 && stats.deletedSilences === stats.silenceCount
    commitTokens((prev) =>
      prev.map((t) => (t.kind === 'silence' ? { ...t, deleted: !allCut } : t))
    )
    showToast(allCut ? 'Restored all silences' : `Cut ${stats.silenceCount} silences!`)
  }, [commitTokens, stats.silenceCount, stats.deletedSilences, showToast])

  const handleRemoveAllFillers = useCallback(() => {
    const allCut =
      stats.fillerCount > 0 && stats.deletedFillers === stats.fillerCount
    commitTokens((prev) =>
      prev.map((t) => (t.isFiller ? { ...t, deleted: !allCut } : t))
    )
    showToast(allCut ? 'Restored filler words' : `Cut ${stats.fillerCount} filler words!`)
  }, [commitTokens, stats.fillerCount, stats.deletedFillers, showToast])

  const handleRestoreAll = useCallback(() => {
    commitTokens((prev) => prev.map((t) => ({ ...t, deleted: false })))
    showToast('All cuts restored')
  }, [commitTokens, showToast])

  const handleImportSrt = useCallback(
    async (srtFile: File) => {
      if (!analysis) return
      const text = await srtFile.text()
      const words = parseSubtitleFile(text)
      if (words.length === 0) {
        showToast('Could not parse any words from that subtitle file.')
        return
      }
      setRawWords(words)
      const silences = detectSilences(
        analysis.rmsDb,
        analysis.frameDuration,
        analysis.duration,
        silence
      )
      setTokens(
        buildTranscriptTokens(words, silences, analysis.duration, silence.minSilenceSec)
      )
      setUndoStack([])
      setRedoStack([])
      showToast(`Imported ${words.length} words from ${srtFile.name}`)
    },
    [analysis, silence, showToast]
  )

  const handleExportMp4 = useCallback(async () => {
    if (!videoUrl || !analysis || !file) return
    setIsPlaying(false)
    try {
      await exportEditedMp4({
        videoUrl,
        audioBuffer: analysis.audioBuffer,
        tokens,
        segments,
        captions,
        framing,
        baseName: file.name.replace(/\.[^.]+$/, ''),
        onProgress: setExportProgress,
      })
      showToast('Exported clean MP4 with zero watermarks!')
    } catch (err) {
      setExportProgress({ active: false, stage: '', percent: 0 })
      showToast(err instanceof Error ? err.message : 'MP4 export failed')
    }
  }, [videoUrl, analysis, file, tokens, segments, captions, framing, showToast])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.code === 'Space') {
        e.preventDefault()
        setIsPlaying((p) => !p)
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) handleRedo()
        else handleUndo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        handleRedo()
      } else if (
        (e.key === 'Backspace' || e.key === 'Delete' || e.key.toLowerCase() === 'x') &&
        selectedId
      ) {
        e.preventDefault()
        handleToggleDelete(selectedId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedId, handleUndo, handleRedo, handleToggleDelete])

  if (!file || !videoUrl) {
    return (
      <LandingDropzone
        onSelectFile={(f) => loadMediaFile(f, true)}
        onLoadDemo={handleLoadDemo}
        loadingDemo={loadingDemo}
      />
    )
  }

  const baseName = file.name.replace(/\.[^.]+$/, '')

  return (
    <div className="h-screen flex flex-col bg-black text-white overflow-hidden">
      {/* Studio Top Bar */}
      <header className="h-14 px-4 border-b border-[#222229] bg-black flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false)
              setFile(null)
              setVideoUrl(null)
              setAnalysis(null)
            }}
            className="p-2 border border-[#222229] hover:border-white text-zinc-400 hover:text-white transition-colors cursor-pointer"
            title="Open another video"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2">
            <div className="w-7 h-7 bg-[#C6FF34] text-black flex items-center justify-center">
              <Scissors className="w-4 h-4 stroke-[2.5]" />
            </div>
            <span className="font-display font-bold text-base uppercase tracking-tight text-white">
              ScribeCut
            </span>
          </div>

          <span className="text-[#2E2E38]">/</span>
          <span className="font-mono-tech text-xs text-zinc-300 truncate max-w-[200px] sm:max-w-xs">
            {file.name}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline-block font-mono-tech text-[10px] uppercase tracking-widest text-zinc-400 border border-[#222229] px-2.5 py-1">
            LOCAL WEBGPU ENGINE
          </span>
          <button
            type="button"
            disabled={exportProgress.active || analyzing}
            onClick={handleExportMp4}
            className="px-4 py-2 bg-[#C6FF34] hover:bg-[#d5ff66] disabled:opacity-50 text-black font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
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

      {/* Architectural Hairline Grid Workspace */}
      {analyzing || !analysis ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-zinc-400 bg-black">
          <Loader2 className="w-8 h-8 text-[#C6FF34] animate-spin" />
          <p className="font-mono-tech text-xs uppercase tracking-widest text-white">
            Analyzing audio waveform &amp; silence regions...
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col bg-[#222229] gap-[1px]">
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-[1px] bg-[#222229]">
            {/* 01 / Transcript */}
            <div className="lg:col-span-5 min-h-0">
              <TranscriptEditor
                tokens={tokens}
                stats={stats}
                currentSourceTime={currentSourceTime}
                selectedId={selectedId}
                transcription={transcription}
                modelId={modelId}
                onModelChange={setModelId}
                onStartTranscribe={() =>
                  runWhisperTranscription(analysis.pcm16k, modelId, analysis, silence)
                }
                onImportSrt={handleImportSrt}
                onSelectToken={(tok) => {
                  setSelectedId(tok.id)
                  setSeekRequest({ sourceTime: tok.start, nonce: Date.now() })
                }}
                onToggleDeleteToken={handleToggleDelete}
                onEditWordText={(id, newText) =>
                  commitTokens((prev) =>
                    prev.map((t) => (t.id === id ? { ...t, text: newText } : t))
                  )
                }
                onRemoveAllSilences={handleRemoveAllSilences}
                onRemoveAllFillers={handleRemoveAllFillers}
                onRestoreAll={handleRestoreAll}
                onUndo={handleUndo}
                onRedo={handleRedo}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
              />
            </div>

            {/* 02 / Monitor */}
            <div className="lg:col-span-4 min-h-0">
              <VideoPreview
                videoUrl={videoUrl}
                tokens={tokens}
                segments={segments}
                captions={captions}
                framing={framing}
                seekRequest={seekRequest}
                isPlaying={isPlaying}
                onPlayingChange={setIsPlaying}
                onTimeUpdate={(src) => setCurrentSourceTime(src)}
                onAspectRatioChange={(aspectRatio) =>
                  setFraming((f) => ({ ...f, aspectRatio }))
                }
              />
            </div>

            {/* 03 / Inspector */}
            <div className="lg:col-span-3 min-h-0">
              <StyleSidebar
                captions={captions}
                framing={framing}
                silence={silence}
                exportProgress={exportProgress}
                onCaptionsChange={setCaptions}
                onFramingChange={setFraming}
                onSilenceChange={handleSilenceChange}
                onExportMp4={handleExportMp4}
                onExportSrt={() => {
                  exportEditedSrt(tokens, segments, captions.wordsPerLine, baseName)
                  showToast('Exported re-timed .SRT subtitles!')
                }}
                onExportFcpxml={() => {
                  exportFcpxml(segments, analysis.duration, file.name)
                  showToast('Exported DaVinci Resolve / Premiere .FCPXML!')
                }}
                onExportTxt={() => {
                  exportCleanTranscript(tokens, baseName)
                  showToast('Exported clean transcript .TXT!')
                }}
              />
            </div>
          </div>

          {/* 04 / WaveSurfer Waveform */}
          <div className="shrink-0">
            <WaveformTimeline
              videoUrl={videoUrl}
              peaks={analysis.peaks}
              duration={analysis.duration}
              tokens={tokens}
              currentSourceTime={currentSourceTime}
              onSeekSource={(sourceTime) =>
                setSeekRequest({ sourceTime, nonce: Date.now() })
              }
            />
          </div>
        </div>
      )}

      {/* High-Contrast Studio Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 bg-[#C6FF34] text-black border-2 border-black font-mono-tech text-xs font-bold uppercase tracking-wide shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  )
}
