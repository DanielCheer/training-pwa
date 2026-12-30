# Data contract

The app is one engine (`index.html` + `app/*.js`) plus a set of data scripts (`data/*.js`) that describe
**who** it is for and **what** they train. The engine never hardcodes a person or a routine: it reads the
globals below. The repo ships a fictional demo profile ("Alex"); a real install swaps in its own copies.

## Load order

Classic `<script>` tags, in this order (top-level `const`/`let` are shared across them, but a top-level
statement can only use what an earlier or the same script already declared):

1. `app/config.js` — engine constants shared by every profile (load types, sections, nutrients, `cfgFail`,
   food-day roll hour, the meal backdate bound, sync/draft timings, inbox contract, `LS_NS`).
2. `app/store.js` — v174: the one storage module (`readList`, `readObj`, `readCache`, `keysWithPrefix`, `lsSet`).
3. `data/profile.js` — the person.
4. `data/program.js` — the program.
5. `data/overrides.js` — dated one-off schedule changes.
6. `data/seed.js` — first-open localStorage seed.
7. The engine.

The engine starts with a guard (`DATA_CONTRACT` in `app/schedule.js`) that checks every required global below
exists; a missing one shows the config banner naming it and stops the engine. v193: a global marked *optional* may be
left out (a data file older than it): `DATA_OPTIONAL` in `app/schedule.js` holds its default, and the engine resolves
it once into its own binding (`BASE_BY_NAME` → `PROGRAM_BASES`, v196 `STD_BY_NAME` → `PROGRAM_STDS`), so no other code reads the raw name.

## Private overlay (how a real install supplies its data)

Personal data never lives in the repo. It sits in the gitignored `private/` folder:

```
private/data/profile.js  program.js  overrides.js  seed.js
private/manifest.json
```

`serve.py` serves the overlayable paths (`data/*.js`, `manifest.json`) from `private/` whenever
`private/data/` exists — **all or nothing**: a file missing from the overlay is a 404, never the demo
copy (a silent per-file fallback could seed demo content into a real install). The harness applies the
same rule (`node harness/harness.js`, or `--private DIR`, or `--demo` to ignore the overlay).

## `data/profile.js`

| Global | Shape | Used for |
|---|---|---|
| `GOAL`, `GOAL_STR` | `{bw, bfPct}`, text | goal text in the phase descriptions (`GOAL_STR` is the goal as words, in the contract since v186) and the Goal card's targets (lean-mass goal = `bw × (1 − bfPct/100)`) |
| `STACK` | `[[icon, name, text], …]` | Fuel section (Home): supplement stack |
| `APT` | `[[heading, text], …]` | Fuel section: weekly protocol card (title = `PROFILE.aptTitle`) |
| `DAY_TARGETS` | `{kcal:[lo,hi], p:[lo,hi], c:[lo,hi], f:[lo,hi]}` | Meals bars, day verdict, Fuel targets |
| `TEE` | number | Fuel section surplus = `DAY_TARGETS.kcal − TEE` |
| `FOODS` | `[[name, kcal, p, c, f, sugar?, fiber?, satFat?], …]` | Staple foods with one default serving each (meal-plan reference; the in-app picker was removed in v131) |
| `SHAKE_PRESETS` | `[{id, chip, n, items:[[FOODS name, servings], …]}]` | one-tap shake chips on the Meals tab's Log a Meal card (v139): macros are computed from `FOODS`; a tap logs a final meal (never pending). Every item must name a `FOODS` row (cfgFail otherwise); `[]` hides the row |
| `PROFILE` | object, below | branding + the personal Home/Fuel/Meals cards |
| `SERVER` | `{push, inbox, autofill, drafts, photos, money?, summary?, car?, form?, statements?}` or `null` | which companion-server features exist (`money`: the Money tab, v128; `summary`: the post-workout summary's status line and polling, v144 — stored summaries render without it; `car`: log a gas fill or an odometer reading by photo on the Money tab, v150 — needs `money`, `photos` and `push`; `form`: the video form check, v204; `statements`: monthly totals from the owner's statement downloads on the Money tab, v210 — needs `money`) |

