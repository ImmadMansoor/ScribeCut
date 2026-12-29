import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.locator('input[accept=".scribecut,.json"]').waitFor({ state: 'attached' })
})

test('large draft survives reload, transaction abort and legacy migration', async ({ page }) => {
  await page.evaluate(async () => {
    const s = await import('/src/engine/projectStorage.ts')
    const draft = { format: 'scribecut-project', videoClips: [], mediaManifests: [], name: 'old' }
    localStorage.setItem(s.AUTOSAVE_STORAGE_KEY, JSON.stringify(draft))
    if ((await s.loadProjectAutosaveDraft()).name !== 'old') throw Error('Legacy read')
    await s.saveProjectAutosaveDraft({
      ...draft, name: 'large', customLuts: [{ id: 'lut', dataQ: Array(107811).fill(5000) }],
      mediaManifests: [{ tokens: [{ text: 'a'.repeat(3500000) }] }],
    })
    if (localStorage.getItem(s.AUTOSAVE_STORAGE_KEY)) throw Error('Legacy cleanup')
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args)
      request.onsuccess = () => this.transaction.abort()
      return request
    }
    const failed = await s.saveProjectAutosaveDraft(draft).then(() => false, () => true)
    IDBObjectStore.prototype.put = put
    if (!failed) throw Error('Aborted write reported success')
  })
  await page.reload()
  await expect(page.getByText(/Resume Draft: large/i)).toBeVisible()
  expect(await page.evaluate(async () => {
    const s = await import('/src/engine/projectStorage.ts')
    const draft = await s.loadProjectAutosaveDraft()
    const lut = s.deserializeCustomLuts(draft.customLuts)[0]
    await s.clearProjectAutosaveDraft()
    return [lut.data.length, lut.data.at(-1), draft.mediaManifests[0].tokens[0].text.length,
      await s.loadProjectAutosaveDraft()]
  })).toEqual([107811, 0.5, 3500000, null])
})

test('reverse, trims, deleted words, ramp and fractional frame cuts', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { computeProjectSegments } = await import('/src/engine/multiTrack.ts')
    const { buildEditedSubtitleCues, buildFcpxml } = await import('/src/engine/exporters.ts')
    const tokens = [
      ['outside', 0, 0.2], ['early', 0.3, 0.6], ['gone', 0.8, 1], ['late', 1.3, 1.8],
    ].map(([text, start, end]) => ({ kind: 'word', text, start, end, deleted: text === 'gone' }))
    const assets = { a: { name: 'portrait.webm', duration: 2, width: 1080, height: 1920, tokens } }
    const clip = { id: 'c', assetId: 'a', sourceStart: 0.4, sourceEnd: 1.6, speed: { reverse: true } }
    const segments = computeProjectSegments([clip], assets)
    const cues = buildEditedSubtitleCues(segments, assets, 4)
    const xml = (segs) => new DOMParser().parseFromString(
      buildFcpxml(segs, assets, 24, 'original', 'source'), 'application/xml')
    const reverse = xml(segments)
    clip.speed = { rampPoints: [{ t: 0, speed: 1 }, { t: 1, speed: 2 }] }
    const ramp = computeProjectSegments([clip], assets)
    const rampDoc = xml(ramp)
    const rampCues = buildEditedSubtitleCues(ramp, assets, 1)
    assets.a.tokens = []
    const cuts = xml(computeProjectSegments([0, 1, 2].map(id => ({
      id, assetId: 'a', sourceStart: 0, sourceEnd: 0.106,
    })), assets))
    return {
      words: cues.map(c => [c.text, Math.round(c.startTime * 1000), Math.round(c.endTime * 1000)]),
      reverse: [...reverse.querySelectorAll('asset-clip:first-child timept')].map(n => n.getAttribute('value')),
      rampPoints: rampDoc.querySelectorAll('timept').length,
      rampEnd: rampCues.at(-1).endTime, duration: ramp.at(-1).editedEnd,
      cuts: [...cuts.querySelectorAll('asset-clip')].map(n => [n.getAttribute('offset'), n.getAttribute('duration')]),
      sequence: cuts.querySelector('sequence').getAttribute('duration'),
    }
  })
  expect(result.words).toEqual([['late', 0, 300], ['early', 800, 1000]])
  expect(result.reverse).toEqual(['1600000/1000000s', '1000000/1000000s'])
  expect(result.rampPoints).toBeGreaterThan(4)
  expect(result.rampEnd).toBeCloseTo(result.duration)
  expect(result.cuts).toEqual([['0/24s','3/24s'], ['3/24s','2/24s'], ['5/24s','3/24s']])
  expect(result.sequence).toBe('8/24s')
})

async function download(page, button) {
  const pending = page.waitForEvent('download')
  await button.click()
  return readFile(await (await pending).path(), 'utf8')
}

test('recover real media, change preview quality and export A/B/A at 1x/2x/1x', async ({ page }, info) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const names = ['A & 1.webm', 'B.webm']
  const files = names.map((name, i) => {
    const path = info.outputPath(name)
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i',
      'color=c=blue:s=' + (i ? '1080x1920' : '1920x1080') + ':r=5:d=2',
      '-c:v', 'libvpx', '-deadline', 'realtime', path])
    return path
  })
  await page.evaluate(async names => {
    const s = await import('/src/engine/projectStorage.ts')
    const mediaManifests = names.map((name, i) => ({
      id: String(i), kind: 'video', name, duration: 2, size: 0,
      tokens: [{ id: 'word', kind: 'word', start: 0.5, end: 0.9, text: i ? 'Bravo' : 'Alpha' }],
    }))
    const videoClips = ['0', '1', '0'].map((assetId, i) => ({
      id: 'c' + i, assetId, name: names[assetId], sourceStart: 0, sourceEnd: 2,
      volume: 1, muted: false, speed: { rate: i === 1 ? 2 : 1 },
    }))
    await s.saveProjectAutosaveDraft({ name: 'Test', format: 'scribecut-project',
      savedAt: Date.now(), mediaManifests, videoClips, assetOrder: ['0', '1'] })
  }, names)
  await page.reload()
  await page.getByText(/Resume Draft: Test/i).click()
  await page.locator('input[accept="video/*,audio/*"]').last().setInputFiles(files)
  await page.getByText('Open Project (2/2)').click()
  await page.getByTitle(/Preview quality:/).click()
  await expect(page.getByText(/Full quality.*1080 × 606/)).toBeVisible()
  await page.getByText(/Low quality.*360 × 202/).click()
  await expect(page.locator('canvas[width="360"][height="202"]').first()).toBeVisible()
  await page.getByRole('button', { name: /^export$/i }).last().click()
  const button = name => page.getByRole('button', { name })
  await expect(button(/Export MP4 \(1080p\)/i)).toBeVisible()
  const srt = await download(page, button(/Re-Timed Subtitles/i))
  expect(srt).toContain('00:00:00,500 --> 00:00:00,900\nAlpha')
  expect(srt).toContain('00:00:02,250 --> 00:00:02,450\nBravo')
  expect(srt).toContain('00:00:03,500 --> 00:00:03,900\nAlpha')
  const vtt = await download(page, button(/WebVTT Subtitles/i))
  expect(vtt).toContain('00:00:02.250 --> 00:00:02.450\nBravo')
  const xml = await download(page, button(/FCPXML/i))
  expect(xml).toContain('width="1920" height="1080"')
  expect(xml).toContain('name="A &amp; 1.webm"')
  expect(xml).toContain('file:///A%20%26%201.webm')
  expect(xml).toContain('offset="0/30s" start="0/30s" duration="60/30s"')
  expect(xml).toContain('time="30/30s" value="2000000/1000000s"')
  expect(xml.match(/ref="r\d"/g)).toEqual(['ref="r2"', 'ref="r3"', 'ref="r2"'])
  await page.getByLabel('Export scope').selectOption('source')
  expect((await download(page, button(/Re-Timed Subtitles/i))).match(/Alpha/g)).toHaveLength(1)
  // Wait for a periodic save from the editor, distinct from the seeded draft.
  await expect.poll(() => page.evaluate(async () => {
    const s = await import('/src/engine/projectStorage.ts')
    return (await s.loadProjectAutosaveDraft())?.name
  }), { timeout: 10000 }).toBe('A & 1')
  await expect(page.getByText(/Last draft/i)).toBeVisible()
  await page.getByTitle('Canvas aspect ratio').click()
  await button(/^9:16$/).click()
  await page.getByTitle(/Preview quality:/).click()
  await expect(page.getByText(/Full quality.*606 × 1080/)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByLabel('Open Studio Settings').click()
  await button(/Storage & Privacy/i).click()
  await page.evaluate(() => {
    const remove = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function () {
      IDBObjectStore.prototype.delete = remove
      throw new DOMException('Blocked', 'InvalidStateError')
    }
  })
  await button(/Clear Draft/i).click()
  await expect(page.getByRole('alert')).toContainText('Cannot clear local draft')
  await expect(button(/Clear Draft/i)).toBeEnabled()
  await button(/Clear Draft/i).click()
  await expect(button(/Clear Draft/i)).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  expect(await page.evaluate(async () =>
    (await import('/src/engine/projectStorage.ts')).loadProjectAutosaveDraft())).toBeNull()
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('Quota', 'QuotaExceededError') }
  })
  const backup = await download(page, page.getByTitle(/Save .scribecut project/))
  expect(JSON.parse(backup).videoClips).toHaveLength(3)
  await expect(page.getByRole('alert')).toContainText('Autosave failed')
  expect(errors).toEqual([])
})

