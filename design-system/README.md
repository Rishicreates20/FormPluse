FormPulse counts reps and checks form from a camera, on the device. Its interface reads like precision sports telemetry: an obsidian and alabaster base, JetBrains Mono numerals that never jitter, Aeromove for every label, title and sentence, a Gopron Italic wordmark, and color that appears only when the body does something. Build every screen from these tokens and the eight primitives on `window.FormPulse`; never bring back the neon-lime template look (oversized glowing buttons, thick tinted banners, hollow stick figures).

## Content fundamentals

Write terse gym telemetry, not an assistant talking. Labels and measurements; no conversational sentences, no "we", no "please", no exclamation marks, no emoji.

- **Live cue:** `CUE · Joint N° (limit N°)` or `(target ≤ N°)`. The cue is a 2-3 word uppercase imperative; the detail is the measurement that triggered it. "CHEST UP · Torso 52° (limit 45°)", "SINK LOWER · Knee 104° (target ≤ 95°)", "PUSH KNEES OUT · Knee cave detected".
- **Framing:** instruction, em dash, reason. "Step back 1 m — Ankles clipped", "Ready — Stand tall to lock baseline".
- **Titles:** EXERCISE · SET n · mm:ss. "SQUAT · SET 3 · 01:12".
- **Review rows:** a measured title plus the reps it happened on. "Torso lean > 45° · Reps 9, 10, 11". The one full sentence allowed is the coaching cue under it, in Aeromove: "Brace core and keep chest proud out of the hole".
- **Upload rule:** "Drop MP4 or WebM · Max 10 min · Single athlete". The three constraints are the whole instruction.
- **Privacy is one pill.** "ON-DEVICE · 60 FPS" (`StatusPill`) in the session bar and app bar. Never write a privacy sentence in body copy on Home, Camera Setup, Upload, Settings or Login.
- **Casing:** uppercase for labels, cues, buttons, phases, badges and titles. Sentence case only for coaching cues, settings labels and Home body copy.
- **Numbers and units:** degrees attached, no space: `104°`. Seconds with one decimal: `2.3s`. Clock `01:12`. Rep counts zero-padded: `08`. Use `≤ ≥ ·`, never `<=` or a hyphen as separator. Confidence as `Conf 92%` or CONFIDENCE · 96%.

| Screen | Retired copy | FormPulse copy |
|---|---|---|
| Onboarding hero | "A coach that counts every rep and checks your form. Prop your phone up, start a set…" | Real-time joint tracking. Zero cloud video. Count valid reps, catch form breakdown, and audit ROM set by set. |
| Camera permission | "FormPulse needs your camera to see your movement. We find 33 points…" | Enable camera · 33-point WebGL pose tracking runs locally. Nothing is recorded or uploaded. |
| Framing alert | "Step back about 1 m. Your ankles are out of frame. Waiting for full body…" | Step back 1 m — Ankles clipped |
| Framing ready | "You're in frame. Stand tall to start counting" | Ready — Stand tall to lock baseline |
| Live depth cue | "Lower. Sit back, knees over toes" | SINK LOWER · Knee 104° (target ≤ 95°) |
| Live torso cue | "Rep 10 · Forward lean. Torso 52° from vertical. Keep your chest up." | CHEST UP · Torso 52° (limit 45°) |
| Set complete | "Squat set complete. Today 1 min 12 s" | SQUAT · SET 3 · 01:12 |
| Fault summary | "What to work on: Forward lean — Reps 9, 10, 11 keep your chest up" | Torso lean > 45° · Reps 9, 10, 11 |
| Video upload | "Drop a workout video here. MP4 or WebM, up to 10 minutes. One person in frame works best." | Drop MP4 or WebM · Max 10 min · Single athlete |
| Privacy | Repeated five times across Home, Setup, Upload, Settings, Login | ON-DEVICE · 60 FPS pill, once |

## Visual foundations

### Color

Token names are the spec's: `bg-*`, `border-*`, `text-*`, `cta-primary-*`, `state-*`.

