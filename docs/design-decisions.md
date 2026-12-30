# Design decisions

Short records of the choices that shape the code, with the reason and the cost of each. D1 to D8 come from
the plan that turned a single-file personal app into this repository; the rest predate it.

## D1. Personal data lives in a private overlay, all or nothing

**Context.** The app was built for one person, and the program, targets and history are that person's.
The repository has to be public without any of it.

**Decision.** `index.html` always loads `data/profile.js`, `data/program.js`, `data/overrides.js` and
`data/seed.js`. The repository commits a fictional demo persona ("Alex"). A real install keeps its own
copies in the gitignored `private/data/` (plus `private/manifest.json`), and `serve.py` serves those paths
from `private/` whenever `private/data/` exists. A file missing from the overlay is a **404**, never the demo
copy. The harness applies the same rule.

**Why all or nothing.** A per-file fallback would quietly serve the demo's seed to a real phone, which
writes the demo's history into real storage. A 404 is loud and harmless.

**Cost.** Two copies of the data files to keep shape-compatible; `docs/data-contract.md` and the startup
contract guard keep them honest.

## D2. The demo is the public checkout itself

**Decision.** No build step and no demo flag. Server features are gated by `SERVER` in `data/profile.js`
(`null` in the demo) and an http(s) origin (`HAS_SERVER`). The GitHub Pages demo publishes the same files.

**Why.** A demo that is a different build is a demo that drifts. Pages runs on a different origin from the
owner's install, so their `localStorage` can never mix.

## D3. Keep the `dj-` localStorage namespace

**Decision.** Every key stays `dj-…` for every profile; branding comes from `PROFILE`.

**Why.** The prefix is a contract with the PC side: the device push mirrors every `dj-` key and the Python
scripts read them by name. Renaming would mean a migration on the phone and in every script for no user
benefit. New code builds keys from `LS_NS`.

## D4. The harness runs the real files, in order, in one context

**Decision.** `harness/harness.js` reads the `<script>` tags from `index.html` and runs each file with
`vm.runInContext` in one shared context, the way a browser does, instead of concatenating them.

**Why.** A concatenation hides the one hazard a multi-file split introduces: a top-level call that reaches
a function declared in a later file. In one shared context that becomes a `ReferenceError` and a failed
run. Public sections assert behaviour derived from the loaded data (so they pass on the demo and on the
overlay); the owner's private sections add dated checks and a byte-diff against the last single-file
version.

v167: every render comparison goes through one `sameRender`, which compares markup with inline style values
removed (`display:none` kept). A re-colour is not a behaviour change, so it must not fail 33 sections that
have nothing to do with colour; a structure or text change still fails. The cost is that the snapshot no
longer proves "no visual change", so styling is tested by rules instead (section 62).

## D5. One Sheets path

**Decision.** The phone posts to an Apps Script web app (`apps-script.gs`) that dedups by entry id. A
server-side sync script that had never run, and whose load step was destructive, was deleted.

**Why.** Two sync paths means one of them rots. The Sheet is the only place both writers converge, so the
dedup lives there.

**v185: superseded.** The phone path was removed too (plan decision 2). It was not configured on the phone, and its
URL was a credential in every push and snapshot. The PC-side sheet work (the budget sheet's Expenses and Gas Log,
written by `budget_common.post_rows`) is the one Sheets path left.

## D6. Change the live install by swapping directories

**Decision.** Work happens in a separate checkout; the live folder only changes by `git pull` (or, for the
first migration, by renaming the old folder away and moving the new one in).

**Why.** The owner uses the app daily. A rename is a rollback that takes seconds.

## D7. No commit ever contains personal data

**Decision.** `tools/precommit-pii.sh` runs before every commit. It refuses staged files under `private/`,
media, logs and runtime state, and any added line matching a pattern list that itself lives in `private/`
(so the list of things to hide is never published). `tools/audit-public.sh` re-checks the whole tree and
every commit in history before the repository goes public.

**Why.** A personal-data leak in git history is permanent once pushed publicly. The check has to run every
time, not when someone remembers.

## D8. Base weeks are a list of dated epochs

**Context.** The owner's weekly schedule changed mid-year. Editing the base week would have re-labelled
every logged note from before the change.