test('legacy CPU profile switches to Auto, reuses warm worker, recovers from session failure, and preserves selector', async ({ page }, info) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))

  const mediaPath = info.outputPath('speech-sample.webm')
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=5:d=3',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000:duration=3',
    '-c:v', 'libvpx', '-deadline', 'realtime', '-c:a', 'libopus', mediaPath,
  ])

  await page.addInitScript(() => {
    // Seed an existing legacy CPU profile before the app boots
    localStorage.setItem('scribecut.preferences.v1', JSON.stringify({
      defaultComputeDevice: 'wasm',
    }))
    window.__probes = 0
    // Expose a non-fallback browser WebGPU adapter so Auto selects WebGPU
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: {
        requestAdapter: async () => (++window.__probes, {
          isFallbackAdapter: false,
          info: { vendor: 'intel', architecture: 'gen-9', device: '', description: '' },
        }),
      },
    })

    // Deterministic Worker double exercising App.tsx's reuse, fallback, and error rules
    window.__workerLog = { created: 0, jobs: [], forceNextGpuSessionFail: false, forceNextDownloadFail: false }
    window.Worker = class MockWhisperWorker {
      constructor() {
        this.id = ++window.__workerLog.created
        this.completedJobs = 0
        this.onmessage = null
        this.onerror = null
        setTimeout(() => this.onmessage?.({ data: { type: 'ready' } }), 10)
      }
      postMessage(msg) {
        if (msg.type !== 'transcribe') return
        const reused = this.completedJobs > 0
        window.__workerLog.jobs.push({ workerId: this.id, device: msg.device, reused, startSliceIndex: msg.startSliceIndex ?? 0 })
        if (window.__workerLog.interrupt && msg.device === 'webgpu') {
          const lost = window.__workerLog.interrupt === 'loss'
          window.__workerLog.interrupt = null
          this.onmessage({ data: {
            type: 'error', jobId: msg.jobId, device: 'webgpu', stage: 'inference',
            deviceLostReason: lost ? 'unknown' : undefined, chainPoisoned: true,
            completedSlices: 1, partialWords: [{ text: 'Hello', start: 0.2, end: 0.7 }],
            usedApproximateTimestamps: true, message: 'Simulated interruption',
          } })
          return
        }
        if (window.__workerLog.forceNextDownloadFail) {
          window.__workerLog.forceNextDownloadFail = false
          setTimeout(() => {
            this.onmessage?.({
              data: {
                type: 'error',
                jobId: msg.jobId,
                device: msg.device,
                stage: 'model-download',
                isNetworkError: true,
                isGpuError: false,
                chainPoisoned: true,
                message: 'Failed to fetch model weights',
              },
            })
          }, 15)
          return
        }
        if (msg.device === 'webgpu' && window.__workerLog.forceNextGpuSessionFail) {
          window.__workerLog.forceNextGpuSessionFail = false
          setTimeout(() => {
            this.onmessage?.({
              data: {
                type: 'error',
                jobId: msg.jobId,
                device: 'webgpu',
                stage: 'first-inference',
                isNetworkError: false,
                isGpuError: true,
                chainPoisoned: true,
                completedSlices: 0,
                partialWords: [],
                message: 'Simulated WebGPU session rejection',
              },
            })
          }, 15)
          return
        }
        this.completedJobs++
        const words = [
          { text: 'Hello', start: 0.2, end: 0.7 },
          { text: 'world', start: 0.8, end: 1.4 },
        ]
        setTimeout(() => {
          this.onmessage?.({
            data: {
              type: 'complete',
              jobId: msg.jobId,
              device: msg.device,
              adapterLabel: msg.device === 'webgpu' ? 'intel · gen-9' : null,
              workerReused: reused,
              usedApproximateTimestamps: Boolean(msg.priorApproximate),
              words: msg.startSliceIndex ? [...msg.priorWords, words[1]] : words,
            },
          })
        }, 20)
      }
      terminate() {}
    }
  })

  await page.goto('/')
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(mediaPath)
  await page.getByRole('button', { name: /script/i }).click()

  // Existing CPU preference is preserved, with a one-click Switch to Auto button
  const engineSelect = page.getByLabel('Compute Engine')
  await expect(engineSelect).toHaveValue('wasm')
  await expect(page.getByRole('button', { name: /Switch to Auto/i })).toBeVisible()
  // No Windows .bat registry helper button exists anymore
  await expect(page.getByRole('button', { name: /Windows GPU Helper/i })).toHaveCount(0)

  // Switch to Auto -> persisted and selects WebGPU
  await page.getByRole('button', { name: /Switch to Auto/i }).click()
  await expect(engineSelect).toHaveValue('auto')

  // Job 1: fresh WebGPU worker
  await page.getByRole('button', { name: /Transcribe AI/i }).click()
  await expect(page.getByTestId('transcription-backend-status')).toContainText('WebGPU session succeeded (intel · gen-9)')
  await expect(page.getByTestId('transcription-backend-status')).not.toContainText('Warm session')

  // A loaded model remains usable offline without re-probing or reading the disk cache.
  const probes = await page.evaluate(() => window.__probes)
  await page.context().setOffline(true)
  // Job 2: reuses the exact same healthy worker
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect(page.getByTestId('transcription-backend-status')).toContainText('Warm session')
  await page.context().setOffline(false)
  expect(await page.evaluate(() => window.__probes)).toBe(probes)
  const afterJob2 = await page.evaluate(() => window.__workerLog)
  expect(afterJob2.created).toBe(1)
  expect(afterJob2.jobs.map(j => [j.workerId, j.device, j.reused])).toEqual([
    [1, 'webgpu', false],
    [1, 'webgpu', true],
  ])

  // A model change on the same backend must start a new session.
  await page.locator('#sc-transcriber-select').selectOption({ index: 1 })
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect.poll(() => page.evaluate(() => window.__workerLog.jobs.length)).toBe(3)
  await expect(page.getByTestId('transcription-backend-status')).toContainText('WebGPU session succeeded')
  await expect(page.getByTestId('transcription-backend-status')).not.toContainText('Warm session')
  expect(await page.evaluate(() => window.__workerLog.created)).toBe(2)

  // Only a real mid-run device loss earns a second GPU attempt.
  await page.evaluate(() => { window.__workerLog.interrupt = 'loss' })
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect(page.getByTestId('gpu-recovery-banner')).toContainText('WebGPU restarted mid-run')
  await expect(page.getByText(/Some word timings were estimated/)).toBeVisible()
  expect(await page.evaluate(() => window.__workerLog.jobs.at(-1))).toMatchObject({
    workerId: 3, device: 'webgpu', startSliceIndex: 1,
  })
  await expect(page.getByText('Hello')).toHaveCount(1)

  // A non-device rejection after partial progress goes directly to CPU.
  await page.evaluate(() => { window.__workerLog.interrupt = 'session' })
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect(page.getByTestId('gpu-fallback-banner')).toContainText('Completed on CPU')
  await expect(page.getByText(/Some word timings were estimated/)).toBeVisible()
  expect(await page.evaluate(() => window.__workerLog.jobs.at(-1))).toMatchObject({
    workerId: 4, device: 'wasm', startSliceIndex: 1,
  })
  await expect(page.getByText('Hello')).toHaveCount(1)
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect(page.getByTestId('transcription-backend-status')).toContainText('Warm session')
  await expect(page.getByTestId('transcription-backend-status')).toContainText('CPU')
  await page.getByRole('button', { name: /Use GPU now/i }).click()
  await expect(page.getByTestId('transcription-backend-status')).toContainText('WebGPU session succeeded')

  // A forced WebGPU session failure recovers on a fresh CPU worker without changing selector or duplicating words
  await page.evaluate(() => { window.__workerLog.forceNextGpuSessionFail = true })
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect(page.getByTestId('gpu-fallback-banner')).toContainText('[first-inference]')
  await expect(page.getByTestId('gpu-fallback-banner')).toContainText('Simulated WebGPU session rejection')
  await expect(engineSelect).toHaveValue('auto')
  await expect(page.getByText('Hello')).toHaveCount(1)
  await expect(page.getByText('world')).toHaveCount(1)
  const afterJob3 = await page.evaluate(() => window.__workerLog)
  expect(afterJob3.created).toBe(6)
  expect(afterJob3.jobs.at(-1)).toMatchObject({ workerId: 6, device: 'wasm', reused: false })

  // A model download error is NOT mislabeled as a GPU fallback and keeps selector unchanged
  await page.evaluate(() => { window.__workerLog.forceNextDownloadFail = true })
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect(page.getByText(/Model download failed: Failed to fetch model weights/i)).toBeVisible()
  await expect(engineSelect).toHaveValue('auto')
  expect(errors).toEqual([])
})

