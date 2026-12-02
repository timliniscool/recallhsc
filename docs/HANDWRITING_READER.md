# The RecallHSC handwriting reader

> **On the main site, on by default on tablets.** iPads, Android tablets and Windows or Chromebook tablets start in handwriting; phones and computers start in typing, and can switch handwriting on in **Settings** or the **Panels** menu (**⋯** on small screens). Try it at <https://timliniscool.github.io/recallhsc/>.

HSC English exams are handwritten, so RecallHSC lets students practise the way they'll sit the exam: write the answer with a pen (Apple Pencil, S Pen, a Windows pen) or a finger, press **Check**, and RecallHSC reads the writing and marks it like a typed answer.

The reader is a custom OCR model: **TrOCR-small, fine-tuned by RecallHSC on iPad-style handwriting and on real lines written by beta students.** It runs entirely on the student's device. Nothing is sent to a server to be read.

This page covers what the reader is, how a page of ink becomes text, and how the model was trained and evaluated. For the full internals (the maths behind guided decoding, the rescue step and handwriting-aware fuzzy matching), see [HANDWRITING_AI.md](HANDWRITING_AI.md).

## Contents

1. [At a glance](#1-at-a-glance)
2. [From ink to marks](#2-from-ink-to-marks)
3. [The model](#3-the-model)
4. [How it was trained](#4-how-it-was-trained)
5. [How well it reads](#5-how-well-it-reads)
6. [Writing samples and privacy](#6-writing-samples-and-privacy)
7. [Limits](#7-limits)

---

## 1. At a glance

| | |
|---|---|
| **Model** | TrOCR-small (vision Transformer encoder + text decoder), fine-tuned in seven rounds |
| **Runs** | On the device, in a Web Worker, with [Transformers.js](https://github.com/huggingface/transformers.js) + ONNX Runtime Web (both bundled in the repo, not loaded from a CDN) |
| **Hardware** | Image encoder in fp16 on **WebGPU** when available; text decoder quantised to **8-bit** on the CPU. Falls back to CPU for everything if WebGPU is missing |
| **Download** | One time, then offline. Cached by the service worker in its own versioned cache (`recallhsc-model-<site>@r8`) that survives app updates |
| **Current version** | **r8**, live on the main site and the beta |
| **Accuracy** | 10.2% marked-word errors on writers the model never saw (round 7: 13.7%, round 6: 14.2%, round 5: 15.7% on the same lines), before guidance |
| **Privacy** | Reading is fully on-device. Writing samples are opt-in on the main site and write-only |

**Model files** ([`app/models/recallhsc-trocr/onnx/`](https://github.com/timliniscool/recallhsc/tree/main/app/models/recallhsc-trocr/onnx)):

| File | Size | Precision | Used for |
|---|---:|---|---|
| `encoder_model_fp16.onnx` | ~44 MB | float16 | image encoder on WebGPU |
| `encoder_model_quantized.onnx` | ~23 MB | 8-bit | image encoder on CPU (fallback) |
| `decoder_model_merged_quantized.onnx` | ~40 MB | 8-bit | text decoder (always CPU) |

A device only downloads the encoder it needs, plus the tokenizer.

---

## 2. From ink to marks

```mermaid
flowchart LR
    A["Pen (or finger) strokes<br/>x, y, pressure"] --> B["Remove<br/>crossed-out scribbles"]
    B --> C["Group into lines<br/>ruled-line voting (lined)<br/>height clustering (blank)"]
    C --> D["Render each line<br/>~96 px tall image"]
    D --> E["Encoder<br/>(WebGPU fp16)"]
    E --> F[("Cached per line<br/>while you write")]
    F --> G["Decoder (CPU 8-bit)<br/>+ guided reading"]
    X["Expected essay text"] --> G
    G --> H["Normal marking<br/>(same engine as typing)"]
```

1. **Capture.** A pen always writes. Until a pen has been used on the device, a finger or a mouse writes too (two fingers scroll). Once a pen is seen in a visit, touches count as a hand resting on the screen (palm rejection): they never draw, and a finger scrolls. Touches with a large contact area (over about 30 CSS px) are palms and never draw. Every pen sample is kept, with pressure.
2. **Crossings-out.** Strokes that zig-zag back and forth over their own width are treated as scribbles, and they and the word underneath are left out, so crossed-out words don't turn into nonsense.
3. **Lines.** On lined paper, each point votes for the ruled line it sits on, so descenders (*g, p, y*) and ascenders (*h, l, t*) stay with their own word. On blank paper, strokes are clustered by height.
4. **Line images.** Each line is cropped and rendered as black ink on white, about 96 px tall, which is plenty for the model and quick to process.
5. **Reading ahead.** 600 ms after the pen lifts, every *finished* line is sent to the image encoder in the background while the student keeps writing. By the time they press **Check**, most of the page is already encoded, so Check only has to decode.
6. **Guided reading.** RecallHSC knows what the student is trying to write. While decoding, the expected words get a small, bounded boost, but only if the model already ranks them as plausible. A messy-but-right word gets the benefit of the doubt; a clearly different word is still read as written. A second check asks whether the ink fits the expected words well enough to accept them (details in [HANDWRITING_AI.md §4–5](HANDWRITING_AI.md#4-context-aware-guided-decoding)).
7. **Marking.** The read text goes through the same marking engine as typed answers. The ink stays on the page, and the pen becomes a red marking pen (red ink is never read).

Main code:

- [`app/js/handwriting/handwriting.js`](https://github.com/timliniscool/recallhsc/blob/main/app/js/handwriting/handwriting.js): capture, scribble filter, line grouping, line images, background encoding, samples.
- [`app/js/handwriting/hw.worker.js`](https://github.com/timliniscool/recallhsc/blob/main/app/js/handwriting/hw.worker.js): loads the model, encodes, decodes with guidance, rescue.
- [`app/sw.js`](https://github.com/timliniscool/recallhsc/blob/main/app/sw.js): the separate, versioned model cache.

---

## 3. The model

TrOCR is an encoder-decoder Transformer for reading text from images:

- **Encoder** (a DeiT vision Transformer): cuts the line image into 16 × 16 patches and lets every patch attend to every other, so each stroke is understood in the context of its neighbours. It runs once per line, a big parallel job that suits the GPU.
- **Decoder**: writes the text one sub-word token at a time, looking back at the image through cross-attention. Each step is tiny, so it runs faster on the CPU than with a GPU round trip per token.

The architecture is unchanged from Microsoft's TrOCR-small handwritten model. What RecallHSC changed is the **weights**: the model was fine-tuned so it reads iPad ink and HSC essay writing much better than the original, which was trained on scanned paper.

**Why fine-tune?** iPad handwriting looks different from scanned handwriting: thin, even, anti-aliased digital strokes, wide word spacing, and essay vocabulary full of names, quotations and acronyms such as "(LTQ)". The off-the-shelf model stumbles on all of these.

---

## 4. How it was trained

Training happens offline, separately from this repository. Each round produces a new model that is exported and shipped as a new version for everyone; the model never learns on the device.

```text
 Microsoft TrOCR-small (handwritten)
              │
              ▼
 ┌──────────────────────────────────────────┐
 │  Fine-tune on a mix of:                  │
 │   (a) general handwriting, re-rendered   │
 │       to look like iPad pen strokes      │
 │       (~12,000 lines sampled per round)  │
 │   (b) real beta lines, each hand-checked │
 │       and labelled (oversampled)         │
 └──────────────────────────────────────────┘
              │
              ▼
 Evaluate on held-out students ──► keep if better
              │
              ▼
 Export to ONNX · quantise decoder to 8-bit · fp16 encoder
              │
              ▼
 Ship as a new versioned model (r2 … r8)
```

### 4.1 Data

**(a) General handwriting, made to look like iPad ink.** A large set of public handwriting lines plus synthetic essay-style lines, passed through an augmentation step that makes them look like they were written on the iPad: binarise, crop to the ink, vary the pen weight, rescale to the app's 96 px line height, and add slant. About 12,000 of these lines are sampled for each round. This keeps the model good at handwriting in general.

**(b) Real lines from the beta.** Students using the handwriting beta can contribute writing samples (see [§6](#6-writing-samples-and-privacy)). Every line used for training was **checked and labelled by hand**; the text is never taken on trust from what the reader produced. These lines get light jitter as augmentation and are **oversampled**, so a few hundred real lines carry real weight next to thousands of general ones.

### 4.2 Rounds

| Round | Starts from | What was added |
|---|---|---|
| 1 | Microsoft TrOCR-small handwritten | General handwriting with iPad-style augmentation |
| 2 | Round 1 | Synthetic HSC essay-style lines |
| 3 | Round 2 | First hand-labelled real iPad lines |
| 4 | Round 2 | More real lines, including a new passage |
| 5 | Round 2 | 533 hand-checked real lines from three students |
| 6 | Round 2 | 1,133 hand-checked real lines: 600 new ones from 169 attempts, every line the reader got wrong checked by eye |
| 7 | Round 2 | **A weight average of three models trained on all real lines**, plus a public set of handwritten lines that includes crossed-out words and synthetic strike-throughs and scribbles, so crossed-out words are recognised and left out |

### 4.3 Recipe for later rounds

| Setting | Value |
|---|---|
| Initialisation | the round 2 model, retrained each round with all the real lines so far |
| Epochs | 3 |
| Batch size | 12 |
| Learning rate | 1.5 × 10⁻⁵ |
| Data mix | ~12,000 general iPad-style lines + real lines, oversampled |

A small learning rate and few epochs nudge the model towards real iPad writing without making it forget general handwriting.

### 4.4 Export

The trained model is exported to ONNX for the browser:

- the **encoder** in float16, for WebGPU, plus an 8-bit copy for devices without WebGPU;
- the **decoder** dynamically quantised to 8-bit, which keeps it small and fast on the CPU.

The model version is bumped in both `handwriting.js` (`MODEL_VERSION`) and `sw.js` (`MODEL`), so the service worker downloads the new model once and deletes the old one. Every writing sample records which model version read it.

---

## 5. How well it reads

**The metric: marked-word errors.** The share of words that would be marked wrong, ignoring case and punctuation, exactly like the app's own marking. It is measured **unguided** (without using the expected text), so it shows what the model actually sees, and on a **held-out set of students the model never saw during training**.

| Model | Marked-word errors on unseen students |
|---|---:|
| Round 2 | 23.8% |
| Round 4 | 21.6% |
| Round 5 recipe | 18.2% |

Round 6 was tested on a fresh held-out set: 168 lines written while signed out (most likely other students), which neither round 5 nor the round 6 test model saw:

| Model | Marked-word errors on the 168 held-out lines |
|---|---:|
| Round 2 | 17.9% |
| Round 5 (was live) | 15.7% |
| Round 6 recipe | 14.2% |
| Round 7 recipe | 13.7% |
| **Round 8 (averaged model)** | **10.2%** |

On general iPad-style handwriting, the character error rate is about **7.0%** for round 8 (round 7: 6.8%, round 6: 7.8%); on the held-out real lines it is 4.5%.

Round 8 adds 503 newly labelled beta lines, the GNHK handwriting photo set (CC BY 4.0) and lines drawn in open-licence handwriting fonts, and averages four training recipes chosen on a separate set of 56 whole attempts held out from training. The download size and reading speed are unchanged.

In the app, guided reading and the rescue step sit on top of this, so a correct-but-messy word is accepted far more often than these raw numbers suggest. A genuinely wrong word still fails.

*These are small evaluation sets from a handful of students. Treat them as indications, not benchmarks.*

---

## 6. Writing samples and privacy

- **Reading is always on-device.** The ink and the line images never leave the device to be read.
- **Samples are opt-in.** On the main site nothing is sent unless the student switches sharing on (beta testers share unless they switch it off). Shared samples are writing samples (line images, the expected text, what was read, the final answer and whether it passed) to help train the next round. Switch it on or off any time in **Settings → App**.
- **Write-only.** Samples go to an insert-only feedback table that no client can read back.
- **Capped.** At most 120 samples per device per day.
- **Tied to your account, or to nothing.** Signed in, a sample is linked to the account, so it is deleted along with the account. Signed out, it is sent anonymously with no account attached.
- **Hand-checked before use.** Only lines that a person has checked and labelled are used for training.

See the [privacy policy](https://timliniscool.github.io/recallhsc/privacy.html).

---

## 7. Limits

- **Tablets first.** On by default on tablets; off by default on phones and computers (one switch turns it on). The paper and line spacing are tuned for tablet screens.
- **First use needs a download** of the model (roughly 65–90 MB depending on the device), shown with a progress bar. It starts only when the student first writes (or switches handwriting on), never for students who only type. After that it works offline.
- **Speed depends on the device.** Older devices without WebGPU fall back to the CPU and are slower.
- **No personal adaptation.** The model doesn't learn a student's handwriting on the device. Improvements arrive as new model versions.
- **Small evaluation sets.** The numbers above come from a few students; more varied handwriting will keep improving later rounds.
