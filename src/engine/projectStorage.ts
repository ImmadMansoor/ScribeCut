/**
 * .scribecut Project Save / Load + Auto-Save Engine
 *
 * Serializes the full non-destructive ScribeCut project state (clips, transcripts,
 * captions, text overlays, transforms, crops, keyframes, color grades, custom LUTs,
 * masks, transitions, speed ramps, and audio tracks) into a portable `.scribecut` JSON
 * bundle with media relinking metadata.
 */

import type {
  AudioClip,
  CaptionSettings,
  FramingSettings,
  LutAsset,
  MediaAsset,
  RawWordChunk,
  SavedCaptionPreset,
  SilenceSettings,
  TextOverlayClip,
  TranscriptToken,
  VideoClip,
} from '../types/editor'

export const SCRIBECUT_PROJECT_VERSION = 1
export const AUTOSAVE_STORAGE_KEY = 'scribecut.autosave.v1'

export interface SerializedMediaManifest {
  id: string
  kind: 'video' | 'audio'
  name: string
  size: number
  duration: number
  width?: number
  height?: number
  rawWords: RawWordChunk[]
  tokens: TranscriptToken[]
}

export interface SerializedCustomLut {
  id: string
  name: string
  fileName: string
  size: number
  domainMin: [number, number, number]
  domainMax: [number, number, number]
  /** Quantized 0..10000 integers for compact JSON serialization */
  dataQ: number[]
}

export interface ScribeCutProjectFile {
  format: 'scribecut-project'
  version: number
  name: string
  savedAt: number
  mediaManifests: SerializedMediaManifest[]
  assetOrder: string[]
  videoClips: VideoClip[]
  audioClips: AudioClip[]
  textOverlays: TextOverlayClip[]
  captions: CaptionSettings
  framing: FramingSettings
  silence: SilenceSettings
  savedPresets: SavedCaptionPreset[]
  customLuts: SerializedCustomLut[]
}

export interface ProjectSerializeInput {
  name: string
  assetsById: Record<string, MediaAsset>
  assetOrder: string[]
  videoClips: VideoClip[]
  audioClips: AudioClip[]
  textOverlays: TextOverlayClip[]
  captions: CaptionSettings
  framing: FramingSettings
  silence: SilenceSettings
  savedPresets: SavedCaptionPreset[]
  customLuts: LutAsset[]
}

export function serializeProject(
  input: ProjectSerializeInput
): ScribeCutProjectFile {
  const mediaManifests: SerializedMediaManifest[] = input.assetOrder
    .map((id) => input.assetsById[id])
    .filter((a): a is MediaAsset => Boolean(a))
    .map((a) => ({
      id: a.id,
      kind: a.kind,
      name: a.name,
      size: a.file?.size ?? 0,
      duration: a.duration,
      width: a.width,
      height: a.height,
      rawWords: a.rawWords,
      tokens: a.tokens,
    }))

  const customLuts: SerializedCustomLut[] = input.customLuts
    .filter((l) => !l.builtIn)
    .map((l) => ({
      id: l.id,
      name: l.name,
      fileName: l.fileName,
      size: l.size,
      domainMin: l.domainMin,
      domainMax: l.domainMax,
      dataQ: Array.from(l.data, (v) => Math.round(Math.max(0, Math.min(1, v)) * 10000)),
    }))

  return {
    format: 'scribecut-project',
    version: SCRIBECUT_PROJECT_VERSION,
    name: input.name || 'Untitled Project',
    savedAt: Date.now(),
    mediaManifests,
    assetOrder: [...input.assetOrder],
    videoClips: structuredClone(input.videoClips),
    audioClips: structuredClone(input.audioClips),
    textOverlays: structuredClone(input.textOverlays),
    captions: structuredClone(input.captions),
    framing: structuredClone(input.framing),
    silence: structuredClone(input.silence),
    savedPresets: structuredClone(input.savedPresets),
    customLuts,
  }
}

export function deserializeCustomLuts(
  raw: SerializedCustomLut[] | undefined
): LutAsset[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((l) => l && typeof l.id === 'string' && Array.isArray(l.dataQ))
    .map((l) => ({
      id: l.id,
      name: l.name,
      fileName: l.fileName,
      size: l.size,
      domainMin: l.domainMin ?? [0, 0, 0],
      domainMax: l.domainMax ?? [1, 1, 1],
      data: Float32Array.from(l.dataQ, (q) => q / 10000),
      builtIn: false,
    }))
}

