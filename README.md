# ScribeCut

**The free, offline, open-source Descript & Submagic alternative — right in your browser.**

Edit talking-head videos like a Google Doc. Auto-cut awkward silences & filler words (*"um"*, *"uh"*, *"like"*), burn bold word-by-word viral captions, frame for 9:16 Reels/TikTok/Shorts with auto punch-in zoom, and export crisp MP4s — **100% locally on your GPU & CPU with zero watermarks, zero uploads, and zero subscriptions.**

![ScribeCut Studio Preview](./docs/screenshot.png)

---

## Why ScribeCut?

Creators currently have to pay **$20–$35/month** (or juggle 3 separate tools) just to cut pauses, delete mistakes, and add animated word-by-word captions. ScribeCut combines the entire talking-head polishing workflow into **one zero-install web studio**:

- **Edit Video Like a Text Doc** — Click any word to seek, press `Delete` / `Backspace` / `X` (or right-click) to cut it from the video, double-click any word to fix spelling, with full Undo/Redo (`Ctrl+Z` / `Ctrl+Y`).
- **100% Local Offline AI Transcription (WebGPU + WASM)** — Powered by OpenAI Whisper via `@huggingface/transformers` with energy-based **VAD speech-block splitting** so long pauses never truncate transcription or cause silence hallucinations. Runs on your GPU (WebGPU) or CPU (WASM) — your video never leaves your computer.
- **1-Click Silence & Filler Word Removal** — Instantly detect & strip awkward pauses and filler words (*"um"*, *"uh"*, *"erm"*, *"like"*, *"you know"*, etc.) with adjustable dB threshold, min pause length, and edge padding.
- **6 Built-In Viral Caption Presets** — *Hormozi Bold*, *Submagic Glow*, *MrBeast Punch*, *Clean Glass*, *Cinema Serif*, and *Neon Cyber* with active-word pop animations, custom highlight colors, size/position sliders, and automatic keyword emojis.
- **Pro Interactive Waveform (`WaveSurfer.js`)** — Zoomable audio waveform showing kept audio and highlighted violet cut regions.
- **Auto Framing & Punch-In Zoom** — Switch between `Auto`, `9:16`, `1:1`, and `16:9` with horizontal pan and alternating YouTube-style punch-in zoom on jump cuts.
- **Clean Zero-Watermark Exports**:
  - **MP4 Video** (frame-accurate H.264 + AAC via [Mediabunny](https://github.com/Vanilagy/mediabunny) + WebCodecs with 12ms audio crossfades at every cut boundary so jump cuts never click or pop)
  - **Re-Timed `.SRT` Subtitles** (aligned to your edited cuts)
  - **DaVinci Resolve / Premiere Pro / Final Cut `.FCPXML`**
  - **Clean Transcript `.TXT`**

---

## Quick Start (Run Locally)

```bash
git clone https://github.com/ImmadMansoor/ScribeCut.git
cd ScribeCut
npm install
npm run dev
```

Open `http://localhost:5173` in Chrome, Edge, or Brave, and click **Try Sample Video** to test the full pipeline in seconds — or drop in any `.mp4`, `.mov`, `.webm`, or `.wav` file.

---

## Tech Stack & Open-Source Credits

ScribeCut is built on top of battle-tested open-source projects:

- **UI & Build**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Local AI Transcription**: [`@huggingface/transformers`](https://github.com/huggingface/transformers.js) (Apache-2.0) running ONNX Whisper (`whisper-tiny.en_timestamped` & `whisper-base_timestamped`)
- **Waveform & Cut Regions**: [`wavesurfer.js`](https://github.com/katspaugh/wavesurfer.js) (BSD-3-Clause)
- **Browser MP4 Encoding & Muxing**: [`mediabunny`](https://github.com/Vanilagy/mediabunny) (MPL-2.0) + WebCodecs API
- **Typography**: Goldman, Space Grotesk, JetBrains Mono (Google Fonts)

---

## Roadmap

- [ ] Drag-to-resize silence & cut regions directly on the waveform
- [ ] Multi-word drag selection in the transcript editor
- [ ] Bilingual / dual-language & RTL (Arabic / Urdu) caption templates
- [ ] Auto face-tracking smart crop for 9:16 vertical export
- [ ] Optional native desktop app (Tauri) with local `whisper.cpp` + FFmpeg for 4K exports

---

## Contributing

Contributions, bug reports, caption presets, and feature PRs are very welcome! Feel free to open an issue or submit a pull request.

## License

MIT © 2026 [Muhammad Immad Mansoor](https://github.com/ImmadMansoor)
