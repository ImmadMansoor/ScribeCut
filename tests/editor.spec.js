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
    // Expose a non-fallback browser WebGPU adapter so Auto selects WebGPU
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: {
        requestAdapter: async () => ({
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
              usedApproximateTimestamps: false,
              words,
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

  // Job 2: reuses the exact same healthy worker
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect(page.getByTestId('transcription-backend-status')).toContainText('Warm session')
  const afterJob2 = await page.evaluate(() => window.__workerLog)
  expect(afterJob2.created).toBe(1)
  expect(afterJob2.jobs.map(j => [j.workerId, j.device, j.reused])).toEqual([
    [1, 'webgpu', false],
    [1, 'webgpu', true],
  ])

  // Job 3: forced WebGPU session failure recovers on a fresh CPU worker without changing selector or duplicating words
  await page.evaluate(() => { window.__workerLog.forceNextGpuSessionFail = true })
  await page.getByRole('button', { name: /Re-Transcribe/i }).click()
  await expect(page.getByTestId('gpu-fallback-banner')).toContainText('[first-inference]')
  await expect(page.getByTestId('gpu-fallback-banner')).toContainText('Simulated WebGPU session rejection')
  await expect(engineSelect).toHaveValue('auto')
  await expect(page.getByText('Hello')).toHaveCount(1)
  await expect(page.getByText('world')).toHaveCount(1)
  const afterJob3 = await page.evaluate(() => window.__workerLog)
  expect(afterJob3.created).toBe(2)
  expect(afterJob3.jobs.at(-1)).toMatchObject({ workerId: 2, device: 'wasm', reused: false })

  // Job 4: model download error is NOT mislabeled as a GPU fallback and keeps selector unchanged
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