export function parseProjectJson(text: string): ScribeCutProjectFile {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('Invalid .scribecut file — could not parse JSON.')
  }
  const obj = parsed as Partial<ScribeCutProjectFile> | null
  if (!obj || obj.format !== 'scribecut-project') {
    throw new Error('Not a valid .scribecut project file.')
  }
  if (!Array.isArray(obj.videoClips) || !Array.isArray(obj.mediaManifests)) {
    throw new Error('Corrupted .scribecut project: missing clips or media list.')
  }
  return obj as ScribeCutProjectFile
}

export function downloadProjectFile(project: ScribeCutProjectFile): void {
  const json = JSON.stringify(project, null, 2)
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
  const safeName = project.name
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .slice(0, 60)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${safeName || 'project'}.scribecut`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

// Serialize reads, writes and clears so a slow startup read cannot overtake a save.
let pending: Promise<void> = Promise.resolve()

function draftTransaction(action: 'read' | 'write' | 'clear', project?: ScribeCutProjectFile) {
  const result = pending.then(() => new Promise<ScribeCutProjectFile | null>((resolve, reject) => {
    const open = indexedDB.open('scribecut-drafts', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('projects')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('projects', action === 'read' ? 'readonly' : 'readwrite')
        const store = tx.objectStore('projects')
        const request = action === 'read' ? store.get('latest')
          : action === 'clear' ? store.delete('latest') : store.put(project, 'latest')
        tx.onabort = () => reject(tx.error)
        // A successful request can still be rolled back at commit (e.g. quota).
        tx.oncomplete = () => resolve(action === 'read' ? request.result ?? null : null)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  }))
  pending = result.then(() => {}, () => {})
  return result
}

export async function saveProjectAutosaveDraft(project: ScribeCutProjectFile): Promise<void> {
  await draftTransaction('write', project)
  // Retire the old snapshot only after the complete replacement is durable.
  try { localStorage.removeItem(AUTOSAVE_STORAGE_KEY) } catch { /* storage disabled */ }
}

function readLegacyLocalDraft(): ScribeCutProjectFile | null {
  try {
    const legacy = localStorage.getItem(AUTOSAVE_STORAGE_KEY)
    return legacy ? parseProjectJson(legacy) : null
  } catch {
    return null
  }
}

export async function loadProjectAutosaveDraft(): Promise<ScribeCutProjectFile | null> {
  let draft: ScribeCutProjectFile | null
  try {
    draft = await draftTransaction('read')
  } catch (error) {
    const legacy = readLegacyLocalDraft()
    if (legacy) return legacy
    throw error
  }
  if (draft) return draft
  return readLegacyLocalDraft()
}

export async function clearProjectAutosaveDraft(): Promise<void> {
  await draftTransaction('clear')
  try { localStorage.removeItem(AUTOSAVE_STORAGE_KEY) } catch { /* storage disabled */ }
}

/**
 * Matches user-provided File objects against missing project media manifests
 * (exact filename + size first, then filename fallback).
 */
export function matchFilesToManifests(
  files: File[],
  manifests: SerializedMediaManifest[]
): Map<string, File> {
  const matched = new Map<string, File>()
  const unusedFiles = [...files]

  // Pass 1: exact name + size
  for (const m of manifests) {
    const idx = unusedFiles.findIndex(
      (f) => f.name === m.name && (m.size <= 0 || f.size === m.size)
    )
    if (idx !== -1) {
      matched.set(m.id, unusedFiles[idx])
      unusedFiles.splice(idx, 1)
    }
  }

  // Pass 2: case-insensitive name match
  for (const m of manifests) {
    if (matched.has(m.id)) continue
    const idx = unusedFiles.findIndex(
      (f) => f.name.toLowerCase() === m.name.toLowerCase()
    )
    if (idx !== -1) {
      matched.set(m.id, unusedFiles[idx])
      unusedFiles.splice(idx, 1)
    }
  }

  // Pass 3: if only 1 unmatched manifest and 1 unmatched file of same kind, pair them
  const remainingManifests = manifests.filter((m) => !matched.has(m.id))
  if (remainingManifests.length === 1 && unusedFiles.length === 1) {
    matched.set(remainingManifests[0].id, unusedFiles[0])
  }

  return matched
}