- **Base.** `bg-canvas` is the app background and camera backdrop (obsidian; warm alabaster in light). Cards and summary blocks sit on `bg-surface`; anything floating over video on `bg-surface-glass` with `backdrop-filter: blur(var(--blur-glass))`; the session bar on `bg-bar`. Every surface has a 1px `border-hairline`.
- **Ink.** `text-primary` for headings and every live number, `text-secondary` for labels and readouts, `text-muted` only for disabled states, timestamps and separators.
- **Primary action** is `cta-primary-bg` with `cta-primary-text`: alabaster on obsidian, slate-900 with white in light. Solid, no glow.
- **State colors report biomechanics, nothing else.** Each state has a fill (`state-valid`, `state-warn`, `state-fault`, identical in both themes), a 15% `-soft` fill and a 35% `-border` for badges, and an `-ink` text color tuned per theme.

| State | Trigger | Fill | Text |
|---|---|---|---|
| Tracking | Joint moving toward target | `text-primary` | `text-primary` |
| Valid | Target ROM reached (≤ 95°), clean rep | `state-valid` | `state-valid-ink` |
| Warn | Partial ROM (96°–125°), dim lighting, within 20% of a limit | `state-warn` | `state-warn-ink` |
| Fault | Debounced fault (TORSO_LEAN, VALGUS), held 8 frames | `state-fault` | `state-fault-ink` |

- Never use a state color on buttons, links, headings, illustrations or decoration. The live FaultBanner has its own `fault-banner-*` set (red-950 at 90%, red-500 at 40%) and an amber `warn-banner-*` twin for the depth cue.
- **Themes.** Obsidian (`dark`) is the default. Alabaster (`light`) is for Analytics, History and Settings. The live camera, framing guide and Set Review are always dark: their components set `data-theme="dark"` on their own root.
- **Contrast.** Every `-ink` and `text-primary` / `text-secondary` pair holds 4.5:1 on the grounds its note names, in both themes. The spec's own values that miss are kept exactly and flagged in their notes: `text-muted` (3.9-4.1:1 dark, 2.3-2.6:1 light), `border-strong` (a hairline), and the state fills on alabaster (`state-valid` 2.3:1), so light screens always pair a state fill with a word.

### Typography

- **Numbers: JetBrains Mono** with `font-variant-numeric: tabular-nums` for every rep count, joint angle, timer, score and metric (`rep-hero`, `score`, `metric`, `live-angle`, `tick`, and the angle label on video), so digits never shift width at 60 FPS. **Brand faces** (uploaded font files) for everything else: **Aeromove Demo Regular** for labels, pills, buttons, titles, coaching cues and body text (`--font-sans`); **Rexa Bold Demo** for the Home hero and cover (`display`); **Gopron Italic** for the FORMPULSE wordmark. The demo cuts are single-weight (400): don't ask for bold. Confirm their licence covers the shipped app and that they carry ° · ≤ ≥ before release.
- The spec's six roles: `rep-hero` JetBrains Mono 48/1.0 bold, -0.03em · `title` Aeromove 20/1.25 · `section-header` Aeromove 11/1.4, +0.10em, uppercase · `live-angle` JetBrains Mono 13/1.2 semibold · `body` Aeromove 14/1.45 · `micro-pill` 10/1.2 medium, +0.08em, uppercase.
- Component sizes from the spec's code: `score` 30, `metric` 20, `selector-name` 14, `label` / `data` / `cta` 12, `micro` 11, `tick` 9 (the floor). Home adds `display` 56 (Rexa Bold), `headline` 28 (Aeromove), `lead` 17 (Geist) and `wordmark` 18 (Gopron Italic).

### Spacing and layout

- Tailwind's 4px scale (`space-0_5` 2px through `space-6` 24px; Home adds `space-8`, `space-12`, `space-20`).
- **Live HUD:** SessionBar; the valid-rep MetricTile top-left and phase top-right at `space-4`; the middle clear so the athlete is visible; at the bottom, FaultBanner (only while active), the ROM dock and a full-width END SET, `space-2_5` apart and `space-5` from the edge.
- **Set Review:** one column, 512px max, `space-5` between blocks.
- **Home:** a 1232px column; sections `space-20` apart, each opened by a hairline-ruled head.

### Borders, radii, elevation