test('corrupted legacy localStorage does not block IndexedDB draft and new timeline hides stale draft time', async ({ page }) => {
  await page.evaluate(async () => {
    const s = await import('/src/engine/projectStorage.ts')
    await s.saveProjectAutosaveDraft({
      format: 'scribecut-project',
      version: 1,
      name: 'OlderSession',
      savedAt: Date.now() - 86_400_000,
      mediaManifests: [],
      videoClips: [],
      audioClips: [],
      textOverlays: [],
      assetOrder: [],
      captions: {},
      framing: {},
      silence: {},
      savedPresets: [],
      customLuts: [],
    })
    localStorage.setItem(s.AUTOSAVE_STORAGE_KEY, '{corrupt-json')
    const loaded = await s.loadProjectAutosaveDraft()
    if (loaded?.name !== 'OlderSession') throw Error('IndexedDB draft blocked by corrupt legacy key')
  })
  await page.reload()
  await expect(page.getByText(/Resume Draft: OlderSession/i)).toBeVisible()
  await page.getByRole('button', { name: /New Timeline/i }).click()
  // Brand-new timeline must not show yesterday's draft timestamp
  await expect(page.getByText(/Last draft/i)).toHaveCount(0)
  await page.evaluate(async () => {
    const s = await import('/src/engine/projectStorage.ts')
    await s.clearProjectAutosaveDraft()
  })
})


test('timestamp estimates, software adapters, partial caches and exact runtime URLs are distinguished', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { extractTimedWordsFromChunks } = await import('/src/engine/transcriptPostProcess.ts')
    const {
      getExpectedOrtRuntimeUrls,
      inspectModelBackendCache,
      resolveBackendChoice,
    } = await import('/src/engine/appPreferences.ts')
    const { probeWebGpuAdapter } = await import('/src/engine/gpuDiagnostics.ts')
    const estimate = chunks => {
      let flagged = false
      const words = extractTimedWordsFromChunks(chunks, 'I agree', { start: 0, end: 3 }, 3, true,
        () => { flagged = true })
      return [words.length, flagged]
    }
    Object.defineProperty(navigator, 'gpu', { value: {
      requestAdapter: async () => ({ info: { isFallbackAdapter: true } }),
    } })
    const id = 'onnx-community/whisper-base.en_timestamped'
    const cache = await caches.open('transformers-cache')
    const put = (model, file) => cache.put('/' + model + '/resolve/main/' + file, new Response('test'))
    for (const meta of ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json']) {
      await put(id, meta)
    }
    await put(id, 'onnx/encoder_model.onnx')
    await put(id + '-other', 'onnx/decoder_model_merged_q4.onnx')
    const partial = await inspectModelBackendCache(id)
    await put(id, 'onnx/decoder_model_merged_q4.onnx')
    const weightsPlusMeta = await inspectModelBackendCache(id)
    await cache.delete('/' + id + '/resolve/main/config.json')
    const missingConfig = await inspectModelBackendCache(id)
    await put(id, 'config.json')

    const rt = getExpectedOrtRuntimeUrls()
    const checkOffline = async (mjsUrl, wasmUrl) => {
      for (const req of await cache.keys()) {
        if (req.url.includes('onnxruntime-web')) await cache.delete(req)
      }
      if (mjsUrl) await cache.put(mjsUrl, new Response(''))
      if (wasmUrl) await cache.put(wasmUrl, new Response(''))
      const status = await inspectModelBackendCache(id)
      const choice = resolveBackendChoice({ requested: 'auto', cache: status, gpuAvailable: true, isOnline: false })
      return [status.offlineReadyWebgpu, Boolean(choice.offlineError), Boolean(choice.offlineError?.includes('ONNX Runtime'))]
    }
    const rtNone = await checkOffline(null, null)
    const rtOnlyMjs = await checkOffline(rt.mjs, null)
    const rtOnlyWasm = await checkOffline(null, rt.wasm)
    const rtMismatch = await checkOffline(
      'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.0/dist/ort-wasm-simd-threaded.asyncify.mjs',
      'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.0/dist/ort-wasm-simd-threaded.asyncify.wasm'
    )
    const rtObsolete = await checkOffline(
      'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.0/dist/ort-wasm-simd-threaded.asyncify.mjs',
      'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.23.0/dist/ort-wasm-simd-threaded.asyncify.wasm'
    )
    const rtCurrent = await checkOffline(rt.mjs, rt.wasm)

    return [
      estimate([]), estimate([{ text: 'yes', timestamp: [0, null] }]),
      estimate([{ text: 'yes', timestamp: [0, 1] }]),
      (await probeWebGpuAdapter()).available,
      partial.webgpuCached,
      weightsPlusMeta.webgpuCached,
      weightsPlusMeta.offlineReadyWebgpu,
      missingConfig.webgpuCached,
      missingConfig.webgpuWeightsCached,
      rtNone, rtOnlyMjs, rtOnlyWasm, rtMismatch, rtObsolete, rtCurrent,
    ]
  })
  expect(result).toEqual([
    [2, true], [1, true], [1, false], false, false, true, false, false, true,
    [false, true, true],
    [false, true, true],
    [false, true, true],
    [false, true, true],
    [false, true, true],
    [true, false, false],
  ])
})

