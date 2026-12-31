# Changelog

Release notes for each `sw.js` VERSION.

## v214

- **The drop set boxes are readable.** The form shared a row with the set's ↘ and × buttons, so the weight was cut off after two digits and Add sat against the reps box. It now has the full width under its set: both boxes grow to fit, with even gaps.
- **3D demos no longer fail with "502".** A demo loads about eight files at once and the PC's server could only hold five waiting connections, so one was sometimes refused. It now holds 128.
- The bar weight editor (Save, Default, Cancel) had the same squeeze and uses the same row.

## v213

- **Settings.** A gear button at the top right of every tab opens a sheet from the bottom of the screen: **Theme** (Auto, Light, Dark), **Glass** (Clear, Regular, Solid) and **Blue** (Deep, Bright, Ice, each with a swatch and its name). A pick shows at once and stays after a restart. The defaults are unchanged: Auto, Regular, Deep.
- If the iPhone has Increase Contrast or Reduce Transparency on, the app is Solid whatever is picked. The Glass row now says so and names the setting; your pick is kept for when it is off.
- The colour around the app (the status bar's `theme-color`) follows a forced Light or Dark instead of the phone.
- **Sync now**: the sheet says when the PC last got this phone's data and has a button that does it now, with the result in words.
- A pick that cannot be saved (full storage) changes nothing and says so in the sheet.
- Every tab opens with its title. On Home the title moved out of the first card; the Workout tab has one now.
- "3D demos offline" and "Licences" moved from the end of Home into Settings.
- New `app/sheet.js`: the reusable sheet (a native `<dialog>`). Close, a tap outside, a swipe down and Escape close it, and the focus returns to the button. New `app/settings.js`.
- At most three things on screen blur what is behind them: the tab bar, the timer and the new button. A toast takes the button's place in that count; an open sheet, or a photo or video, hides all three.
- Design decision: "Settings: one gear on every tab, one sheet".
- Tests: new harness P94 (the button on every tab; each of the nine choices applied, stored and there after a relaunch; bad stored values; Solid forced by the phone; a failed write; sync; the sheet; contrast on it, layer by layer); it fails on v212, and so do the updated P11, P85 and P92. Snapshots unchanged. Evidence: `docs/verification/v213-v213.md`.

## v212

- **More glass.** Cards are now half see-through (they were 72% white), with a bright rim toward the light, a dimmer one opposite, a faint sheen and a soft glow inside the edge. Behind them the ground has colour everywhere: five soft discs over one wash, in stronger blue, coral and sand. Light and dark.
- **The buttons are glass too**: the picked day, session and section, secondary and icon buttons, the shake chips, swap options, the video link and the other quiet controls are a light pane instead of a solid block. Text boxes and selects stay solid, so typing is as readable as before.
- **The phase banner on the Workout tab is a glass card** with the phase's colour on its left edge (`PHASES[].bg` is gone from the data). Warnings, tips, warm-up and drop rows keep their solid tint on purpose.
- The tab bar and the timer are a little clearer, with the same rim. **No new blur**: the same three floating things blur what is behind them, nothing on the page does, and nothing is animated.
- A third glass strength, **Clear**, exists next to Regular (the default) and Solid. The switch comes with the Settings sheet, which is v213 now; the other planned glass versions moved up by one as well.
- The contrast floors are unchanged (4.5:1 text, 3:1 bars and outlines). Lowest text pair: 4.84 in Regular, 4.58 in Clear. The control outlines, the empty bar track and the ground colours were re-valued to keep them.
- Design decision: "More see-through: half-clear cards, a fuller ground, a rim instead of a blur".
- Tests: P62 runs 24 environments (Clear added) with a stricter bound (the darkest and lightest blend of the ground colours; a card with and without its highlights; control glass). P91 adds: no hole in a disc, no drop shadow under a card, every quiet control on control glass, the banner a card in every phase. All fail on v211. Snapshots unchanged. Evidence: `docs/verification/v212-v212.md`.

## v211

- Money tab: a second view, **Statements**, behind a switch at the top. For one month at a time: what you spent, income, savings rate, spending by category beside the sheet's budget ("over" in words), fixed and variable, a typical month with a suggested budget, and the savings plan. It opens on the newest finished month; an unfinished one says "partial" and is left out of every average.
- **One spending figure per view.** The sheet stays the owner of budgets, debts and the month in progress; statements own what was spent in a finished month. The sheet's own total shows up only in one sentence that says how far the two are apart. A category without a budget in the sheet is named, not hidden.
- "This month" (the budget sheet and the car) is unchanged. With the PC off, the last copy stays with its age and the reason; a figure nobody has is a dash, never $0.00. The switch only exists where the PC's statement feed is switched on; the demo has none.
- Tests: harness P93 grew the view and the switch, and P91 checks its cards and inks in every theme; both fail on v210. Evidence: `docs/verification/v209-v211.md`.

## v210

- **Needs a serve.py restart.** The PC can hand the app monthly totals from your own statement downloads: `GET statements.json` reads one feed file a separate program writes, checks it against a closed list of keys (totals per month and category, nothing else) and refuses anything that does not fit, naming the place but never the value. No file, no setup and a broken file are three different messages, never an empty screen.
- The app fetches it when the Money tab opens and keeps the last good copy; it never travels back with the phone's own data. The screen for it comes with v211.
- New server feature `statements` (off unless switched on; the demo has none).
- Tests: new `tests/test_statements.py` (the route, every error, 29 malformed feeds, and that nothing of the feed reaches the mirror, a snapshot, the inbox or a log) and harness P93 (the six failures on the phone; the copy is not in the device push, and would be under a `dj-` key). Evidence: `docs/verification/v209-v211.md`.

## v209

- `local_model.py`: the client that asks the PC's local model without getting in the way of other GPU work (check the card first, everything on the GPU or no answer, unload at the end) moved out of `draft-food.py`, so other programs on the PC can use the same rule. **Nothing changes for meals**: the drafts send the same bytes as before.
- The planned glass versions that are not built yet moved up by three (the Settings sheet is v212 now); notes that name them are updated.
- Tests: new `tests/test_local_model.py` pins every request of a meal draft byte for byte (it passes on v208's `draft-food.py` too) and covers the GPU rule, the failure reasons and the config; `tests/test_draft_requests.py` and `tests/test_server_keeper_gpu.py` pass unmodified. Evidence: `docs/verification/v209-v211.md`.

## v208

- Glass redesign, step 3: **the floating glass tab bar**. A capsule 12 px in from the sides, above the home indicator, with the page showing through it; the selected tab is a bright lens with a filled icon and heavier text (never a colour), and the lens slides to the tab you tap (not under Reduce Motion). The rest timer is glass at rest and a solid accent button while it runs; the toasts and the photo viewer's close button are glass too.
- **Only these few things blur what is behind them**; the cards still have no blur. Solid, Increase Contrast and a browser that cannot blur get opaque bars.
- The four tab icons are redrawn (a house, a dumbbell, a fork and knife, a card).
- The page fades out softly under the status bar and under the tab bar. Everything above the bar (timer, toasts, the end of the page) is placed from the bar's own height, so nothing sits behind it on any iPhone.
- Design decision: "Real glass only on what floats".
- Tests: new harness P92 (contrast over black and over white, where a blur may be, what may be written on it, the ways out, motion, the lens); P41 and P64 updated for the new bar; all fail on v207. Snapshots unchanged. Evidence: `docs/verification/v206-v208.md`.

## v207

- Glass redesign, step 2: **the new look**. See-through cards over a soft coloured ground (three out-of-focus plates: blue, coral, sand), in **light and dark, following the phone**. The beige theme, the serif titles and the bronze accent are gone.
- **The ground** is one fixed element on its own layer: CSS gradients of four token colours, no image, no filter, no blur, never repainted while the page scrolls.
- **Cards have no blur either**: a see-through white (light) or slate (dark) fill at 72%, a bright hairline and top edge. A panel inside a card (the set log, the swap picker, stat boxes, a history day) is a *well*, a lighter second fill; logged sets, meals and weigh-ins are rows under a hairline instead of boxes in boxes. Inputs, buttons, warnings and call-outs stay solid.
- **Three blues** exist as token sets (Deep, the default; Bright; Ice) and a **Solid** theme (opaque cards on a plain ground); Increase Contrast switches to Solid with strong borders by itself. The switches come with the Settings sheet (v212); until then the app reads `dj-ui` (`app/theme.js`, new, in `<head>` so the first paint is already right) and finds the defaults.
- The body map and the strength-rank ramp are mixed from the live accent (`color-mix`), so they follow it. The share card and the 3D muscle colour take the mode in force.
- Fixed on the way: the Money tab's "couldn't read the budget sheet" line stood outside every card (caution ink straight on the page); it is in the first card now. A removed exercise's row is struck through and muted, not faded. The section notes' three-line hint is no longer cut off.
- The upload page takes the new light palette (values only; it shows after the next serve.py restart, which this version does not need).
- Design decisions: "See-through cards on a ground we draw", "Light and dark, following the phone; three blues" (reverses v169's light only).
- Tests: harness P62 rebuilt (18 environments: 2 modes × 3 accents × Regular / Solid / Increase Contrast; the lowest text pair is printed), new P91 (the ground, what stands on it, every rendered ink-on-surface pair, `app/theme.js`) on two small readers, `harness/theme.js` and `harness/dom.js`; both sections fail on v206. Snapshots unchanged. Evidence: `docs/verification/v206-v208.md`.

## v206

- Glass redesign (plan-v206), step 1: **groundwork, nothing looks different.** The accent's tokens are named for their job: `--cy`, `--cy-press`, `--cy-tint`, `--cy-line` (cyan in the first theme, bronze since) are `--accent`, `--accent-press`, `--accent-tint`, `--accent-line` everywhere.
- `cssColor(token)` (`app/util.js`): code that paints outside CSS (the 3D player's muscle colour, the share card's canvas) gets the token's computed colour through one hidden probe element, not the custom property's text, which stops being a colour once a token has a light and a dark value. It replaces `form3dCss` and the share card's own reader.
- Removed: the unused `.btn.danger` rule and the unused tokens `--pu-tint`, `--rd-tint`.
- Tests: harness P62 parses token values by one grammar (hex, rgba, `var()`, `light-dark(a,b)`) and runs its contrast matrix once per mode; new rule 8 (every token is used) and rule 9 (every class in `styles.css` is put on an element) keep the old theme from lingering; `cssColor` is tested with a stub stylesheet. Evidence: `docs/verification/v206-v208.md`.

## v205 (serve.py restart: the `/form-replay/` route)

- The video form check, part 2 (plan-v204): **the annotated replay**. A measured set is drawn onto its own video by the same engine (`form-pose.py render`: the measured side's bones and joints, "Rep n of N" with each finished rep's score, the cue on a dark band at the bottom; ASCII text on see-through bands, readable on any background), scaled to `FORM_CHECK.replayMaxSide` (720) and encoded by ffmpeg (H.264, `+faststart`, CRF `replayCrf` 26), as `<id>.replay.mp4` beside the upload in `private/form-videos/`. The entry carries `video: 'form-replay/<id>.mp4'`; the card shows **▶ Watch the replay** (the lightbox, `playReel`) while the PC keeps it (`keepDays`).
- **Served narrowly**: `GET /form-replay/<id>.mp4` (exact id pattern) maps to that one file, with byte ranges (iOS needs them) and `Cache-Control: no-store`; the upload, the job file and the body points still have no route.
- **An extra, never instead of the numbers**: no ffmpeg (PATH or `private/server.json` `form.ffmpeg`), a failed, empty or crashed render = the entry without `video`, the reason in `form.log` and the job's state row (`replay`, `replayWhy`). A crashed render kills ffmpeg and leaves no partial file.
- **The post-workout summary** gets the day's form checks from the mirror (`dj-formchecks`, newest per exercise, each passing the form check's own validator) as `workout.formChecks` (rep count, score, cue, the median rep's lifting / lowering seconds and range, fade) and one rule: "a form-check number is a measurement of tempo and range, never a diagnosis", mention at most one. No extra Claude call; a broken form config leaves them out with a log line.
- `form_common.median` is public (the summary uses it); the panel rule `rep_at` and the overlay `overlay_doc` are pure and tested.
- Docs: agent contracts §2, §9, §11; operations (ffmpeg, the restart); threat model (the one route); architecture; design decision.
- Tests: pytest `test_form.py` +10 (overlay, panel, the replay name rule), `test_form_worker.py` +7 (the render call, four ways to have no replay, retention), `test_serve_posts.py` +1 (ranges, no-store, every other spelling a 404), `test_summary.py` +5; the venv self-test renders and checks a replay (90 frames, fast-start, no ffmpeg = exit 2); harness P90 (fails on v204).

## v204 (serve.py restart: the form upload route)

- The video form check, part 1 (plan v194-game-3d Part C, plan-v203; owner's go-ahead 12/29 with every default): **"Check my form"** on the cards of the exercises the program maps to a pattern (`FORM_BY_NAME`: curls, rows, pulldowns), shown only when the PC runs it (`SERVER.form`). It picks or films one set's video and uploads it straight to the PC with the exercise, the card's date and slot, the pattern, whether the lift is on hold and `PROFILE.heightCm`; the card says "waiting for the PC" (from `form-state.json`) until the result arrives.
- **Measured on the PC, no model call** (design decision "The form check is measured on the PC, never by a model call"): `form-check.py` (standard library, `WORKERS['form']`, spawned by `serve.py` after each upload) runs `form-pose.py` — MediaPipe Pose 1.5.0 in its own venv `.venv-form` (exact pins in `requirements-form.txt`, CPU, below-normal priority) with the `pose_landmarker_full` model pinned by SHA-256 (`tools/form-model-pin.json`, fetched only from Google's model storage by `tools/form-model-fetch.py`, checked again before every run) — and measures the body points with `form_common.py`: the side the camera sees best; frames with no body, hidden joints or someone else left out and counted; reps by angle zones with hysteresis; per rep lifting / pause / lowering time, range, torso swing (curl: upper-arm swing), cm and m/s from the height; a score against the pattern's checklist (`FORM_PATTERNS`, weights `FORM_SCORE`) and **one** cue (`FORM_CUES`; none on a held lift); fade from the first rep to the last; the rep count against the sets logged that day; the limits written on the card.
- **Fails closed**: too few usable frames or no complete rep = `unreadable` with the reason; no engine, a model that does not match its pin, a timeout, a crash or a result its own validator refuses = "form check unavailable: …"; never a score. A rep whose start or end was not seen is counted as cut, never measured.
- **Private**: videos go to `private/form-videos/` (no GET route), named by the server; every worker run deletes each job's files after `FORM_CHECK.keepDays` (14). The `/upload` page forwards the same fields when opened with them.
- One `form-check` inbox type (`inbox.py` checks it with the worker's own validator); the phone stores `dj-formchecks` (newest 50), replacing its pending record by id.
- Owner: `PROFILE.heightCm: 168`, `SERVER.form`, `FORM_BY_NAME` for 7 exercises (private). Demo: Barbell Row, Pull-up.
- Docs: agent contracts §2 + §11 + §5, operations (install, model fetch, self-test, `form.off`, logs), design decision, architecture, data contract, threat model. `tools/audit-public.sh` expects the form check's files and forbids its venv, model, uploads and state; CI audits `requirements-form.txt`.
- Tests: pytest `test_form.py` (analysis on synthetic body points), `test_form_worker.py` (the worker with a fake engine, the fetch tool with a fake download, and the real engine's self-test where `.venv-form` exists), the form upload in `test_serve_posts.py`, `test_inbox.py`, `test_upload_page.py`, `test_dependencies.py` (exact pins, audited); harness P89 (fails on v203), private section 62. The source-walking tests read git's file list (`repo_python_files`), so the venv's third-party files are never scanned.

## v203

- The 3D form demos, part 4: **mistakes, muscles, and our own exercises**. Under an open demo, **Good form** plus one chip per common mistake from the catalogue entry (e.g. "Elbows flare out"): a mistake chip makes the body do it wrong and marks the spot; **All muscles** plus one chip per muscle worked: a muscle chip lights that muscle alone (a tap on the body picks one too). Every chip is a button whose text says what it shows, with `aria-pressed`, and a line under them says it in words ("Showing the mistake: Elbows flare out (the spot is marked on the body).") — never colour alone.
- **A custom exercise can have a 3D demo**: the new-exercise form and its Edit gain "3D demo (optional)", a search over the demos the PC installed; the pick shows by name with "Remove the 3D demo". Stored as `form3d` (a catalogue id) on `dj-user-exercises`. Walked through every consumer: `validUserExercise` (the one validator: form, edit, inbox, loader), `userExRow`, `exLibrary`, `updateUserExercise` (an edit that names none keeps it), the `exercise-update` inbox handler (`null` clears it), `inbox.py` (the shape from `SHARED.FORM3D_ID_PATTERN`; with the pack fetched, an id of the pinned catalogue), the CSV export (last column "3D demo"), `form3dId` (after the program's map), and `tools/form3d-fetch.py` (reads the mirror, never writes it, fetches the id). The phone needs the PC to fetch a new pick: run `python tools/form3d-fetch.py --update-pin` after it syncs.
- Not built (plan's "(b)", owner's default): authoring brand-new movements (e.g. the Spanish squat) with upstream's generator.
- Docs: data contract, agent contracts (`exercise-update` `form3d`), architecture.
- Tests: harness P88 (21 checks; fails on v202), pytest +4 (`inbox.py`: a non-id refused twice, an id outside the fetched catalogue refused, `null` accepted; the fetch tool reads a custom exercise's `form3d` from the mirror). Snapshots unchanged on both data sets. Evidence: `docs/verification/v200-v203.md`.

## v202

- The 3D form demos, part 3: **offline**. Home › **3D demos offline** (shown only when the PC installed demos) says how many of this week's exercises have a demo and how many MB they take, and **Download this week's demos** saves them on the phone for the gym's bad signal: a progress line in MB, each file checked against its size, a file already saved not downloaded again, each failed file named with the exercises that need it (the rest are saved), a full phone stopping with "out of space … what is saved is kept", and then the storage line ("This app now uses N MB of the phone's storage").
- **The week is data**: the exercises `dayObj` resolves for the week's day tabs (picks, swaps and the day's own changes included) plus, in an epoch with the session picker, every gym session; the ids from `FORM3D_BY_NAME`. No list in the code. The owner's week of 12/28: 38 demos, 162 files, 22.2 MB.
- **Service worker**: one more cache, `FORM3D_CACHE` = `dj-form3d-` + the pinned commit's first 12 characters (a pytest pins it to `vendor/form3d/pin.json`). The worker still writes no cache: the page fills it on that tap, with exactly the week's files (anything else in it is removed), so the cache never holds more than a week (at most the installed pack). `vendor/form3d/` is answered from it first, else the network unstored; `data/index.json` is network-first and falls back to a saved copy that lists only the demos saved, so with no signal only demos that will open show a button. `activate` keeps exactly the shell's VERSION and `FORM3D_CACHE`; a new pin's cache replaces the old. The shell is unchanged.
- Docs: design decision (offline), operations, architecture, `vendor/form3d/README.md` (re-vendor step 5: the cache name).
- Tests: harness P87 (16 checks; fails on v201: no `downloadWeekDemos`), P60 +8 (the 3D cache; fails on v201), pytest `test_the_3d_cache_is_named_from_the_pinned_commit`, private section 61 pins the owner's weekly pack under the plan's ~40 MB; private 38 maps the new Home line out of its v119 skeleton (backup in `private/snapshots/backup-v202/`). Snapshots unchanged on both data sets. Evidence: `docs/verification/v200-v203.md`.

## v201

- The 3D form demos, part 2: **"3D form" on the exercise cards** (online). A card whose exercise maps to an installed demo shows a "3D form" button right after its diagram; tapping it loads the vendored player into one canvas in the card — the male body doing the movement with the worked muscles in the accent colour, drag to turn it, **Pause / Play** and **Half speed / Normal speed**, and a credit line from `FORM3D.credits`. The button becomes "Hide 3D". The diagram and the video link stay.
- **What maps is data**: optional `FORM3D_BY_NAME` (`{exerciseName: catalogueId}`) in the program file, read once as `PROGRAM_FORM3D`; sanityCheck refuses a name that is no `LD_BY_NAME` exercise and a value that is no catalogue id. The demo program maps 19 exercises; the owner's program maps 55 of its 92 exercises to 54 ids (hand-checked against the catalogue at the pin; the rest — Spanish squat, the sports, the stability-ball series, banded drills, rebound and Bosch jumps, loaded pigeon and the like — have no model and keep their cards exactly as before).
- **What is installed is the PC's**: `vendor/form3d/data/index.json`, fetched once a session (`form3dIndex`); a failed fetch or a wrong-shaped index (another body, a path that climbs, a non-id) means "not installed" until the next launch. A card already on screen gets its button in place when the index arrives.
- **One player at a time**, disposed (and its WebGL context released) when another opens, its card closes, the cards re-render, the app leaves the Workout page or goes to the background; it re-opens on return if its card is still open. Any failure (no WebGL, the import, a download) leaves one muted line "3D demo unavailable: <reason>"; a later tap can try again.
- `tools/form3d-fetch.py` pins a file the demo program needs publicly even when the owner's ids pinned it first, so a clone without `private/` can fetch the demo.
- Fetched: 61 ids (54 owner + 19 demo, 12 shared), 207 files, 27.0 MB at commit `61230a8e997d`.
- Tests: harness P86 (25 checks; fails on v200: `form3dBtnHtml` undefined), private section 61 (the owner's map against the pinned catalogue and the index), pytest +1 (demo files pinned publicly). Snapshots unchanged on both data sets (the harness has no index). Evidence: `docs/verification/v200-v203.md`.

## v200 (serve.py restart: the `vendor/form3d/` tree)

- The 3D form demos, part 1 (plan v194-game-3d Part B, owner's go-ahead 12/29 with every default): the code, the fetch tool, serving and the licences. No card shows a demo yet (v201).
- **Vendored, pinned code** (`vendor/form3d/`, design decision "One vendored module: the 3D player"): the upstream web player of `cihataykas/talktofit-3d-exercises` at commit `61230a8e997d` (MIT), converted from TypeScript to plain ES modules by `tools/form3d-vendor.mjs` (Node's built-in type stripping; nothing installed), and three.js 0.188.0 (MIT; its own files, one import path rewritten in `OrbitControls.js`). `vendor/form3d/pin.json` holds the full commit SHA, three's tarball and the sha512 that upstream's `package-lock.json` records, and a size + SHA-256 for every vendored file; `tests/test_form3d_pin.py` fails on any hand edit.
- **The asset pack is fetched, never committed**: `tools/form3d-fetch.py` (standard library) downloads exactly what the served program maps (from v201: `FORM3D_BY_NAME`) plus the bodies, skin and equipment each clip's header names, from the pinned commit only, into the gitignored `vendor/form3d/data/`, and writes `data/index.json` (what is installed). Every byte must equal its SHA-256 pin; a new pin line is admitted only with `--update-pin` and only when the bytes are upstream's git blob at the commit; a clip's body must match the clip's own `rigHash`. The demo program's files are pinned in `vendor/form3d/pin.json`, an owner's other files in `private/form3d-pin.json` (the public repo never lists the owner's exercises). Files no longer mapped are removed. `--check` verifies without the network. Male body only (owner's default).
- **Serving**: `serve.py` serves one tree deeper than one file, `vendor/form3d/` — at most three segments, no dot names, only `.js` / `.json` / `.bin` / `.jpg` / `.txt` with one `Content-Type` each (a `.html` is a 404) — revalidated (`no-cache`), never `immutable` (the paths do not carry the commit). **Needs a serve.py restart.**
- **Home › Licences**: a quiet line under the Home sections (not a Home section; never remembered open) listing the three credits in words — TalktoFit 3D Exercises (© 2026 Mustafa Cihat Aykaş), gym3d (© 2026 devteamdrew), three.js (© 2010–2026 three.js authors), each MIT — with "Show the licence text" loading the file that ships with it (`FORM3D.credits` in `app/config.js`). The upstream's name is used as a credit only, never as branding (its licence excludes its name and logo). `SHARED.FORM3D_ID_PATTERN` is what a catalogue id looks like (the app, `inbox.py` and the fetch tool read one copy).
- Docs: design decision, threat model (the served tree, the supply-chain control), operations (fetching / updating the pack), README credits, `vendor/form3d/README.md` (re-vendoring). `tools/audit-public.sh` expects the vendored files and forbids `vendor/form3d/data/`.
- Tests: pytest `test_form3d_pin.py` (17: pins, licences, the fetch tool against a fake upstream) and the `vendor/form3d/` cases in `test_public_rel.py`; harness P85 (fails on v199: no Licences line); private section 38 maps the Licences line out of its v119 skeleton (backup in `private/snapshots/backup-v200/`). Snapshots unchanged on both data sets. Evidence: `docs/verification/v200-v203.md`.

## v199

- The game layer, part 5: a fourth collapsed section on Home, **Records** (first of the four; `HOME_SECS` and its remembered open state include it). The summary line reads "50 lifts · 20 PRs".
- **Weeks board**: XP per Mon–Sun week for this week and the 11 before it (`GAME.board.weeks` = 12, never before the first week with XP), each week a row with its XP and a bar, this week marked in words, and this week's place: "3rd best of the last 12 weeks" (ties say "Tied"). With fewer than two weeks: "Not enough history yet to rank this week". The rivals are the owner's own weeks — no fake league.
- **Records ladder**: per lift with an estimated 1RM, its best e1RM, the set it came from and the date, and its PR count; the lift trained last first. Each lift opens to its PRs (newest first) and when it was last trained, and stays open across re-renders (`HIST_OPEN.records`).
- **Share my Forge card**: a 1080×1350 PNG of the level, XP, streak, PRs and every ranked region with its tier, drawn on a canvas in the theme's own colours (read from the CSS tokens with `getComputedStyle`; no colour literal in `app/*.js`), sent to the share sheet with Web Share (a file); where that is not offered, the image opens in the viewer to be saved. Without a canvas the button says so.
- Tests: harness P84 (fails on v198: no board, no ladder); P41 pins four Home sections in `HOME_SECS` order; private section 38 maps the new section out of its v119 skeleton (backup in `private/snapshots/backup-v199/`). Snapshots unchanged on both data sets. Evidence: `docs/verification/v195-v199.md`.

## v198

- The game layer, part 4: **weekly quests**. Three a week on the Progress card, each with its state in words ("Done", "1 of 2") — **Progress**: hit 7 reps (`REP_CAP`) on one of three of the week's main lifts whose target on Monday was "beat the reps" (picked from the week key, never at random; never a held lift); with none, set a PR on a lift not on hold. **Show up**: the streak's own need of planned gym days ("train 2 of 5"). **Look after it**: the Prep / rehab block (the Prep section and the held exercises) on min(its planned days, need) days; in a week with neither, the Sunday weigh-in (`PROFILE.weighInDay`). A done quest pays 30 XP once, on the day it was done; quests are derived for every week since the first logged one.
- **Protein days**: a food day whose meals are all counted (none pending, so no draft) with protein at least `DAY_TARGETS.p[0]` − `PROFILE.verdict.proteinShortG` earns 10 XP. An uncounted day earns nothing.
- `targetFor(name, sk, asOf)` / `lastTopSetByName(name, before, log)` read a target as of a date, so a set that turns "beat the reps" into "go up" mid-week does not change that week's quest. `SECTIONS` marks the Prep block `care: true` (no section name in the game code). `GAME.xp.proteinDay`, `GAME.xp.quest`, `GAME.quest.progressLifts` are checked at load.
- The ledger and the recap name the two new kinds; the Home game cards re-render after every inbox apply (a counted meal can make a protein day).
- Tests: harness P83 (fails on v197: no quests), P80's live check includes the food days; private section 60 pins this week's three quests on the owner's program; private 58 re-pinned (+14 quests, +56 protein days: 6,370 → 7,350 XP, Level 12 → 14; backup in `private/snapshots/backup-v198/`). Snapshots unchanged on both data sets. Evidence: `docs/verification/v195-v199.md`.

## v197

- The game layer, part 3: **moments**. A set logged on the card that sets a PR, a new weight, a level or a rank up shows one dismissable toast saying so in words with its XP ("PR · Barbell Bench Press 200lb×6 · +25 XP", "Rank up · Chest: Tempered (was Wrought)", "Level 13 reached"); the toast is a `role="status"` live region with the update toast's look, and it clears itself after 8 s. Never per set.
- The set that set a PR carries the word-badge **PR** on its line in the card (from the live PR list: delete the set and the badge goes).
- **End Workout recap** under the button: today's XP by kind (the same events as the ledger), its PRs and new weights, the level bar, and this week's training days; ✕ closes it.
- `dj-game-seen` (`{v:1, level, xp, tiers, prs, at}`) is the game's one stored key: what the owner has been shown. Level and tiers are high-water marks and a record's key is what it is (`pr|date|exercise|e1RM`), not the set id, so deleting a PR set and logging it again, or losing and regaining a level, never fires twice. First run (or an unreadable value) seeds it silently and the Progress card says "Your history so far: Level N" — no burst of old celebrations. Records added by the PC (inbox) merge silently. Read as a cache, so it is never quarantined.
- Animations (CSS only, all inside `prefers-reduced-motion:no-preference`): the XP bar grows from the value last shown, a new level draws the medallion's ring and pops the number, a rank-up fades the region in and stamps the tier word, the toast slides in. `--xp-from` is a non-colour token in `:root`.
- Tests: harness P82 (fails on v196: no moments); private section 38 drops the two new empty containers from its v119 skeleton (backup in `private/snapshots/backup-v197/`). Snapshots unchanged on both data sets. Evidence: `docs/verification/v195-v199.md`.

## v196

- The game layer, part 2: **strength ranks** and a **Ranks card** on Home after the Goal card. Each of the 15 body-map regions has a tier — Raw, Ore, Cast, Wrought, Tempered, Forged, Masterwork — from its best all-time estimated 1RM ÷ the bodyweight at the time of that set ÷ its lift's class `top` (tier i at `top × GAME.rank.tierFracs[i]`). The two figures are filled by tier (one bronze hue, paper to deep bronze; the top tier has a second outline), the legend names the tiers, and the figure's label reads every region's tier. One row per region: the tier in words, a bar to the next tier, the set that drives it ("via" a lift that also works it when no primary lift is classed), the next tier's weight × 5 at today's bodyweight, and when it was last trained. Regions with no classed lift logged are Unranked (named, the neutral shade), never the lowest tier.
- Ranks never go down (all-time best). A `TARGETS` hold on the driving lift (or on every classed lift of the region) shows "On hold: <reason> — rank kept" and no next-tier weight.
- Config: `STRENGTH_CLASSES` (the plan's starting table, a game calibration, not population data — the card says so), `RANK_TIERS`, `GAME.rank.tierFracs`, all checked at load. Program data: the optional global `STD_BY_NAME` (`{exercise: class}`, sanityCheck: a program lift with a weight an e1RM can use, a known class); the demo maps its 14 lifts. A custom exercise carries an optional `std`, set by an `exercise-update` inbox entry (`std`, `null` clears it; `inbox.py` accepts it) and kept by an in-app edit.
- `bodySVG(view, clsFor)`: the day map passes its main / also lists as a function (same markup, checked against the old code); the rank map passes the tiers.
- Docs: design decision "Ranks never go down; a hold hides the next-tier number"; data contract (`STD_BY_NAME`, `std`); agent contracts (`exercise-update.std`).
- Tests: harness P81 (fails on v195: no ranks), P53 follows the new `bodySVG` call; pytest inbox `std` cases; private section 59 pins the owner's 15 regions. Snapshots unchanged on both data sets. Evidence: `docs/verification/v195-v199.md`.

## v195

- The game layer, part 1 ("The Forge", plan v194-game-3d, owner's go-ahead 12/29): a **Progress card** on Home under the hero — a level medallion, the XP bar ("806 / 831 XP to Level 13"), the weekly streak with its shields and a small ember that brightens per kept week, this week's training days against what keeps the week, the PR count and this week's XP. Tapping it opens the XP ledger: the last 20 events, each saying why it was earned.
- The game is derived, never stored (`app/game.js`, pure, today is a parameter): XP for working sets (per exercise the first 3 sets earn 10, the 4th 5, the rest 0; at most 240 a day; a warm-up earns 0; a timed rehab hold earns what a heavy set earns), a session (6+ working sets), a PR (Epley e1RM, ≥ 1% over the best before, after 2 baseline dates, at most 12 reps), a new weight (DJ's rule: heavier than every earlier set at 5+ reps, on a lift that ramps), one weigh-in per week (the number never matters), an activity day, and a kept week. Levels: XP to reach L = round(120 × (L−1)^1.6), no cap.
- Weekly streak, never daily: a week (Mon–Sun) is kept at half its planned gym days (from the base epoch in force that week), at least 1. The running week never breaks it; a shield (one per 4 kept weeks in a row, at most 2) covers a missed week; a week with no gym day planned and no training neither keeps nor breaks it.
- Every number is the `GAME` block in `app/config.js`, checked at load: a bad value is a named CONFIG ERROR and the card says the game is off (boot carries on).
- Nothing stored, no migration. Docs: design decisions "The game is derived, never stored" and "Weekly streak, never daily"; architecture module list.
- Tests: harness P80 (fails on v194: the engine does not exist), private section 58 pins the owner's result on a 12/29 copy of his logs. Snapshots unchanged on both data sets. Evidence: `docs/verification/v195-v199.md`.

## v194

- The page no longer bounces when you pull down at the top or up at the bottom (owner's call). `html,body` use `overscroll-behavior:none`; the old `overscroll-behavior-y:contain` stopped scroll chaining but left iOS's rubber-band on the page itself, which showed an empty band above the header. Inner scroll areas are unchanged.
- Test: `tests/test_no_double_tap_zoom.py::test_page_does_not_bounce` (fails on v193).

## v193

- A plate machine's starting weight is program data. The optional program global `BASE_BY_NAME` (`{exerciseName: lb}`, next to `LD_BY_NAME`) gives a plate-loaded exercise its own starting weight. `baseFor` reads the phone's override first, then `BASE_BY_NAME`, then the load type's `base`. The plate panel, its total, the typed-total hint and a logged set's `plates.base` all use `baseFor`. A data file without the global still runs (`DATA_OPTIONAL` in `app/schedule.js`, default `{}`).
- The exercise card says so: on a machine (`machine:true` in `LOAD_TYPES`: sled, belt) whose start is above 0, a line under the target and "last" lines reads "Machine starts at N lb — included in the total". Bars and 0 lb machines show no line. Targets, "last" lines and logged weights were already totals; they are unchanged.
- The plate panel's sum line names the load type ("15 belt/lever + 2×45/side"). It used to say "bar" for every type.
- sanityCheck: each `BASE_BY_NAME` entry must be a program exercise of a plate type, weighing 0..`BASE_MAX` lb. `BASE_MAX` moved from `app/plan.js` to `app/config.js`, so both read one constant. `machine` is allowed only on a plate type.
- Tests: harness P79 (fails on v192), plus a private check for the owner's machine. Snapshots are unchanged on both data sets. Evidence: `docs/verification/v193-v193.md`.

## v192 (upload page part needs a serve.py restart)

- Pinch zoom is off too (owner's call). Every element now has `touch-action: pan-x pan-y` (scrolling only), and the viewport fixes the scale (`maximum-scale=1, user-scalable=no`), in the app and on the upload page. This also stops iOS zooming in when a text box is focused.
- Harness P11's "viewport allows pinch-zoom" check is replaced by checks that pin the decision (`docs/design-decisions.md`, "No zoom").
- Tests: `tests/test_no_double_tap_zoom.py` updated (fails on v191).

## v191 (upload page part needs a serve.py restart)

- Double-tapping no longer zooms the app. `touch-action:manipulation` was only on `html,body`; it is not inherited and iOS picks double-tap zoom per tapped element, so it now applies to every element (`*,*::before,*::after`) in `styles.css` and on the upload page. Pinch zoom still works.
- Tests: `tests/test_no_double_tap_zoom.py` (fails on v190, passes now).

## v190 (serve.py restart for the push cap's source; the value is unchanged)
- Dead code: the one-time `dj-foodlog-imported` migration (the phone's mirror has no such key), the `preset` id a
  shake chip wrote and nothing read, and renderContent's empty-section branch (an empty section has no tab, so it
  was unreachable; it also carried hard-coded routine copy). Snapshots: no change from the branch.
- Escaping: `escHtml` escapes `"` and `'` too (one function for text and quoted attributes; `escAttr` is the same
  for any value), and every exercise card's name goes through it. Snapshot diff reviewed: the only change on both
  data sets is `'` → `&#39;` (renders the same); rebaselined.
- Sync strip: a failed device push is recorded (`push-fail`, never pushed) and shown with its reason (over the PC's
  limit, no answer, or the HTTP status) until a push succeeds; it warns from 70% (`CAPACITY_WARN_FRAC`) of the push
  cap and of the notes archive. The push cap is `SHARED.PUSH_MAX_BYTES`; `serve.py`'s `MAX_BODY` reads it (same 2 MB).
- `serve.py`: the upload page's `\/` (an invalid escape, a SyntaxWarning) is `\\/`; the same bytes are served.
- Decision 13: the old `private/*.bak-*` copies are deleted (backed up first under `private/snapshots/backup-v190/`).
- Tests: harness P78; pytest: every Python file compiles without a SyntaxWarning; the push-cap pin.

## v189
- Module split (pure moves, no behaviour change; snapshots identical on both data sets): `app/util.js` (`$`,
  `escHtml`, `escAttr`, `DATE_RX`, `validPlates`), `app/server.js` (`HAS_SERVER`, `serverHas`, from `food.js`),
  `app/body.js` (the muscle map, from `diagrams.js`, and `mapAlso`, from `schedule.js`), `app/nutrition.js`
  (`dayFoodTotals`, `rngTag`, `dayVerdict`, from `plan.js`). index.html and the sw.js SHELL load them.
- One helper each: `cardId` / `parseCardId` (every card id is built and read by them; `exAt` returns null for a
  picker's pseudo id), `sessOf`, `isTodayTab`, `topSet` (the two top-set reducers), `validPlates` (the two inbox
  copies), `DATE_RX` (eight copies), and `MACROS` in the shared block (four JS copies; `inbox.MACROS` is
  `food_common.MACROS`, pinned to it).
- A13: `SERVER_FEATURES` is the one list of server features. A `SERVER` key off it, a non-boolean flag, or
  `serverHas()` asked about a non-feature is a CONFIG ERROR (a typo used to switch a feature off silently).
- Tests: harness P77; pytest: every `app/*.js` is loaded by index.html and in SHELL; the MACROS pin.

## v188 (serve.py restart; the watchdog's port change takes effect at its next restart)
- `worker_common.py`: the worker registry (`WORKERS`, one line per background worker) and `WorkerPaths` (script,
  state file, lock, poke, off switch and log by one naming rule), one log maker (`make_log`), one `spawn_if_work`, and
  `wake_draft` (moved from `food_common`). `serve.py` iterates the registry: 21 per-worker globals, three log
  functions and three copies of the poke-lock-spawn sequence are gone, and `STATE_FILES` takes every worker's state
  file from the registry. The four workers take their own paths from it.
- Ports and the draft model are owner config: `private/server.json` `"ports": {"serve", "draft"}` and `"draftModel"`,
  defaults = today's values (8000, 11435, `qwen3.8-27b-local`), so the live file needs no change. A malformed entry
  is `FAULT ports-config` in the watchdog (nothing starts), an exit with the reason from `serve.py`, and
  `config-error` in `draft-food.py`. `DRAFT_HOST` / `DRAFT_MODEL` env overrides stay.
- Tests: `tests/test_workers.py` (every registered worker's state file is served and network-only; each worker's
  paths come from the registry; spawns; ports and model; the watchdog).

## v187
- One copy of every constant the phone and the PC scripts both read: `app/config.js` holds them in ONE strict-JSON
  block, `SHARED` (`LOAD_TYPES`, `BW_MAX`, `SECTIONS`, `FOOD_DAY_ROLL_HOUR`, `FOOD_BACKDATE_DAYS`, `NUTRIENTS`,
  `DRAFT_BIAS_MIN_N`, `IMPORTED_KEY`, `INBOX_STATUS_KEY`, `SUMMARY_LIMITS`), bound to the same JS names in the same
  file. `food_common.load_shared()` parses it with `json.loads`; `load_nutrients`, `config_int`, `imported_key`,
  `inbox_status_key`, `summary_common.load_limits` and `inbox.AppRules` read it instead of ten regexes over JS source.
  A broken block reads as missing, so every worker stops with its config error.
- The values Python still keeps its own copy of are pinned to their JS source, one test each
  (`tests/test_shared_constants.py`): draft results, GPU skips, draft hold reasons, the device-id pattern, the inbox
  states, the auto-fill states.
- No behaviour change; the values are byte-identical (checked by evaluating both files). Workers read the file on each
  run, so this takes effect without a restart.
- Tests: `tests/test_shared_constants.py` (new); harness sections 42 and 70 and private §04 patch the JSON spelling.

## v186
- The data files hold data; the engine derives. `TOTAL_WEEKS`, `BUILD_PHASE`, `BUILD_START`, `HOLD_AT_PHASE`,
  `HOLD_END_WEEK` and every phase's date range moved from `data/program.js` to `app/schedule.js`. The Build phase is
  the one with `role:'build'` (it was `/build/i` on the display name, so a rename turned the targets off); the hold is
  named by role (`HOLD_AT_ROLE`). A day rotates through `MON_VARIANTS` because it says `rotate:true` (it was
  `k==='mon'` on the first epoch). A Why body that names a derived value is a function, called at render.
- Routine copy and tolerances that were literals in `app/*.js` are `PROFILE`'s: the default finisher, the weigh-in
  day, the Cardio tab's title, activities and rules title, and the day verdict's slack (5 g protein, +150 / −200 kcal)
  and advice. Each is checked at load (a config error if missing). `GOAL_STR` joins the data contract.
- No visible change: both render snapshots are byte-identical.
- Tests: harness P76; P6 checks its patches still change the hold; private sections 01, 08, 26, 40, 41 follow the
  new names.

## v185
- The phone's Google Sheet sync is removed (plan decision 2): `syncToSheet`, the Sheet URL field and its Home
  section, `apps-script.gs`, and the `server-synced.json` channel (no longer served). It was not configured on the
  phone, and the URL was a bearer credential carried in every device push and dated snapshot. A one-time startup
  migration (`v185-retire-sheet-keys`, recorded in `dj-migrations`) removes `dj-sheet-url` and the two dedup sets.
  End Workout now says "CSV backup saved"; Review meals pushes to the PC only.
- `budget-apps-script.gs`: text it writes that starts with `= + - @` (or a tab / CR) is written with a leading
  apostrophe (`sheetText`), so a note or an agent's name can never run as a formula. **Redeploy the budget script
  (Manage deployments → New version) for this to take effect.**
- `autofill-food.py` refuses a meal name that reads as a formula (`food_common.formula_like`); the numbers still land.
- `serve.py`: `server-synced.json` leaves `STATE_FILES` (takes effect after a restart).
- Tests: harness P75, P24 (sheetText, writeRow), P41 (three Home sections); pytest formula-name tests and
  `/server-synced.json` in the refused list; private §38 updated.

## v184
- Delete and edit by id: weigh-ins by their date (one per date), today's meals by id (`delBW`, `editBW`,
  `delFoodLogEntry`, `editFoodLogEntry`). Before, each row passed its list index, so a sync that added a weigh-in, or
  an inbox delete of an earlier meal, between the render and the tap made it act on another row (the test's parent
  run deleted the 12-20 weigh-in when 12-13 was tapped).
- History days stay open: Workout History and Meal History remember which days are open (`HIST_OPEN`, fed by each
  day's `toggle`), across every re-render. Before, Workout History closed them all and Meal History kept only the
  day a re-date had opened.
- Tests: harness P74; sections 09, 40, 45, 51, 67 call the handlers by id.

## v183
- The workout CSV is a full backup of the training record: new WEIGH-INS, CARDIO and CUSTOM EXERCISES blocks (the
  last one is what makes a set logged under a custom exercise readable). It exports whenever there is anything to
  export, not only when sets exist.
- Both CSVs (workout and food) go through one encoder, `csvText` / `downloadCSV`: a UTF-8 byte-order mark first (Excel
  on Windows read "×", "″" and accented names in the system code page), and a field with a CR is quoted too.
- Tests: harness P73.
Docs: architecture.

## v182
- One workout day with a roll hour: `workoutDayKey()` rolls at `WORKOUT_DAY_ROLL_HOUR` (decision 9: the food day's,
  4 AM). Every workout-side date reads it: sets (`addSet`), the targets' "before today", checkmarks, swaps, day edits,
  custom workouts, session picks, plates, notes and their daily roll, the week and phase, End Workout, the day review,
  the workout summary context and cardio. Before, the workout side rolled at midnight: a set at 00:10 after a late
  session went to the next date and weekday, and the review counted half the session.
- Old rows are not re-dated. `localDayKey()` stays for the car, money, weigh-ins, the inbox ledger and file names.
- Tests: harness P72 (at 00:00 a set files under the session's date and weekday; the review counts both sets; at
  04:00 the day rolls).
Docs: agent-contracts (dates), architecture.

## v181
- A note remembers its exercise: `saveExLog` stores `ex` (what the card showed when the note was written) and
  `noteExercise` prefers it everywhere a note is named (the archive, the CSV NOTES block, the CHECK UNITS flags, the
  PC's workout summary). Before, a note was named by what its slot resolved to later, so a note written on one lift
  and then swapped was archived under the new one. Notes from before v181 fall back to the slot resolution.
- Section notes (slot-less keys) store no exercise.
- Tests: harness P71; pytest `test_a_live_note_is_named_by_the_exercise_it_was_written_on`.
Docs: architecture (note keys).

## v180
- Increments come from the load type: every `LOAD_TYPES` entry carries `inc` (decision 12: +5 for bars, machines and
  per-hand dumbbells, as before; `null` for a box height and the timed holds = never auto-ramps). `TARGETS[name].inc`
  still overrides it per lift. Before, every lift without its own inc went up 5 in its unit: a box jump at 8 reps was
  told to go up 5 inches.
- `TARGETS[name].noRamp: true`: "beat N reps" at the same weight, never "go up", and its seed does not ramp.
- The establish text is built from `REP_CAP` and the new `REP_RANGE` ([5, 6]); the highlighted plate is
  `PLATE_SIZES[0]`.
- Config errors (banner): a type without `inc`, a TARGETS `inc` on a type that never ramps, a non-boolean `noRamp`,
  a `REP_RANGE` that is not below `REP_CAP`, an empty `PLATE_SIZES`.
- Snapshots unchanged on both data sets (no real lift changes its target on the pinned dates).
- Tests: harness P70.
Docs: data-contract (TARGETS).

## v179
- Inbox changes reach open cards without wiping what is typed. A set sent from the PC now shows on the open card's set
  list (before, only the history re-rendered); a swap, day edit or custom workout for today re-renders the day through
  `keepCardState`, so open cards stay open, typed notes and weights stay, and focus returns. A set-entry field on a
  card whose exercise changed is not restored (a weight typed for the old lift is never logged against the new one);
  its note is.
- `keepCardState(render)` replaces `unsavedNotes` / `restoreNotes` (notes only, three callers) for every local
  re-render of the cards too (saving a user exercise, adding to the day or the custom workout, un-adding a card).
- `renderAfterInbox(t)`: the merge's re-renders in one function.
- Cards carry `data-n` (their exercise). Snapshots rebaselined (demo 44, private 109 `data-n` attributes; identical
  once those are dropped); private §1 maps it away (`undoV179CardName`).
- Tests: harness P69 (a modelled DOM rebuild: an inbox set on the open card; an inbox swap of another card keeps the
  open card open, both notes and the unchanged card's weight, and drops the swapped card's weight).

## R1 (no version: nothing the phone loads changed)
- Commit hook, tracked: `tools/hooks/pre-commit` (enable with `git config core.hooksPath tools/hooks`) runs
  `tools/precommit-pii.sh` and `tools/audit-public.sh --staged`, which refuses a staged file outside the expected list.
- `tools/audit-public.sh` gains `--staged` (the hook) and `--tree` (CI: the tracked tree only; the history checks need
  the private pattern list and run locally). One copy of the expected / forbidden lists.
- CI: every action pinned to a full commit SHA (ci.yml and pages.yml); pytest on Python 3.12 with Pillow 13 from
  `constraints.txt`; a Python 3.10 standard-library job (the runtime floor; the two photo-fixture tests skip without
  Pillow); a public-tree job; `pip-audit -r requirements-dev.txt`. No secrets; demo data only.
- Pillow floor `>=13,<14` (dev) and the optional runtime note; `constraints.txt` pins the tested set. One advisory with
  no fixed release (GHSA-rr9w-vmjp-9cg9, ImageMath) is ignored with its reason in docs/operations.md.
- Tests: `tests/test_dependencies.py` (pinned actions, constraints within the floors, every ignored advisory
  documented, ImageMath unused, the hook runs both checks).
Docs: README (setup, PII guard), operations "Dependencies".

## v178
Server (needs a serve.py restart):
- One parse per request: `_rel = public_rel(self.path)` once, and the routes, the file served, its Content-Type and
  its cache headers all come from it. Before, the routes and headers read the raw path, so `/%76ideos/a.html` and
  `/./videos/a.html` passed the allowlist as `videos/a.html`, skipped the video route and were served as `text/html`.
- Live folders serve only their own types (`LIVE_TYPES`: JPEG photos; MP4 / M4V / MOV videos), anything else as
  `application/octet-stream`; videos get the Content-Type of their extension (a .MOV was sent as video/mp4).
  `/upload-video` refuses any other extension with 415.
- `X-Content-Type-Options: nosniff` on every response.
- A `Host` that is not loopback or an allowed origin's host gets `421` before any route (DNS rebinding), logged in
  `serve-error.log` with the refused name.
- Errors that were swallowed (an access-log write, an upload's failure) are lines in `serve-error.log`.
Docs: threat-model §2 / §2b, operations (serve-error.log).
Tests: pytest: the bypass spellings never return text/html (videos and food-photos), the live types and nosniff,
foreign / loopback / origin hosts (GET and POST), the host parser, the video extension list, the error log. The
keep-alive tests send a loopback Host.

## v177
App:
- Correction types for the inbox: `workout-delete`, `food-delete`, `weigh-update`, `cardio-update`, `cardio-delete` and
  `exercise-update`. Each patches or deletes one record by `target`; an optional `expect` {field: value} must match
  the record as it is now, else the entry is rejected (status row) and the record left alone. A delete whose target
  is already gone counts as done. Before, a wrong set, meal, weigh-in or cardio entry could only be fixed by hand.
- `exercise-update` changes a custom exercise (ld / region / regions / rx) or renames: a custom exercise everywhere a
  record names it (sets, custom workouts, day edits, swaps), or sets logged under a name the library never had onto a
  library name — the repair for the rows v176 reported (`renameExercise`, app/schedule.js).
- `food-update` takes `ifPending: true`: it applies only while the meal is still pending (status `superseded` when DJ
  counted it himself).
PC:
- `inbox.py` validates the six new types and `ifPending`; a rename makes its new name a library name for later sets.
- `autofill-food.py` sets `ifPending: true` on every count.
Docs: agent-contracts §2 (six rows, `ifPending`, the `expect` rule).
Tests: harness P68 (new), P54's type count 11 → 17; pytest: one valid example per new type, 10 refusals, the meal
count's `ifPending`.

## v176
App:
- One check for a set, on the card and in the inbox: `validSetInput` (app/plan.js) — the exercise is in the library
  (the program's `LD_BY_NAME` or a custom exercise), a real date, `day` = its weekday, `sets` = 1, whole reps ≥ 1
  (or whole seconds for a timed set), a weight within its load type's new `wMax` bound (signed for bodyweight), and
  `ld` / `unit` from the load type. Before, the card took `parseInt` of the reps box (5.5 became 5) and any weight,
  and the inbox stored what it was sent (sets: 7, no unit, a day that was not the date's weekday).
- The card shows the reason inline ("Not logged: …") and keeps the reps typed. The inbox rejects a bad set with a
  status row (v175); `day`, `ld` and `unit` are derived when an entry leaves them out.
- A set under a name the phone does not know yet waits (status `waiting`) and applies in the sync that brings the
  `custom-session` / `day-edit` entry defining it: the inbox now repeats its pass while entries keep applying.
- Weigh-ins: one `validWeighIn` for the Home box, the row edit and the inbox — above 0, at most `BW_MAX` (moved to
  app/config.js), not after today. The Home box shows why a weigh-in was not saved.
- One-time, logged fill of `ld` / `unit` on old rows (recorded in the new pushed `dj-migrations` key). Rows under
  names not in the library are reported there and left exactly as they were.
- sanityCheck: every load type needs `wMax`; every program exercise needs a load type in `LD_BY_NAME`.
PC:
- `inbox.py` refuses the same sets and weigh-ins: it reads the library from the program the app is served (the
  private overlay when there is one, no fallback), the mirror's custom exercises and any defined in the inbox.
Docs: agent-contracts §2 (`workout`, `weigh` rows, the example), data-contract (`LD_BY_NAME`), architecture.
Tests: harness P67 (new); P66's malformed weigh-in reason; private §38 (the new error line), §50 (the 12/19 sets wait
for their exercises, then apply), §55 (seeds the custom exercise the phone has); pytest: 15 refusal cases, the
library sources.

## v175
App:
- The phone says what it did with each inbox entry. `dj-inbox-status` = `{id: {state, why?, at}}` (applied,
  superseded, waiting, rejected), one row per entry still in the inbox, at most `INBOX_STATUS_MAX`, riding the push.
  Before, the PC could see only "imported or not" from the ledger: a rejected entry and one waiting on a target looked
  the same as one the phone had never fetched.
- The inbox ledger is `{id: the day it was imported}` and is compacted: an id leaves only once its entry has left
  `shared-log.json` and it is older than `INBOX_LEDGER_KEEP_DAYS` (60). A list ledger from before v175 converts on first
  read (every id kept, aged from that day).
PC (no restart needed for the scripts; serve.py's summary spawn check needs a restart):
- `python inbox.py status`: the inbox joined with the phone's rows, ranked rejected, unexplained, waiting, not seen.
  `food_common.ledger_ids` reads both ledger shapes, so pruning keeps working with the new ledger.
- A workout summary counts as done only once its id is in the mirror (the phone's stored summaries or its ledger).
  One that was written, left the inbox and never reached the phone is appended again — the stored entry, no model
  call, at most twice. serve.py passes the same view when it decides whether to start the summary.
Docs: agent-contracts §2 (ledger, status channel, `inbox.py status`), summary state shape; operations; architecture.
Tests: harness P66 (new); pytest: status ranking / exit codes, both ledger shapes, an object ledger still prunes,
the re-send (waiting while in the inbox, same entry, bounded), done when in the mirror, no re-send without the view.
Harness sections that read the ledger use `importedIds()`.

## v174
App:
- Corrupt stored data is quarantined, never overwritten. Root cause: every module read localStorage as
  `try{JSON.parse(…)}catch{return []}`, so a value that did not parse became "empty" and the next save wrote the empty
  list over the real data. Now one storage module, `app/store.js` (`readList`, `readObj`, `readCache`, `keysWithPrefix`,
  `lsSet`), does every read and write: a value that does not parse, or is not a list / an object where one is expected,
  is copied once to `dj-corrupt-<key>-<ms>` (it reaches the PC with the next push), a banner names the key, and every
  write to it is refused until it holds something else. The banner's "Start it fresh" removes it (on confirm, and only
  once the copy is saved). Caches of the PC's state files are never quarantined: the next fetch replaces them.
- Logging a set that cannot be saved (storage full, or the log is quarantined) keeps the reps typed in the card.
- The silent `try{lsSet(…)}catch{}` wrappers around the view, checkmarks, plate picks and the session pick are gone
  (lsSet already reports a full store; anything else should surface).
Tests: P65 (new): a set into an unreadable log, a meal into a food day that is not a list, a weigh-in, an object
record holding a list, one copy across launches, a cache is not quarantined, the quarantine lifts when the key
changes, Start fresh, and a source scan (no module outside store.js parses storage or walks its keys). P16 and P41
follow the module move.

## v173
App:
- New icon files, same three names: the same figure, in Bronze on paper (recoloured from each file's own pixels,
  so the glyph and its edges are unchanged). A phone that already added the app keeps its old home-screen
  icon; it does not need to be re-added.
Server (needs a `serve.py` restart to take effect):
- The video upload page (`/upload`) takes the app's palette (light, Bronze button and progress bar) and prints
  each picked file's name as text (`textContent`), never as markup (S8).
Docs:
- README screenshots retaken from the static demo (fictional data) in the new theme.
Tests: `tests/test_upload_page.py` (new): every colour on the upload page is a styles.css token value, its text
and button meet AA, the status is a word, and the page's own script run under Node with a markup-like file name
keeps it as text.

## v172
App:
- Body map: a third step, "also works", where the day has secondary-muscle data (the other muscles a custom
  exercise names, v153); programme days stay two-step. The figures sit under one image whose label names the
  muscles, with a legend in words underneath ("Main", and "Also works" when it shows). A day with no map shows
  no legend.
- Call-outs (Why, cue, note, the phase banner) are one family: a tint, an edge and a 3 px left rule, body-colour
  text. The toast has an accent left rule; the rest timer is paper at rest and the accent while it runs, and it
  now sits above the nav plus the home indicator; the page ends far enough down that the last card scrolls
  clear of it, and a toast shows above it.
- Banners: a config error uses the same `.banner` class as the other alerts (no inline style).
- Money calendar: its marks are classes; spending on an off day is olive, solid-edged and shows "!" before the
  amount; an over-budget line says "over". Empty lists ("Nothing logged yet", "None listed") are a dashed box.
- The meal box is three lines tall, so its placeholder is no longer clipped at phone width.
- The second shades and softened inks kept by v168 for a no-change tokenisation are gone; every use names its
  role token.
Tests: P64 (new): the map (two/three steps, legend, label, `mapAlso`), `cfgFail`'s class, the calendar, the
call-outs, the timer/toast/page-end layout, and rule 7 (no second-shade tokens). No harness baseline change.

## v171
App:
- Never colour alone. With Bronze near the muted text and the olive caution ink, every coloured mark now also
  carries a word or a form: a warm-up row has its tint, a dashed edge, a left rule and the words "Warm-up · not
  counted"; a drop is an indented line under a rule that says "↘ Drop"; a flag is a word in a bordered pill; the
  provisional (≈) share of a Today bar is hatched.
- Segmented rows (phase, day, session, section tabs) are one paper track; the picked one is raised, with an edge
  and heavier text, instead of an orange or teal fill.
- The tab bar: stroke icons only (the 💰 became a line icon), and the active tab has a 2 px top indicator and
  weight as well as the accent; it is `aria-current="page"`. Each tab names its page in `data-page`, which
  `navButton` matches (it used to match the text of the onclick handler).
Tests: P63 (new): flags and bars carry words, the warm-up and drop forms, the picked-row form. P41: the nav icons,
the indicator, `data-page`, `aria-current`. P27 and P52 read the new drop and warm-up rows. No harness baseline change.

## v170
App:
- Buttons, inputs and chips are one system. Root cause: every button carried its own inline style (21 of them, plus
  the `INP_STY` / `BTN_STY` constants), so the same role looked slightly different on every card and some were
  green or orange primaries. Now `.btn` with `pri` / `sec` / `ghost` / `danger`, `.iconbtn` and `.inp` are defined once
  in `styles.css`, and the older button classes are listed in the role's rule. One primary colour, Bronze (the
  meals review button is no longer orange). Links and ghost buttons are underlined at weight 700.
- The done circle is 26 px with a 46 px hit area, a strong outline, and a Bronze fill with a cream tick.
- Every control is at least 44 px: swap, remove, move, the set × and ↘, chips, the bodyweight mode buttons (now
  chips: the picked one has the tint and the border), links, picker options. Form controls stay 16 px.
- Type roles on system font stacks only (a serif page title).
- The "Check units" and "Day saved" boxes are `.callout` boxes with a heading word.
Tests: P11 gains the 44 px audit (22 classes read from the stylesheet, every rendered button carries one), the done
circle's size, hit area and tokens, and the underline rule. The harness has `undoV170Classes` for the private v119
byte-diffs. The snapshot baselines were rebaselined after a mechanical review: every changed field equals the old
one with the new class tokens removed.

## v169
App (the re-theme, values):
- Light only, "warm paper" with the Bronze accent. The `:root` tokens take the new palette: paper surfaces, warm ink
  text, Bronze `--cy #7A5426` (press `#5A3D1A`, tint `#EFE3D1`), olive caution `--ye #6A6200`, terracotta `--or #B23A12`,
  cream `--on-accent`, light tints and lines per ink, ink-on-paper diagrams, a paper body map. Every v168 second
  shade points at its role token. The lightbox stays dark on purpose.
- No button is green: the done circle, Save note, the inline-edit OK, the shared button style and End Workout fill
  with the accent. The scanline animation and the body map's glow are gone.
- Chrome: the theme-color meta and both manifests are `#F3EEE4`; the status bar style is `default` (dark text);
  `color-scheme: light`. Whether iOS applies the status-bar change without re-adding the icon is unverified —
  never re-add the icon; a paper strip behind the status area is the fallback.
Tests: harness P62 rules 3–6: the contrast matrix (inks ≥ 4.5:1 as text on every surface and on their tints,
cream ≥ 4.5:1 on every fill, outlines ≥ 3:1), the chrome colours in step, no black-translucent status bar, no green
button anywhere (CSS, style constants, markup, 385 rendered buttons). No harness baseline change.

## v168
App (no visual change):
- Every colour is a token. Root cause: the stylesheet did not theme the app — 44 colour literals sat in
  `styles.css` outside `:root`, others in `index.html`'s inline styles, 28 in `app/*.js` templates and style constants,
  and the phase colours in `data/program.js`, so a re-theme would have meant hunting hex across 10 files. Now
  `:root` holds 62 new role tokens (surfaces, `--on-accent`, tints and lines per ink, `--info`, the nutrient series,
  callout text, alert banners, diagram, body map, lightbox, shadows), each at today's exact value, and every other
  file uses `var(--…)`. `PHASES[].c/bg/bd` and `NUTRIENTS[].col` keep their shape as `var()` strings.
Docs: `architecture.md`, `data-contract.md` (`PHASES`).
Tests: harness P62 (new): rule 1, no colour literal outside `:root` in the stylesheet, the markup (bar the
theme-color meta), the app scripts and the data files, overlay included; rule 2, every `var()` is defined. Proven
unchanged two ways: every reachable render with its `var()`s resolved is byte-identical to v167's, and phone-width
screenshots of a static demo copy are pixel-identical. No harness baseline change.

## v167
Harness only (no app file changes):
- Render comparisons compare structure and text, not styling. Root cause: the P3 snapshot and the private v119
  byte-diffs compared rendered HTML including every inline `style` value, so a pure re-colour failed dozens of
  sections that test behaviour. Now `normRender(h)` in `harness/harness.js` drops every inline style value and keeps
  one thing that is behaviour, whether the element is `display:none`; `sameRender(a, b)` is the one comparator.
  `dropControlFontSize` is gone (subsumed). Styling gets its own rule-based section from v168.
Tests: P3 gains three `normRender` unit checks; both snapshot baselines were rewritten once and the rewrite was
checked mechanically (the stripping applied to the old baseline equals the new one, demo and private). Scratch
mutations: a CSS colour and an inline `plan.js` colour → 0 failures (the inline one failed 4 checks at the parent);
a prescription string and a `display:none` flip → 4 failures each.

## v166
App:
- A day roll moves the Workout tab to today and refreshes the hero. Root cause: the roll (the app left open
  overnight, then foregrounded) cleared yesterday's checks but left the view state (`day`, `sec`) on yesterday's tab,
  and the hero (timeline marker, countdown) rendered once at boot. Now `dayRoll` moves the tab to the new today at its
  default section and saves the view when it was on the old today; a tab picked on purpose stays. The timeline and
  countdown are `renderHero()`, run at boot and after a roll. The foreground handler is a named `onForeground` and
  the re-render list is one `renderAfterRoll()`, which `chk()` also uses; the first tap after midnight on
  yesterday's card moves the tab and checks nothing.
Docs: `architecture.md` (`app/main.js` row).
Tests: harness P61 (new, the clock moved forward in the sandbox): boot on today, roll a day → the tab is the new today
at its default section, the view saved for the new day, the day row and the hero re-rendered; a tab picked on purpose
stays; a foreground without a roll moves nothing; a tap on yesterday's card after midnight checks nothing. No harness
baseline change.

## v165
App (service worker) + PC (`serve.py` names its files by role; same allowlist, no restart needed):
- The shell is fixed per version. Root cause: the fetch handler wrote every shell response it got back into the
  running version's cache as it arrived, one file at a time, so an interrupted background refresh could leave
  files from two versions together (a new `plan.js` beside an old `schedule.js`). Now the install of a new
  `VERSION` fetches the whole `SHELL` fresh (`cache: 'reload'`, atomic: one failure and the old worker stays) and a
  shell request is answered from that cache only, never written back. A shell file missing from the cache comes from
  the network unstored.
- Only the shell and page navigations are intercepted (exact URLs, query dropped). The nine substring
  `includes()` checks are gone: every state file, photo, video and POST goes straight to the network because
  nothing outside the shell is intercepted. An offline navigation, query string included, gets the cached
  `index.html`.
- `serve.py`: `PUBLIC_FILES` = `SHELL_FILES | STATE_FILES | PAGE_FILES`, `PUBLIC_DIRS` includes `LIVE_DIRS`, so the
  PC-written state files are one named set (the same allowlist as before).
Docs: `architecture.md` (Service worker), README.
Tests: harness P60 (new: `sw.js` in a vm with stand-in caches/fetch): the install caches exactly `SHELL` fresh under
`VERSION`; shell requests never `put` and never touch the network; a missing shell file is fetched unstored; state
files, photos, videos, unknown files and POSTs are not intercepted; offline navigations get the cached shell;
activate deletes other versions. `tests/test_sw_registry.py` (new, 4): no state file or live folder in `SHELL`; the
JSON files the app fetches = `serve.STATE_FILES`; the allowlist is exactly shell + state + pages; `sw.js` has no
`.put(` and no `.includes(`. Checked in headless Edge on a static demo copy at a scratch port: the cache held exactly
the 21 shell URLs before and after loading the app, and with the server stopped the app opened from
`/?source=homescreen`. No harness baseline change.

## v164
App:
- The photo queue uploads everything queued during a flush. Root cause: a second `flushPhotoQueue()` call while a
  flush ran got the first call's promise, whose snapshot of the queue predated the photo just queued, and nothing
  ran again, so a meal's second or third photo (or a car fill's) sat "waiting to upload" while online. Now such a
  call sets a "run again" flag and the flush takes another pass over a fresh read of the queue, until a pass ends
  with no new call (checked after its last read, so a call can't slip between the check and the end) or an upload
  fails. Every caller still gets the one promise, resolving with the final counts. A queue error other than "no
  IndexedDB" is now logged to the console (it still counts as nothing queued).
Docs: `architecture.md` (`app/food.js` row).
Tests: harness P59 (new, stand-in queue and upload): p1 uploading + p2 queued + a second call → p2 uploaded,
remaining 0, both callers get the same counts; calls during each pass keep it going; a failed upload ends the run
(remaining 2, one attempt); the next trigger starts a fresh flush. No harness baseline change.

## v163
App:
- Looking at a phase no longer changes the programme's phase. Root cause: one variable, `phase`, meant both "the chip
  I tapped" and "where the programme is", so tapping another phase chip changed every 🎯 target, the workout
  summary's context and the push's `phase` until a reload. Now `progPhase` is set only by `resolveWeek` (boot, day
  roll) and is what targets, the summary context (`phase.i`, each lift's `rx`), the push and the timeline read;
  `viewPhase` is what the chip sets and only the phase row, the banner and the cards' prescription text read it. A
  day roll puts the chip back. While they differ the banner says "Preview — the programme is in <phase>; the 🎯
  targets follow it" with a button back.
- `targetFor(name, sk)` no longer falls back to the viewed section `sec`: callers pass the section (the cards pass
  theirs); omitted means "not a power section".
Docs: `architecture.md` (`app/schedule.js` row), `data-contract.md` (push `phase`), `agent-contracts.md` (context).
Tests: harness P58 (new): for every phase chip, `targetFor` for every `TARGETS` lift (main and power sections), the
summary context's `phase.i`, lifts, rx and targets, the push's `phase` and the timeline marker are unchanged; the chip
and the banner follow the tap, "Preview" only while they differ; the cards show the tapped phase's prescription;
`resolveWeek` ends a preview. The harness epilogue reads `progPhase` (and the old `phase` for the v119 baseline). Public
and private snapshots unchanged (no rebaseline).

## v162
App:
- Assist is a mode, not a typed minus. Root cause: "− assist" put a "-" into a number input, which drops a lone
  "-", and the iOS decimal keypad has no minus key, so on the phone the stored sign depended on a keystroke it cannot
  make (every negative set in the mirror came from the inbox). The bodyweight row's "+ add load" / "− assist" are
  now a two-state control (buttons, the picked one marked, kept across re-renders); the box takes a magnitude
  (`min 0`) and its label and placeholder follow the mode ("Added load (lb)" / "Assist (lb)"); `signedLoad` applies
  the sign in `addSet`. A typed negative is refused rather than guessed. The drop form on a bodyweight set has the
  same control, starting at the parent set's sign, and keeps a typed value across a mode switch. Storage is
  unchanged: one signed number, negative = assist.
Docs: `data-contract.md` (Workout log: bodyweight load sign).
Tests: harness P57 (new): assist + 40 → stored -40 and the row reads "40 lb assist × 8 reps"; added + 40 → +40; empty
→ bodyweight; a typed negative refused; the mode survives a re-render; a drop in assist mode stores a negative (and
after switching the form to assist). Private snapshot rebaselined: the diff was exactly the bodyweight row markup
(26 rows: the label, `min="0"`, the placeholder, the two mode buttons); the private v119 byte-diff section maps the
new control back to the old link.

## v161
App:
- A guardrail hold stays a hold after the lift has history (owner's decision 5). Root cause: the v112 rule "logged
  history beats every seed" returned before the hold branch, so a lift with `TARGETS[name].hold` showed "go up" or
  "beat the reps" from its first logged set and the guardrail vanished. `targetFor` now checks the hold first: with
  history it reads "hold ~<last top weight> · <reason> — keep conservative", without it the seed (or "establish
  light"); never `go-up` / `beat-reps`. The hold ends by removing it from `TARGETS`. The workout summary's context
  reads the same function, so it gets the hold too.
Docs: `design-decisions.md` (A guardrail hold beats logged history), the `TARGETS` comment in `data/program.js`.
Tests: harness P56 (new): for every `TARGETS` name with a hold, no history → its seed; a prior set of `REP_CAP`+ reps
or fewer → still `hold` at the last top weight with the reason in the text; a non-hold lift with the same history
still goes up / beats the reps. No harness baseline change (no pinned snapshot date shows a hold lift with history).

## v160
PC only (no restart: each worker is spawned fresh and imports `food_common`):
- Headless Claude calls are sandboxed. Root cause: `run_claude` set the built-in tools but inherited everything
  else from the owner's own Claude settings - a reviewer's probe saw 76 connector tools (Drive, Sheets, Docs, paid
  image generation) and `permissionMode: auto` in the meal count, and `Read` could open any file. One builder,
  `food_common.claude_command`, now adds to every call: `--strict-mcp-config` (no `--mcp-config`: zero MCP servers),
  `--restricted` (user, project and local settings files ignored; file tools confined to the working directory) and
  `--permission-mode dontAsk`. `Read` is allowed only as `Read(./**)` and the call runs in its one folder: the meal
  count in `food-photos/`, the car read in `private/car-photos/` (its photo paths are now absolute); the summary has
  no tools. `PowerShell` joins the disallowed list. `CLAUDE_TOOLS` names each call's tools (decision 10: the meal
  count keeps WebSearch and WebFetch).
- Fail closed: calls stream their events (`--output-format stream-json --verbose`); an answer whose init event shows
  an MCP server, an `mcp__` tool, a tool the call was not given, a mode other than `dontAsk`, or no init event at all
  is discarded (`ERROR: claude sandbox check failed`) and counts as a failed call.
- `tools/check-claude-sandbox.py [--scope]`: runs the exact argv once per tool set with "Say ok." on the cheapest
  model (and, with `--scope`, a canary Read outside and inside the folder). Run 2026-12-25: all three clean, the
  outside read denied.
Docs: `threat-model.md` §6 rewritten, `operations.md` (The headless Claude sandbox), `agent-contracts.md`,
`architecture.md`, README.
Tests: `tests/test_claude_sandbox.py` (new, 12): each caller's argv carries the sandbox, its tools, the scoped
`Read(./**)` allow rule and runs in its folder; `claude_command` refuses Read without a folder; an answer from a
session with an mcp__ tool, an MCP server, auto mode, an extra tool or no init event is discarded; error results and
plain-text limits stay errors. Existing `subprocess.run` stand-ins now emit the stream (`conftest.claude_stream`). No
harness baseline change.

## v159
Server (restart `serve.py`) + app:
- Restore the phone from the PC. Root cause: data flowed phone → PC only, so since v156 a wiped phone could be
  refused but not repaired. The refused-device banner now shows a restore code (the install id's last 6 characters)
  and a **Restore from PC** button. On the PC, `python tools/device-pin.py --grant-restore <code> [--from <date>]
  [--minutes N]` writes a one-time grant (`grant` in `private/device-pin.json`, default 60 minutes).
- `POST /restore {device}` (JSON + `X-Train-Client`, like every POST) serves the granted install the mirror's `ls`
  (or that day's snapshot's) and the mirror's `seq`, once; `403 {state}` otherwise (no-grant, wrong-device,
  grant-used, grant-expired) with nothing changed. The app replaces its `dj-` keys (keeping its own `dj-device-id`),
  sets `dj-push-seq` last and reloads.
- The pin moves to the restored install on its first push above the served seq that carries a log, not when the
  restore is served: an answer that never arrived must not leave an empty install pinned. Until then that install's
  pushes are refused `foreign-device`, never `stale-seq` (adopting the seq would let its empty store overwrite the
  mirror).
- Works against an older server: `/restore` is a 404 there, and the banner says the server needs a restart.
Docs: `operations.md` (Restoring a phone that lost its data), `agent-contracts.md` §1 and §7, `threat-model.md`,
`architecture.md`, README.
Tests: pytest (7): no grant → 403; another install's id → 403, no client header → 403; granted → 200 once, then 403
grant-used, the empty store's pushes refused foreign-device with the mirror byte-identical, the restored push → 200
and the pin moved; from a snapshot; expired; bad codes and `--show`; an unreadable mirror keeps the grant. Harness
P55 (new): the restored store renders the same day as the source and its next push is seq + 1 with its own id; old
server / no grant / offline / malformed answers change nothing; a full store never sets the seq; the banner shows the
code. P13's banner checks now include the code. No harness baseline change.

## v158
PC (restart `serve.py`: it imports `food_common`) - the app only gets a comment change:
- `inbox.py` is the one writer of `shared-log.json`. Root cause: the inbox was pruned by calendar date with no
  knowledge of whether the phone ever took an entry, and several writers (the scripts and every chat session, by
  hand) did read-modify-write with no lock. `inbox.py add` (CLI for sessions, `inbox.add()` for scripts) takes
  `shared-log.lock`, re-reads, checks each entry against the shapes `app/sync.js` applies (one validator per
  `INBOX_HANDLERS` type; an unknown type, a repeated id or a malformed field refuses the batch), stamps `at` (UTC),
  prunes, writes atomically and reads back. `inbox.py validate` reports problems in the live file without writing.
- Prune rule: an entry goes only when its id is in the mirror's `dj-shared-imported-ids` and its `at` (or, before
  v158, its `date`) is older than `inboxRetentionDays` (`private/server.json`, default 14). An unacknowledged entry is
  never pruned. That setting replaces the three `PRUNE_DAYS` copies (autofill, summary, drafts) and the
  `FOOD_BACKDATE_DAYS < PRUNE_DAYS` config check is gone (a backdated count can no longer be pruned unmerged).
- `shared-log.lock` is an OS lock (`food_common.file_lock`: msvcrt / fcntl), released by the OS when its holder dies,
  so there is no stale lock to take over. `RunLock`'s stale takeover now runs under such a lock: two runs that find
  the same stale lock can no longer both take it.
- `append_inbox` never changes the caller's entries (it stamps copies). Autofill's entry ids use the meal id, not the
  batch index (`u-<stamp>-auto-<meal id>`): two runs in the same second used to mint the same id, and the phone then
  skipped the second count as already imported.
Docs: `agent-contracts.md` §2 (the exact command and an example for a chat session), `operations.md` (The inbox),
`architecture.md`, `data-contract.md`, the `FOOD_BACKDATE_DAYS` comment in `app/config.js`.
Tests: `tests/test_inbox.py` (new, 31): an unacknowledged 30-day-old entry survives; acknowledged old ones are
pruned (by `at`, and by `date` for old entries); an unreadable mirror prunes nothing; the retention setting and its
validation; every handler type has a passing example; 15 malformed shapes refused with nothing written; repeated ids;
the validator types = `INBOX_HANDLERS`; the CLI; 2 processes x 50 appends = 100; two racing acquires on a stale lock
-> one wins; a dead holder's lock file never blocks; a held lock times out. `test_food_common.py`: two runs racing on a
stale `RunLock` -> one wins; `file_lock` is exclusive. No harness baseline change.

## v157
App:
- The inbox import is idempotent and commits per entry. Root cause: "already imported" was known only from the
  ledger (`dj-shared-imported-ids`), which was read as empty when it failed to parse, written once at the end with ids
  added before their data, while most types appended blindly. A dry run on a scratch copy of the real mirror and inbox
  with the ledger removed re-added 13 sets and 87 meals (and 3 drops) before this; it now changes nothing.
- One handler per type (`INBOX_HANDLERS`, `app/sync.js`); `KNOWN_INBOX_TYPES` is its keys (the hand-kept list in
  `app/config.js` is gone). Each returns applied / noop / retry / rejected.
- Every add is "only if absent": sets by id, meals by id across every food day, cardio by id, a weigh-in per date,
  drops once per entry (`dropsFrom` on the set), a swap once per entry (`srcId` on the row) or identical row.
- Per entry: the data write first, then its id in the ledger. A full store or an unreadable stored list leaves it
  unrecorded (retried, never overwritten). A throwing entry is rejected once with a banner; the batch goes on. An
  unreadable ledger stops the import with a banner.
- A failed inbox fetch (HTTP error, malformed file, a throw in the merge) is logged and shown on the Meals tab's status
  strip until a sync succeeds (it used to be swallowed). Offline and a 404 are not failures.
Docs: `agent-contracts.md` §2 (how the phone applies entries), `architecture.md`.
Tests: harness P54 (new): replay with the ledger deleted changes nothing; full store on the data key → unrecorded,
then stored once; one throwing entry in three passes; an unreadable ledger; an unreadable stored list; pre-v157 drops;
the type list = the handler table = the docs table. Existing inbox sections (27, 36, 44, 46, 47, 51, 52, private) stay
green. No harness baseline change.

## v156
Server (restart `serve.py`) + app:
- Device pinning. Each install makes a random id once (`dj-device-id`) and sends it as `device` in the push body
  (payload `v: 3`; the beacon cannot set headers). The PC pins its mirror to the first id whose push is in step with
  the stored `seq` (no `stale-seq` refusal first) and carries a non-empty workout or food log. Any other id, or no id
  once a pin exists, is `409 foreign-device` and `device-logs.json` is untouched. An id refused `stale-seq` while
  nothing is pinned is remembered and refused from then on, so a fresh browser that adopts the stored `seq` can no
  longer replace the mirror (the seq guard used to hand it the number it needed). State: `private/device-pin.json`,
  rules: the new `pin_common.py`; an unreadable pin file refuses every push (`503 pin-unreadable`).
- The app adopts a `seq` only on `stale-seq`. On `foreign-device` it does not retry, pushes nothing more that session
  (no beacon either) and shows a banner that stays: "This browser is not the paired device. Nothing was sent to the
  PC."
- Re-pairing is PC-side only: `python tools/device-pin.py --show | --clear`.
- Works in either deploy order: an old server ignores `device` (so the new app behaves as before), and the new server
  accepts id-less pushes until the phone's first v156 push pins it.
Docs: `threat-model.md`, `operations.md` (the paired device), `agent-contracts.md` §1, `data-contract.md`,
`architecture.md`, `README.md`.
Tests: harness P13 rewritten (it asserted the overwrite as correct): payload v3 with a stable id; `foreign-device` =
one request, no adoption, banner, nothing more pushed; `stale-seq` then `foreign-device`; the paired install still
adopts on `stale-seq`. pytest: foreign id with an adopted seq and an empty store refused byte-identical; no id once
pinned; same id stale / equal; a stale-seen id never pinned; empty install not pinned; food day alone pins; malformed
ids; unreadable pin file; `--show` / `--clear` then re-pin. No harness baseline change.

## v155
Server (restart `serve.py`):
- Dated PC snapshots of the device mirror. Every accepted push is also written, atomically, to
  `private/snapshots/device-logs-<PC local date>.json` (the day's last push wins). The newest `snapshotDays` files are
  kept (`private/server.json`, default 90), pruned by count, never by file age; only that file name is ever pruned.
  Before this the only backup was one `.prev`, rotated on every push, so a second bad push destroyed the last good copy.
- `device-logs.prev.json` rotates by an atomic replace and is skipped on an equal-`seq` retry (which used to turn `.prev`
  into a copy of the current file). An unreadable mirror is never rotated over a good `.prev`.
- A snapshot or `.prev` that cannot be written is a line in the new `serve-error.log`; the push still succeeds, and its
  reply says `snapshot: false`.
- `food_common.atomic_write_bytes` is the one atomic writer (the mirror used its own copy); it and `atomic_write` now
  return False on any `OSError` from the replace instead of raising, as their docstrings said.
App: cache bump only.
Docs: `operations.md` (backups section, `serve-error.log`), `agent-contracts.md` §1, `architecture.md`,
`threat-model.md` (the seq guard orders pushes; it never told devices apart).
Tests: pytest (snapshot per day, prune by count to 90 with a moved clock, `snapshotDays` config, equal-seq `.prev`,
unreadable mirror, failed snapshot → log + 200, snapshots never served, `atomic_write` never raises). Matrix:
`docs/verification/v155-v159.md`.

## v154
App:
- Cache bump only, so the phone picks up a private data fix: the "3+3" shake chip is now "3+2" (3 scoops of whey
  + 2 of creatine; same macros, since creatine has none). Its preset id is now `shake-3-2`.

## v153
App:
- Tag a new exercise with the muscles it actually works. The body map has a rear-delt region (`deltR`, "Rear delts",
  on the back view where the front delts sit on the front), and the program's "Rear delts" tag moved out of Upper back
  into it, so Face Pull's primary region is now the rear delts (its "Rotator cuff" keeps it in Upper back too). The
  demo data also gained Adductors and Calves: every body-map region now has a `MUSCLE_GROUPS` entry, and sanityCheck
  fail-louds on one without (the new-exercise form could not tag it).
- The new-exercise form has "Also works (optional)" checkboxes: the other muscles, stored as `regions` on the
  `dj-user-exercises` row (never the main muscle; ticking it again changes nothing; none ticked stores nothing).
  `regionsOf` returns the main muscle then these. They weigh as a program exercise's later tags already do: the
  exercise joins those muscles' same-muscle swap lists, after the exercises whose main muscle it is, while a custom
  workout's body map still lights main muscles only.
- Edit one of your own exercises: an "Edit" beside it in any picker list (search, "All exercises", same muscles, added
  last time) and "Edit <name>" in the ⇄ picker of a card holding one. It changes how it's loaded, the main muscle,
  the others and the sets × reps note, in place (`updateUserExercise`, validated by `validUserExercise` against every
  other exercise). The name is locked (sets, targets, swaps and custom workouts key by it), `at` and `hidden` stay,
  `edited` is stamped; sets already logged keep the load type they were logged with. The day re-renders, unsaved notes
  kept, and the form says what was saved.
- One row builder, `userExRow`, for the form, the edit and the inbox; `saveUserExercises` moved next to the loader.
- Inbox: `custom-session` and `day-edit` take `regions` on an exercise they define (bad `regions` refuse the entry). A
  definition for a name the app already has is still ignored: the inbox never re-tags an exercise.
Docs: `data-contract.md` (`MUSCLE_GROUPS`, `regions`, Edit), `agent-contracts.md` (`custom-session` / `day-edit`
`regions`), `architecture.md`.
Tests: harness P53 (new), private §56 (DJ's 12/24 Rear Delt Fly, stored as Front delts with four sets: the Edit re-tags
it Rear delts + Upper back, the sets and the 70 lb × 6 top set still resolve, and Face Pull and the fly offer each
other first). Demo and private snapshots unchanged (no rebaseline): the body map is not in the snapshot, and the form
and the Edit only render on demand.

## v152
App:
- Log a warm-up or hold set without it counting. Every exercise card has a "Warm-up" toggle under the set input (it
  turns yellow while on). On a reps exercise a select picks reps or seconds, so a static hold with a plate before the
  working sets logs as e.g. +25 lb × 35 s; a timed hold's warm-up is always seconds. The set is stored with `wu: true`
  and the toggle goes back off after it, so the next set is a working set.
- One rule, `isWorkSet(e)` (`app/plan.js`): a warm-up is never the top set or the target (`lastTopSetByName`, so a
  heavier or longer warm-up can no longer become "beat 35 reps"), never the "last" line (a session with only a
  warm-up is not the last session), never takes drops (no ↘, the form and the inbox refuse), never prefills the typed
  total, and is never counted: the set list numbers only working sets ("Warm-up", "Set 1", "Set 2"), and the stats
  line, the history, End Workout and the day review read "5 sets + 1 warm-up". The history lists it as
  "warm-up +25lb×35s". An entry without `wu` is a working set, so no migration.
- The workout CSV gains a "Kind" column at the end ("work" / "warm-up"); `apps-script.gs` v6 writes the same words in
  a "Kind" column after Drops (needs a redeploy: Manage deployments → edit → New version, which keeps the URL).
- Inbox: `workout` takes `wu: true` (its drops are dropped with a console error; a `wu` that is not a boolean is not
  logged); `workout-update` takes `wu: true` / `false` / `null`, checked before anything changes (a malformed `wu`, or
  making a set with drops a warm-up, changes nothing); `workout-drops` ignores a warm-up.
PC:
- `summary_common.is_work_set` (the PC's copy of the rule) and `work_sets_on`: `minSets`, the summary entry's `sets`,
  the past sessions of a lift and the dates trained count working sets only. A warm-up row in the context is marked
  `warmUp: true` (never with drops) and brings one "Warm-ups" rule into the prompt; no warm-up, no rule.
Docs: `data-contract.md` (warm-up sets), `agent-contracts.md` (`workout.wu`, `workout-update.wu`, `workout-drops`, the
summary's counts), `architecture.md`.
Tests: harness P52 (new; P27 now finds the Drops column by its header), private §1 maps the new toggle row out of the
v119 byte-diff, private §55 (the 12/24 back-extension hold replayed as an inbox warm-up: the top set stays
+25 lb × 12); pytest for `is_work_set`, `minSets`, the context rows and the prompt rule, the summary entry's count.
Snapshot rebaselined (demo and private): the only difference is the toggle row on each card — the new snapshot with
every `wurow` removed is byte-identical to the old one.

## v151
App:
- Log a meal for an earlier day. The Log a Meal card has a day picker under the meal box: "Today · Fri, Dec 25",
  "Yesterday · Thu, Dec 24" and the days before it, back `FOOD_BACKDATE_DAYS` (new in `app/config.js`, 7, validated;
  no future day). A past day turns the picker yellow and the buttons read "✓ Log for Tue, Dec 22" / "✓ Add meal to
  Tue, Dec 22". Text meals, staged photos, meal groups and shake chips all land under the picked day (a queued photo
  uploads with that date); the picker goes back to today after every add and on the food-day roll. A past-day meal
  shows in Meal History, so the card says "Added to Tue, Dec 22 (Meal History) · Move to today".
- Re-date from a row: a Day select in a today meal's edit form, and "↔ day" on Meal History rows. Both wait while the
  meal's photo is still uploading ("after the photo uploads"), the same rule as the inbox.
- One mover, `moveFoodEntry` (`app/food.js`), for the inbox's `food-move` and the app's controls (the destination is
  written first, so a full store can never lose a meal). A `food-move` whose meal the owner already re-dated is now
  marked imported as superseded (the phone's day wins) instead of retrying forever.
- A meal moved by the PC keeps `moved: {from, why}` and its row reads "moved from Thu, Dec 24: “this was Tuesday” ·
  Undo"; a day the PC refused keeps `dateNote` and reads "day not changed: … · Change day".
- Fixed: adding a photo to an existing row filed the upload under today's date even when the meal sits on another day.
PC:
- `autofill-food.py` honours a day the description states. Each meal line names its food day and logged time with the
  weekday (`food day: Thu 2026-12-24 | logged: Thu 2026-12-24 13:05 local`, the zone behind a `local_tz()` seam), and
  the model may answer `day` + `dayQuote`. `food_common.resolve_stated_day` / `resolve_stated_days` check it and fail
  closed: the meal must still sit on its logged food day (a day the owner picked or moved wins), the day is earlier
  and within `FOOD_BACKDATE_DAYS`, the quote is in the description and names exactly that day (a weekday, one typo
  allowed in a full name; yesterday; a month and day), a relative word logged between midnight and the roll hour is
  ambiguous, and a group's photos agree. A passing day writes a `food-move` (`why` = the quote) and then the count
  dated to it; a refused one still counts the meal, with `dateNote`. Both are logged in `autofill.log`.
  `FOOD_BACKDATE_DAYS` must be below `PRUNE_DAYS`, else `config-error`.
- `food_common`: `config_int`, `load_food_roll_hour` (moved from `summary_common`, which now imports it),
  `load_food_backdate_days`, `food_day_of` (now shared, mirrors the phone's `todayKey()`).
Docs: `agent-contracts.md` (`food-move.why`, `food-update.dateNote`, the stated-day rule), `data-contract.md`,
`architecture.md`.
Tests: harness P51 (new), private §38 (the picker markup mapped back to v119), private §54 (the real 12/24 meal
replayed through `autofill-food.py` and the phone); pytest for the stated-day table, group agreement, move-then-update
order, the bound-versus-`PRUNE_DAYS` config error and the prompt's weekday and local time. No snapshot change.

## v150
App:
- Log a gas fill or an odometer reading by photo on the Money tab (with `SERVER.car`): **⛽ Log a fill** ·
  **🔢 Odometer only** · "Type it instead". Picked photos are staged (nothing created or pushed): the date comes from
  the earliest photo's EXIF time (read before the downscale, which strips EXIF and GPS), else today with a caption;
  photos from different days warn; DJ can change the date. A fill needs **who paid** ("I paid" / "Someone else
  paid", none preselected; ✓ Add stays disabled until one is tapped); Full / Not full and a note ("from a quarter",
  "filled to 3/4") are optional. ✓ Add makes one `dj-car-log` entry for all the photos, pushes it at once and
  uploads the photos (kept in IndexedDB for their thumbnails until the entry is in the sheet).
- Pending entries under the capture card show what the PC made of them (uploading, reading, sending, in the
  sheet). Anything uncertain comes back as a form prefilled from the read: a cut-off total, a dash photo with only
  the trip meter, a total that isn't litres × price (or matches another grade's price, offered as "Use 131.9"), an
  odometer below the sheet's, a full-looking fill (Yes / No), someone else paid with no litres (pump total ÷ price
  offered). A fill already typed into the sheet asks "Different fill — add it / Same fill — remove". The Money tab
  gets a dot while an entry needs DJ. The oil line turns yellow within the PC's `oilSoonKm`.
- `app/config.js`: `CAR_POLL_S`, `CAR_POLL_MAX_S`, `CAR_LOG_KEEP`, `CAR_LIMITS` (validated). The photo queue is
  kind-aware (`kind:'car'` records; `remaining` stays meal-only). `keepFormState` keeps checkboxes too.
PC:
- New `car-log.py` + `car_common.py`: one headless Claude call (Read only) per entry's photos, the checks against the
  sheet's own car summary (thresholds from the new `private/server.json` `"car"` block, validated loudly; tank size
  from the sheet), then one POST of the clean rows (script v2; the Notes say where every number came from and "paid
  by someone else" verbatim; Total $ 0 for an unpaid fill even when its total was cut off). A failed read backs off
  like the meal count; a failed post keeps the read and retries only the post. State in `car-state.json`; `car.off`
  pauses it.
- `serve.py`: `POST /upload-car` → `private/car-photos/` (never served), spawns `car-log.py` once an entry's photos
  have all landed or after a push with car work; `car-state.json` served no-store; `/money.json`'s 60 s cache is
  dropped after a car post.
Tests: `tests/test_car.py` (new), server and allowlist tests for `/upload-car`, the cache drop; harness P50 (new),
P49 updated for the new `#carBody` structure, private §53 (the real 12/18 fill end to end). No snapshot change.

## v149
App:
- Car card on the Money tab, above the budget (read-only, from the Gas Log in the budget sheet): gas this month (what
  DJ paid, fills, litres, how many someone else paid for, last month's spend), the odometer with its date and recent
  km/day, fuel economy (last tank and the sheet's average, total litres ÷ total km full tank to full tank), the oil
  change (due km, km left, the date at the recent pace; red once due) and the 5 most recent fills ("paid by someone
  else" instead of a price, a "full" tag). It rides the Money tab's fetch and `money-state` cache (no new key, no new
  fetch); a null is "—", never $0.00 or 0 km; an older script shows how to update it; a Gas Log problem shows its
  error and the budget still renders. New `app/car.js` (after `money.js`), `#carBody`, `.cartag`.
Sheet script (`budget-apps-script.gs`, needs a redeploy: Manage deployments → New version):
- `v: 2`; GET adds `car` (`carSummary`: month numbers from the Gas by Month tab, the odometer across the Gas Log and a
  new Odometer tab, L/100 km cross-checked against the sheet's average, oil from the settings block, unpaid fills
  found structurally, errors as lines). A Gas Log problem only makes `car` `{ok:false}`.
- POST, ready for v150: `Odometer` rows (the tab is created on the first real write; `fillDate` fills that day's
  Gas Log odometer), the gauge fields, `Total $ (receipt)` 0 written as 0, litres-aware manual-match,
  `out-of-order` for a fill dated before the sheet's last one (never added, even forced), every row checked before
  anything is written, and `dryRun` (plans everything, writes nothing).
Server:
- `budget_common.post_rows(..., dry_run=True)`. `serve.py` is unchanged (`/money.json` passes `car` through).
Tests: harness P24 extended (carSummary, rowCells, planAppend, planOdometerFill, findIdColumn), P49 (new), private
§52 on the real 12/22 sheet; pytest for the `car` pass-through and the dry-run flag. No snapshot change.

## v148
App:
- The "New version ready" toast has a ✕ next to Reload. Dismissing it just hides it: the new version is already
  installed, so the app opens on it the next time it's launched (nothing typed is lost either way).

## v147
App:
- Add or remove an exercise on today's program. Every card of an exercise section (Warmup, Power, Main, Core/Hip,
  Prep) on today's tab has a ✕ in its header: one tap removes it for today and leaves a slim row, "~~Name~~ removed
  for today · N sets stay in history · ↩ undo" (no confirm dialog; the undo is one tap). "＋ Add exercise" under the
  cards of those sections opens the v146 picker (search, All exercises, + New exercise, From your history) plus
  "Added last time" (what was added to this section the last time this session was trained); the pick appears as a
  normal card at the end of the section with its rx, target, "last" line, drop sets and notes.
- Today only (a permanent change is a new program epoch). Sets already logged on a removed card stay in the log,
  history, CSV, Sheet and targets. The session rotation is unchanged. A section tab counts live cards only and stays
  while every card in it is removed (so the undo is reachable). Removing the last added card of a section while it is
  still clean (no set, note or checkmark) simply un-adds it. An exercise swapped out today cannot be added (undo the
  swap instead); added cards have no ⇄.
- New key `dj-dayedit-<date>` `{v:1, add:[{sec, n, at, src?}], rm:[{slot, n, sess, at, src?}]}` (never pruned,
  mirrored by the push), resolved at read time in `dayObj`: custom workout → adds → swaps → removals. A removed entry
  stays in its list (`_rm`) so no card id shifts; `validDayEdit` is the one validator for the UI, the loader and the
  inbox; a malformed record is ignored with a console error. New config `DAY_EDIT_MAX_ADD` (= `CUSTOM_MAX_EX`) and
  `DAY_EDIT_MAX_RM` (60); the editable sections are derived (`EDIT_SECS`), and `SWAP_SLOT_RX` now reads them.
- Reorder: a section that gained exercises keeps its order per date (`"<date>|<section>"` in `dj-order`); without
  one, the session's order applies to the programmed cards and the added ones follow. Reset clears the per-date
  order first, then the session's.
- The CSV gains a DAY EDITS block (Date, Action, Section, Exercise, Session) when any exist. With no day edits the
  Workout tab renders as in v146 plus the header ✕ on today's cards and the empty `#addBar`.
- The cardio tab now clears the reorder bar (it used to keep the previous section's "⇅ Reorder").
- New inbox type `day-edit` (`{id, date, add?:[{n, sec, ld?, region?, rx?}], remove?:[{n, slot?}]}`).
Server:
- The workout context carries `removed: [{slot, exercise}]` (only when something was removed) and `added: true` on an
  added lift; the summary prompt gains one "Day edits" rule then (removed = on purpose, never a miss). Only
  `workout-summary.py` reads it (a fresh process per run), so `serve.py` needs no restart.
Tests: harness P47 (new), private §51 on the real 12/20 leg day (fixtures), private §01 drops the new ✕ before its
byte-diff, private §38's skeleton list gains `#addBar`; pytest for the day-edit context and prompt rule. Demo and
private snapshots rebaselined for the header ✕ only.

## v146
App:
- Custom workout (DJ: "a custom button so I can input whatever workout, like yesterday where I followed a friend's
  routine — that way I can do it in app instead of in notes"). "＋ Custom workout" on today's tab starts one: by
  default it replaces today's program (every other exercise section is hidden, cardio stays) and opens the new
  Custom tab, with an optional name, "Keep today's program too" (the program's sections come back beside it) and
  Cancel while it is empty (the session pick it replaced comes back). "＋ Add exercise" reuses the swap picker's
  search, "All exercises" and "+ New exercise" form; exercises are appended, ✕ removes one only while it has no set
  and no note today, and the order can be dragged like any section. Tapping a session chip leaves replace mode
  without deleting anything; on another tab the bar says "Resume custom workout (N)".
- Sets are ordinary `dj-workout-log` rows (`day` = the weekday, no slot), so targets, the "last" line, drop sets,
  notes and the summary work unchanged. A replaced day does not advance the session rotation. Workout history
  labels the date with the custom workout's name; the CSV gains a CUSTOM WORKOUTS block (Date, Name, Mode,
  Exercises) when one exists.
- New key `dj-custom-<date>` `{v:1, ex, name?, mode, was?, at, src?}` (never pruned, mirrored by the push), the
  `cust` section in `SECTIONS` (`custom: true`, before cardio), the reserved pick `CUSTOM_SESSION_ID` (`custom`,
  checked by `sanityCheck`) and `CUSTOM_MAX_EX` (30). Resolved at read time in `dayObj`, after the picked session
  and before swaps. `validCustomSession` is the one validator for the UI, the loader and the inbox; a malformed
  record is ignored with a console error. With no record the Workout tab renders as in v145 (plus the empty
  `#customBar`).
- New inbox type `custom-session` (`{id, date, name?, mode?, exercises:[{n, ld?, region?, rx?}]}`): defines an
  unknown exercise from `ld` + `region`, merges into an existing record, keeps the replaced pick in `was`; used to
  backfill a past day.
Server:
- The workout context carries `custom` when a custom workout replaced the program: the summary treats it as an
  off-program session (one prompt rule, no "previous next" carry-over) and does not write `lastNext`. Only
  `workout-summary.py` (a fresh process per run) reads this, so `serve.py` needs no restart.
Tests: harness P46 (new), private §50 on the real 12/19 friends routine (fixtures), private §38's skeleton list gains
`#customBar`; pytest for the off-program summary. Demo and private snapshots unchanged (no rebaseline).

## v145
App:
- Local estimates stay visible on every day. A meal the local model estimated while Claude couldn't count it now
  shows as ≈ on Meal History and in the day verdict and review, not only on the Today card, and every ≈ names the
  meal behind it. A pending meal with nothing to count says "not counted yet" instead of adding 0, and the
  verdict makes no "under target" call while one exists.
- When the final count lands, the meal keeps a line comparing the two numbers and saying which way the estimate
  was off: "local est. 712 kcal / 39 g → Claude 1,074 / 65 (local was 34% low)". "you" instead of Claude when DJ
  typed the numbers (`countedBy`). Once `DRAFT_BIAS_MIN_N` (5) meals have both numbers, the Today card adds the
  local model's usual error (median, display only). Removed the hardcoded "photo drafts run high": they ran low.
- CSV: a pending meal's macros are blank instead of 0; new "Draft protein (g)" column.
Server:
- `draft-food.py` keeps a draft for `PRUNE_DAYS` even after its meal is counted (it used to drop it at once, which
  lost the comparison when Claude's count landed before the phone had copied the draft).
- The post-workout summary lists estimated meals by name (`estimated`, `totalsWithEstimates`,
  `localEstimateBias`) instead of calling them uncounted; the prompt says to treat them as "about".
Tests: harness P45 (new), §35/§37 updated, private §49 on the real 12/14 dinner; pytest for `countable_draft`,
`estimate_bias`, prune and the summary.

## v144
Server:
- Post-workout summary. After a workout (End Workout, or `idleMin` since the last set) `serve.py` starts the new
  `workout-summary.py`: one headless `claude -p` call with no tools, the owner's rules (`private/summary-brief.md`,
  required) and generic ones (no diagnosis, rehab stays within the program's rx, no RIR/RPE terms, an incomplete
  food day is never a shortfall). It sees today's sets with drops, the last 4 sessions of each lift, the targets
  the cards showed, today's notes, cardio, weigh-ins, the sessions of the last 14 days, the previous summary's
  "next" list, and the last `foodDays` food days (counted meals with hour and every number, totals vs targets;
  still-pending meals listed as uncounted and the day flagged incomplete; drafts never). The answer
  `{headline, progress, improve, add, goal, next, food:{verdict, changes}, flags}` is validated (shape, length from
  `SUMMARY_LIMITS`, no RIR/RPE), asked once more if rejected, and written as ONE `workout-summary` inbox entry.
- When: `summary_common.summary_due` (enough sets, ended or idle, not older than `maxAgeH`, not summarised yet - a
  second only after another End Workout with more sets, up to `maxPerDay` - and neither it nor the meal count
  backed off). One re-armable `threading.Timer` in `serve.py` for the next interesting moment, armed on every push
  and at server start; no polling. No local fallback: a failure keeps the workout queued and backs off like the
  meal count. State in `summary-state.json` (allowlisted, network-only); `summary.off` pauses it.
- Config: `private/server.json` `"summary": {"model": null, "enabled": true, "idleMin": 30, "minSets": 3,
  "foodDays": 7, "maxAgeH": 48, "maxPerDay": 2}`. Restart `serve.py` (new imports, the timer, the allowlist).
- Shared code (no behaviour change for the meal count): `food_common.run_claude` (the CLI call, `--tools ""` for
  none), `food_common.append_inbox` (re-read, append, prune, atomic write, verify) and `food_common.counted_meals`
  (counted meals with every number; `autofill-food.py`'s `counted_context` reads it).
App:
- The phone writes the context: `dj-workout-ctx` on every set logged or deleted and on End Workout (today's lifts
  with the targets from the new `targetFor()` - `targetLine()` wraps it, byte-identical HTML - the TARGETS hold
  reason, phase, goal, rep cap, day and nutrient targets, shake presets, `lastSetAt`, `endedAt`).
- The `workout-summary` inbox type lands in `dj-workout-summaries` (newest first, one per id, capped at 30; a
  malformed one is skipped loudly) and renders at the top of Home: the latest with its Food section, older ones
  collapsed, all model text escaped. A status line reads `summary-state.json` ("Writing…", "waiting for the Claude
  limit until ~7:00 AM", "failed: …") and End Workout polls for the result (`SERVER.summary`). New file
  `app/summary.js`; the demo seed has one generic summary.
- Harness section P44, private checks (the Push-day context), pytest `tests/test_summary.py`.

## v143
App:
- Reorder exercises. Long-press a card's header (~350 ms without moving) to lift it and drag it into place; the
  page scrolls at the edges, and the tap that ends the drag does not open the card. Or tap "⇅ Reorder" above the
  section for ▲/▼ on every card ("Move Bench up"); "Reset order" appears once a custom order exists.
- The order is display-only: a card keeps its id (day + section + programmed index), so checkmarks, notes, plate
  picks, swap slots and logged sets stay with their exercise, and a move re-places the card nodes instead of
  re-rendering (unsaved note text survives). New key `dj-order`, per session (or weekday) + epoch + section, kept
  until Reset; it applies only while it is a permutation and its signature (the programmed names; a swapped slot
  counts as what it replaced) still matches, so a program change leaves it inert. A malformed one is ignored with
  a console error.
- Harness section P43 covers it; with no stored order the rendered cards are byte-identical to v142 (private
  baseline unchanged).

## v142
App:
- Create an exercise from the swap picker (DJ: "allow me to create a new exercise if not listed"). The ⇄ picker
  has "+ New exercise": name (prefilled from the search), how it is loaded (the `LOAD_TYPES` list, each type now
  has a `pick` label checked by `sanityCheck`), the muscle it works (`MUSCLE_GROUPS` regions, labelled by the new
  `RG_LABELS`) and an optional sets × reps note. Saving swaps it in like any pick.
- "From your history": exercises in the workout log that the program does not know (e.g. Cable Bicep Curl) are
  listed under the search results; a tap opens the form with the name and its latest set's load type, so only the
  muscle is left to pick.
- New key `dj-user-exercises` `[{n, ld, region, rx?, at, hidden?}]`, mirrored by the push, never pruned,
  hide-only. Custom exercises join `exLibrary()` (search, same-muscle lists, the inbox `swap`) and `ldOf()` (sets,
  units, targets and the "last" line work as for any lift); a program name always wins. `validUserExercise` is the
  one validator for the form and the loader; a malformed stored row is skipped with a console error.
- Harness section P42 and a private check (Cable Bicep Curl from the history) cover it.

## v141
App:
- Four tabs: Home · Workout · Meals · 💰 Money (DJ: merge Home+Why+Fuel, rename Plan → Workout and Log → Meals,
  Money last with the 💰 icon, still hidden unless `SERVER.money`). The Workout tab has a dumbbell icon. Page ids
  stay `pg-plan` / `pg-log`; the Why and Fuel pages are gone and `nav()` sends any unknown page id to Home.
- Home, top to bottom: hero, a slot for the workout summary (v144), Goal, Weekly Weigh-In, The Week, Workout
  History (stats, history, Export CSV), then collapsed sections: Fuel (its summary line shows the `DAY_TARGETS`
  calorie and protein bands), Body scan, Why this plan, and Google Sheet sync (the URL field moved out of Workout
  History). Every former Why/Fuel element id is kept, so their renders are unchanged. Open/closed is remembered in
  the new key `dj-home-open` `{fuel, scan, why, sheet}`; a malformed value is ignored with a console error.
- Harness section P41 covers it; the private v119 byte-comparison became a per-card one (every v119 card
  byte-identical, plus an explicit list of the v141 wrappers). README screenshots need a retake.

## v140
App + server:
- Multi-photo meal groups (fixes 12/09: four photos staged with a four-line description put the whole description on
  photo 1, the first count fired with only that photo uploaded and counted all four dishes on it, 2310 kcal, and a
  later run counted photos 2-4 again). Photos staged together now form ONE group: one pending meal per photo, all
  sharing `g` (group id), `gi`, `gn` and the description as `gd`; `n` starts empty and Claude names each photo. One
  photo is unchanged (no group, the text is its name). No migration.
- The rows read "Photo 2 of 4" until Claude names the photo, with the shared description under a pending member;
  the staging note says "One meal per photo — Claude matches your description to each photo."
- `food_common.fill_work`: a group waits until every pending member's photo is on disk (siblings skipped
  `waiting-group`, or `group-photo-missing`); a deleted, counted or answered member never blocks; a re-dated member
  stays grouped. This one rule drives the per-meal trigger, the sweep and Count now.
- `autofill-food.py`: a group is one prompt block (the description once, each member's photo), with rules to match
  each part to its photo, count every item once across the group, name every member, and skip a second photo of the
  same food as `duplicateOf` a sibling (accepted only when that sibling is estimated in the same answer). A member
  answered without a name keeps its numbers (WARN); omitted members stay pending, and the next run sees the counted
  siblings tagged "same group".
- `draft-food.py`: a group member's draft request carries the description as context ("one of N photos; estimate
  only what is visible in this photo"), still one image per request.
- Harness section P40, the updated P36 check, a private check for the 12/09 four-photo dinner, and pytest
  (`test_meal_fill.py`, `test_draft_requests.py`) cover it. Restart `serve.py` (it imports `food_common`).

## v139
App:
- One-tap shake presets on the Log card (DJ: "shake 1: banana 2+2 / shake 2: same+oats / shake 3: 3+3"): a row
  of chips above the meal box ("🥤 2+2", "🥤 2+2 oats", "🥤 3+3"; the full name and macros in aria-label/title).
  A tap logs a FINAL meal on today's food day with full macros and a name that lists the ingredients, pushes it
  at once, and never sends it to Claude or the draft. Undo is the row's ×.
- New data global `SHAKE_PRESETS` (`[{id, chip, n, items:[[FOODS name, servings]]}]`, in `DATA_CONTRACT`): the
  macros are computed from `FOODS`, never typed; `sanityCheck` refuses an item that is not a `FOODS` row and
  the chip is left out. The demo has two generic presets.
- The owner's `FOODS` gains the Schinoussa whey isolate (110/25/1/0.3 per scoop) and a 30 g scoop of oats, and
  the banana matches the estimator defaults (1.3 g protein, 0.4 g fat): 2+2 = 630 kcal · 71P · 59C · 14F,
  2+2 + oats = 744 · 75 · 79 · 16, 3+3 = 740 · 96 · 60 · 14.
- Harness section P39 covers it; a private check pins the three presets to those numbers.

## v138
Server:
- Claude counts each meal as it lands. After a push or a meal-photo upload with a meal to count, `serve.py`
  spawns `autofill-food.py --trigger=meal` (or pokes the run in flight via `autofill.poke`). The run waits for
  `quietS` of quiet (at most 60 s) so a burst of photos is one call, and counts again only for meals that land
  mid-run. It shares the lock with the 04:30 sweep and Count now; the "already answered" rule lives once in
  `food_common.fill_work()`. Config: `private/server.json` `"autofill": {"model": null, "perMeal": true,
  "quietS": 10}` (`null` = the CLI default; `AUTOFILL_MODEL` still overrides; validated, a bad block is loud).
- Failsafe: a failed Claude call (a usage limit or any estimator error) leaves the meals pending, wakes the
  local draft worker on the GPU, and backs off: a usage-limit message's reset time ("resets 7am
  (America/Toronto)", "resets Nov 3, 7am (…)", "resets 7:30 pm", "resets 19:00") plus a minute, else 15 min
  doubling to 6 h. Until then new meals go to the draft (also while per-meal is off, the CLI is missing or
  `autofill.off` is set). Count now and the nightly sweep ignore the backoff; the next good count clears it and
  replaces the drafts with finals (`food-update` with `date`). A limit printed as plain text is caught too.
- `autofill-state.json` v3: `failures`, `autoRetryAt`, `limit`, `limitReset`, `lastResult: "running"` during a
  meal run, and skips carried forward while their meal is pending (a `duplicateOf` no longer vanishes).
App:
- Photos picked for a new meal are staged first (DJ: "let me add text optional in case i need to describe"):
  thumbnails, an optional description prefilled from the meal box, "✓ Add meal" and a ✕. Nothing is created,
  pushed or counted until Add, so the count always gets the description. One meal per photo as before (a meal
  holds one photo; the description goes on the first). Adding a photo to an existing row is unchanged.
- A photo meal is `photoQueued` from creation, closing the race where it was estimated text-only; a photo that
  can't be kept clears the flag. `awaitFill()` pulls Claude's count in while the app is open.
- The Today card and the meal row say when Claude is backed off: "Claude limit hit · local estimate (≈) until
  ~7:00 AM", "Claude count failed: weekly limit · retrying ~7:01 AM · Count now". A running count is healthy on
  the strip. The "counted once a day" / "tonight's count" copy now says Claude counts it as it lands.
- A `food-update` finds a meal re-dated by `food-move`; a typed inbox entry without a date fails loud.
- Harness section P38 and pytest `tests/test_meal_fill.py` cover it.

## v137
App:
- Swap any exercise. On today's tab every programmed exercise has a ⇄ button: the picker offers "Same as last
  time" (what that slot was swapped to the last time this session was trained), then the exercises that hit the
  same muscles, each with its last top set, then a search over every exercise in the program. Exercises already in
  today's workout are disabled. The card says "swapped from Barbell Row · ↩ undo"; undo keeps sets already logged,
  and sets logged in the slot under the other name show as "also in this slot today". Only that card re-renders.
- A swap is for that day only, stored as `dj-swap-<date>` and applied by `dayObj` on a copy only while the slot still
  holds what was swapped out (a session re-pick or a program edit leaves it inert). Sets, targets, the "last" line,
  the load type, notes and history follow the new name; a set logged in a swapped slot carries `slot` + `swapFor`.
  The rx is kept when both are reps (or both timed). The workout CSV gains a `SWAPS:` block; the inbox takes a
  `swap` entry.
- New data global `MUSCLE_GROUPS` (`{region:[tags]}` over the body-map regions), in `DATA_CONTRACT` and checked by
  `sanityCheck`; the demo data has one too. Harness section P28 covers it; a private check covers the 12/08 Pull
  day (Barbell Row → the other rows, Hammer Curl → EZ Bar Curl).

## v136
App:
- Drop sets. Each logged set has a small ↘ button beside its delete: it opens an inline weight × reps form, and
  each drop shows under the set as "↘ 42.5 lb × 6 reps" with its own delete. Drops are stored on the set as
  `drops:[{weight,reps}]` in its unit (never on a timed set; old sets need no migration). The target, the top
  set and the "last" line read only the working set, so a drop never looks like a failed set; the history shows
  " ↘42.5×6" after the set and the workout CSV gains a `Drops` column at the end.
- Inbox: a `workout` entry may carry `drops`, and the new `workout-drops` `{date,target,drops}` appends drops to
  an existing set (retried until the set arrives; added to `KNOWN_INBOX_TYPES`, so an older app skips it until
  it updates). Both validate through one `validDrops`; a malformed list fails loud in the console.
- `apps-script.gs` v5 adds a `Drops` column to the Workouts tab (redeploy as a new version to use it).
- Harness section P27 covers it; a private check pins 12/08's Lat Pulldown top set at 60×6 with its drops.

## v135
App:
- A plate-loaded lift can be logged as a typed total instead of tapping plates. The EZ bar defaults to the
  typed total (`LOAD_TYPES.ez.entry`, validated in `sanityCheck`); every other plate lift starts on the plate
  picker. "⌨ type total" and "⊞ use plates" switch it, and each exercise remembers the mode last used
  (`dj-load-mode`). A line under the box splits the total back into the bar and the plates (e.g. "25 lb EZ bar
  + 12.5/side"), the box starts from today's last weight for the lift, and an empty total logs nothing.
  `weight` is the total in both modes, as before; a typed set has no `plates`. Harness section P26 covers it.

## v134
App:
- The owner's program runs the stability-ball core circuit after the lifts on two of its sessions. No app code changed.

## v133
App:
- A gym session can be marked `accessory` (a short add-on such as a core circuit): it keeps its chip and can be
  picked on any day, but the rotation never suggests it and a day it was picked on does not count as the last
  session trained. Documented in `docs/data-contract.md`; harness section P25 covers it.
- The owner's program gains an optional stability-ball core circuit on the rest day and as a session chip.

## v132
App:
- A meal counts on Today vs Target as soon as its local draft lands, marked ≈ with a lighter bar segment
  ("incl. ≈590 kcal · ≈32g protein from 1 draft — tonight's count replaces it"). Claude's nightly or Count-now
  estimate replaces the draft as the final number; Meal History, the day verdict and review, Review meals,
  the CSV and the Sheet still count finals only. Photo drafts run high and are not scaled; the card says so.
- A draft that looks like a known model miss (a flat 1000 kcal, or far off the same meal's history) shows
  "≈N unsure — not counted". A meal the final count calls a duplicate of a counted meal stops counting too.
- When the last final count failed, the Today card says why (e.g. the weekly limit and when it resets), with
  Count now to retry. A meal waiting on a busy PC GPU says "PC GPU busy — retrying".
- A new meal is sent to the PC at once, a failed send is retried after 5, 15 and 45 s, coming back online
  sends it, every return to the app refreshes the drafts, and the draft poll runs every 3 s.
Server:
- The draft model moves to the RTX 3090, named in `private/server.json` `draftGpu` (uuid, name, PCI id,
  minimum free VRAM) instead of code; the watchdog checks that card with nvidia-smi before starting the
  model server (`ollama-draft`, log `ollama-draft.log`) and its log after. Missing or wrong config is
  `FAULT gpu-config`; there is no default card.
- Full offload or no draft: too little free VRAM is `gpu-busy`, a model not wholly in VRAM after loading is
  `gpu-partial` (answer discarded, model unloaded); both retry after 60 and 180 s, then on the next push.
  No warm-up; the model is unloaded after each run. A timed-out meal is asked once more.
- `/upload-food` is idempotent (the same bytes reuse the stored name), and a landed photo starts the draft.
- The final-count prompt lists what is already counted on those food days, so a repeat is counted as the
  remainder or skipped as a duplicate; draft numbers are never sent to it.

## v131
App:
- The Log tab's Add Food card (one-tap staple foods + saved custom foods) is removed; meals are logged by photo or
  text and counted by the auto-fill. Saved custom foods stay in storage untouched.

## v130
App:
- The session picker wraps three chips to a row when it has 7 or more; rows of 6 or fewer look as before.
- The owner's program moves to Push / Pull / Legs + Upper / Lower from Sat 2026-12-05: Mon Push, Tue Pull, Wed Legs,
  Thu off, Fri Upper, Sat Lower, Sun off or an optional Arms + Delts day. Both leg days start with knee work and the
  Hip Lab is back; every full-body session stays pickable on any day. Dates before 12/05 resolve as before.

## v129
App:
- Old workout notes no longer stay in their boxes. Once a day, every note not written today moves to the notes
  archive (End Workout still archives the trained tab straight away), so a skipped End Workout, one tapped after
  midnight or a note on a tab with no sets no longer leaves it showing in later sessions.
- The workout CSV's NOTES block and the CHECK UNITS flags include archived notes.

## v128
App:
- Money tab (only when the server has a budget sheet connected): money left this month, eating out against
  its budget with a month calendar of the planned eat-out days, debts with months to pay off, and each
  category against its budget. Everything is read from the owner's budget Google Sheet; nothing is typed
  into the app. A failed refresh keeps the last copy on screen with its age.
Server:
- `GET /money.json` proxies the sheet's web app (`budget-apps-script.gs`, new); its URL and key stay in
  `private/budget.json`.

## v127
App:
- Each day tab shows the program for the date it stands for: the Friday tab on a Thursday shows Friday's session, and the Home week cards match.
- Sets log only on today's tab; another day's tab says to log on today's tab (the session chips cover training another day's session today).
- Timed holds: exercises with a timed load type (`hold`, `dbhold`) log seconds per set. The target says "beat N s" and never "+weight", and the time shows in set lists, history and the CSV (new Seconds column).
- apps-script.gs v4 adds a Seconds column at the end of the Workouts tab.

## v126
App:
- A weekday can default to a gym session: its chip is lit with no tap, and "No gym" on that day stores the skip so history shows it.
- The never-on-Saturday suggestion rule lives in session data (`avoid`) instead of the engine, and the rotation follows the last session actually trained.
- The owner's program moves to full body only from Fri 2026-11-13: Thu legs lead, Fri push lead, Sat upper + arms with no leg work, Sunday game day.

## v125
App:
- Text boxes are 16px, so tapping one on iPhone no longer zooms the page in and leaves it scrolling sideways.

## v124
App:
- A picked food photo shows on its meal row right away, before it finishes processing.
- Meal History shows each meal's photo thumbnail (tap to enlarge) instead of a camera icon.

## v123

App:
- Double-tap no longer zooms the page (`touch-action: manipulation`); pinch-zoom still works.

## v122

App:
- A full phone storage now fails loud: every write goes through `lsSet()`, which shows a persistent banner naming what was not saved instead of throwing out of the middle of a save (or, in five places, swallowing it).
- End Workout empties the trained day's note slots only after the notes archive has saved, so a full store can no longer lose them. The archive stays capped at 500 notes, and trimming it shows a warning with the count.
- The Monday rotation resolves per date in `dayObj()`: program data is never written at runtime, and a past Monday reads back as its own week's variant. One `progWeekOf()` measures to the day's noon, so a DST change can't shift a week boundary by an hour.
- The workout and food logs are parsed once per render (memoized, invalidated on write).
- Faint `--dim` text clears 3:1 on both card backgrounds (#536F7E).
- Without a companion server (the static demo), a pending meal no longer claims it is "drafting…" or waiting for the auto-fill; it says it counts once its numbers are typed in.
- The Home hero's words around the season date come from `PROFILE.seasonWords` instead of being hardcoded.
- The demo persona has the gym-session picker (its four lifting days).
- Removed dead code: the Tuesday full/short toggle (the device push payload is now `v: 2`, without `tueMode`), the `alts` target branch and one unused diagram figure. A harness check now proves every diagram key resolves.

Tooling: `tools/audit-public.sh` (tracked files vs an expected list, the private PII patterns over every commit and message, noreply identities); harness sections for diagram keys, the Monday rotation, storage-full, the log memo, the notes archive and the session picker; a pytest check that every app URL is relative (the Pages demo runs from a subpath).

## v121

App:
- Updates land in one launch. Right after launch the app reloads onto a new version by itself. Later, or with unsaved text, it shows a "New version ready - Reload" toast. Offline, any in-scope page opens the cached app, and other cache misses get a 503 instead of a network error.
- Home hero: a countdown before the season, then "in-season - week N" or "holding at <phase> until <goal>". It never shows "0 days to tip-off".
- Goal bars are derived. Bodyweight comes from the latest weigh-in; lean mass and body fat come from the last scan. Each bar names its source.
- Fuel sample day: the Total row and a "vs your targets" line are computed from the item rows, and the prose names bands from `DAY_TARGETS`.
- Meals, weigh-ins and bar bases are edited in inline forms instead of `prompt()`. Invalid input keeps the old value and shows an error, and a pending meal only counts once all four macros parse.
- Accessibility: pinch-zoom allowed, every field labelled, done-circles are real checkboxes, icon buttons are named, and faint text meets 3:1 contrast on cards.
- The diagram animation loop runs only while a diagram is open.
- Phase date labels use calendar days, so a DST change no longer ends a phase a day early.

Server and PC agents:
- POSTs need the right Content-Type plus `X-Train-Client: 1` (push-logs: JSON alone, for sendBeacon). An `Origin`, when sent, must be in `private/server.json` (same-host without it).
- `/push-logs` refuses a snapshot older than the stored one (409 `stale-seq`). The app adopts the server's seq and retries once.
- Uploads have a 4 GB/day budget and a 10 GB free-disk floor (507).
- HTTP/1.1 keep-alive, with a lingering close after a refused POST.
- Local drafts free the model's memory: `keep_alive` is 2m per meal and 5m per warm-up, the model is unloaded explicitly after a run, and the watchdog backstop is 1m (was 30m).

Tooling: a pytest suite (allowlist, POST hardening, food_common, draft requests, shell consistency), requirements files, and GitHub Actions running the harness (in UTC and in a daylight-saving time zone) and pytest.

## v120

- index.html split into `styles.css`, `app/*.js` and `data/*.js` (no build step); a private data overlay keeps the owner's program and profile out of the repo, and a fictional demo persona ships instead.
- The harness runs the split files in order in one vm context and still proves zero behavior change against the v119 single-file baseline.

## Before v120: the single-file app

Up to v119 the whole app was one `index.html`. These notes summarize what it gained, by version range.

### v114 to v119: capture now, count once a day
- v114: a gym-session picker on today's tab. A session is picked per date (not tied to a weekday), the next
  one in the rotation is suggested from the last pick, and history resolves against the session actually run.
- v116: the meal log. Text, a photo, or both are saved instantly as a **pending** meal, offline-safe (photos
  wait in IndexedDB until the upload succeeds). Pending meals are excluded from every total. `autofill-food.py`
  counts all pending meals in one headless Claude call nightly, or on "Count now", and answers through the inbox.
  The food day now rolls at 4 AM. A status strip shows the phone-to-PC sync age and the last count's result.
- v117: the photo button offers the photo library, not just the camera.
- v118: `food-move` re-dates a meal whole; the photo picker takes several photos (one meal each).
- v119: local drafts. A local model writes an approximate estimate within about a minute; the app shows it
  apart from the counted totals and keeps it after the final count so its accuracy can be measured. The inbox
  merge now skips unknown entry types instead of importing them as meals.

### v99 to v113: programs that change without rewriting history
- v99: dated base epochs. A new weekly schedule goes live from a date; every earlier date still resolves
  against the old week, so logged notes keep their exercise names. The Why tab is per epoch too.
- v100 and v101: seeded targets stay visible after the Build phase as working-weight references, and a
  goal-gated phase hold keeps an open-ended goal in the Build phase instead of ramping into a taper.
  The timeline marker stays inside the held phase.
- v105: the harness's Fuel-tab checks derive from `DAY_TARGETS` instead of fixed numbers.
- v106: bodyweight exercises carry one signed load: negative is machine assistance, positive is added
  weight, so assisted-to-weighted progress is one continuous number.
- v107: new prep blocks are appended, never inserted, so existing slot indices (and the notes keyed to
  them) can't shift.
- v108: coaching cues match the program's progression rule everywhere they render.
- v112: targets come from the log. The next target is derived from the last session's top set (repeat the
  weight, or add the increment once the rep cap is reached); seeds are only the fallback.
- v102 to v113 also added a series of one-day overrides on the new epoch, each with its own harness section.

### v80 to v98: dated overrides at scale
- One-day and partial overrides became routine: a whole day swapped for another block, a rest day, a prep
  block queued onto another day. Each reuses existing exercise lists by reference, empties sections that must
  not leak through the merge, and keeps the weekday identity so sets log under the right slot.
- v86: a "last session" line (top set) under each exercise's target.
- v87 and v89: End Workout exports the notes into the CSV, archives them on the phone, then clears the
  trained day's note boxes. The trained day is derived from today's logged sets, not the tab being viewed.
- v88: a Prep section, spread across the week instead of stacked on one day.
- v94: a combined either-or exercise split into two, each with its own target.

### v60 to v79: read-time schedule and per-set targets
- v60: `WEEK_OVERRIDES` and the read-time `dayObj()` resolver (dated changes that expire by themselves), plus a
  sweep that derived phase dates, week caps and Fuel targets from config, with fail-loud config checks.
- v61 and v69: the inbox gained weigh-ins and `workout-update` (correct a logged set by id).
- v63: checkmarks persist per day, so a reload or a backgrounded app keeps them.
- v64 and v76: notes on the Stretch tab; warm-ups became loggable sections.
- v66: daily targets drive the Log bars, the day verdict and the Fuel tab from one config object.
- v67: an audit batch: ten correctness fixes (midnight day roll, local dates, delete-by-id, weigh-in dedup,
  note-date resolution, override sanity checks, escaping) and UX work (lightbox, restore day and section,
  audible timer, plate persistence, scroll restore).
- v72: per-exercise weight targets in the Build phase, ramped weekly, with units derived from load types.
- v73: one local day boundary for food and workouts (it had been UTC).
- v78: Cardio and sauna got their own section tab.

### v1 to v59: the foundations
- A single-file, dependency-free PWA with an offline service worker, installable to the home screen.
- An animated diagram library: every exercise is two stick-figure keyframes, tweened like a real rep, with an
  end-pose ghost, a bar-path trace and a slow-motion toggle; a front/back muscle map per day.
- Phases with per-phase prescriptions, a Why tab, and a Fuel tab.
- Structured per-set logging with CSV export, a bodyweight log, a timestamp-based rest timer, and a food log
  with progress bars against daily targets.
- An optional Google Sheet sync through an Apps Script web app that dedups by entry id.
- The companion server: `serve.py` (replacing `python -m http.server`) with the device push, and the
  shared-log inbox, first for meals and then for sets.
- v44: load types (barbell total with a plate picker, per-hand dumbbells, box height, bodyweight), meal
  photos, and in-place `food-update` patches.
- v53: optional quality nutrients (sugar, fiber, saturated fat), estimate-only and never shown as zero.
- A correction backstop that flags set notes that read like a units mistake.
