# Reel Studio

Add captions to a trimmed 9:16 video, right on your phone. Everything runs on your device; videos are never uploaded.

**Version 1:** on-device speech to captions (English; Malayalam/mixed speech translated to English), edit words and timing,
one caption style (white bold word, tap words to make them yellow italic serif), export an MP4 with sound and save to Photos.

## Run / host
Plain static files, no build step. Host with GitHub Pages (Settings → Pages → deploy from a branch → `/ (root)`).
Locally: `python3 -m http.server 8000` then open http://localhost:8000. Add `?mock=1` to the address to try the editor and export with fake captions (no model needed).

## Notes
- Speech model: Whisper (small = "Accurate", base = "Faster") via transformers.js, downloaded once from huggingface.co, then cached.
- `vendor/` holds transformers.js and the ONNX Runtime WebAssembly files (Apache-2.0), so the app does not depend on a CDN.
- Export records the preview in real time with `MediaRecorder` (Safari produces MP4). Saving to Photos uses the iOS Share sheet.

## Caption templates (v1.1)
8 font-pair templates (`style.js`), 9 colour combos plus custom colours, words-at-a-time (1–6), auto "second font" rules,
drag-to-position (all captions or just one). Plain text, no outline (optional soft shadow). Fonts are in `fonts/` (OFL licensed, see `fonts/licenses`).

## Clips, effects, sounds (v1.2)
- `clips.js`: split / trim / delete / join; captions and sounds stay in original-video time.
- `fx.js`: transitions between clips (fade, flash, zoom punch, whip, glitch, shake, spin).
- `sfx.js`: ~20 built-in sounds generated in the browser (no downloads) + "My sounds" saved in IndexedDB.