`PROFILE` fields (strings may contain inline HTML; they are the owner's own text):
`name`, `title` (page title + Home heading), `shortName` (home-screen label), `eyebrow`, `seasonWords?:{to, during}` (the Home hero's words around `SEASON`; default "to the season" / "in-season"), `tz` (named in the
Meal History roll-over line), `mealPlaceholder`, `goal:{title, bfNote?, note}`,
`scan:{date, bw, bfPct, lean, rows:[[label, value, [flagText, 'lo'|'ok'|'hi']?]], note}`, `aptTitle`, `mealTiming`,
`sampleDay:{title, intro, items:[{n,d,kcal,p,c,f}], note}`, `shakes:{title, paras:[…], warn}`,
`cardioRules`. v186, the routine copy and tolerances the engine shows (each checked at load, a config error if
missing): `finisher` (a day's "finish:" line when the day has no `fin`), `weighInDay` (the morning the empty
Bodyweight card asks for), `cardio:{title, rulesTitle, activities:[plain names]}` (the Cardio tab's buttons),
`verdict:{proteinShortG, kcalOver, kcalUnder, proteinFix, overFix}` (the day review's slack around `DAY_TARGETS`
and its advice). v204: `heightCm?` (a number in `FORM_CHECK.heightCmRange`, 120–230; a config error otherwise), the
owner's height, sent with each form-check upload so the PC can turn the body's own segment lengths into cm and m/s;
without it the form check gives angles and times only, never an estimated height.

The Goal card's bars are derived, never typed in: bodyweight from the latest `dj-bw-log` weigh-in (the scan's
`bw` until there is one), lean mass and body fat from the scan's numbers, all measured against `GOAL`
(`goal.bfNote` is appended to the body-fat goal). The demo keeps the scan numbers in one `SCAN` constant
that both `scan` and its first rows read, so the card and the bars can't disagree.

The Fuel section's sample day computes its Total row and a "vs your targets" line from the item rows; its `intro`
and `note` may name a band with `{kcal}`, `{p}`, `{c}` or `{f}`, filled from `DAY_TARGETS` (never type the
numbers into the prose: they go stale the day the targets move).

`SERVER=null` is a static checkout (the public demo): no phone→PC push, no shared-log inbox, no
auto-fill, no drafts, no photo upload; the Meals tab's status strip says so. Network paths additionally need
an http(s) origin (`HAS_SERVER`). v189: the keys are `SERVER_FEATURES` (`app/server.js`); any other key, or a flag
that is not `true`/`false`, is a CONFIG ERROR (a typo used to switch a feature off without a word). The service worker registers on any http(s) origin regardless, so the
demo works offline.

## `data/program.js`

| Global | Shape | Notes |
|---|---|---|
| `START`, `SEASON` | `Date` | block start; the date the block builds toward (countdown, "Realistic by") |
| `fmtMD`, `SEASON_STR` | function, string | date formatting used by the phase/why text |
| `PHASES` | `[{n, role?, d, c, bd, t, heavy?}]` | v186: `role:'build'` marks the Build phase (the 🎯 targets ramp there), at most one phase per role; `d` is filled by the engine's date generator (`app/schedule.js`). `c` = the phase's ink and its banner's left edge, `bd` = its weeks on the timeline (v212: the banner is card glass, so `bg` is gone); both are `var(--token)` strings naming `styles.css` `:root` tokens, never colour literals (v168, harness section 62) |
| `PHW` | `[weeks per phase]` | same length as `PHASES` (cfgFail otherwise) |
| `HOLD_AT_ROLE` | a phase `role`, or `null` | v186: the phase the programme holds in until the goal is met; `null` = follow the calendar. `TOTAL_WEEKS`, `BUILD_PHASE`, `BUILD_START`, `HOLD_AT_PHASE` and `HOLD_END_WEEK` are derived by the engine; a data file declares none of them (harness P76) |
| `LD_BY_NAME` | `{exerciseName: loadType}` | load types from `LOAD_TYPES` in `app/config.js` (each type has a `pick` label, v142: the custom-exercise form lists them; checked by `sanityCheck`); a type with `effort:'sec'` (`hold`, `dbhold`) makes the exercise a timed hold: its sets log seconds; a plate type's `entry:'total'` (the `ez` bar) makes it default to a typed total instead of the plate picker (either way `weight` is the total); v176: **every program exercise must have one** (sanityCheck): `LD_BY_NAME` plus the custom exercises is the library a set is checked against, on the phone and by `inbox.py` |
| `STD_BY_NAME` (optional, v196; default `{}`) | `{exerciseName: classKey}` | the strength class (`STRENGTH_CLASSES` in `app/config.js`: `{top, bwFrac?, hands?}`) a lift is ranked by on the Ranks card (`regionRanks`, `app/game.js`). Each key must be an `LD_BY_NAME` exercise whose load type has a weight an e1RM can use (not a timed hold, not a height), each value a `STRENGTH_CLASSES` key; sanityCheck fails loud otherwise (`stdProblem`). A lift left out still earns PRs; it just ranks no region. A custom exercise names its own class in `std` |
| `FORM3D_BY_NAME` (optional, v201; default `{}`) | `{exerciseName: catalogueId}` | the 3D form demo an exercise card offers ("3D form", `app/form3d.js`): the id of an exercise in the upstream catalogue at the pinned commit (`vendor/form3d/pin.json`). Each key must be an `LD_BY_NAME` exercise, each value an id (`SHARED.FORM3D_ID_PATTERN`: lower-case words joined by `-`); sanityCheck fails loud otherwise. Several exercises may share an id. `tools/form3d-fetch.py` reads this map from the served program file and fetches only these ids' files; whether an id is in the catalogue is checked there (and by private section 61), not on the phone. An exercise left out, or mapped but not installed on the PC, shows its card exactly as before (diagram + video link) |
| `FORM_BY_NAME` (optional, v204; default `{}`) | `{exerciseName: patternKey}` | the movement pattern the video form check measures an exercise by (a `FORM_PATTERNS` key in `app/config.js`: `curl`, `row`, `pulldown`); the card shows "Check my form" only for these, and only with `SERVER.form`. Each key must be an `LD_BY_NAME` exercise, each value a pattern; sanityCheck fails loud otherwise |
| `BASE_BY_NAME` (optional, v193; default `{}`) | `{exerciseName: lb}` | a plate-loaded exercise's starting weight when it is not its load type's `base` (a machine whose lever, carriage or sled weighs something; a lighter bar). `baseFor(name)` = the phone's override (`dj-plate-base`, set in the plate panel) → this → `LOAD_TYPES[type].base`; the plate panel, its total, the typed-total hint and a logged set's `plates.base` read it. Each key must be an `LD_BY_NAME` exercise of a type with `plates`, each value a number 0..`BASE_MAX` (1000, `app/config.js`); sanityCheck fails loud otherwise. On a machine type (`LOAD_TYPES[type].machine`: sled, belt) a base above 0 puts "Machine starts at N lb — included in the total" on the exercise card (targets, "last" lines and logged weights are totals) |
| `MUSCLE_GROUPS` | `{region: [tag, …]}` | body-map regions (`RG` in `app/diagrams.js`) → the exercise `t` tags that work them; the exercise-swap picker (v137) offers exercises sharing the swapped one's primary region (its first tag that maps). Regions must be `RG` keys, and (v153) every `RG` key needs an entry, so the new-exercise form can tag any region (cfgFail otherwise); a tag may sit in several regions. v153: "Rear delts" has its own back-view region, `deltR` |
| `TARGETS` | `{exerciseName: {t0?, inc?, hold?, noRamp?}}` | Build-phase 🎯 seeds; `hold` = never ramp (a string is the reason shown); every key needs a load type. v180: `inc` = this lift's step when `REP_CAP` reps earn one (else its load type's `inc`; not allowed on a type that never ramps); `noRamp: true` = "beat the reps" at the same weight, never "go up", and the seed does not ramp |
| `MON_VARIANTS` | `[[exercise…], …]` | the main block of the `DAYS` day with `rotate:true` rotates weekly through these (v186: a field on the day, first epoch only) |
| `DAYS` | 7 day objects, keys `mon`…`sun` | the first base week |
| `BASE_EPOCHS` | `[{from, days, why, sessionPicker?}]`; a day may carry `sess` (a default `GYM_SESSIONS` id); a `why` entry's `b` may be a function, called at render, when it names a value the engine derives (`TOTAL_WEEKS`) | ascending; the first has `from:''`; history resolves through the epoch of its own date |
| `GYM_SESSIONS`, `GYM_SESSIONS_LEGACY` | `[{id, lbl, focus, …, avoid?, accessory?, secs}]` | flexible-session picker (epochs with `sessionPicker`); legacy ids stay resolvable forever; the id `custom` (`CUSTOM_SESSION_ID`, v146) is reserved for the custom workout and no session may use it, nor define `secs.cust` (the custom section) — `sanityCheck` fails loud; `avoid` lists weekday keys the session is never suggested for; `accessory:true` marks a short add-on session that is pickable but outside the rotation (never suggested, and a day it was picked on does not count as the last session trained) |
| `GYM_REST` | `{id, lbl, focus, …, secs}` with every section empty | the stored "No gym" pick; on a weekday with a default session it records the skip |

