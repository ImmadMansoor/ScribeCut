# Draft recovery and timeline export

The four findings from the review of `5e0735a` are covered by [Chromium regression tests](../tests/editor.spec.js).

## Recovery

The editor writes changed projects to IndexedDB every 3.5 seconds and attempts a final write when leaving the editor or hiding the tab. Wait for the last draft time to update before closing the tab. A failed save shows a manual download option and leaves the prior committed snapshot intact. The old localStorage draft remains readable until a new draft commits or you clear it.

Drafts and downloaded projects contain edit data and custom LUTs. Keep the original media for relinking. Use **Save** for a portable backup before clearing browser data.

## Export

Both subtitle panels default to **Edited timeline**. This includes repeated clips, trims, deleted words, speed changes and reverse playback. Choose **Current source** to export only the active media with transcript cuts. TXT remains source-only.

FCPXML describes the video cuts, media references and retiming. The sequence starts at frame zero and shares rounded frame boundaries across adjacent clips. The source format uses the chosen project frame rate because the browser metadata does not provide a reliable original frame rate. Relink files on import. Use MP4 to include effects, transitions, overlays and the audio mix.

The player shows actual preview dimensions for each quality setting. Preview quality does not change export resolution.

## Run the checks

Use Node 22 or newer and install FFmpeg with the libvpx encoder on PATH.

```sh
npm ci
npx playwright install chromium --only-shell
npm run lint
npm test
npm run build
```

The tests generate short landscape and portrait videos locally, relink them, and inspect downloaded subtitle and XML files. They also exercise IndexedDB rollback, quota errors, legacy recovery, draft clearing, large transcripts and LUTs. They do not run a third-party editing application.
