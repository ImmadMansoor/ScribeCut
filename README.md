# ScribeCut

**The free, offline, open-source CapCut + Descript + Submagic studio — right in your browser.**

Edit talking-head videos like a Google Doc, build multi-track timelines (`T1` Text · `V1` Video · `A1` Audio), auto-cut awkward silences & filler words (*"um"*, *"uh"*, *"like"*), style viral word-by-word captions, grade color in real-time WebGL (`.cube`/`.3dl` LUTs, HSL, Curves, Color Wheels & Masks), add transitions and speed ramps, and export crisp **480p → 4K MP4s** — **100% locally with zero watermarks, zero uploads, and zero subscriptions.**

![ScribeCut Studio — Text-Based Editing, Viral Captions & Multi-Track Timeline](./docs/screenshot.png)

---

## Visual Tour

### Landing Page & `.scribecut` Project Workflow
Drop multiple videos & audio files, start a blank multi-track timeline, or reopen any saved `.scribecut` project with automatic media relinking.

![ScribeCut Landing Page](./docs/screenshot-landing.png)

### Real-Time WebGL Color Grading & Shape Masks
Import Adobe/DaVinci `.cube` and `.3dl` LUTs, apply one-click Quick Looks, compare with **Split A|B**, tweak 15 Basic sliders, 8-band HSL, RGB Curves, 4-Way Color Wheels, and interactive on-canvas Shape Masks.

![ScribeCut WebGL Color Grading Studio](./docs/screenshot-color.png)

### Light Mode, Rounded / Boxy UI & `480p → 4K` Export
Switch instantly between **Dark / Light Mode** and **Rounded (CapCut Style) / Boxy (Sharp Grid)** in Settings — while keeping the video viewer dark for color accuracy — and export from `480p` up to `4K (2160p)` at `24 / 30 / 60 fps` (automatically capped to your source max).

![ScribeCut Light Mode and 4K Export Controls](./docs/screenshot-light.png)

---

## Core Features

- **Edit Video Like a Text Doc** — Click any word to seek, press `Delete` / `Backspace` / `X` (or right-click) to cut it from the video, double-click any word to fix spelling, with full Undo/Redo (`Ctrl+Z` / `Ctrl+Y`).
- **100% Local Offline AI Transcription (`Scribe Lite / Pro / Global`)** — Powered by Whisper ONNX via `@huggingface/transformers` with energy-based **VAD speech-block splitting** and anti-hallucination decoding:
  - **Scribe Lite (EN)** & **Scribe Pro (EN)** for fast or studio-grade English transcription
  - **Scribe Lite Global (99+)** & **Scribe Pro Global (99+)** for 99+ languages (Urdu, Arabic, Hindi, Spanish & more)
  - Cached once in browser storage (never duplicates or uploads your video) with an animated AI skeleton loader.
- **1-Click Silence & Filler Word Removal** — Instantly detect & strip awkward pauses and filler words (*"um"*, *"uh"*, *"erm"*, *"like"*, *"you know"*, etc.) from the Script tab or directly on the timeline with hover popovers.
- **Multi-Track Studio (`T1` Text · `V1` Video · `A1` Audio)** — Multi-clip video sequencing, split/trim/reorder clips, layered background music/SFX tracks with per-clip volume & fade-in/out, and live waveform peaks.
- **Viral Captions, Motion Engine & Text Studio** — 12 visual `Aa` presets, custom `.ttf`/`.otf`/`.woff2` font uploads with a CapCut-style typeface preview picker, 17 layer blend modes, **Word / In / Out / Loop** animations, SVG speech bubbles, 16 text templates, Stroke/Background/Glow/Shadow/Curved text, and `.SRT`/`.VTT`/`.SBV` import.
- **Transform, Interactive Crop & Cubic-Bezier Keyframes** — On-canvas Transform box (move, scale, rotate with snap guides), interactive Crop gizmo with aspect presets (`Free`, `16:9`, `9:16`, `1:1`, `4:5`), and keyframe diamonds on the timeline with a Bezier curve editor.
- **WebGL Color Grading & Shape Masks** — Built-in & custom `.cube`/`.3dl` 3D LUTs, Basic (15 sliders), 8-band HSL, RGB Curves, 4-Way Color Wheels, **Graded / Split A|B / Original** compare, and 6 interactive Shape Masks with feathering & invert.
- **25 Clip Transitions, Speed Ramping & Reverse Playback** — Clickable diamond cut seams between clips on Track `V1`, hover-animated `A → B` transition tiles, variable speed (`0.1×`–`10×`), Reverse playback, and interactive Speed Ramp curves.
- **Portable `.scribecut` Save / Load & Auto-Save** — Save full non-destructive projects (`Ctrl+S`), recover drafts automatically, and relink local media files in one drag-and-drop.
- **Customizable Studio Settings** — Switch **Dark / Light Mode**, **Rounded / Boxy UI**, default Transcriber & Export presets, and inspect/clear your local AI model cache anytime.
- **Clean Zero-Watermark Exports**:
  - **MP4 Video (`480p` → `4K` @ `24 / 30 / 60 fps`)** — Frame-accurate H.264 + AAC via [Mediabunny](https://github.com/Vanilagy/mediabunny) + WebCodecs with audio crossfades at cuts and full WYSIWYG parity for captions, grading, masks, transitions, and speed ramps.
  - **Re-Timed `.SRT` & `.VTT` Subtitles**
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

Open `http://localhost:5173` in Chrome, Edge, or Brave, drop in any `.mp4`, `.mov`, `.webm`, `.mp3`, or `.wav` file, and start editing 100% locally.

---

## Tech Stack & Open-Source Credits

- **UI & Build**: React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Local AI Transcription**: [`@huggingface/transformers`](https://github.com/huggingface/transformers.js) (Apache-2.0) running ONNX Whisper locally on CPU (WASM) & GPU (WebGPU)
- **Browser MP4 Encoding & Muxing**: [`mediabunny`](https://github.com/Vanilagy/mediabunny) (MPL-2.0) + WebCodecs API
- **Typography**: Goldman, Space Grotesk, JetBrains Mono, Anton, Bebas Neue, Montserrat, Poppins & more

---

## Contributors

- [Muhammad Immad Mansoor (@ImmadMansoor)](https://github.com/ImmadMansoor) — Creator
- [Mtayyab666 (@Mtayyab666)](https://github.com/Mtayyab666) — Creator (second account)

## Contributing

Contributions, bug reports, caption presets, LUTs, and feature PRs are very welcome! Feel free to open an issue or submit a pull request.

## License

[GNU AGPL-3.0](./LICENSE) © 2026 [Muhammad Immad Mansoor](https://github.com/ImmadMansoor) ([second account: @Mtayyab666](https://github.com/Mtayyab666))

You're free to use ScribeCut for personal or commercial video editing — your exported videos belong entirely to you. If you modify ScribeCut or use its source code to build/host an app or website, you must also keep your source code open under **AGPL-3.0**.