**Decision.** `BASE_EPOCHS = [{from, days, why, sessionPicker?}, …]`, ascending, the first with `from: ''`.
`dayObj(day, date)` and the note resolver pick the epoch in effect on that date. The demo has one epoch.

**Why.** History stays correct by construction: a past date always resolves through the week that was live
then, with no migration and no rewrite of logged data.

**Tabs are dated.** Each day tab stands for a real date: the `DAYS` week (starting at `DAYS[0].k`) that
contains today. Until v127 every tab resolved on today's date, so the day before a new epoch began, its
first day's tab still showed the old week.

## No framework, no bundler, no dependencies

**Decision.** Plain HTML, CSS and JavaScript as classic scripts; Python standard library on the server.
The only development dependency is pytest.

**Why.** The app has to open in a gym basement with no signal, and still open in three years. There is
nothing to install, nothing to upgrade and no build output to keep in sync with source. The cost is real:
no type checker, no module system and inline `onclick` handlers (which rules out a strict CSP). The
harness, the startup contract guard and `cfgFail` banners are how it stays safe without types.

## Dated overrides are never pruned

**Decision.** `WEEK_OVERRIDES` blocks expire by themselves (inclusive `from`/`to`) and stay in the data
forever.

**Why.** A logged set or note is keyed by weekday, section and position, plus its date. Its exercise name is
resolved through whatever override was active that day. Deleting an expired block would silently re-label
those notes as whatever the base week had in that slot. The data is small; correctness of history is not
negotiable.

## Day edits are today-only; removal is one tap with an undo

**Decision.** v147: adding an exercise to a programmed day and removing one from it are stored per date
(`dj-dayedit-<date>`) and resolved at read time, like swaps. There is no "make it permanent" on the phone: a
lasting change is a new program epoch, written in `data/program.js`; "Added last time" makes a recurring add one tap.
Removal is a ✕ in every card's header with no confirm dialog (the owner's call, 2026-12-22); the safety is the slim
"removed for today · ↩ undo" row it leaves. A removed entry stays in its list, so no card id, note or checkmark moves.

**Why.** Program history is reconstructed by date (epochs, overrides, picks, swaps). A phone-side edit that rewrote
the program would re-label every past date. A confirm dialog costs a tap on every intended removal to guard the rare
mis-tap that a one-tap undo already covers.

## Errors never become data

**Decision.** Meal estimates fail closed. A model error, a timeout, an "unsure" answer or numbers that don't
add up leave the meal `pending` with a reason the app shows. Only the nightly Claude run (or Count now)
makes a meal final. Since v132 the local model's draft counts provisionally on the Today card only, marked ≈,
until that final replaces it; a draft that looks like a known model miss is held and not counted.

**Why.** A daily total is only useful if every number in it is real. An error that turns into a plausible
value makes the totals look fine while being wrong, and nobody would notice. A pending meal is honest; a
made-up number is not. Keeping the draft out of the record (history, verdict, Sheet, CSV) and out of the
counting prompt also keeps draft-vs-final accuracy measurable. The owner chose (2026-12-08) to see a meal on
the Today bars the moment he logs it; a provisional ≈ share that the final replaces gives him that without
letting a draft become data.