Day object: `{k, l, time, focus, map:[muscle keys], fin?, rotate?, note, secs:{warm, power, main, core, prep?, str}}`.
Every day needs `secs.power` (may be empty). Exercise: `{n, d?, v?, rx:[1 or PHASES.length entries],
t:[tags], y:why, c:cue}`; `d` is a diagram key from the engine's diagram library.

## `data/overrides.js`

`WEEK_OVERRIDES=[{from:'YYYY-MM-DD', to:'YYYY-MM-DD', why, days:{weekdayKey: partialDayObject}}]` —
merged over the base day at read time (`{...base, ...override, secs:{...base.secs, ...override.secs}}`),
inclusive range, expires by itself. **Never delete expired blocks**: logged notes and sets resolve their
exercise names through the override that was active on their date.

## `data/seed.js`

`SEED` = `null` (a real install — its history is already in localStorage) or `{localStorageKey: value}`.
On first open the engine writes each key that is still empty (objects are JSON-encoded) and sets the
marker `dj-seeded`, so it never runs twice or overwrites data.

## Custom exercises (v142)

`dj-user-exercises` = `[{n, ld, region, regions?, rx?, std?, form3d?, at, edited?, hidden?}]`: exercises DJ created in the swap
picker. `ld` is a `LOAD_TYPES` key, `region` a `MUSCLE_GROUPS` key (labelled by `RG_LABELS` in `app/diagrams.js`), `n`
2–60 characters of letters, numbers, spaces and `( ) + . , : / -`, never a case-insensitive repeat of an exercise in
the program. They join `exLibrary()` (a program name always wins) and `ldOf()`; never pruned, hide-only
(`hidden: true` leaves the picker, old dates still resolve). `validUserExercise` is the one validator (form, edit,
inbox, loader) and `userExRow` the one row builder; a malformed stored row is skipped with a console error.

