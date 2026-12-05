# Revision 2, round 3: motion, the opening, the reader's progress, and an end-to-end review

Walked as an HSC student on an iPad (1180×820 landscape, 820×1180 portrait, light and dark): first visit, adding an
essay, building chunks, Check right and wrong, paragraph and full-essay recall, handwriting (on, write, Check,
read-back, marking), the outline, Stats, Settings, the Rubric guide, the palette, an update arriving.
Screenshots: `before-*.png` / `after-*.png` in this folder (`node tools/review-shots.cjs <prefix>`); the opening and a
Check are in `../motion/` (`node tools/motion-capture.cjs`).

## What was wrong, and what it is now

| # | Where | Before | After |
|---|---|---|---|
| 1 | Opening | Never played on an iPad: tablets get lighter visuals by default and the intro skipped itself with lighter visuals; it also only played after 6 hours away. | Plays on every launch (new tab, home-screen launch, reopening); a reload in the same session doesn't replay it. Only reduced motion or lighter visuals chosen in Settings skip it. |
| 2 | Opening | A plain light page with the word fading up (1.3 s). | About 1.9 s on a dark curtain: kicker, the wordmark rising letter by letter through a mask with a settling tilt, a sky light sweeping across it, a counter running to 100 along a hairline, then the curtain lifts while the app settles up. Transform and opacity only; starts at once so it keeps moving while the app boots underneath; tap to skip. |
| 3 | Motion | Lighter visuals switched every animation off (`animation:none` on everything), so iPads were static. | A motion system (duration and easing tokens, a spring for sheets). Lighter visuals keep the cheap transform/opacity motion and only drop the costly bits; reduced motion removes motion. |
| 4 | Next step | The new chunk simply replaced the old one. | The old text drifts up and fades (as a copy, so the state changes at once) while the new one rises in. |
| 5 | Check, right | A green box, nothing else. | The box lifts slightly and a green line sweeps along its bottom edge; the tick pops; the result and Next slide in. |
| 6 | Check, wrong | A red box. | A gentle shake, then the words that slipped light up one after another. |
| 7 | Learning a sentence | Nothing marked the moment. | Its tick in the strip pops into the accent and a quiet chip says "Sentence 4 of paragraph 2 learnt" (or "Paragraph 2 learnt", with a little confetti and Don reacting). |
| 8 | % memorised, Stats | Numbers jumped. | They count up to the new value (and the big Stats number counts up each time Stats opens). |
| 9 | Pages, sheets, menus | Hard cuts; dialogs faded. | Pages crossfade and rise; dialogs, the palette and sheets arrive with a spring; menus drop in; toasts slide down; buttons give a little when pressed. |
| 10 | Count-up flicker | (found while testing #8) A count still running could overwrite a newer value, so % showed 2, 1, 2. | A newer value cancels the running count. |
| 11 | Reader download | A thin bar along the bottom with a % only sometimes. | A progress card above everything: "Downloading the handwriting reader · 42% · 45 of 107 MB · one-off, then it works offline", then "Getting it ready…", then during Check "Reading your writing… line 2 of 5 · On your device. Nothing is uploaded." |
| 12 | Reader download | No % at all on the beta after the main site had downloaded its own copy: a "downloaded before" flag is shared by both sites (one origin) while each keeps its own model cache. | The card follows what actually happens (bytes arriving, or a slow start), not the flag. |
| 13 | Reader download | The % jumped backwards as each new file started (the total only counted files seen so far), and the ~14–28 MB runtime wasn't counted at all. | Every download goes through one counting fetch (model, tokenizer and the ONNX runtime), against a total known up front from the real file sizes; the % only goes forward. |
| 14 | Live stats | A row of "— wpm — match 0 in a row 0:00" on arrival. | Appears once you start; until then, nothing. |
| 15 | Result line | "50% · need 88%". | "50% match · 88% to pass". |
| 16 | Result line | "Try 2". | "2nd go". |
| 17 | Marking | "Perfect" in the dock and "Nailed it." under the sentence, saying the same thing twice. | Only "Perfect" (the clean sentence speaks for itself). |
| 18 | Step label | "Build · chunk 2 of 8", "Half 1 of 2 · chunk 1 of 3". | "Chunk 2 of 8", "First half · chunk 1 of 3". |
| 19 | Step list | "¶ so far", "Full ¶". | "Paragraph so far", "Whole paragraph". |
| 20 | Word count | "0 / 6 words". | "0 of 6 words". |
| 21 | Marking copy | "First slip at word 2", "wrong word (yours crossed out)". | "First slip: word 2", "wrong word (yours is crossed out)". |
| 22 | Answer box on iPad | "Start typing…" with no keyboard showing and no hint why. | "Start typing… (tap here for the keyboard)" on touch-only screens. |
| 23 | How it works | Keyboard shortcut steps (⌃P, ⌃O, ⌃Z, ⌃K) shown on an iPad with no keyboard; "Enter" mentioned twice. | The shortcut step only where there's a keyboard; shorter, plainer steps. |
| 24 | Dialogs | Opening Settings or "Where do you want to start?" with a tap put a thick focus ring on the first item. | No ring when opened with a tap; the ring still shows for keyboard users. |
| 25 | Menu sheet | Same thick ring on "Memorise" when opened with a tap. | Same fix. |
| 26 | Stats › This session | With nothing yet: a giant "—", a stray dot and an empty chart captioned in 11 px. | Just the sentence saying what will show up and how to see it live. |
| 27 | Stats › By paragraph | A finished paragraph's bar turned black. | It stays in the accent, and says "learnt". |
| 28 | Handwriting, marked | Typing speed and s/word shown next to the handwriting stats ("564 wpm 0.17 s/word ✎ 360 wpm 2.0 strokes/s · 1s · handwriting: 1/1 passed, best 360 wpm"). | One short line: "✎ 18 words a minute · 46s · 3 of 4 passed by hand". |
| 29 | Handwriting, marked | Check stayed in the toolbar after marking, next to Next in the result line. | Hidden once marked. |
| 30 | Handwriting, portrait | The toolbar was wider than the screen: Check fell off the right edge. | Icon-only tools below 1000 px (names stay as labels for screen readers and tooltips); Check always fits. |
| 31 | Handwriting | "Blank paper" on lined paper (the button named the paper you'd switch to). | "Lined" / "Blank": what the paper is; the tooltip says what a tap does. |
| 32 | Handwriting | The red-pen note sat over the marked answer. | It sits in the paper's corner; plainer copy ("Red pen on: notes you add now aren't marked"). |
| 33 | Handwriting | "Type" in the toolbar (type what?). | "Type instead". |
| 34 | Settings | "Clear delay" and "Max chunk … 4w". | "Pause after a pass" and "Chunk size … 4 words". |
| 35 | Settings › App | A section called "App" inside the "App" page; "Version (not installed yet)". | "Install"; "Not installed as an app yet · beta". |
| 36 | Update | "An update to RecallHSC is available. Update / Later". | "A new version of RecallHSC is ready. Update now / Later". |
| 37 | Auto lighter visuals | "Switched to lighter visuals so typing stays quick (Settings › Display)". | "Typing felt slow here, so lighter visuals are on now. Change it in Settings › Display." |
| 38 | Paragraph and essay modes | The paragraph being recalled was a run of heavy black blocks in the strip. | Quieter ink ticks. |
| 39 | Toasts | Above dialogs, and kept clear of them by a `body:has()` rule that made the browser recheck the whole page's styles on many changes. | Under dialogs' dimming by stacking order alone; the costly selector is gone. |

## Frame timings (CPU slowed 4×)

`../motion/frame-timings-cpu4x.json`, from `node tools/motion-capture.cjs timing` on a 144 Hz display (a smooth frame
is 7 ms; 16.7 ms is 60 fps). Median / 95th percentile / worst frame:

| | median | p95 | worst |
|---|---|---|---|
| Check, right (sweep, tick, chip, count-up) | 7 ms | 14 ms | 42 ms |
| Check, wrong (shake, slips lighting up) | 7 ms | 7 ms | 42 ms |
| Palette opening | 7 ms | 7 ms | 49 ms |
| Stats, first open / again | 7 ms | 14 ms | 77 ms / 14 ms |
| Next step (old text out, new in) | 7 ms | 7 ms | 21 ms |
| The opening (main thread, while the app boots underneath) | 7 ms | 35 ms | 132 ms |

Removing the `body:has(.modal…)` rule (row 39) took the worst frames on Check and Stats from ~0.8 s to under 80 ms at
4×. The opening's curtain animations are transform/opacity and start before the app's scripts run, so they keep
moving on the compositor through the boot's few long tasks (57–127 ms at 4×).
