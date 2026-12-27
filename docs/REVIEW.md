# ScribeCut review

Reviewed commit `5e0735a`. Start with draft recovery because a successful editing session can leave an older draft on disk. Until that is fixed, download a fresh `.scribecut` file before closing the tab and keep the original media for relinking.

## 1. Make recovery reliable

[Draft storage](../src/engine/projectStorage.ts) filters out every custom LUT with more than 20,000 entries before checking the size of the draft. It skips writes at 3,500,000 serialized characters and swallows storage errors. [App.tsx](../src/App.tsx) still updates the in-memory draft after the call. Manual file downloads take a separate path.

**Reproduced with a storage stub.** A small draft with a 20,001-entry LUT saved with zero LUTs. Writing a second draft with a 3,500,000-character field left the first draft in storage.

- Return a save result and display the last successful save time. On failure, keep the previous draft and offer a project download.
- Store complete drafts in IndexedDB. Read the legacy draft on upgrade and keep it until the new write succeeds. [idb](https://github.com/jakearchibald/idb) is a reference for handling IndexedDB transactions with promises.
- Verify recovery after a reload with a large LUT, a long transcript and a simulated quota error. Check that the recovered grade matches the saved grade.

## 2. Give exports an explicit scope

**Found by tracing the code.** The subtitle and FCPXML handlers in [App.tsx](../src/App.tsx) build segments from the active transcript asset. [The project timeline](../src/engine/multiTrack.ts) also accounts for clip order, trims, repeated clips and speed. The active source alone cannot describe those edits.

Add a choice between **Current source** and **Edited timeline**. For timeline subtitles, intersect words with each kept segment, map times through the speed engine, then group cues. For timeline XML, emit distinct media references and flag unsupported edits before download.

**Regression case.** Place two seconds of A, then two seconds of B at 2×, then repeat A. A word at 0.5 seconds in A should appear at 0.5 and 3.5 seconds. A word at 0.5 seconds in B should appear at 2.25 seconds. XML should reference A, B, A in that order.

## 3. Preserve frame zero in FCPXML

**Reproduced in [the exporter](../src/engine/exporters.ts).** A one-second clip starting at zero generated `offset="1/30s" start="1/30s" duration="30/30s"`. The same one-frame minimum applies to timestamps and durations.

Allow zero for start and offset. Round shared cut boundaries once and derive durations from them. Test a one-second clip at zero and two adjacent clips with a fractional-frame cut. The last clip should end at the sequence duration.

## 4. Show the actual preview resolution

**Reproduced with [the dimension helper](../src/engine/captionRenderer.ts).** [The player](../src/components/VideoPreview.tsx) describes Full as original resolution. Its 1,080-pixel long-edge limit turns 1920 × 1080 into 1080 × 606. Export uses a separate sizing path.

Keep the performance cap and show the computed dimensions in the menu. Check landscape and portrait footage and verify that switching preview quality leaves export dimensions unchanged.

## Verification scope

Lint and the production build passed. Vite warned about large chunks. The storage, XML and dimension checks ran against the source modules in Node. Browser recovery, real media playback and import into an external editor still need end-to-end tests. Add the regression cases above to CI alongside the existing build.
