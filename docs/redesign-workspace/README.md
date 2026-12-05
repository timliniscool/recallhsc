# RecallHSC redesign: the workspace

A "pro tool" workspace in the spirit of Linear and Things, built for an iPad with Apple Pencil first.
Screenshots are in this folder: iPad landscape 1180x820 (`ipad-landscape*.png`), iPad portrait 820x1180
(`ipad-portrait*.png`), desktop 1440x900 (`desktop*.png`) and phone 390x844 (`phone*.png`), in light and `-dark`,
plus states: marking, recall, handwriting, arcade, outline overlay, sidebar slide-over, palette, settings, stats, guide.

## Why

Students said the old app "looks vibecoded": drifting colour blobs, glass blur, gradients, pill badges and
shadows on every card. This version removes all of them and puts the structure of the task on screen instead:
a navigation sidebar, one writing surface, a tool dock with a single strong action, and an outline of the essay.
The same frame takes every study mode the app will grow into, so new modes are an entry in a list, not a
redesign.

## Navigation model

```
+ sidebar ---------+ header: essay / mode   ¶2  Sentence 4/14  Chunk 2/8 --+ outline rail -+
| Jump to...  Ctrl K|                                                        | ¶1        6/6 |
| ESSAYS          + |   BUILD · CHUNK 2/8                                    |  ● sentence   |
| ◔ Sample     19%  |   [1][2][3]...   steps in this sentence                |  □ current    |
| ○ Mod A       0%  |   The juxtaposition between her glowing appraisal...   | ¶2       3/14 |
| MODES             |   +- answer -------------------------------+           |  ...          |
| Memorise chunks   |   +----------------------------------------+           | (Progress,    |
| Paragraph         |                                                        |  Live, Memory,|
| Full essay        +- dock: back  peek  hint  skip   3/6 words   [Check] ---+  Recent with  |
| Rubric guide      |                                                        |  Focus off)   |
| Soon: recall ...  |                                                        |               |
| Stats · Settings  |                                                        |               |
+-------------------+--------------------------------------------------------+---------------+
```

* **Sidebar** (`aside#side`): the library (every essay with a progress ring, Alt/⌥ 1–9 to switch, Manage),
  **Modes** (Memorise chunks, Paragraph, Full essay, Rubric guide, then "Soon" placeholders: active recall,
  cloze, first letters, spaced review, music quotes), then Stats, Settings, help and the footer links.
  Docked from 1024 px; the header button hides it (remembered per device). Below 1024 px (iPad portrait,
  phones) it is a slide-over with a scrim, and it closes after a pick.
* **Header** (`.top`): the essay (tap to switch through the palette), the mode, and the position in small
  tabular figures. On wide screens Focus adds a live wpm / match read-out; the View menu holds Focus, the rail
  cards, Don and Arcade mode; the ⋯ menu holds the less frequent actions.
* **Canvas** (`#viewMem`): the task label, the steps in this sentence, the prompt (serif), and the answer box.
* **Dock** (`.dock`, sticky at the bottom of the canvas): tools on the left (back, hold for paragraph, hold
  for essay, hint, skip, shortcuts), status in the middle, and one primary button on the right: **Check**
  while answering, **Next / Continue / Retry** after marking (the result sits on its own row above).
* **Outline rail** (`aside#colR`, 1100 px and wider): the sentence map as a tap-to-jump outline (learnt =
  filled, topic sentences round, the current sentence outlined). Below 1100 px it becomes a slim minimap strip
  above the canvas. With Focus off the rail also shows compact Progress, Live, Memory and Recent cards.
* **Stats** (`#viewStats`): Progress, Live, Memory and Deep tabs (the old side panels, full size).
* **Settings**: a split view (section list on the left, detail on the right; tabs on top on small screens).
* **Command palette** (Ctrl K / ⌘K, or "Jump to…"): essays, modes, guide sections, stats tabs, view toggles,
  settings sections, theme and help, with fuzzy matching and arrow-key navigation.

## Tokens (css/app.css)

| | |
|---|---|
| Type | Inter (UI, 11/12/13/14/15/18/24/28), Newsreader (essay text, 26/21), JetBrains Mono (figures) |
| Spacing | 4 px grid: 4, 8, 12, 16, 20, 24, 32, 40 |
| Radius | `--r1` 4 (tags, keys) · `--r2` 8 (controls) · `--r3` 12 (cards, fields) · `--r4` 16 (dialogs) |
| Colour | neutrals + one sky accent: `--accent` #0284c7, `--accent-strong` #0369a1 (buttons, 5.9:1 on white), `--accent-soft`, `--accent-line`; marking colours `--ok`, `--bad`, `--warn`; `--violet` for recall tasks |
| Elevation | hairline borders everywhere; one shadow token `--pop` only for things that float (menus, dialogs, palette, notices) |
| Icons | one inline SVG sprite at the top of `index.html`, 24 px grid, 1.5 px stroke, round caps (`ic('name')` in JS) |
| Motion | transform and opacity only, 140–220 ms; off with reduced motion; lighter visuals stops decorative animation |
| Themes | light, dark (Settings › Display › Theme, or the device), high contrast for both, Arcade (dark + lime, pixel type inside the game card only) |

Targets are 44 px on touch screens (`pointer:coarse`); nothing depends on hover. There is no backdrop blur
anywhere, so it stays smooth on old iPads.

## How a new study mode plugs in

1. **Task builder**: in `js/app.js` next to `drillTask()`, return a task object
   (`{type, text, a, b, T}`, plus a `drill` key). Marking, stats, the dock and the outline work unchanged.
2. **Name and icon**: add it to `MODES` in `js/shell.js` (the palette and the header pick it up) and add a
   `<symbol>` to the sprite if it needs a new icon.
3. **Sidebar entry**: a `<button class="nav" data-view="mem" data-study="yourmode">` in the Modes list
   (or move one of the "Soon" placeholders up). `SET.study` is validated in `cleanSettings`.
4. **Optional chrome**: label it in `renderHead()`/`renderPrompt()`; a mode with its own surface (music quotes)
   can add a view (`#viewX` + `setView('x')`) and reuse the dock and rail.

## Files

* `app/css/app.css` tokens, shell, canvas, dock, rail, dialogs, palette, settings, handwriting, pet
* `app/css/views.css` Stats, Rubric guide and toolkit content, start / library / upload dialogs
* `app/css/arcade.css` Arcade mode
* `app/js/shell.js` sidebar, modes, Stats tabs, command palette
