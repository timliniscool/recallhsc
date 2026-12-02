<div align="center">

# Recall<sub><sup>HSC</sup></sub>

**Memorise HSC English essays, chunk by chunk.**

Free, in the browser, works offline.

[![Open RecallHSC](https://img.shields.io/badge/Open-RecallHSC-0284c7?style=for-the-badge)](https://timliniscool.github.io/recallhsc/)

![Vanilla JS](https://img.shields.io/badge/vanilla-JS-f7df1e?logo=javascript&logoColor=000)
![No build step](https://img.shields.io/badge/build-none-22c55e)
![Works offline](https://img.shields.io/badge/PWA-works_offline-0ea5e9)
![Accessibility](https://img.shields.io/badge/WCAG-2.2_AA_aim-8b5cf6)
![No cookies](https://img.shields.io/badge/cookies-none-64748b)

<img src="docs/images/recallhsc.png" alt="RecallHSC: a chunk being typed from memory, with live telemetry and the memory profile beside it" width="900">

</div>

## What it is

Rereading a 1,000-word essay doesn't make it stick. RecallHSC has you **recall it from memory in small pieces, then join them into bigger ones**: a few words, a sentence, a quote and its analysis, a paragraph, the whole essay. Every attempt is marked, so you see exactly what you missed.

- **Main site:** <https://timliniscool.github.io/recallhsc/>
- **Beta (new features tried first):** <https://timliniscool.github.io/recallhsc/beta/>

## Features

- **Chunk drills and a recall ladder.** Each sentence is built a few meaningful words at a time (long ones in two halves), then recalled as a sentence, a quote + analysis unit, a paragraph and, at checkpoints, the essay so far.
- **Any kind of writing.** Essays, creative, discursive and hybrid pieces. Structure (IQTVE, topic sentences, quotes), moves and recurring motifs are detected automatically.
- **Honest marking.** Standard (spelling-tolerant), Exact words, Strict quotes or Verbatim, with an adjustable pass mark. Every check highlights missed, wrong and extra words.
- **Study tools.** Next-word hints, peek, a sentence map to jump anywhere, skip/retry/back, tap-to-pick words on phones, and start from any point in the essay.
- **Stats.** Live typing telemetry and a memory profile: nemesis word, signature typo, slip point, hardest sentence, progress by word, sentence and paragraph.
- **Rubric guide.** NESA rubrics, trial-question stats, exam tips, Module C exemplars and a writing booklet.
- **Handwriting.** Write your answers by hand on lined paper, like the exam, read and marked on your device. On by default on tablets; one switch on computers and phones.
- **Game mode.** A retro platformer powered by your recall, plus Don the falcon.
- **Offline and installable.** Runs without a connection after the first visit and updates itself (never mid-answer).
- **Optional cloud sync.** Sign in with an emailed code to sync essays, progress and settings. Everything works without an account.
- **Accessible.** Keyboard-operable with shortcuts, screen-reader announcements, a plain text box mode, reduced motion, high contrast and adjustable text size.
- **Private.** Essays stay in your browser. No cookies, no ads; anonymous usage counts can be switched off. See the [privacy policy](https://timliniscool.github.io/recallhsc/privacy.html).

## Write it by hand

HSC exams are handwritten, so RecallHSC lets you practise by hand on lined or blank paper. On a **tablet** (iPad, Android, or a Windows or Chromebook tablet) it's on by default: write with a pen, Apple Pencil or your finger. On a **computer or phone** you start in typing; switch handwriting on in **Settings** or the **Panels** menu (**⋯** on small screens). Your choice is remembered. When a pen is used, a hand resting on the screen is ignored (palm rejection).

Press **Check** and your writing is read **on your device** by a custom handwriting reader (a fine-tuned TrOCR-small), then marked like a typed answer. Nothing is sent to a server to be read. The reader downloads once (about 107 MB on the server, less per device), only when you first write by hand, never if you only type, and then works offline.

**[How the handwriting reader works and how it was trained →](docs/HANDWRITING_READER.md)**

## How it's built

A plain JavaScript progressive web app: no framework and no build step. The `app/` folder *is* the website, published as-is by GitHub Pages (`main` to `/recallhsc/`, `beta` to `/recallhsc/beta/`). Node is only used for the dev server, tests and tooling.

- All learning and marking runs on your device; long marking jobs run in a Web Worker.
- A service worker caches the app for offline use; the handwriting model has its own versioned cache.
- Cloud sync uses Supabase with Row Level Security.

More detail: [TECHNICAL.md](TECHNICAL.md), which links to [algorithms](docs/ALGORITHMS.md), [architecture](docs/ARCHITECTURE.md), [the handwriting AI internals](docs/HANDWRITING_AI.md), [cloud sync](docs/CLOUD_SYNC.md) and [accessibility](docs/ACCESSIBILITY.md).

## Running locally

```bash
npm install
npm run serve     # http://localhost:5179/  (add ?nosw to bypass the service worker while editing)
npm test          # unit + end-to-end + accessibility tests
npm run stamp     # re-stamp the service worker after changing cached files
```

CI runs the tests on every push.

## Repository layout

```
app/                  the website (published to GitHub Pages)
  index.html          markup and styles
  sw.js               service worker (offline cache, auto-update)
  js/app.js           UI, state, storage, settings
  js/engine/          parsing, chunking and marking (shared by page, worker and tests)
  js/workers/         background marking worker
  js/handwriting/     pen and finger capture, palm rejection and the on-device reader
  js/sync/            optional cloud sync
  js/vendor/          bundled supabase-js, Transformers.js and ONNX Runtime
  models/             the fine-tuned handwriting model (downloaded only when handwriting is used)
docs/                 technical documentation
supabase/             database schema and Row Level Security
tests/                unit (node:test), end-to-end and accessibility (Playwright, axe-core)
tools/                dev server, service-worker stamping, icons
.github/workflows/    CI and GitHub Pages deploys
```

## Contributing

Bug reports and ideas are welcome: [open an issue](https://github.com/timliniscool/recallhsc/issues). If the way RecallHSC drills your essay doesn't fit how you learn, that's worth an issue too.

<div align="center"><sub>Made by a student, for students. Good luck in the HSC.</sub></div>
