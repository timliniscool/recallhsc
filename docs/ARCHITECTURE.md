# RecallHSC architecture

This document covers how RecallHSC is put together: modules, state, persistence, offline support, cloud sync and conflict resolution, deployment, the differences between the main and beta sites, and the game layer. For an overview, see [TECHNICAL.md](../TECHNICAL.md).

## Contents

1. [Shape of the system](#1-shape-of-the-system)
2. [Modules and load order](#2-modules-and-load-order)
3. [State and local persistence](#3-state-and-local-persistence)
4. [Offline: the service worker](#4-offline-the-service-worker)
5. [Cloud sync and conflict resolution](#5-cloud-sync-and-conflict-resolution)
6. [Backups](#6-backups)
7. [Privacy, security and telemetry](#7-privacy-security-and-telemetry)
8. [Deployment: main and beta](#8-deployment-main-and-beta)
9. [Gamification and rendering](#9-gamification-and-rendering)
10. [Known limitations](#10-known-limitations)

---

## 1. Shape of the system

RecallHSC is a **local-first static web app**. It has no application server and no build step. Plain scripts are served from GitHub Pages, all computation happens in the browser, and the source of truth is the device's `localStorage`.

Two optional services exist:

- **Supabase**, used for cloud sync and for collecting feedback (insert-only);
- **GoatCounter**, used for anonymous page counts.

The app works fully without either.

```mermaid
flowchart TB
    subgraph Browser["Student's browser"]
        UI["index.html + app.js<br/>UI, task flow, statistics"]
        ENG["Engine (pure functions)<br/>text · parser · chunker · recall · marking · policies"]
        WM["worker-manager.js"]
        CW["compute.worker.js<br/>(marking, live accuracy, parsing)"]
        HW["handwriting.js<br/>(pen and finger capture)"]
        HWW["hw.worker.js<br/>(TrOCR via Transformers.js / ONNX Runtime)"]
        LS[("localStorage<br/>essayRecall2.*")]
        SW["sw.js service worker<br/>shell, fonts, model caches"]
        SYNC["sync.js + conflict.js<br/>(optional)"]
        GAME["game.js · pet.js<br/>(canvas)"]
    end
    GH["GitHub Pages<br/>main → /recallhsc/<br/>beta → /recallhsc/beta/"]
    SB[("Supabase<br/>Postgres + RLS, email-code auth")]
    GC["GoatCounter<br/>(page counts)"]

    UI --> ENG
    UI --> WM --> CW
    CW --> ENG
    UI --> HW --> HWW
    UI <--> LS
    UI --> GAME
    LS --> SYNC <--> SB
    UI -. "feedback / samples (insert-only)" .-> SB
    UI -. "anonymous counts" .-> GC
    SW <--> GH
    Browser -. "first load / updates" .-> GH
```

## 2. Modules and load order

Every script is a classic `<script>` loaded in this order ([`app/index.html`](../app/index.html)):

1. **Engine:** `text` → `chunker` → `parser` → `marking` → `policies`
2. `worker-manager`, then `recall`
3. `toolkit`, `app`, `pet`, `game`, `boot`, `a11y/dialogs`
4. **Sync:** `sync/config` → `sync/conflict` → `sync/sync`
5. `pwa`, `analytics`, `handwriting`, `beta-invite`, `feedback`

| Module | Responsibility |
|---|---|
| [`app/js/engine/*`](../app/js/engine) | Pure, DOM-free algorithms ([ALGORITHMS.md](ALGORITHMS.md)). They attach to `globalThis.RecallEngine`, so the page, the worker and Node all load the same files. |
| [`app/js/app.js`](../app/js/app.js) | State (`S`, `SET`, `LIB`, `ACTIVE`), the task flow (`loadTask`, `check`, `next`), rendering, statistics, settings, backups. |
| [`app/js/boot.js`](../app/js/boot.js) | First paint and view switching. |
| [`app/js/workers/*`](../app/js/workers) | Off-main-thread marking, with inline fallback and stale-result protection ([ALGORITHMS.md §4.4](ALGORITHMS.md#44-worker-marking-and-stale-results)). |
| [`app/js/sync/*`](../app/js/sync) | Optional cloud sync. `conflict.js` is a pure merge library (no DOM, no clock, no randomness), and Node tests `require` it. |
| [`app/js/pwa/pwa.js`](../app/js/pwa/pwa.js) | Service worker registration, install prompt, update flow. |
| [`app/js/a11y/dialogs.js`](../app/js/a11y/dialogs.js) | Accessible modal dialogs (focus trap, Escape, focus return). |
| [`app/js/game.js`](../app/js/game.js), [`app/js/pet.js`](../app/js/pet.js) | The canvas platformer and Don the falcon (§9). |
| [`app/js/toolkit.js`](../app/js/toolkit.js) | Unlocks the encrypted NSBHS toolkit (§7). |
| [`app/js/feedback.js`](../app/js/feedback.js), [`app/js/analytics.js`](../app/js/analytics.js) | Marking reports and anonymous counts. |

Modules communicate through shared globals and a few named singletons (`Game`, `Pet`, `RecallSync`, `HW`, `Toolkit`, `RecallFeedback`) rather than through an event bus. This is a deliberate choice: there is no bundler, so this is the simplest structure that works. The pure engine and merge code is kept separate from the stateful UI code, so the parts that most need testing can be tested in Node.

The **Content Security Policy** restricts scripts to the site itself, and network connections to the site, Supabase and GoatCounter. It also allows `'wasm-unsafe-eval'` for ONNX Runtime (the handwriting reader). The beta additionally allows the Hugging Face hosts used by its `?m=xenova` comparison switch.

## 3. State and local persistence

Everything is stored under the prefix `essayRecall2.` in `localStorage`.

| Key | Contents |
|---|---|
| `settings` | `SET`: marking mode, pass mark (`strict`, 60–100, default 88), chunk size (`phrase`, 2–7, default 4), reveal delay, accessibility options, view |
| `lib` | uploaded essays `{id, title ≤ 60, text ≤ 200 000, kind, src, updated}`, at most 200 |
| `state.<essayId>` | progress `S`: `g` (sentence), `ti` (task), `startG`, `learned[]`, `part`, `posAt`, `epoch`, `resetAt`, `rev`, `stats`, `game`, `hw` (handwriting statistics, kept apart from the typing ones) |
| `active` | the open essay |
| `hw`, `penSeen`, `hwPaper`, `hwSamples`, `hwSampleAsk`, `hwModelCached.<version>` | handwriting: the student's own on/off choice (`'1'`/`'0'`; absent means the device default), whether a pen has ever been used on this device (tablet default only), paper style, sample sharing (`'on'`/`'off'`; absent means off on main, on on beta), whether the sharing invitation was answered, and whether the model is already downloaded |
| `cloud`, `syncQueue`, `cloudStats`, `device`, `auth` | sync bookkeeping (§5) |

**Validation.** Every value read from storage, a backup or the cloud passes through a sanitiser (`cleanSettings`, `cleanState`, `cleanLib`):

- settings are whitelisted and clamped to valid ranges;
- maps are capped at 2,000 keys and history at 60 entries;
- identifiers and revisions are pattern-checked.

Corrupted or hostile data therefore cannot crash the app or bloat storage. An end-to-end test covers corrupted storage.

**When data is saved.** `save()` runs on every task change, essay switch, reset and sync merge, and on `pagehide`. If storage is full, the student gets a one-time message rather than a silent loss.

**Several tabs open at once.** A `storage` event listener merges progress from other open tabs:

- a more recent reset wins;
- learned flags are combined (OR);
- the most recent *move* wins the position (`posAt`, the time of a deliberate move);
- partial progress takes the furthest value.

The current task reloads only if the student is not in the middle of an answer (that includes handwriting on the sheet). Statistics and game state are not merged between tabs: the tab that saves last wins.

## 4. Offline: the service worker

[`app/sw.js`](../app/sw.js) makes the app work offline after the first visit.

| Request | Strategy |
|---|---|
| App shell (36 files) | precached as one versioned set, in a cache named after the site (`recallhsc-shell-<site>@<version>-<hash>`), and served cache-first |
| Page navigations | cached `index.html`. Other `.html` pages such as the privacy page are served as themselves. Offline with nothing cached: a short notice |
| Google Fonts | stylesheet stale-while-revalidate, font files cache-first |
| `models/` | never precached. Cache-first on first use, in a separate **`recallhsc-model-<site>@<version>`** (one per site) cache that survives app updates |
| `js/vendor/transformers/` (handwriting runtime, its `.wasm` and loaders) | never precached; cache-first on first use, in the same model cache, so app updates never download it again (rename `MODEL` when the runtime changes) |
| Supabase, GoatCounter, other sites | not intercepted, never cached |
| `/beta/…` from the main site's worker | passed through to the network, so each site has its own worker |

**Detecting new versions.** [`tools/stamp-sw.cjs`](../tools/stamp-sw.cjs) hashes every precached file with SHA-256 (line endings normalised) and writes the first 12 hex digits into `ASSET_HASH`. Any content change produces a new cache name, so the browser treats it as a new version. `--check` fails CI if the stamp is out of date.

**Update flow** ([`pwa.js`](../app/js/pwa/pwa.js)):

- If a new version is found within 8 seconds of opening the app, and nothing is being typed or written, it switches immediately.
- Otherwise it shows an **Update** bar.
- Applying an update first saves progress and stashes any half-typed answer. It reloads once and puts the answer back, if the same task is still open within 10 minutes.

## 5. Cloud sync and conflict resolution

Sync is optional. Students sign in with a passwordless **one-time code** emailed to them and typed into Settings → Sync (Supabase Auth email OTP; the email also carries a PKCE link as a fallback). A code works on any device, unlike a link, which must be opened in the browser that asked for it. Data goes to four tables protected by **row-level security**. Every row can be read and written only by its owner (`auth.uid() = user_id`), and the anonymous role has no access. The schema is in [`supabase/migrations/`](../supabase/migrations), and the setup is described in [CLOUD_SYNC.md](CLOUD_SYNC.md).

| Table | Key | Holds |
|---|---|---|
| `essays` | (user, essay_id) | title, body, kind, `rev`, `ver`, deletion tombstone |
| `progress` | (user, essay_id, rev) | learned bitstring (`'0'/'1'`, at most 20,000), position, start, epoch, part, game |
| `stats` | (user, essay_id, device_id) | each device's own statistics |
| `prefs` | (user) | synced settings (mode, pass mark, delay, chunk size, accessibility, …) |

**Scheduling.** A change marks the data as dirty and schedules a pass after **4 s** (debounced). Passes also run:

- when the device comes back online;
- when the tab becomes visible (after 500 ms);
- every 5 minutes.

Failed passes back off exponentially with jitter:

```math
t = \min(300\,\text{s},\ 2\,\text{s}\cdot 2^{\min(fails,8)}) \times U(0.5, 1.5)
```

A pass makes one full reconciliation: library, then progress, then stats, then settings. Only one pass runs at a time.

### 5.1 Essay identity and revisions

- **Revision.** An essay's revision is a content hash: `rev = "r" + FNV-1a-64(kind + "\0" + normalised text)`, with line endings and trailing spaces normalised. Two devices holding the same text agree on the revision even if the essay was pasted separately on each.
- **Linking.** An essay that exists on only one device, but whose text exactly matches an essay already in the cloud, is **linked** to that cloud essay rather than uploaded twice.
- **Forking.** If both devices edited the same essay since the last sync, the local version is uploaded and the remote version is kept as a **fork**, titled "(other device)". Nothing is silently lost.
- **Deletions.** These travel as **tombstones** with a version number. A deletion wins only over a copy that hasn't been edited since. An edit made after a deletion brings the essay back.

### 5.2 Progress merge

Progress is merged only between copies of the **same revision**. Progress against a different text is never mixed with this one. With epochs $e_L$ and $e_R$:

```text
if e_L ≠ e_R:  the higher epoch wins wholesale          (a reset on any device wins)
else:
  learned[i]  = learned_L[i] OR learned_R[i]            (union: nothing learnt is forgotten)
  position    = the side with the later posAt           (the latest deliberate move wins; going back sticks)
                (if neither has posAt: the furthest position)
  part        = the furthest partial sentence, dropped if that sentence is now learned
  game        = level and coins: max; platform marks: union (local wins clashes)
  startG      = local; epoch = local
```

When a merged position arrives while the student is mid-answer, it is **held back** until they finish, so a sync never moves them off the sentence they are working on.

### 5.3 Statistics merge

Each device uploads its own statistics row and never overwrites another device's. The display merges them on the fly:

- counters (attempts, passes, keystrokes, time) are **summed**;
- bests (best WPM, longest flawless run) take the **maximum**;
- word maps (nemesis words, typos, failures) and hour-of-day buckets are summed **per key**;
- the attempt history stays per device.

Because each device writes only its own row, devices can never double-count each other.

### 5.4 Settings merge

A setting changed locally since the last pass wins; otherwise the remote value wins. Values must be JSON-safe and of the expected type, and prototype keys are stripped.

The merge library is covered by 35 unit tests ([`tests/unit/conflict.test.cjs`](../tests/unit/conflict.test.cjs)), and the sync engine by 13 more, which drive it against an in-memory fake cloud.

## 6. Backups

**Settings → Back up** exports a JSON file:

```json
{ "app": "essay-recall", "v": 3, "exported": "…", "lib": [...], "states": { "<id>": {...} }, "settings": {...} }
```

**Restore:**

- rejects files over 20 MB or from other apps;
- passes every part through the same sanitisers as above;
- asks before replacing essays whose text differs;
- can optionally restore settings;
- rolls back if storage runs out.

## 7. Privacy, security and telemetry

- **Essays stay local** unless the student turns on sync. Parsing, marking and handwriting recognition all run on the device.
- **Feedback and handwriting samples** go to an **insert-only** table: column-level `INSERT` grants and no `SELECT` policy, so no client can read anything back. They contain no name or email, but signed-in submissions are linked to the account (disclosed on the privacy page).
- **Analytics** ([`analytics.js`](../app/js/analytics.js)) sends one GoatCounter page view per load, plus at most one of each named event per page load (for example `study`, `essay-recall`, `hw-check`). It uses no cookies. It is disabled on localhost, for automated browsers, under Do Not Track or Global Privacy Control, and when the student opts out in Settings.
- **NSBHS toolkit encryption.** The school toolkit is encrypted in the repository ([`tools/toolkit-vault.cjs`](../tools/toolkit-vault.cjs)):
  - **PBKDF2-SHA256** with **600,000** iterations and a random 16-byte salt;
  - then **AES-256-GCM** with a random 12-byte IV.

  The page decrypts it with Web Crypto. The derived key is kept on the device for 24 hours, then the password is needed again. This keeps the content out of the public repository; it is not protection against someone with access to an unlocked device.

## 8. Deployment: main and beta

[`.github/workflows/pages.yml`](../.github/workflows/pages.yml) builds **both** branches into one GitHub Pages site on every push to either:

- `main` → `/recallhsc/` (production);
- `beta` → `/recallhsc/beta/`, marked `noindex`, with its `robots.txt` and sitemap removed.

Tests, tools, docs and database files are excluded from the published site.

| | main | beta |
|---|---|---|
| Handwriting (TrOCR, model files, Transformers.js and ONNX Runtime) | yes: on by default on tablets, a switch on phones and computers | yes (new reader versions are tried here first) |
| CSP | `script-src 'self' 'wasm-unsafe-eval'` | also the Hugging Face hosts (`?m=xenova`) |
| Service worker | shell + fonts + the versioned model cache | the same, plus it leaves `/beta/music/` to its own worker |
| Focus | as saved | on by default (kept separately from main's setting) |
| Reports | `main · reader r8` (handwriting) or `main` | `beta · reader r8` or `beta` |

**Who gets handwriting by default** (`deviceClass()` in `handwriting.js`): a tablet means an iPad (including iPadOS presenting as a Mac with more than one touch point), an Android device without "Mobile" in its user agent, or any device with a coarse primary pointer, no hovering pointer and a screen at least 600 CSS px on its short side (Windows and Chromebook tablets in tablet use). A pen once seen on the device (`penSeen`) also counts, unless the screen is phone-sized. Tablets start in handwriting; phones, laptops and desktops (touch screens included) start in typing. The student's own choice is stored and always wins. The model downloads only when handwriting is first really used.

## 9. Gamification and rendering

### Game mode ([`game.js`](../app/js/game.js))

Game mode is a **retro canvas platformer driven entirely by recall**. It uses no keyboard or physics controls: the character climbs because the student passes tasks.

- **Rendering:** 2D canvas at an integer pixel scale (`max(2, round(width/340))`, image smoothing off), drawn from `requestAnimationFrame` throttled to about **30 fps**. With reduced motion it drops to **2 fps**. Nothing is drawn while the tab is hidden.
- **Procedural level:** platform $i$ sits at $y = -34i$ and $x = W/2 + 0.27\,W\sin(1.9\,i)$, so each run looks the same and needs no stored map. Widths depend on what the platform rewards: 56 px for a step, 80 px for a flag (paragraph), 100 px for a castle (whole essay). The sky cycles from day to night every 240 s.
- **Movement:** this is animation, not physics. There is no gravity simulation and no collision detection.
  - A pass plays a scripted 760 ms jump: a crouch for the first 14%, then an arc of $-\sin(\pi t)\cdot 24$ px with eased horizontal motion.
  - Firework and coin particles get a small constant downward acceleration.
  - A fail brings rain and screen shake.
- **Progress drives it:**
  - typing walks the character along its platform (the fraction of the answer typed);
  - each pass raises the level and adds coins equal to the number of matched words;
  - the platform kind follows the task (step, flag or castle).

  Game state is part of the synced progress.

### Don the falcon ([`pet.js`](../app/js/pet.js))

A 32 × 24 pixel sprite on a canvas, updated every **110 ms**. Don has a small **state machine** of activities: idle, study, eat, scroll, fly, swim and sleep.

- Transitions are timed. For example, Don falls asleep after 45 s with no activity, and from idle picks a random activity with cumulative weights .30/.55/.72/.86/1.
- Typing or pen input wakes him into "study".
- **Speech pacing:**
  - at most one line every 20–30 s;
  - while typing, only 25% of chances are taken;
  - while handwriting, 2% while the pen is moving and 6% in pauses;
  - clicking Don always gets a reply.
- With reduced motion he redraws about once a second.

## 10. Known limitations

These are documented honestly:

- **Sync rereads everything.** Each pass reads whole tables. The `updated_at` indexes allow incremental pulls, but the client doesn't use them yet.
- **Device clocks matter.** Position conflicts are decided by device clocks (`posAt`), so a device with a badly wrong clock can win a position conflict.

Fixed since this document was first written (each with a regression test):

- **Offline caches across sites.** Main and beta share one origin. Each site's shell cache is now named after its own scope (`recallhsc-shell-recallhsc@…`, `recallhsc-shell-recallhsc-beta@…`), so updating one site no longer deletes the other's offline copy ([`tests/unit/sw-caches.test.cjs`](../tests/unit/sw-caches.test.cjs)).
- **Essay version counter.** The essay sanitiser now keeps the sync revision and version (`rev`, `ver`) across reloads, and renaming an essay bumps its version, so a newer title no longer loses to an older one from the cloud.
- **Library edits sync straight away.** Adding, editing, copying or deleting an essay now notifies sync immediately.
- **Handwriting hint**. The hint's reading no longer turns runs of the letter "s" into spaces.
