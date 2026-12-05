# RecallHSC redesign: the workspace, revision 2

Revision 1 was picked over the other directions but read as "clunky and AI": three columns competing, a Linear-style
sidebar with an icon on every row, five greyed "Soon" modes, small-caps labels, mono digits, a glowing focus ring, a
tile-grid stats page and an outline that listed every sentence cut off with "…". This revision keeps the structure
(navigation, one study surface, one strong action) and takes almost everything else away.

Screenshots (all in this folder, taken with `node tools/shots.cjs` against `node tools/serve.cjs 8770`):

| | light | dark |
|---|---|---|
| iPad landscape 1180×820 | `ipad-landscape-{start,memorise,typing,paragraph,handwriting,marked,stats,settings,outline,modes}.png` | same names with `-dark` |
| iPad portrait 820×1180 | `ipad-portrait-{start,memorise,paragraph,handwriting,marked,stats,empty-stats,settings,outline,menu}.png` | `-dark` |
| Desktop 1440×900 | `desktop-{memorise,marked,stats,focus-off}.png` | `-dark` |
| Phone 390×844 | `phone-{memorise,marked,stats}.png` | `-dark` |

## What changed, and why

* **The essay is the hero.** One centred column (740 px measure). The sentence is set in Newsreader at 24–34 px
  depending on the screen; the answer is a big, quiet page (a third of the screen tall) with a hairline border and
  no glow. The current chunk is marked with an accent underline instead of a blue box; earlier words are grey, the
  coming words faint.
* **Navigation recedes.** On iPad and phones the library and pages live in a sheet behind the menu button; on a
  computer with a mouse and a wide screen (1280 px+) the same panel is a quiet docked column, which can be hidden
  (remembered). No icons on rows, no beta pill. Pages: Memorise, Stats, Rubric guide, Settings, How it works.
* **Modes have one home**: the mode switcher in the header (`#modeBtn`). Three real modes with one line each on what
  they do, and one quiet line: "More ways to practise are on the way." A new mode is one `MODES` entry in
  `js/shell.js` plus one `.mopt` button; the palette picks it up.
* **The sentence map is a strip**, one tick per sentence grouped by paragraph (learnt in the accent, the current one
  in ink), with "Paragraph 2 · Sentence 4 of 14" and "% memorised" under it. Tapping it, or Outline in the header,
  opens the **full outline as a sheet**: every sentence in full (no "…"), tap to go there. Sentence map on by default
  is unchanged (settings v3 migration); it can still be switched off under View.