test('Script prepares cached weights without audio and a click joins the pending worker', async ({ page }, info) => {
  const file = info.outputPath('prepare.webm')
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=5:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000:duration=2',
    '-c:v', 'libvpx', '-deadline', 'realtime', '-c:a', 'libopus', file,
  ])
  await page.evaluate(async () => {
    const { getExpectedOrtRuntimeUrls } = await import('/src/engine/appPreferences.ts')
    const rt = getExpectedOrtRuntimeUrls()
    const cache = await caches.open('transformers-cache')
    for (const meta of ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json']) {
      await cache.put('/onnx-community/whisper-base.en_timestamped/resolve/main/' + meta, new Response('cached'))
    }
    for (const f of ['encoder_model_quantized.onnx', 'decoder_model_merged_quantized.onnx']) {
      await cache.put('/onnx-community/whisper-base.en_timestamped/resolve/main/onnx/' + f, new Response('cached'))
    }
    await cache.put(rt.mjs, new Response(''))
    await cache.put(rt.wasm, new Response(''))
    window.jobs = []
    window.Worker = class {
      constructor() {
        window.jobs.push('created')
        setTimeout(() => this.onmessage({ data: { type: 'ready' } }), 0)
      }
      postMessage(msg) {
        window.jobs.push([msg.type, msg.device, Boolean(msg.audio)])
        if (msg.type === 'prepare') {
          window.finishPreparation = () => this.onmessage({ data: { type: 'prepared', device: msg.device } })
        } else {
          this.onmessage({ data: { type: 'complete', jobId: msg.jobId,
            words: [], device: msg.device, workerReused: true } })
        }
      }
      terminate() { window.jobs.push('terminated') }
    }
  })
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /script/i }).click()
  await page.waitForFunction(() => Boolean(window.finishPreparation))
  await page.getByRole('button', { name: /Transcribe AI/i }).click()
  await expect(page.getByRole('button', { name: /^stop$/i })).toBeVisible()
  await page.evaluate(() => window.finishPreparation())
  await expect(page.getByTestId('transcription-backend-status')).toContainText('Warm session')
  expect(await page.evaluate(() => window.jobs)).toEqual([
    'created', ['prepare', 'wasm', false], ['transcribe', 'wasm', true],
  ])
})