v150 applies the same rule to the car log. A trip meter photographed instead of the odometer is never written as the
odometer: it is a separate read, only a cross-check, and the fill waits for DJ ("only the trip meter: type the
odometer, or log without it") rather than putting a 374 in a column that expects 244,359. Who paid is never
defaulted: ✓ Add stays disabled until DJ taps "I paid" or "Someone else paid", because a guessed "I paid" would add
the pump total to his spend, and a fill someone else paid for is written as 0 with its litres, never left blank (the
sheet would compute a cost). A dollar display cut off at the top of the photo is a null and a question, never
litres × price.

## Derive, don't duplicate

**Decision.** Anything that depends on the program reads it from the data: phase from the cumulative
`PHW`, the Build phase from `PHASES`, units from `LOAD_TYPES`, nutrient keys (in Python too) from
`app/config.js`, target bands in prose from `DAY_TARGETS`.

**Why.** The program changes often. A hardcoded copy of a config value looks right until the next change,
then silently disagrees with it.

## A guardrail hold beats logged history

**Decision (v161, owner's decision 5).** A lift whose `TARGETS` entry has `hold` always shows a hold: with history at
the last top weight ("hold ~<weight> · <reason> — keep conservative"), without it at its seed (or "establish light").
It never says "go up" or "beat the reps". The hold ends when it is removed from `TARGETS`. Every other lift keeps the
v112 rule: logged history beats the seed.

**Why.** A hold is a reason not to progress (an injury, a rehab dose), not a starting number. The v112 rule put
history first for every lift, which was right for seeds and wrong for holds: the first logged set made the guardrail
vanish without anyone deciding to end it. The PC's workout summary reads the same `targetFor`, so it gets the hold
too.

## No zoom (v191–v192, owner's call 2026-12-26)

Double-tap and pinch zoom are both off: the viewport fixes the scale (`maximum-scale=1, user-scalable=no`) and every element has `touch-action: pan-x pan-y`, in the app and on the upload page. This reverses the earlier "viewport allows pinch-zoom" accessibility rule at the owner's request; readable size comes from the type scale and the 44 px targets instead. Harness P11 now pins the decision.

No rubber-band bounce either (v194, owner's call 2026-12-29: "it should function like a proper app"): `html,body{overscroll-behavior:none}`. `contain` (v191 and before) only stops scroll chaining; on iOS the page itself still bounced past the top and bottom and showed a blank band. tests/test_no_double_tap_zoom.py pins it.

## The game is derived, never stored (v195)

**Decision.** The game layer ("The Forge": level, XP, the weekly streak and its shields, PRs; later the strength
ranks) is a pure function of the logs (`dj-workout-log`, `dj-bw-log`, `dj-cardio-log`), the program data, the `GAME`
config block (`app/config.js`) and today's date (`app/game.js`). No XP counter, level or streak is saved. The one
stored key the plan allows is `dj-game-seen` (what has already been celebrated, v197). Every XP event carries its
date, kind, XP and the record it came from, and the ledger on Home shows them.

**Why.** A stored counter drifts from the log the first time a set is corrected, deleted, re-dated by the inbox or
restored from the PC, and then there are two truths. Derived, the game is retroactive from the first logged set,
the same on every device for the same log, testable at pinned dates, and a corrected set corrects the game. A wrong
PR from an old mis-logged row is fixed by correcting the row, never by a filter in the game code. Every number is
config: a re-tune re-scores the whole history at the next render, and the private harness pins the owner's result so
a re-tune is a visible diff. A `GAME` with an error turns the game off (its card says so) instead of breaking boot.

## Weekly streak, never daily (v195)

**Decision.** The streak counts weeks (Mon–Sun). A week is kept at `max(1, floor(planned × GAME.streak.keepFrac))`
training days (dates with at least `GAME.xp.sessionMinSets` working sets), where `planned` is the number of gym days
in the base epoch in force on that Monday (a main block, a rotating day, or a default session) — derived, never a
constant. The running week never breaks it. A missed week spends a shield if one is held (one per
`shieldEvery` kept weeks in a row, at most `shieldMax`); shields are replayed from history, never stored. A week
whose base has no gym day and no training neither keeps nor breaks it.

**Why.** A daily streak punishes rest days, sport days and rehab holds, which are part of the program, and it pushes
toward training on a day the program says not to. Nothing in the game ever asks for a session on a rest day. Set
XP is capped per exercise and per day, rehab holds earn what a heavy set earns, and a PR needs two baseline
sessions, so the game pays for showing up and progressing, not for volume.

## Ranks never go down; a hold hides the next-tier number (v196)

**Decision.** Each body-map region has a strength rank: its best all-time e1RM ÷ the bodyweight at the time of that
set ÷ the lift's class `top` (`STRENGTH_CLASSES`, named by the program's `STD_BY_NAME` or a custom exercise's `std`),
in seven tiers at `top × GAME.rank.tierFracs`. A region with no classed lift logged is **Unranked** (the neutral
shade), never the lowest tier. The card shows the set that drives each rank. When the driving lift, or every classed
lift of the region, has a `TARGETS` hold, the row says "On hold: <reason> — rank kept" and shows no next-tier weight.

**Why.** Missing data is not a low rank, and a rank that fell during a rehab block, a deload or time off would punish
exactly what the program asks for. All-time best against the bodyweight of the day means gaining toward the goal
weight never lowers an earned rank, while new sets are judged at the new weight. The game never suggests adding
weight to a held lift: the hold is a decision to not progress, and it outranks any prompt. The classes are this
game's own rough calibration, not a population dataset, and the card says so; the owner's 15 results are pinned in
the private harness so a re-tune is a visible diff.

## Weekly quests are derived from the program, and rehab counts (v198)

**Decision.** Each week has exactly three quests, computed (never stored, never random) from the base program in
force on its Monday and the log: **Progress** — hit `REP_CAP` reps on one of up to `GAME.quest.progressLifts` of the
week's main lifts whose target *on that Monday* is "beat the reps" (picked by a hash of the week key; a held lift is
never one, because `targetFor`'s hold wins), else set a PR on a lift that is not on hold; **Show up** — the streak's own
need of planned gym days; **Look after it** — the Prep / rehab block (the `care` section of `SECTIONS` and every held
exercise) on min(the days it is planned, need) days, or, in a week without one, the profile's weigh-in. A done quest
pays `GAME.xp.quest` once, on the day it was done. A food day pays `GAME.xp.proteinDay` only when every meal is counted
(nothing pending, so no draft) and protein reaches `DAY_TARGETS.p[0]` less the verdict's `proteinShortG`.

**Why.** Reading the target as of Monday keeps a week's quests stable: the set that completes "hit 7 reps" also turns
that lift's live target to "go up". Rehab is a quest of its own so the game pays for looking after an injury
as much as for progress, and never suggests progress on a held lift. An uncounted day is unknown, not low: it earns
nothing rather than a guess (errors are never data).

## One vendored module: the 3D player (v200)

**Context.** The owner asked for 3D form demos on the exercise cards. A maintained MIT library exists
(`cihataykas/talktofit-3d-exercises`): a web player in TypeScript on three.js, and a custom binary format for 682
exercises. Writing a skinned-mesh renderer from scratch is not a reasonable alternative.

**Decision.** One scoped exception to "No framework, no bundler, no dependencies": the upstream player, converted to
plain ES modules by `tools/form3d-vendor.mjs` (Node's built-in type stripping, nothing installed), and three.js 0.188.0
(its own files, unmodified but for one import path), committed under `vendor/form3d/` at a **pinned full commit SHA**.
It is loaded only on demand (`import()` when a card's 3D button is tapped), never at boot and never in the shell; our
own code stays classic scripts with no build step. The binary assets are **not** committed: `tools/form3d-fetch.py`
(standard library) downloads exactly the subset the program maps into the gitignored `vendor/form3d/data/`, every byte
checked against a SHA-256 pin (`vendor/form3d/pin.json` for the demo, `private/form3d-pin.json` for the owner's other
files), and a new pin line is admitted only when its bytes are upstream's git blob at the commit. The phone fetches
everything from `serve.py`; there is no CDN at runtime.

**Why.** The feature is additive and removable (delete `vendor/form3d`, the mapping and one module). Pinning the commit
and hashing every file means an upstream change, a moved tag or a tampered download can never reach the phone, and a
hand edit of the vendored output fails `tests/test_form3d_pin.py`. Not committing the ~35 MB of AI-generated body
models keeps their open provenance question (upstream issue #12) upstream's, and keeps third-party binaries out of
this repository's history.

**Cost.** ~2.2 MB of unminified three.js (0.188 ships no minified build, and minifying would need a tool we don't
install) on the first demo opened; a fresh clone has no demos until the fetch runs; re-vendoring is a documented
five-step procedure (`vendor/form3d/README.md`).

**Offline (v202).** The service worker gains one cache, `FORM3D_CACHE`, named from the pinned commit, and still writes
no cache itself: the page fills it only when the owner taps "Download this week's demos", with exactly that week's
files (anything else in it is removed). So the 3D pack is opt-in, the cache is bounded by one week (at most the
installed pack), a new pin starts a new cache that activate swaps for the old, and the shell's per-version atomicity
(v165) is untouched. `vendor/form3d/` is answered from that cache first; `data/index.json` network-first, falling back
to the saved copy that lists only the demos saved, so with no signal only demos that will open show a button.

## The form check is measured on the PC, never by a model call (v204)

**Context.** The owner wanted feedback on a filmed set. A vision model could describe a video, but its numbers would
not be repeatable and every check would spend the Claude budget.

**Decision.** The PC measures: MediaPipe Pose (Google, Apache-2.0) finds 33 body points per frame, and plain
arithmetic in `form_common.py` (standard library, unit-tested on synthetic body points) counts the reps, times the
lifting, pause and lowering, and measures range and torso swing against a per-pattern checklist in config
(`FORM_PATTERNS`, `FORM_SCORE`, `FORM_CUES`). The engine is the second scoped dependency exception, kept apart: its own
virtual environment (`.venv-form`, exact pins in `requirements-form.txt`), a subprocess (`form-pose.py`) the
standard-library worker calls, and a model file pinned by SHA-256 and fetched only from Google's model storage. The
result is numbers and at most one cue, with the limits written on the card; it is "a measurement of tempo and range,
never a diagnosis". Anything the PC could not measure says so (`unreadable`, `unavailable`), never a guessed score; a
rep whose start or end was not seen is counted but not measured.

**Why.** Repeatable: the same video gives the same numbers. Free: zero model calls. Private: the video never leaves
the PC, and is deleted after `keepDays`. Removable: delete the venv, the model, the mapping and one module.

**Cost.** ~410 MB of venv on the PC; one camera in 2D sees only what faces it, so the patterns are the three the plan
named (curl, row, pulldown) filmed from the side, and their thresholds were calibrated on rendered demo bodies, not on
the owner's own sets (re-tune `FORM_PATTERNS` from his first real checks).

**The replay and the summary (v205).** The replay is drawn by the same engine from the same body points, so it shows
exactly what was measured; it is an extra and never holds back the numbers. The post-workout summary reads the day's
checks from the mirror (`dj-formchecks`), not from the phone's workout context: the context is written at a set or at
End Workout, and a check that lands after the last set would otherwise be missing from it; one source, no copy.

## See-through cards on a ground we draw (v207, owner's call 2026-12-29)

**Context.** The owner turned down the beige theme and chose "glass everywhere" from side-by-side mockups, with the
readability argument against it in front of them. Apple's own guidance keeps glass out of the content layer, because
nobody can promise contrast over unknown content.

**Decision.** A card is a see-through fill with **no blur**, and one invariant makes it safe: a card only ever sits on the
ground, and the ground is ours — one fixed element, three soft gradients, four token colours. So the worst case of any ink
is the card laid over one of those four colours, and the harness computes all of them: 13 inks, 2 modes, 3 accents, 3 glass
settings (section 62), then every (ink, surface) pair the app renders (section 91). What the invariant costs is written as
rules: a panel inside a card is a *well* (a second light fill that always moves away from the ink), never a second card;
text straight on the ground is `--tx` or `--mu` only; inputs, call-outs, warnings and filled buttons are opaque; the
ground's gradients may name nothing but the four ground tokens.

**Why no blur on cards.** A backdrop blur is paid on every frame of a scroll, per card. A see-through fill costs what an
opaque one costs. The softness is in the ground, drawn once on its own layer.

**Solid is a whole theme, not a degraded one.** The same tokens re-valued (opaque cards on a plain ground). The Glass
setting, Increase Contrast and Reduce Transparency all arrive at the one attribute `data-glass="solid"`
(`app/theme.js`), so there is one block of values and no second copy. Safari does not report Reduce Transparency, which is
why it is also a setting.

## Light and dark, following the phone; three blues (v207, reverses v169's "light only")

**Decision.** Both modes, chosen by the phone's own setting, with an override (`dj-ui`, the Settings sheet in v213). Each
token holds both values side by side with `light-dark()`, so there is one definition per token and no second theme file.
The accent is one of three blues (Deep, the default; Bright; Ice): each is a small set (`--accent` as text,
`--accent-fill` as a fill, `--on-accent`, press, tint, line), because one colour cannot do every job on a see-through card.
The ground does not follow the accent.

**Why.** The gym is bright and the couch at night is not, and the phone already knows which is which. v169 chose light only
because the paper look had no dark form; this one does.

**Cost.** Six palettes to hold to contrast instead of one, which is why the matrix is a function run per environment.
`light-dark()` needs Safari 17.5; on an older iPhone the app would fall back to the browser's plain black on white.

## Real glass only on what floats (v208)

**Decision.** A backdrop blur is on the tab bar, the rest timer, the toasts, the media viewer's close button and (v213) the
top button and the Settings sheet, and nowhere else: three CSS classes hold every `backdrop-filter` in the app, and the harness fails on a fourth. Text on the bars is the
strongest ink only; the selected tab is a fill (the lens), weight and a filled icon. The tint has an opacity floor
(52% white, 74% slate since v212): whatever scrolls under a bar lies between black and white, so those two bound the contrast, and
below 49% / 63% the labels could not be read over the worst of them. No refraction: Safari cannot bend what is behind an
element, and faking it means filtering live content on every frame.

**Why.** Each blurred element is a pass on every frame of a scroll. Three small ones are affordable on a phone; one per card
is not. The blur values are written out in each rule because Safari 18 stopped applying a custom property inside
`-webkit-backdrop-filter`.

**If it stutters on the owner's phone** the fallbacks go in this order: a pre-rendered ground image, blur on the tab bar
only, no blur at all (the cards and the ground carry the look), Solid as the default.

## More see-through: half-clear cards, a fuller ground, a rim instead of a blur (v212, owner's call 2026-12-30)

**Context.** The owner found v208 not glassy enough. Rendered, the reasons were plain: a card 72% white over a mostly plain
ground cannot be told from a solid one, its white hairline was invisible on it, and the picked segments and quiet buttons
were solid white blocks.

**Decision.** More behind the glass, a clearer pane, and an edge that reads as glass:
- the ground is five soft discs over one diagonal wash, in stronger colours, so every card has colour behind it;
- a card is 50% (was 72%), with a rim that is bright at the top left and dim at the bottom right, a faint sheen and an inner
  glow; no drop shadow, which would darken the ground under its neighbours;
- quiet controls (picked segments, secondary and icon buttons, chips) are a second light fill, `--ctl`, never a solid
  block. Inputs stay solid;
- the phase banner is a card with its coloured left edge: it is information. Warnings, call-outs, warm-up and drop rows stay
  opaque, because a tint that shifts with the disc behind it changes its meaning;
- a third strength, **Clear** (40%), is one token block. Regular stays the default.

**Still no blur on the cards.** It was tried: over a ground that is already soft it is almost invisible, and it costs one
GPU pass per card per frame. The three floating things keep the only blurs, at the same radius.

**The discs are filled to the centre.** v207's plates had a hub, like a weight plate. Through a clearer card a hub is a
stray dot behind the text, so the harness fails on one.

**What it costs.** Contrast margin: the lowest text pair went from 4.91 to 4.84 (Regular) and 4.58 (Clear), so the bound got
stricter: a card is tested with and without its highlights, over the four ground colours and over the darkest and lightest
blend of them. The light accent text is the thinnest place, which is why the light card stops at 50% and 40%.

**If it stutters on the phone**, in this order, each one token: `--card-glow` off in light, `--card-sheen` off, then v208's list.

## Settings: one gear on every tab, one sheet (v213)

**Context.** The app had followed the phone since v207, with an override nobody could reach. The owner asked how to switch to
the light version.

**Decision.** One glass button, a gear, at the top right of every tab, in the same place. It is fixed: it stays while the page
scrolls, and at rest it sits beside the page's title. It opens a sheet that rises from the bottom, so every choice is under
the thumb; a tap outside, a swipe down, Close and Escape all close it. A choice applies at once with the page visible above the sheet,
so there is no Save button.
- The sheet is a native `<dialog>`: the focus trap, Escape and the inert page come with it. It is the app's one modal
  pattern (`app/sheet.js`); the pickers move to it later. The media lightbox keeps its own.
- The rows are read from the lists in `app/theme.js`. A new value is one word there and its token block.
- The look on screen is always the stored one. A pick that cannot be saved changes nothing and says so, so the app never shows
  something the next launch would not.
- When the phone's Increase Contrast or Reduce Transparency forces Solid, the Glass row names the setting. The pick stays
  selectable and is kept: a greyed-out row would not explain itself.
- The offline 3D demos and the licences moved in from the end of Home: they are settings and small print, not training.

**What it costs.** A third permanent blur (the tab bar, the timer, this button), which is the whole budget. So a toast takes
the button's, and a sheet or the lightbox hides all three while it is open. The Workout tab gains a title line,
about 60 px, so the button does not lie on the phase row.