* **Typography instead of labels.** Two typefaces, a short scale (13/15/17 UI, 20/28/40 headings, essay sizes),
  sentence case everywhere (the guide and dialogs' small caps are gone too), Inter's tabular figures instead of mono.
* **One accent** (ink blue) on warm neutrals. Green / red / amber appear only in marking. Shadows only on things that
  float. No gradients, glass, pills or tile grids.
* **The dock is labelled**: Back, Paragraph, Essay (both hold-to-peek), Hint, Skip, (Shortcuts on keyboards), and
  Check. Every target is 44 px or more on touch; on narrow screens labels sit under the icons. After marking the dock
  shows only Back, the result, and what to do next (Retry / Next / Continue).
* **Stats is a typographic page**: one big serif number, three facts beside it, a sentence that says what it means,
  then a hairline bar per paragraph. Figures with no data yet are left out; when nothing is there the page says why
  ("No attempts yet. Check your first answer and…") instead of showing dashes. The ring chart and tiles are gone.
* **Don** lives in the margin beside the essay and hides where there's no margin (portrait iPad, phones); while
  handwriting he shrinks into the corner.
* **Light theme first**, with a proper dark theme and high contrast for both. Reduced motion is respected.
* **Intro**: about 1.3 s, typographic: the wordmark in the essay serif rises letter by letter, one line of copy, a
  hairline runs across, the curtain lifts. Only on a first visit or after 6 hours away, never on a quick reload, never
  with reduced motion or lighter visuals; a tap or key skips it (`js/intro.js`).

All ids, settings, shortcuts and features the tests rely on are kept (`#btnSettings`, `#btnPanels`/`#mFocusBtn`,
`#map .dot`, `#queue .q`, `#chip`, `.tab[data-view=guide]`, Arcade, tap-to-pick, handwriting, palette, sync…).

## Glitches found and fixed

1. **Double tap on Skip or Back moved two steps.** Both now ignore a second press within 320 ms.
2. **Double tap on Check landed on Retry / Next.** The result buttons take Check's place, so the second tap of a
   double tap retried (wiping the marking) or skipped ahead. Result buttons ignore a tap within half a second of a tap on Check;
   a held Enter key no longer repeats Retry / Continue.
3. **Re-picking the current mode threw away the answer being typed.** It now keeps it.
4. **First visit: the intro couldn't be tapped away**, and taps fell through to the welcome dialog underneath: the
   dialog code made everything else inert, including the intro. The intro is now exempt.
5. **An empty library crashed on load** (sample deleted and no essays, e.g. after damaged storage). The sample comes
   back instead.
6. **iPad zoomed in when the answer box got focus**: the hidden input had the default ~13 px font. Now 16 px.
7. **On-screen keyboard hid Check and the line being typed.** iPadOS shrinks only the visual viewport.
   `js/viewport.js` puts the dock on top of the keyboard, keeps the caret in view after every key, makes the hidden
   input follow the caret (so Safari's own scrolling targets the right place), and fits dialogs above the keyboard.
8. **Flash of the light theme on dark iPads** (and a text-size jump) before app.js ran. `js/theme-boot.js` sets
   theme, text size and sidebar state in `<head>`, before the first frame.
9. **Layout shift on load** (measured CLS 0.054 on iPad): the header, prompt and dock filled in after the first
   paint. The frame now waits (hidden, a fraction of a second, with a 2.5 s safety) until it's filled in.
10. **Back button / iPad back swipe left the app** from Stats or the Rubric guide. Views are history entries now
    (`#stats`, `#guide` also work as links).
11. **The menu sheet stayed open over the essay after rotating or resizing Split View.** It closes on a width change.
12. **The handwriting download bar covered the header** (essay name and menu). It now runs along the bottom edge.
13. **The narrow-screen sentence map was one big button with dots too small to tap**, and the outline rail
    duplicated it with truncated text. Replaced by the strip and the on-demand outline sheet.
14. **Don floated over the answer box** and his close button sat over content on touch screens. See above.

## Tests

`tests/e2e/workspace2.spec.cjs` (iPad viewports with touch and an iPad user agent): layout and tap targets, sheets
and the mode switcher, outline navigation, rotation / resizing / Split View sizes (1366 down to 320 px), the
on-screen keyboard (simulated visual viewport) for the answer and for dialogs, handwriting palm rejection and Pencil
after rotation, every route and mode switch with Back / Forward and deep links, rapid double taps, a 308-sentence
essay, an empty library, empty and filled stats, the intro rule and tap-to-skip (also over the first-visit dialog),
the update banner, theme before first paint, layout shift, phone and desktop basics. One existing handwriting test
was updated for the loading bar's new place.

## Files

* `app/css/app.css` design system, frame, study screen, outline sheet, dialogs, handwriting, intro
* `app/css/views.css` Stats (rewritten), guide, dialogs' content, sentence-case overrides
* `app/js/shell.js` navigation, mode switcher, outline sheet, Stats tabs, palette
* `app/js/boot.js` views as history entries
* `app/js/theme-boot.js` first paint (theme, text size, sidebar) · `app/js/intro.js` intro · `app/js/viewport.js` keyboard
* `tools/shots.cjs` the screenshots in this folder

## Handwriting from the main site

Main's newer handwriting is in: on by default on any tablet (iPad, Android tablets, Windows/Chromebook tablets in tablet
use, or a remembered pen), a switch everywhere else (Settings > Study "Write answers by hand", the mode switcher, the ⋯
menu, the palette; not offered on phones unless it's on). Fingers draw until a pen is seen in this visit, then palm
rejection; very large touches never draw. Samples stay on by default on the beta. Screenshots:
`ipad-landscape-handwriting.png`, `ipad-portrait-handwriting.png` (and `-dark`).

## Polish pass

Before/after screenshots are in `polish/` (`before-*.png`, `after-*.png`, taken with `node tools/polish-shots.cjs`).

* **Light theme like the original site**: cool sky-tinted paper (`#f4f9ff`), white surfaces with a cool hairline, sky
  blue as the one accent (`#0ea5e9` for marks, `#0369a1` for text and the primary button), and a faint static sky glow
  with the original's masked dot grid. No animation; off with high contrast or lighter visuals switched on. The dark
  theme keeps its look with a matching sky accent.
* **Key hints**: one key-cap style for every shortcut (Check, Next, Retry, Skip, the sidebar search, the palette footer,
  tooltips, the shortcuts list), separated from its label and never squashed; hidden on touch screens.
* **Check** reads as the primary action when enabled; disabled, it's a pale sky version of itself, not grey.
* **Command palette (Ctrl/⌘ K)**: centred over a clear backdrop, a fixed height that never jumps, a short list first
  (Recent, Suggested, Essays), then matches with the typed letters marked, one quiet detail per row, and key hints in
  the footer. On touch it's a tappable sheet with big rows and Cancel; on phones it opens from the top.
* **Don** lives in the bottom-left corner, above the dock and beside the essay column; his bubble opens upwards from the
  left and never covers text (hidden on wider pages and while handwriting).
* **Toasts** have one place: under the header, centred on the page, clear of the dock, the palette and Don.
* **Dialogs** stand apart from the page: a stronger backdrop and a lifted sheet in both themes.
* **Sentence-map strip** has a visible track in dark mode.
* **First-load sidebar glitch** (the menu sheet caught half-way across the page): the sheet only animates when it's
  tapped open or closed, never on the first frame, a resize or a rotation.
* **Live stats where you practise**: an optional line under the position (wpm, match, run of passes, time this
  session), from View > Live stats or the palette, remembered; on by default on wide screens only. Stats > Live became
  **This session**, a summary that makes sense afterwards. The compact Progress / Live / Memory / Recent cards still sit
  in the right column on wide screens with Focus off and in the outline sheet; full versions are on the Stats page.
* **% memorised** no longer drops when you go Back into a learnt sentence and pass a chunk there (the partial credit for
  the sentence in progress was being replaced).
* **Focus** has its moment back: a soft light follows the pointer over the switch, and turning it on sends two thin sky
  rings out and a quiet "Locked in". No blur, no loop; skipped with reduced motion or lighter visuals.

Tests: `tests/e2e/polish.spec.cjs`.