test('prepare uses shared GPU probe, skips when runtime missing, falls back to CPU on reject, and Stop cancels safely', async ({ page }, info) => {
  const file = info.outputPath('prep-fallback.webm')
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=5:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000:duration=2',
    '-c:v', 'libvpx', '-deadline', 'realtime', '-c:a', 'libopus', file,
  ])

  const seedAll = async (withRuntime) => {
    await page.evaluate(async (withRt) => {
      const { getExpectedOrtRuntimeUrls } = await import('/src/engine/appPreferences.ts')
      const rt = getExpectedOrtRuntimeUrls()
      const cache = await caches.open('transformers-cache')
      for (const req of await cache.keys()) await cache.delete(req)
      const base = '/onnx-community/whisper-base.en_timestamped/resolve/main/'
      for (const f of ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json',
        'onnx/encoder_model.onnx', 'onnx/decoder_model_merged_q4.onnx',
        'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']) {
        await cache.put(base + f, new Response('cached'))
      }
      if (withRt) {
        await cache.put(rt.mjs, new Response(''))
        await cache.put(rt.wasm, new Response(''))
      }
    }, withRuntime)
  }

  // Case 0: runtime missing -> speculative prepare must NOT spawn a worker
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: async () => ({ isFallbackAdapter: false, info: { vendor: 'intel', architecture: 'gen-9' } }) },
    })
    window.__prepEvents = []
    window.Worker = class { postMessage(msg) { window.__prepEvents.push([msg.type, msg.device]) } terminate() {} }
  })
  await seedAll(false)
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /script/i }).click()
  await page.waitForTimeout(450)
  expect(await page.evaluate(() => window.__prepEvents)).toEqual([])

  // Case A: probe fails while both backends + runtime are cached -> Auto prepares CPU directly
  await page.goto('/')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: async () => null },
    })
    window.__prepEvents = []
    window.Worker = class {
      postMessage(msg) {
        window.__prepEvents.push([msg.type, msg.device])
        if (msg.type === 'prepare') setTimeout(() => this.onmessage?.({ data: { type: 'prepared', device: msg.device } }), 0)
      }
      terminate() {}
    }
  })
  await seedAll(true)
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /script/i }).click()
  await expect.poll(() => page.evaluate(() => window.__prepEvents)).toEqual([['prepare', 'wasm']])

  // Case B: probe succeeds, worker rejects WebGPU prepare -> Auto retries cached CPU once
  await page.goto('/')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: async () => ({ isFallbackAdapter: false, info: { vendor: 'intel', architecture: 'gen-9' } }) },
    })
    window.__prepEvents = []
    window.Worker = class {
      postMessage(msg) {
        window.__prepEvents.push([msg.type, msg.device])
        if (msg.type === 'prepare' && msg.device === 'webgpu') {
          setTimeout(() => this.onmessage?.({ data: { type: 'prepare-failed', device: 'webgpu', reason: 'device-error' } }), 0)
        } else if (msg.type === 'prepare' && msg.device === 'wasm') {
          setTimeout(() => this.onmessage?.({ data: { type: 'prepared', device: 'wasm' } }), 0)
        }
      }
      terminate() {}
    }
  })
  await seedAll(true)
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /script/i }).click()
  await expect.poll(() => page.evaluate(() => window.__prepEvents)).toEqual([
    ['prepare', 'webgpu'],
    ['prepare', 'wasm'],
  ])

  // Case C: Stop pressed while failed GPU prepare tries to switch to cached CPU -> no late restart
  await page.goto('/')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: async () => ({ isFallbackAdapter: false, info: { vendor: 'intel', architecture: 'gen-9' } }) },
    })
    window.__stopEvents = []
    window.Worker = class {
      postMessage(msg) {
        window.__stopEvents.push([msg.type, msg.device])
        if (msg.type === 'prepare' && msg.device === 'webgpu') {
          window.__failGpuPrepare = () => this.onmessage?.({ data: { type: 'prepare-failed', device: 'webgpu', reason: 'device-error' } })
        }
      }
      terminate() { window.__stopEvents.push(['terminated']) }
    }
  })
  await seedAll(true)
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /script/i }).click()
  await page.waitForFunction(() => Boolean(window.__failGpuPrepare))
  await page.getByRole('button', { name: /Transcribe AI/i }).click()
  await page.getByRole('button', { name: /^stop$/i }).click()
  await page.evaluate(() => window.__failGpuPrepare())
  await page.waitForTimeout(100)
  expect(await page.evaluate(() => window.__stopEvents)).toEqual([
    ['prepare', 'webgpu'],
    ['terminated'],
  ])

  // Case D: Click during pending GPU prepare, then device-error fires -> foreground switches directly to CPU
  await page.goto('/')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: async () => ({ isFallbackAdapter: false, info: { vendor: 'intel', architecture: 'gen-9' } }) },
    })
    window.__clickEvents = []
    window.Worker = class {
      constructor() { setTimeout(() => this.onmessage?.({ data: { type: 'ready' } }), 0) }
      postMessage(msg) {
        window.__clickEvents.push([msg.type, msg.device])
        if (msg.type === 'prepare') {
          window.__failClickPrep = () => this.onmessage?.({
            data: { type: 'prepare-failed', device: 'webgpu', reason: 'device-error', stage: 'adapter-probe', message: 'Adapter rejected' },
          })
        } else if (msg.type === 'transcribe') {
          setTimeout(() => this.onmessage?.({ data: { type: 'complete', jobId: msg.jobId, words: [], device: msg.device } }), 0)
        }
      }
      terminate() { window.__clickEvents.push(['terminated']) }
    }
  })
  await seedAll(true)
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /script/i }).click()
  await page.waitForFunction(() => Boolean(window.__failClickPrep))
  await page.getByRole('button', { name: /Transcribe AI/i }).click()
  await expect(page.getByRole('button', { name: /^stop$/i })).toBeVisible()
  await page.evaluate(() => window.__failClickPrep())
  await expect(page.getByTestId('gpu-fallback-banner')).toContainText('Adapter rejected')
  await expect(page.getByLabel('Compute Engine')).toHaveValue('auto')
  expect(await page.evaluate(() => window.__clickEvents)).toEqual([
    ['prepare', 'webgpu'],
    ['terminated'],
    ['transcribe', 'wasm'],
  ])

  // Case E: Click during pending GPU prepare, then cache-miss fires while online -> normal WebGPU load proceeds
  await page.goto('/')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: async () => ({ isFallbackAdapter: false, info: { vendor: 'intel', architecture: 'gen-9' } }) },
    })
    window.__missEvents = []
    window.Worker = class {
      constructor() { setTimeout(() => this.onmessage?.({ data: { type: 'ready' } }), 0) }
      postMessage(msg) {
        window.__missEvents.push([msg.type, msg.device])
        if (msg.type === 'prepare') {
          window.__failMissPrep = () => this.onmessage?.({
            data: { type: 'prepare-failed', device: 'webgpu', reason: 'cache-miss', stage: 'session-create' },
          })
        } else if (msg.type === 'transcribe') {
          setTimeout(() => this.onmessage?.({
            data: { type: 'complete', jobId: msg.jobId, words: [], device: msg.device, adapterLabel: 'intel · gen-9' },
          }), 0)
        }
      }
      terminate() { window.__missEvents.push(['terminated']) }
    }
  })
  await seedAll(true)
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /script/i }).click()
  await page.waitForFunction(() => Boolean(window.__failMissPrep))
  await page.getByRole('button', { name: /Transcribe AI/i }).click()
  await expect(page.getByRole('button', { name: /^stop$/i })).toBeVisible()
  await page.evaluate(() => window.__failMissPrep())
  await expect(page.getByTestId('transcription-backend-status')).toContainText('WebGPU session succeeded')
  expect(await page.evaluate(() => window.__missEvents)).toEqual([
    ['prepare', 'webgpu'],
    ['terminated'],
    ['transcribe', 'webgpu'],
  ])
})

test('foreground click disarms 12s speculative prepare timer and completes on single worker', async ({ page }, info) => {
  const file = info.outputPath('clock-prep.webm')
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=5:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000:duration=2',
    '-c:v', 'libvpx', '-deadline', 'realtime', '-c:a', 'libopus', file,
  ])
  await page.clock.install()
  await page.goto('/')
  await page.evaluate(async () => {
    const { getExpectedOrtRuntimeUrls } = await import('/src/engine/appPreferences.ts')
    const rt = getExpectedOrtRuntimeUrls()
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: async () => ({ isFallbackAdapter: false, info: { vendor: 'intel', architecture: 'gen-9' } }) },
    })
    const cache = await caches.open('transformers-cache')
    const base = '/onnx-community/whisper-base.en_timestamped/resolve/main/'
    for (const f of ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'preprocessor_config.json',
      'onnx/encoder_model.onnx', 'onnx/decoder_model_merged_q4.onnx']) {
      await cache.put(base + f, new Response('cached'))
    }
    await cache.put(rt.mjs, new Response(''))
    await cache.put(rt.wasm, new Response(''))
    window.__clockLog = { created: 0, msgs: [], terminated: 0 }
    window.Worker = class {
      constructor() { window.__clockLog.created++ }
      postMessage(msg) {
        window.__clockLog.msgs.push([msg.type, msg.device])
        if (msg.type === 'prepare') {
          window.__finishClockPrep = () => this.onmessage?.({
            data: { type: 'prepared', device: 'webgpu', adapterLabel: 'intel · gen-9' },
          })
        } else if (msg.type === 'transcribe') {
          this.onmessage?.({
            data: { type: 'complete', jobId: msg.jobId, words: [], device: msg.device,
              adapterLabel: 'intel · gen-9', workerReused: true },
          })
        }
      }
      terminate() { window.__clockLog.terminated++ }
    }
  })
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /script/i }).click()
  await page.clock.runFor(400)
  await page.waitForFunction(() => Boolean(window.__finishClockPrep))

  // Click at 11s, then advance past 12s speculative timeout to 13s before prepare finishes
  await page.clock.runFor(10600)
  await page.getByRole('button', { name: /Transcribe AI/i }).click()
  await expect(page.getByTestId('transcription-backend-status')).toContainText('Preparing WebGPU')
  await page.clock.runFor(2000)
  expect(await page.evaluate(() => window.__clockLog.terminated)).toBe(0)

  // Prepare finishes at 13s -> same single worker completes the transcription
  await page.evaluate(() => window.__finishClockPrep())
  await expect(page.getByTestId('transcription-backend-status')).toContainText('WebGPU session succeeded (intel · gen-9) · Warm session')
  expect(await page.evaluate(() => window.__clockLog)).toEqual({
    created: 1,
    msgs: [['prepare', 'webgpu'], ['transcribe', 'webgpu']],
    terminated: 0,
  })
})