v203: `form3d` (optional) = the catalogue id of its 3D form demo (`SHARED.FORM3D_ID_PATTERN`), picked in the form or its
Edit from the demos the PC installed, or set by an `exercise-update` (`null` clears it; an edit that names none keeps
it). `form3dId` reads it after the program's `FORM3D_BY_NAME`; `tools/form3d-fetch.py` reads it from the mirror and
fetches that id's files; the CSV export's custom-exercise block carries it as its last column, "3D demo".

v153: `regions` (optional) = the other muscles it works, distinct `MUSCLE_GROUPS` keys other than `region`; an empty
list is not stored. `regionsOf` returns `region` then `regions`; `primaryRegion` stays `region`. The secondaries weigh
as a program exercise's later tags do: the exercise joins those regions' same-muscle swap lists (after the exercises
whose primary region it is) and counts toward the shared-region ranking, while a custom workout's body map lights
primary regions only (both kinds). The picker's **Edit** (beside each of DJ's own exercises in a list, and "Edit
<name>" in the picker of a card holding one) changes `ld`, `region`, `regions` and `rx` in place
(`updateUserExercise`): `n`, `at` and `hidden` stay, `edited` is stamped. The name never changes, because sets,
targets, swaps and custom workouts key by it; sets already logged keep the `ld` they were logged with. A row without
`regions` (every v142–v152 row) is unchanged.

## Custom workout (v146)