Borders, not shadows: 1px `border-hairline` on every card, tile, banner, bar and control; the only shadow token is `focus-ring`. `radius-lg` (8px) for cards, tiles, banners, the dock, buttons and selector cards; `radius-md` for the logo tile and square ghost buttons; `radius-sm` for badges; `radius-xs` for rep bars; `radius-full` for pills, dots and the ROM track.

### Camera overlays

- **Skeleton:** `bone-neutral` limbs at 2px; the tracked lever at 3px in the state color; a 26px arc at the vertex sweeping the interior angle; the readout in a small pill outside the angle; joints as canvas-filled dots with a `joint-ring`. Under 0.6 visibility a landmark is not drawn.
- **Framing guides:** 1.5px dashed brackets in `guide-idle` with a head-clearance tick and an ankle-floor baseline, solid `state-valid` once all 33 landmarks exceed 0.75 visibility. The front view adds a centerline for knee valgus.
- The `overlay-*` and `guide-*` tokens hold every constant; `SkeletonOverlay` and `FramingGuide` read them.

### Motion and sound

Almost no motion: the ROM fill moves over 75ms linear and buttons press to 99%. Faults appear on their 8-frame debounce, not a timer. No entrance animations, pulses or glows; with `prefers-reduced-motion`, footage doesn't autoplay and transitions drop. Optional micro-audio: `rep-tick` (60ms, 880Hz sine) on a valid rep and `fault-thud` (90ms, 220Hz muted pulse) on a debounced fault, ahead of the TTS cue; `FormPulse.engine.playCue('rep' | 'fault')` synthesizes both.

### Focus and states

Keyboard focus is `focus-ring` on every control: a 2px ground gap, then 2px of solid `text-primary`. Outlined controls brighten to `border-hover`; primary goes to `cta-primary-hover`; the selected selector card takes `border-active`. Disabled is 40% opacity.

## Brand mark and iconography

- **Mark:** `logo-mark.svg` (Logos asset group, `BrandMark` component): a 90° bracket for target joint depth with an emerald vertex dot, on a 24px slate tile. Its colors are fixed. Lock it up with FORMPULSE in Gopron Italic (`wordmark`), `space-2_5` apart. Don't recolor or redraw it.
- **Icons:** lucide only, 16px (`icon-size`), 1.75 stroke (`icon-stroke`): Camera, Volume2, VolumeX, Upload, SlidersHorizontal, RotateCcw, Check, AlertTriangle, X. In the app import them from `lucide-react`; the `Icon` component carries the same path data for previews. No emoji, no filled icons. Text glyphs that stay in labels: ■ END SET, NEXT SET →, ·, ≤ ≥ °, —.

## Footage

The Footage asset group holds four H.264 clips with poster frames. Show them in a `ClipTile` on the dark ground, captioned below the picture, muted, looping and pausable. They were tracked with the retired v1.0 OpenCV overlay, which is burned into the pixels; never stack HUD components on them. That overlay is documented in the Legacy section.

## Using the system

- Load `tokens.css`, then `components/bundle.css`, React 18 and ReactDOM 18, then `components/bundle.js`. Components are on `window.FormPulse`; props are in `components/index.d.ts`.
- **The eight primitives** (spec section 04): ActionButton, StatusPill, MetricTile, RomGaugeBar, FaultBanner, RepDepthStrip, ExerciseSelectorCard, VideoTimelineScrubber. **The two screens** (section 07): LiveWorkoutHud, SetSummary.
- The engine (One-Euro filter, joint angles, `SquatFormEngine`, overlay painter, fault labels, `playCue`) is on `FormPulse.engine`; its contract is in the Engine section. `FormPulse.demo` holds a synthetic squat and a 12-rep sample set for previews; never ship it as user data.

## Intentional additions

Beyond the v2 spec, added as decisions:

- Components: `Icon` and `BrandMark` (the spec's icon set and mark as components), `FramingGuide` (the spec's frame-side / frame-front SVGs as one stateful component), `SessionBar` and `SkeletonOverlay` (the HUD's top bar and canvas, reusable on Video Check), `FormDiagnostics` (the Set Review block), `UploadZone` (the upload microcopy), `AppBar` and `ClipTile` (Home and its footage).
- Tokens: per-theme `-ink` text colors for the three states; the amber `warn-banner-*` set for the SINK LOWER cue; `bg-surface-selected`, `bg-bar`, `bg-sunken`, `border-strong`, `border-hover`, `border-active`, `cta-primary-text`, `cta-primary-hover`; light values the spec doesn't give; `focus-ring`.
- Diagnostic labels for the Python engine's other fault codes (FORWARD_LEAN, HIP_SAG, HIP_PIKE, INCOMPLETE_CONTRACTION, ELBOW_DRIFT, BODY_SWING, INCOMPLETE_LOCKOUT, LUMBAR_HYPEREXTENSION).
- RomGaugeBar's track runs 25% past the target so its marker sits inside the bar; the angle arc always sweeps the interior angle.
- The spec's code sets the Set Review title and MetricTile labels in mono at 10px; its typography table sets titles in Geist and section headers at 11px. The table wins here.


---

## Consuming this system (generated — do not edit)

Every path named below is under `project/` in this design system: read `project/api/tokens.md`, not `api/tokens.md`.

`components/bundle.js` defines `window.FormPulse` (19 components); `components/bundle.css` is its stylesheet; `tokens.css` is every token as a CSS variable plus `@font-face` for the fonts. `components/bundle.css` reads its variables from `tokens.css`. The bundle needs react 18.3.1 (not packed in this system: bring your own copy) (`window.React`), react-dom 18.3.1 (not packed in this system: bring your own copy) (`window.ReactDOM`), loaded before it. Build any UI by mounting these components; never hand-build a control or draw an icon the system provides.

- **Standalone page:** inline `tokens.css` and `components/bundle.css` in a `<style>`, then the library files and `components/bundle.js` as classic scripts (a file containing `</style`, `</script` or `<!--` breaks an inline element: write the sequence `<\/style`, `<\/script` or `\x3C!--` in your copy, or load that file by URL).
- **Design canvas:** bring `tokens.css`, `components/bundle.css` and `components/bundle.js` onto the canvas in full, as the canvas type’s design-system components reference says (a server-side copy first where it offers one); in each artboard that uses this system, right after the `support.js` line, load `tokens.css` first, then the stylesheet, then the script; skip the library files (the artboard supplies React); mount with `<x-import component-from-global-scope="FormPulse.<Comp>" …>`.
- **Slides deck, or any surface that cannot run the bundle:** tokens and fonts — the values are on `api/tokens.md`; the deck takes `tokens.json` by file path for its colour pickers, and fonts as “Fonts” below says.

Fonts: one file per family is enough (below: the upright face nearest regular weight; bold and italic synthesize). Fetch it as the fetch column says (Artifact tool `read`, that id or path as `path`), upload it as an asset (`publish`, `file_path`, `asset:true`) and declare it with an `@font-face { font-family: "<family>"; src: url(<uploaded>) }` rule.

- **Design canvas:** bring a font that is kept by id, or was not copied, as for any other page, with its `@font-face` in the artboard after the `tokens.css` link; the linked `tokens.css` cannot load it.
- **Slides deck:** for each family you use in the deck (`faces` holds at most the number of typefaces Slides’ `deck-files.md` gives), install its file with the system and name the path it lands on as that family’s `src` in `project/deck.json` `faces`, under the key in the Slides column. A deck takes a font as a file only under the rule in Slides’ `fonts.md` (no space or leading underscore in its path, for two): any other font, or one kept by id, is uploaded as `fonts.md` says.

| family | file | fetch | CSS | Slides `faces` key |
| --- | --- | --- | --- | --- |
| Rexa Bold Demo | `fonts/RexaBoldDemo-Regular.otf` (weight 400) | `read` the file with `project/` in front |  | `rexa-bold-demo` |
| Gopron | `fonts/Gopron Italic.otf` (weight 400, italic) | `read 70bb7711fa1377de77921f98b60f41d0` |  | `gopron` |
| Aeromove Demo Regular | `fonts/AeromoveDemoRegular.ttf` (weight 400) | `read fd29730ed0b533cb8f2286acbc516d13` |  | `aeromove-demo-regular` |

**Read, per thing:** a component’s props, parts and examples: `api/components/<Comp>.md`; token values: `api/tokens.md`; stored assets and their paths: `api/assets/<Group>.md`. After this README, fetch the cards and fonts you need in ONE message as parallel calls — none depends on another.

**Two rules.** Before you use a thing — a component, a token group, an icon, an asset — read its card from the index below; a value you did not read from a card is a guess. `tokens.json`, `manifest.json` and `design-system.json` are sources for tools: hand them over. `components/<Comp>/README.md` and `assets/<Group>/README.md` are the long-form second read a card links to; `SKILL.md` and `artifact-type/` beside them are authoring guidance, not needed to consume the system.

## Index (generated — do not edit)

**Tokens**

- `api/tokens.md` — Every token: text, fill, border, palette, type, spacing, radius, shadow, blur, icon, overlay. (19.5k)

**Icons and assets**

- `api/assets/Logos.md` — 1 file, by asset id. (1.0k)
- `api/assets/Footage.md` — 8 files, by asset id. (2.4k)
- `api/assets/Legacy.md` — 1 file, by asset id. (1.2k)

**Components** (`api/components/<Comp>.md`, 20; 1 of them showcase pages)

- **Primitives**: `ActionButton` — The one button of the system: primary is the action the screen exists for, secondary sits beside it, ghost is for tools in bars · `StatusPill` — A compact 24px pill of one status: a dot, an uppercase label and an optional mono value, such as ON-DEVICE · 60 FPS, CONFIDENCE · 96%, 3D WORLD · `MetricTile` — A label over a tabular number: the valid-rep readout on the HUD (size="hero"), the phase readout, and the four metrics on Set Review · `RomGaugeBar` — The tracked joint's live angle against its target: label and angle on the left, TARGET on the right, and a 6px track with a target marker · `FaultBanner` — The live cue above the bottom dock, mounted only while a fault has held for 8 frames: AlertTriangle and an uppercase command on the left, the measurement on th… · `RepDepthStrip` — A vertical bar sparkline of the set: one bar per rep, height = depth, with the bottom angle above and the rep number below · `ExerciseSelectorCard` — A full-width row for choosing the movement: name and tracked joint on the left, the target badge and the recommended camera view on the right · `VideoTimelineScrubber` — The Video Check playback bar: rep blocks laid along the timeline, a playhead, and 6px coral fault dots that jump to the fault's timestamp
- **Screens**: `LiveWorkoutHud` — The live workout screen (spec section 07): camera video, skeleton overlay and scrim, SessionBar, the valid-rep and phase MetricTiles, then FaultBanner, the ROM… · `SetSummary` — The post-set review (spec section 07): SET COMPLETE over the title, form score, four MetricTiles, RepDepthStrip, FormDiagnostics, and Save Set / Next Set → · `Homepage` (showcase page) — The Home page, rebuilt from the handoff copy: app bar, hero, footage rail, engine pipeline, thresholds, the two live screens, and video upload
- **Brand**: `Icon` — The nine lucide icons the product uses, at icon-size (16px) and icon-stroke (1.75): Camera, Volume2, VolumeX, Upload, SlidersHorizontal, RotateCcw, Check, Aler… · `BrandMark` — The FormPulse mark: a 90° bracket, the target joint depth, with a 5px emerald vertex dot at its corner, on a 24px slate tile
- **Camera**: `FramingGuide` — The camera-setup overlay from the spec's frame-side.svg and frame-front.svg: corner brackets, a head-clearance tick and an ankle-floor baseline, plus the frami… · `SessionBar` — The bar across the top of the live camera: close (X), the live dot with EXERCISE · SET n · mm:ss, the ON-DEVICE pill, and the voice toggle (Volume2 TTS / Volum… · `SkeletonOverlay` — The canvas drawn over the camera or review video: neutral bones, the tracked lever, the angle arc with its readout, and the tracked joints
- **Set Review**: `FormDiagnostics` — The Set Review list of what went wrong, one row per fault code: a measured title, a one-line coaching cue, and the reps it happened on
- **Input**: `UploadZone` — The drop target for Video Check: Upload icon, "Drop MP4 or WebM · Max 10 min · Single athlete", and Choose file
- **Navigation**: `AppBar` — The top bar of app views (Home, History, Settings): the mark and FORMPULSE wordmark, primary navigation, the ON-DEVICE pill and Start Set
- **Media**: `ClipTile` — A muted, looping footage tile with a mono caption bar: what the clip is, and its frame rate, length and resolution