test('resolveBackendChoice handles missing metadata offline without downloading other backend', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { resolveBackendChoice } = await import('/src/engine/appPreferences.ts')
    const base = {
      supported: true,
      metadataCached: false,
      wasmWeightsCached: false,
      webgpuWeightsCached: true,
      wasmCached: false,
      webgpuCached: false,
      runtimeCached: true,
      offlineReadyWasm: false,
      offlineReadyWebgpu: false,
    }
    const r = resolveBackendChoice({ requested: 'auto', cache: base, gpuAvailable: true, isOnline: false })
    return [r.device, Boolean(r.offlineError), r.offlineError?.includes('metadata')]
  })
  expect(result).toEqual(['webgpu', true, true])
})

test('production prepare classifier distinguishes invalid config, cache miss, and GPU error', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { classifyPrepareFailure } = await import('/src/engine/gpuDiagnostics.ts')
    const invalidCfg = new Error('Invalid configuration detected: local models are disabled (`env.allowLocalModels=false`) but you have requested to only use local models (`local_files_only=true`).')
    const missingCfg = new Error('`local_files_only=true` or `env.allowRemoteModels=false` and file was not found locally at "/onnx-community/whisper-base.en_timestamped/config.json".')
    missingCfg.name = 'ModelFileNotFoundError'
    const remoteBlocked = new Error('`local_files_only=true`, but attempted to load a remote file from: https://huggingface.co/test/config.json.')
    const gpuLocal = new Error('WebGPU local buffer allocation failed')
    const devLost = new Error('File was not found locally at "x"')
    const timedOut = new Error('Model load (webgpu) timed out after 240000ms')
    return [
      classifyPrepareFailure(invalidCfg, { targetDevice: 'webgpu' }),
      classifyPrepareFailure(missingCfg, { targetDevice: 'webgpu' }),
      classifyPrepareFailure(remoteBlocked, { targetDevice: 'webgpu' }),
      classifyPrepareFailure(gpuLocal, { targetDevice: 'webgpu' }),
      classifyPrepareFailure(devLost, { targetDevice: 'webgpu', deviceLostMessage: 'Device lost' }),
      classifyPrepareFailure(timedOut, { targetDevice: 'webgpu', stageHint: 'timeout' }),
    ].map(r => [r.reason, r.stage, r.isCacheMiss, r.isGpuError])
  })
  expect(result).toEqual([
    ['other', 'session-create', false, false],
    ['cache-miss', 'model-download', true, false],
    ['cache-miss', 'model-download', true, false],
    ['device-error', 'session-create', false, true],
    ['device-error', 'session-create', false, true],
    ['timeout', 'timeout', false, true],
  ])
})

test('real whisperWorker classifies missing config.json during prepare as cache-miss without network fetches', async ({ page }) => {
  const remoteRequests = []
  await page.route('https://huggingface.co/**', route => {
    remoteRequests.push(route.request().url())
    return route.abort()
  })
  const msg = await page.evaluate(async () => {
    const cache = await caches.open('transformers-cache')
    for (const req of await cache.keys()) await cache.delete(req)
    return await new Promise((resolve, reject) => {
      const worker = new Worker('/src/workers/whisperWorker.ts', { type: 'module' })
      const timer = setTimeout(() => { worker.terminate(); reject(new Error('Real worker timed out')) }, 15000)
      worker.onmessage = (ev) => {
        if (ev.data.type === 'ready') {
          worker.postMessage({
            type: 'prepare',
            modelId: 'onnx-community/whisper-base.en_timestamped',
            device: 'wasm',
          })
          return
        }
        if (ev.data.type === 'progress') return
        clearTimeout(timer)
        worker.terminate()
        resolve(ev.data)
      }
      worker.onerror = (ev) => {
        clearTimeout(timer)
        worker.terminate()
        reject(new Error(ev.message || 'Worker error'))
      }
    })
  })
  expect(remoteRequests).toEqual([])
  expect(msg).toMatchObject({
    type: 'prepare-failed',
    device: 'wasm',
    reason: 'cache-miss',
    stage: 'model-download',
  })
  expect(msg.message).toContain('config.json')
})