`dj-custom-YYYY-MM-DD` = `{v:1, ex:[exercise names], name?, mode:'replace'|'add', was?, at, src?}`: the date's custom
workout ("＋ Custom workout" on today's tab, or the inbox `custom-session`). `ex` holds at most `CUSTOM_MAX_EX` (30)
unique names of 2–60 characters without quotes, backslashes or `< > &` (the program's own names may carry an em
dash), resolved through `exLibrary()` (program + `dj-user-exercises`); `name` is up to 40 characters without quotes
or apostrophes. In `replace` mode the date's pick `dj-session-<date>` is the reserved `CUSTOM_SESSION_ID` (`custom`)
and `was` keeps the pick it replaced; in `add` mode the program day stays and the custom exercises sit beside it.
Never pruned. (v198: the `care: true` entry of `SECTIONS` — the Prep block — is the weekly quests' "Look after it" block, with every held exercise.) It lives in the `custom: true` entry of `SECTIONS` (`cust`, before cardio, which must stay last), so
card ids are `<weekday>cust<index>`; sets stay ordinary `dj-workout-log` rows with `day` = the weekday. The workout
context (`dj-workout-ctx`) carries `custom` (the name, or `true`) only when the custom workout replaced the program.
`validCustomSession` is the one validator; a malformed record is ignored with a console error.

## Day edits (v147)

`dj-dayedit-YYYY-MM-DD` = `{v:1, add:[{sec, n, at, src?}], rm:[{slot, n, sess, at, src?}]}`: exercises added to the
date's programmed day ("＋ Add exercise" under a section's cards on today's tab) and cards removed from it (one tap on
the ✕ in a card's header; the card collapses to a "removed for today · ↩ undo" row, no confirm). Today only: a
permanent change is a new program epoch. `sec` is one of `EDIT_SECS` (every `SECTIONS` entry that is not `chkOnly`,
not `special`, not `custom`); `slot` is section key + index (`main2`), the slot as the day resolves after swaps; `n`
follows the custom-workout name rule (2–60 characters, HTML-safe; the program's em dashes are allowed); add names are
unique; at most `DAY_EDIT_MAX_ADD` (= `CUSTOM_MAX_EX`) adds and `DAY_EDIT_MAX_RM` (60) removals, one per slot. An add
is appended to its section (`_add`), a removal marks the slot's entry `_rm` while it still holds `n`; an add whose
name is already in the day (or was swapped out of it: undo the swap instead) is refused by the UI and the inbox, and
inert if stored. Removing the last added card of a section while it has no set, note or checkmark drops the add
instead (the mis-tap case). Never pruned; the key is removed when both lists are empty. Rotation and
`nextSession` are unchanged. The workout context carries `removed: [{slot, exercise}]` only when something was
removed, and `added: true` on an added lift. `validDayEdit` is the one validator; a malformed record is ignored with
a console error.

## localStorage namespace

All keys start with `dj-` (`LS_NS`). It is a contract with the companion server (the device-logs push
mirrors every `dj-` key; `food_common.py` reads them), so it stays `dj-` for every profile. v174: a key whose value
does not parse is kept as it is and copied to `dj-corrupt-<key>-<ms>`; the PC side ignores that prefix.

## How the app looks: `dj-ui` (v207; written since v213)

One JSON object, written only by `setUiPref` (`app/theme.js`) from the Settings sheet:

```json
{"theme": "auto", "glass": "regular", "accent": "deep"}
```

| Field | Values (default first) | On `<html>` |
|---|---|---|
| `theme` | `auto` (follow the phone), `light`, `dark` | `data-theme` |
| `glass` | `regular`, `clear`, `solid` | `data-glass`; always `solid` while the phone has Increase Contrast or Reduce Transparency on, whatever is stored |
| `accent` | `deep`, `bright`, `ice` | `data-accent` |

The lists are `UI_PREFS` and `UI_DEFAULT`; the sheet shows whatever they hold. An absent key, a value not in its list, or a
`dj-ui` that does not parse reads as the default (`readCache`, never quarantined: a bad look must not stop the page from
painting), and the next pick writes a whole valid object. A write goes through `lsSet`; one that fails changes nothing on
the page and the sheet says so. It is a `dj-` key, so the push mirrors it and a restore brings it back. Nothing on the PC reads it.

## Device push payload

`POST /push-logs` body: `{v, pushedAt, seq, device?, day, sec, phase, done, ls}`, where `ls` is every `dj-`
localStorage key and `done` today's checkmarks. `v` is 2 since v122, which dropped `tueMode` (the old
Tuesday full/short toggle), and 3 since v156, which added `device`: the install's random id (`dj-device-id`, made
once by `deviceId()` in `app/sync.js`; left out only when it cannot be stored). Nothing on the PC side reads `v`,
`day`, `sec`, `phase` or `done`. Since v163 `phase` is always the programme's phase (`progPhase`), never a phase chip
the owner tapped to look at; the server checks `pushedAt`, `ls`, the integer `seq` and the device pin (see
docs/agent-contracts.md §1).

## Meal log (v151 fields)

`dj-foodlog-YYYY-MM-DD` = that food day's meals (`docs/architecture.md`, Storage). v151 adds two optional fields:
`moved: {from, why?}` — the meal was moved from food day `from` by an inbox `food-move` (`why` = the owner's words that
said which day, at most 200 characters); its row reads "moved from <day>: “<why>” · Undo", and Undo moves it back. And
`dateNote` — text (at most 200 characters) from a `food-update`: the count refused a day the description stated and
says why; the row reads "day not changed: … · Change day". A re-date in the app (the Log a Meal day picker, the edit
form's Day select, Meal History's "↔ day", Undo) clears both.

`FOOD_BACKDATE_DAYS` (`app/config.js`, 7, validated by `cfgFail`) bounds every meal date the app offers: the picker
lists today's food day and the `FOOD_BACKDATE_DAYS` before it, and the PC's stated-day move may go no further back
(`food_common.load_food_backdate_days` reads the same value, from the `SHARED` block, v187). Since v158 it no longer has to stay below an inbox prune
age: the inbox prunes only entries the phone has acknowledged (docs/agent-contracts.md §2).

## Workout log: bodyweight load sign (v106, v162)

On a bodyweight load type (`optionalLoad`), a set's `weight` (and each drop's) is one signed number: positive =
added load, **negative = assistance** (an assisted pull-up at 40 lb is `-40`), `null` = plain bodyweight. The app
never asks for a typed minus (v162): the card and the drop form have a two-state control ("+ add load" / "− assist"),
the box takes a magnitude (`min 0`) and `signedLoad` applies the sign. Inbox entries keep sending the signed number.