test('opt-in silence-edge cut refinement covers all four modes, preserves raw times, and unifies exports', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { resolveDeletionRanges, computeKeptSegments } = await import('/src/engine/timeline.ts')
    const { computeProjectSegments } = await import('/src/engine/multiTrack.ts')
    const { buildEditedSubtitleCues, buildFcpxml } = await import('/src/engine/exporters.ts')

    const makeTokens = (delPause, delWord) => ([
      { id: 'w0', kind: 'word', text: 'world.', start: 1.08, end: 1.42, deleted: false },
      { id: 's1', kind: 'silence', text: '1.3s', start: 1.42, end: 2.72, deleted: delPause },
      { id: 'w1', kind: 'word', text: 'Testing', start: 3.12, end: 3.34, deleted: delWord },
      { id: 'w2', kind: 'word', text: 'local', start: 3.34, end: 3.76, deleted: false },
    ])
    const silences = [{ start: 1.30, end: 2.72 }]
    const roundRanges = (rs) => rs.map(r => [Number(r.start.toFixed(2)), Number(r.end.toFixed(2))])

    const combos = [
      ['neither', false, false],
      ['pause', true, false],
      ['word', false, true],
      ['both', true, true],
    ]
    const matrix = {}
    for (const [name, p, w] of combos) {
      const toks = makeTokens(p, w)
      const before = toks.map(t => [t.start, t.end])
      const offCuts = resolveDeletionRanges(toks, 8.169, { enabled: false, silences })
      const onCuts = resolveDeletionRanges(toks, 8.169, { enabled: true, silences })
      const onKept = computeKeptSegments(toks, 8.169, { enabled: true, silences })
      const after = toks.map(t => [t.start, t.end])
      matrix[name] = {
        off: roundRanges(offCuts),
        on: roundRanges(onCuts),
        keptOn: roundRanges(onKept),
        rawUnchanged: JSON.stringify(before) === JSON.stringify(after),
      }
    }

    // Bounded gap guard: a 1.2s unowned gap (possible missed phrase) must NOT be absorbed
    const largeGapToks = [
      { id: 'w0', kind: 'word', text: 'world.', start: 1.08, end: 1.42, deleted: false },
      { id: 'w1', kind: 'word', text: 'Late', start: 3.92, end: 4.20, deleted: true },
    ]
    const largeGapCut = resolveDeletionRanges(largeGapToks, 8.169, { enabled: true, silences })

    // Unified pipeline: preview/MP4 segments, subtitles, and FCPXML all use refined cuts
    const frameCount = Math.ceil(8.169 / 0.02)
    const rmsDb = Array.from({ length: frameCount }, (_, i) => {
      const t = i * 0.02
      return (t >= 1.22 && t < 2.80) ? -100 : -18
    })
    const assets = {
      a: {
        id: 'a', kind: 'video', name: 'fixture.webm', duration: 8.169, width: 1280, height: 720,
        tokens: makeTokens(true, true),
        analysis: { rmsDb, frameDuration: 0.02, duration: 8.169 },
      },
    }
    const clips = [{ id: 'c1', assetId: 'a', name: 'fixture.webm', sourceStart: 0, sourceEnd: 8.169, volume: 1, muted: false }]
    const segsOff = computeProjectSegments(clips, assets, { thresholdDb: -36, minSilenceSec: 0.45, paddingMs: 80, refineCutBoundaries: false })
    const segsOn = computeProjectSegments(clips, assets, { thresholdDb: -36, minSilenceSec: 0.45, paddingMs: 80, refineCutBoundaries: true })
    const cuesOn = buildEditedSubtitleCues(segsOn, assets, 4)
    const xmlOn = buildFcpxml(segsOn, assets, 30, 'original', 'source')
    // Repeated trimmed clips: clip excluding raw deleted token stays untouched,
    // while clips overlapping raw deleted token apply the refined cut clamped to clipStart.
    const trimClips = [
      { id: 'cA', assetId: 'a', name: 'fixture.webm', sourceStart: 0, sourceEnd: 3.0, volume: 1, muted: false },
      { id: 'cB', assetId: 'a', name: 'fixture.webm', sourceStart: 0, sourceEnd: 4.0, volume: 1, muted: false },
      { id: 'cC', assetId: 'a', name: 'fixture.webm', sourceStart: 2.9, sourceEnd: 4.0, volume: 1, muted: false },
    ]
    const trimAssets = {
      a: {
        ...assets.a,
        tokens: makeTokens(false, true),
      },
    }
    const trimSegsOff = computeProjectSegments(trimClips, trimAssets, { thresholdDb: -36, minSilenceSec: 0.45, paddingMs: 80, refineCutBoundaries: false })
    const trimSegsOn = computeProjectSegments(trimClips, trimAssets, { thresholdDb: -36, minSilenceSec: 0.45, paddingMs: 80, refineCutBoundaries: true })
    const byClip = (segs) => ({
      cA: roundRanges(segs.filter(s => s.clipId === 'cA')),
      cB: roundRanges(segs.filter(s => s.clipId === 'cB')),
      cC: roundRanges(segs.filter(s => s.clipId === 'cC')),
    })

    // Nearest preceding pause regression: two eligible pauses must not jump over intervening audio
    const { detectSilences } = await import('/src/engine/audioAnalyzer.ts')
    const { buildTranscriptTokens } = await import('/src/engine/timeline.ts')
    const twoPauseEnv = Array.from({ length: 100 }, (_, i) =>
      ((i >= 10 && i <= 34) || (i >= 44 && i <= 58)) ? -80 : -15
    )
    const twoPauseSettings = { thresholdDb: -36, minSilenceSec: 0.25, paddingMs: 80 }
    const twoPauses = detectSilences(twoPauseEnv, 0.02, 2.0, twoPauseSettings)
    const twoPauseTokens = buildTranscriptTokens(
      [
        { text: 'one', start: 0.0, end: 0.18 },
        { text: 'two', start: 1.2, end: 1.5 },
      ],
      twoPauses,
      2.0,
      twoPauseSettings.minSilenceSec
    ).map(t => (t.text === 'two' ? { ...t, deleted: true } : t))
    const twoPauseCuts = resolveDeletionRanges(twoPauseTokens, 2.0, { enabled: true, silences: twoPauses })
    const twoPauseKept = computeKeptSegments(twoPauseTokens, 2.0, { enabled: true, silences: twoPauses })

    // Retained-word quiet-release guard (-48 dB):
    // 1) Quiet final release (-42 dB at 0.90-0.98s inside retained "realistic." [0.72, 1.06]) blocks trim to 0.88s
    const quietReleaseRms = Array.from({ length: 150 }, (_, i) => {
      const t = i * 0.02
      if (t >= 0.72 && t < 0.80) return -26
      if (t >= 0.80 && t < 0.90) return -76
      if (t >= 0.90 && t < 0.98) return -42.1
      if (t >= 0.98 && t < 2.08) return -86
      return -22
    })
    const qrSettings = { thresholdDb: -36, minSilenceSec: 0.45, paddingMs: 80, refineCutBoundaries: true }
    const qrSilences = detectSilences(quietReleaseRms, 0.02, 3.0, qrSettings)
    const qrPauseOnlyTokens = [
      { id: 'w0', kind: 'word', text: 'realistic.', start: 0.72, end: 1.06, deleted: false },
      { id: 's0', kind: 'silence', text: '0.9s', start: 1.06, end: 2.0, deleted: true },
      { id: 'w1', kind: 'word', text: 'Next', start: 2.4, end: 2.7, deleted: false },
    ]
    const qrAsset = {
      id: 'qr', kind: 'video', name: 'qr.webm', duration: 3.0, width: 1280, height: 720,
      tokens: qrPauseOnlyTokens,
      analysis: { rmsDb: quietReleaseRms, frameDuration: 0.02, duration: 3.0 },
    }
    const qrClip = [{ id: 'c1', assetId: 'qr', name: 'qr.webm', sourceStart: 0, sourceEnd: 3.0, volume: 1, muted: false }]
    const qrPauseSegs = computeProjectSegments(qrClip, { qr: qrAsset }, qrSettings)
    const qrPauseCuts = resolveDeletionRanges(qrPauseOnlyTokens, 3.0, {
      enabled: true, silences: qrSilences, rmsDb: quietReleaseRms, frameDuration: 0.02,
    })
    // Guard does not shift original pause start later (even if pause starts inside prevWord) and clamps at prevWord.end if pause starts after it
    const qrLaterPauseCuts = resolveDeletionRanges([
      { id: 'w0', kind: 'word', text: 'realistic.', start: 0.72, end: 1.06, deleted: false },
      { id: 's0', kind: 'silence', text: '0.9s', start: 1.12, end: 2.0, deleted: true },
    ], 3.0, { enabled: true, silences: qrSilences, rmsDb: quietReleaseRms, frameDuration: 0.02 })
    const qrEarlierPauseCuts = resolveDeletionRanges([
      { id: 'w0', kind: 'word', text: 'realistic.', start: 0.72, end: 1.06, deleted: false },
      { id: 's0', kind: 'silence', text: '1.0s', start: 1.0, end: 2.0, deleted: true },
    ], 3.0, { enabled: true, silences: qrSilences, rmsDb: quietReleaseRms, frameDuration: 0.02 })

    // 2) Clean safe trim: retained "more." [0.28, 0.64] stays <= -53.9 dB across [0.52, 0.64) -> trims cleanly to 0.52
    const cleanTailRms = Array.from({ length: 120 }, (_, i) => {
      const t = i * 0.02
      if (t >= 0.28 && t < 0.44) return -25
      if (t >= 0.44 && t < 0.52) return -48.5
      if (t >= 0.52 && t < 0.54) return -53.9
      if (t >= 0.54 && t < 2.08) return -100
      return -22
    })
    const cleanTailSilences = detectSilences(cleanTailRms, 0.02, 2.4, qrSettings)
    const cleanTailTokens = [
      { id: 'w0', kind: 'word', text: 'more.', start: 0.28, end: 0.64, deleted: false },
      { id: 's0', kind: 'silence', text: '1.4s', start: 0.64, end: 2.0, deleted: true },
    ]
    const cleanTailCuts = resolveDeletionRanges(cleanTailTokens, 2.4, {
      enabled: true, silences: cleanTailSilences, rmsDb: cleanTailRms, frameDuration: 0.02,
    })

    // 3) Noisy fallback: room floor at -46 dB (> -48 dB guard, < -36 dB silence) keeps cut at word end 0.64
    const noisyTailRms = cleanTailRms.map(db => Math.max(db, -46))
    const noisyTailSilences = detectSilences(noisyTailRms, 0.02, 2.4, qrSettings)
    const noisyTailCuts = resolveDeletionRanges(cleanTailTokens, 2.4, {
      enabled: true, silences: noisyTailSilences, rmsDb: noisyTailRms, frameDuration: 0.02,
    })

    // 4a) Combined pause + following deleted word: retained "realistic." keeps -k (1.06), deleted "Next" still snaps back to 2.00
    const qrCombinedTokens = qrPauseOnlyTokens.map(t => (t.id === 'w1' ? { ...t, deleted: true } : t))
    const qrCombinedSegs = computeProjectSegments(
      qrClip,
      { qr: { ...qrAsset, tokens: qrCombinedTokens } },
      qrSettings
    )
    // 4b) Explicitly deleted preceding word + deleted pause: guard does not block deleted word
    const qrBothPrevDelTokens = qrPauseOnlyTokens.map(t => (t.id === 'w0' ? { ...t, deleted: true } : t))
    const qrBothPrevDelCuts = resolveDeletionRanges(qrBothPrevDelTokens, 3.0, {
      enabled: true, silences: qrSilences, rmsDb: quietReleaseRms, frameDuration: 0.02,
    })

    return {
      matrix,
      largeGapCut: roundRanges(largeGapCut),
      segsOff: roundRanges(segsOff),
      segsOn: roundRanges(segsOn),
      cueTexts: cuesOn.map(c => c.text),
      xmlClipCount: (xmlOn.match(/<asset-clip /g) || []).length,
      trimOff: byClip(trimSegsOff),
      trimOn: byClip(trimSegsOn),
      twoPauses: roundRanges(twoPauses),
      twoPauseCuts: roundRanges(twoPauseCuts),
      twoPauseKept: roundRanges(twoPauseKept),
      qrSilences: roundRanges(qrSilences),
      qrPauseCuts: roundRanges(qrPauseCuts),
      qrPauseSegs: roundRanges(qrPauseSegs),
      qrLaterPauseCuts: roundRanges(qrLaterPauseCuts),
      qrEarlierPauseCuts: roundRanges(qrEarlierPauseCuts),
      cleanTailCuts: roundRanges(cleanTailCuts),
      noisyTailCuts: roundRanges(noisyTailCuts),
      qrCombinedSegs: roundRanges(qrCombinedSegs),
      qrBothPrevDelCuts: roundRanges(qrBothPrevDelCuts),
    }
  })

  expect(result.matrix.neither).toMatchObject({ off: [], on: [], rawUnchanged: true })
  expect(result.matrix.pause).toMatchObject({
    off: [[1.42, 2.72]],
    on: [[1.3, 2.72]],
    keptOn: [[0, 1.3], [2.72, 8.17]],
    rawUnchanged: true,
  })
  expect(result.matrix.word).toMatchObject({
    off: [[3.12, 3.34]],
    on: [[2.72, 3.34]],
    keptOn: [[0, 2.72], [3.34, 8.17]],
    rawUnchanged: true,
  })
  expect(result.matrix.both).toMatchObject({
    off: [[1.42, 2.72], [3.12, 3.34]],
    on: [[1.3, 2.72], [2.72, 3.34]],
    keptOn: [[0, 1.3], [3.34, 8.17]],
    rawUnchanged: true,
  })
  expect(result.largeGapCut).toEqual([[3.92, 4.2]])
  // Off leaves the [2.72, 3.12] orphan stub; On joins cleanly at 1.30 -> 3.34 (only 2 kept segments)
  expect(result.segsOff).toEqual([[0, 1.42], [2.72, 3.12], [3.34, 8.17]])
  expect(result.segsOn).toEqual([[0, 1.3], [3.34, 8.17]])
  expect(result.cueTexts).toEqual(['world.', 'local'])
  expect(result.xmlClipCount).toBe(2)
  // Trimmed clips: cA excludes raw "Testing" [3.12, 3.34], cB and cC include it
  expect(result.trimOff).toEqual({
    cA: [[0, 3]],
    cB: [[0, 3.12], [3.34, 4]],
    cC: [[2.9, 3.12], [3.34, 4]],
  })
  expect(result.trimOn).toEqual({
    cA: [[0, 3]],
    cB: [[0, 2.72], [3.34, 4]],
    cC: [[3.34, 4]],
  })
  // Nearest preceding pause: [0.96, 1.10] chosen over [0.28, 0.62], keeping [0.70, 0.88] intact
  expect(result.twoPauses).toEqual([[0.28, 0.62], [0.96, 1.1]])
  expect(result.twoPauseCuts).toEqual([[1.1, 1.5]])
  expect(result.twoPauseKept).toEqual([[0, 1.1], [1.5, 2]])
  // Retained-word quiet-release guard (-48 dB): protects final consonant, allows clean trim, blocks noisy trim, preserves combined cuts
  expect(result.qrSilences).toEqual([[0.88, 2]])
  expect(result.qrPauseCuts).toEqual([[1.06, 2]])
  expect(result.qrPauseSegs).toEqual([[0, 1.06], [2, 3]])
  expect(result.qrLaterPauseCuts).toEqual([[1.06, 2]])
  expect(result.qrEarlierPauseCuts).toEqual([[1, 2]])
  expect(result.cleanTailCuts).toEqual([[0.52, 2]])
  expect(result.noisyTailCuts).toEqual([[0.64, 2]])
  expect(result.qrCombinedSegs).toEqual([[0, 1.06], [2.7, 3]])
  expect(result.qrBothPrevDelCuts).toEqual([[0.72, 1.06], [0.88, 2]])
})