## Workout log: warm-up sets (v152)

A `dj-workout-log` set (`docs/architecture.md`, Storage) may carry `wu: true`: a warm-up or hold done before the working
sets (the card's "Warm-up" toggle; e.g. a 35 s hold with a 25 lb plate before back extensions). It counts reps, or
`sec` with `reps: null` (on a reps exercise the toggle's select picks seconds; a timed hold's warm-up is always
seconds), with the set's usual `weight`, `unit`, `ld`. It is stored and shown ("Warm-up" in the set list, "warm-up …"
in the history, Kind `warm-up` in the CSV and the Sheet) but is never a working set: `isWorkSet(e)` (`app/plan.js`,
`e.wu !== true`; the PC's copy is `summary_common.is_work_set`) keeps it out of the top set and the target
(`lastTopSetByName`), the "last" line, drops (`canDrop`, card and inbox) and every set count (the stats line, the
history, End Workout, the day review, the summary's `minSets` and `sets`). The only stored value is `true`; a set
without `wu` is a working set, so older logs need no migration.

## Car log (v150)

`dj-car-log` = `[{id:'c-<ms>-<rand>', v:1, at, kind:'fill'|'odometer', date, dateSrc:'exif'|'today'|'typed', shotAt,
paidBy:'me'|'other', full:true|false|null, text, photos:[{i, queued?, saved?}], confirmed?, cancelled?, done?}]`: gas
fills and odometer readings for the PC to read and log in the budget sheet's Gas Log (shape and rules:
`docs/agent-contracts.md` §10). `paidBy` is required on a fill and never defaulted; `full` is only DJ's word. At most
`CAR_LIMITS.photos` photos and `CAR_LIMITS.text` characters of note (`app/config.js`, the same numbers as
`car_common.py`); done and cancelled entries are trimmed to the newest `CAR_LOG_KEEP`. The PC's answer is cached under
`car-state` (not a `dj-` key, so it never rides the push). Photos wait in IndexedDB (`dj-food`/`photos`, records
`{id:'<entry>#<i>', kind:'car', entry, i, blob, at, up?}`) and are kept after upload for the thumbnail until the entry
is done or cancelled. Needs `SERVER.car`.