test('Snap cuts toggle defaults off, supports undo/redo, and persists through UI Save and reopen', async ({ page }, info) => {
  const file = info.outputPath('snap-toggle.webm')
  execFileSync('ffmpeg', [
    '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:r=5:d=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=16000:duration=2',
    '-c:v', 'libvpx', '-deadline', 'realtime', '-c:a', 'libopus', file,
  ])
  await page.locator('input[accept="video/*,audio/*"]').first().setInputFiles(file)
  await page.getByRole('button', { name: /Add snap-toggle\.webm to track/i }).click()
  await page.getByRole('button', { name: /^cuts$/i }).click()
  await expect(page.getByText(/Preview cuts before exporting\. Snapping can remove speech missed by the transcript\./i)).toBeVisible()
  const checkbox = page.getByLabel(/Snap cuts to silence edges/i)
  await expect(checkbox).not.toBeChecked()
  await checkbox.check()
  await expect(checkbox).toBeChecked()
  await page.getByRole('button', { name: /Undo/i }).click()
  await expect(checkbox).not.toBeChecked()
  await page.getByRole('button', { name: /Redo/i }).click()
  await expect(checkbox).toBeChecked()
  // Real UI Save -> reload -> reopen .scribecut -> relink -> verify checkbox remains checked
  const savedJson = await download(page, page.getByTitle(/Save .scribecut project/))
  const savedProject = JSON.parse(savedJson)
  expect(savedProject?.silence?.refineCutBoundaries).toBe(true)
  const projectFile = info.outputPath('snap-toggle.scribecut')
  const { writeFile } = await import('node:fs/promises')
  await writeFile(projectFile, savedJson, 'utf8')
  await page.reload()
  await page.locator('input[accept=".scribecut,.json"]').setInputFiles(projectFile)
  await expect(page.getByText('Open Project (0/1)')).toBeVisible()
  await page.locator('input[accept="video/*,audio/*"]').last().setInputFiles(file)
  await page.getByText('Open Project (1/1)').click()
  await page.getByRole('button', { name: /^cuts$/i }).click()
  await expect(page.getByLabel(/Snap cuts to silence edges/i)).toBeChecked()
})
