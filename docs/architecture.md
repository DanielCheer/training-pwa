# Architecture

The app has two halves that share no code and talk only through files and three HTTP endpoints:

- **The PWA** (`index.html`, `styles.css`, `app/*.js`, `data/*.js`, `sw.js`, `manifest.json`): plain
  HTML/CSS/JS, no framework, no bundler, no dependencies. All state lives in the phone's `localStorage`
  (plus IndexedDB for meal photos waiting to upload). It works with no network. The theme is the token
  blocks at the top of `styles.css` and nothing else: every colour anywhere (CSS, markup, JS templates, data files) is
  a `var(--token)` defined there (v168; harness section 62 enforces it). v207: every token has a light and a dark value
  (`light-dark()`, following the phone), three accents (`data-accent`) and two more glass strengths (`data-glass`: Clear, v212, and Solid) re-value the
  same tokens, and `app/theme.js` sets those attributes on `<html>` before the first paint. Cards are see-through over
  a ground made of four token colours; section 62 holds the contrast matrix for every mode, accent and glass setting and
  keeps the theme-color metas, both manifests and `--ground` in step, and section 91 checks on the rendered markup that
  a card only ever sits on the ground (`harness/theme.js` reads the stylesheet, `harness/dom.js` the markup). v208: real glass (`.glass`, `.glass-thick`,
  `.glass-clear`, a tint over a backdrop blur) is only on what floats over the page; section 92 bounds its contrast. v213: one
  top button on every tab opens Settings, which re-values the same three attributes (section 94). No mark carries its meaning by colour alone (v171–v172, sections 63–64): a
  warm-up row says "not counted", a drop says "↘ Drop", the active tab has a lens, a filled icon and weight, off-day spending has a
  "!". The body map (`bodyMapHtml`, app/diagrams.js) has a third "also works" step only where the day holds
  secondary-muscle data (a custom exercise's `regions`, `mapAlso` in app/schedule.js), with a legend in words
  and an `aria-label` naming the muscles.
- **The companion server and agents** (`serve.py`, `server-keeper.py`, `autofill-food.py`,
  `draft-food.py`, `workout-summary.py`, `car-log.py`, `food_common.py`, `summary_common.py`, `car_common.py`): Python standard library only. They run on the owner's PC, reachable
  from the phone over a private Tailscale network. They are optional: the public demo runs without them.

```mermaid
flowchart LR
  subgraph Phone
    PWA["PWA<br/>localStorage + IndexedDB"]
    SW["service worker<br/>(shell fixed per version)"]
  end
  subgraph PC["Owner's PC (tailnet only)"]
    S["serve.py<br/>127.0.0.1, allowlist"]
    DL[("device-logs.json")]
    SL[("shared-log.json")]
    AF["autofill-food.py<br/>claude -p, per meal + nightly + Count now"]
    DF["draft-food.py<br/>local Ollama model"]
    DS[("draft-state.json")]
    WS["workout-summary.py<br/>claude -p, after a workout"]
    CL["car-log.py<br/>claude -p (Read), gas fill photos"]
    CS[("car-state.json")]
    WD["server-keeper.py"]
  end
  PWA <--> SW
  PWA -- "POST /push-logs" --> S --> DL
  S -- "GET shared-log.json" --> PWA
  S -- "spawns on a pending meal" --> DF --> DS
  AF -- "reads" --> DL
  AF -- "food-update entries" --> SL
  DF -- "reads" --> DL
  S -- "spawns when a workout is due" --> WS
  WS -- "reads" --> DL
  WS -- "workout-summary entry" --> SL
  S -- "spawns on a car entry / photo" --> CL --> CS
  CL -- "reads" --> DL
  WD -. "restarts" .-> S
  WD -. "starts, GPU-checked" .-> DF
```

## The client

### Load order

`index.html` loads classic scripts in a fixed order. Top-level `const`/`let` are shared across them, but a
top-level statement can only use what the same or an earlier script declared, so the order is part of the
design (the harness runs the files the same way and turns a violation into a failure):

| File | Role |
|---|---|
| `app/config.js` | engine constants shared by every profile: load types, sections, nutrients, sync and draft timings, the inbox contract, `cfgFail`, `appBanner`. v187: every constant the PC scripts read too sits in ONE strict-JSON block, `SHARED` (between `/*SHARED-BEGIN*/` and `/*SHARED-END*/`), parsed by `food_common.load_shared()` and bound to its JS names in the same file; a Python copy of any other value is pinned by `tests/test_shared_constants.py` |
| `app/store.js` | v174: the one storage module: `readList` / `readObj` (the owner's data), `readCache` (copies of PC state files), `keysWithPrefix`, `lsSet` (the one write), the per-render parse memo, and the quarantine of an unreadable value |
| `app/theme.js` | v207: how the app looks: `dj-ui` (`uiPrefs`: appearance, glass, accent; an unknown value is the default) → `data-theme` / `data-glass` / `data-accent` on `<html>`; Increase Contrast and Reduce Transparency mean Solid. v213: `UI_PREFS` (the choices, in the order Settings shows them), `UI_DEFAULT`, `setUiPref` (the one write), `uiSolidWhy` (which phone setting forces Solid), and the theme-color metas follow a forced Light or Dark. It loads in `<head>`, with `config.js` and `store.js` before it, so the first paint is already themed |
| `app/util.js` | v189: the small helpers every module uses: `$`, `escHtml`, `escAttr`, `DATE_RX`, `validPlates`; v206 `cssColor` (a token's computed colour, for the 3D player and the share card's canvas) |
| `data/profile.js` | the person: goal, daily targets, food list, supplement stack, branding, `SERVER` |
| `data/program.js` | the program: block dates, phases, targets, base weeks (`BASE_EPOCHS`), gym sessions, the Why section |
| `data/overrides.js` | dated one-off schedule changes (`WEEK_OVERRIDES`) |
| `data/seed.js` | first-open localStorage seed (the demo's history; `null` for a real install) |
| `app/server.js` | v189: the companion server's features — `SERVER_FEATURES` (the one list; a `SERVER` key off it, or a non-boolean flag, is a CONFIG ERROR), `HAS_SERVER`, `serverHas` (moved from `app/food.js`) |
| `app/sheet.js` | v213: the sheet, the app's one modal pattern: a `<dialog class="sheet glass-thick">` in `index.html` opened with `openSheet(id, opener)`; Close, a tap outside, a swipe down on its head and Escape close it, and focus goes back to the opener. `coverPage` hides the tab bar, the timer and the top button while a sheet or the lightbox covers the page |
| `app/diagrams.js` | the stick-figure diagram library, the tween engine |
| `app/body.js` | v189: the muscle map — regions, labels, the two figures, the day's map and its "also works" step (`mapAlso`) (moved from `app/diagrams.js` and `app/schedule.js`) |
| `app/schedule.js` | data-contract guard, epoch/override/session resolution (`dayObj`), config sanity check, app state, week and phase (v163: `progPhase`, where the programme is, set only by `resolveWeek` and read by targets, the summary context, the push and the timeline; `viewPhase`, the phase chip being looked at, read only by the phase row, the banner's "Preview" line and the cards' prescription text); v189: the card id (`cardId` / `parseCardId`), `sessOf`, `isTodayTab` |
| `app/plan.js` | Workout tab (`pg-plan`): targets, exercise cards, set logging with a plate picker, notes, workout CSV (v183: sets, notes, swaps, day edits, custom workouts, weigh-ins, cardio and the custom exercises; both CSVs go through `csvText`, with a UTF-8 BOM), End Workout. v179: every re-render of the cards that is not a navigation goes through `keepCardState(render)` (open cards and typed text survive; a set field on a card whose exercise changed is dropped) |
| `app/game.js` | v195: the game layer's engine ("The Forge"), pure functions with today as a parameter: `e1rm`, `bwAt`, `effLoad`, `weekKeyOf`, `plannedGymDays` / `weekPlan` (from the base epoch), `gameEvents` (the XP audit trail), `levelOf`, `streakOf`, `prList`, v199 `weeksBoard` (this week's XP against its own last `GAME.board.weeks`), the `records` list, v198 `weeklyQuests` (three a week from that week's base and the log as of its Monday) and the `proteinDay` XP from the food days, v196 `regionRanks` (per body-map region: tier, driving set, next tier, hold) and `gameClassFor`; `gameNow()` is the live state, memoised on the raw strings of the keys it reads. Writes nothing |
| `app/gamecard.js` | v195: the game's cards on Home — the Progress card (`renderProgressCard`: level, XP bar, weekly streak and shields, PRs, this week's XP) and the XP ledger it opens; v196 the Ranks card (`renderRanksCard`: the rank body map, `bodyRankHtml` in `app/body.js`, and one row per region); v197 the moments (`gameSeenSync` / `gameMoments` over `dj-game-seen`, `announceMoments` → the `#gameToast` live region, the PR word-badge via `gamePrIds`, the End Workout recap `renderRecap` into `#recapSlot`); v199 the Records section (`#hsec-records`: `renderWeeksBoard`, `renderRecords`, `shareCard` — a canvas PNG in the token colours, Web Share with a file, else the image viewer). `renderGameCards` is called by `nav('home')`, `renderAfterInbox`, `renderAfterRoll`, `renderBW`, and after a set is added or deleted while Home shows |
| `app/form3d.js` | v201: the 3D form demos on the exercise cards. `form3dIndex` fetches `vendor/form3d/data/index.json` once a session (what the PC installed; a failure = not installed), `form3dBtnHtml` puts "3D form" after a card's diagram when its exercise maps (`PROGRAM_FORM3D`, from `FORM3D_BY_NAME`) to an installed id — every other card is unchanged — and `openForm3d` imports the vendored player (`vendor/form3d/player/index.js`, the app's one dynamic `import()`, test seam `FORM3D_ENV`) into one canvas. One player at a time: `closeForm3d` disposes it on another open, `tog` closing the card, `renderContent` / `rerenderCard` (`form3dGone`), `nav` away from the Workout page and `visibilitychange` (re-opened on return). A failure leaves one muted "3D demo unavailable: …" line. v202: `downloadWeekDemos` (Settings › 3D demos offline, `#demos3d`) saves the week's pack (`form3dWeekPack`: the ids `dayObj` resolves for the week, plus every `GYM_SESSIONS` session under the session picker) into the cache `form3dCacheName` (= `sw.js` `FORM3D_CACHE`), checks each file's size, removes what is not this week's, stores an `index.json` of only what was saved, and names each failed file; a full phone stops with a message. v203: the open demo's chips — "Good form" + each catalogue mistake (`form3dMistake` → the player's `compare`) and "All muscles" + each muscle (`form3dMuscle` → `select`; a tap on the body too) — and the custom-exercise form's 3D search (`form3dChoices`, `form3dName`) |
| `app/formcheck.js` | v204: the video form check on the cards. `formCheckBtnHtml` puts "Check my form" (a video picker) under the set list when the exercise maps to a pattern (`PROGRAM_FORMS`, from `FORM_BY_NAME`) and `SERVER.form` is on — every other card is unchanged; `formCheckPick` uploads straight to `upload-video` with the exercise, date, slot, pattern, hold flag and `PROFILE.heightCm` and stores a `pending` record; `inboxFormCheck` (the `form-check` handler) replaces it by id; `formCheckBody` renders the result (reps table, score, cue, what was left out, the limits line), `unreadable` / `unavailable` with their reason; v205 "▶ Watch the replay" (`playReel`) while the PC keeps it |
| `app/food.js` | bodyweight, cardio, food picker, meal capture (pending meals, queued photos: `flushPhotoQueue` uploads them oldest-first; v164: a call during a flush makes it take another pass, so a photo queued meanwhile is never left behind), drafts, the status strip, Meal History |
| `app/nutrition.js` | v189: a day's food in layers (`dayFoodTotals`), the target tags, the day verdict (moved from `app/plan.js`) |
| `app/statements.js` | v210: the statement totals feed on the phone (`fetchStatements`, the kept copy `money-statements`, one error text per server state). v211: its view, behind the switch at the top of the Money tab (`statementsHTML`, pure; `renderStatements`): one month at a time, the sheet asked only for that month's budgets (`fetchStatementBudgets`, in memory) |
| `app/car.js` | v149: the Car card on the Money tab (`carHTML`), from the budget summary's `car` block. v150: log a gas fill or an odometer reading by photo (staging, who paid, the EXIF date, the photo queue's `car` records), the pending entries with the PC's answer from `car-state.json`, the confirm / type-it form, the Money tab's dot |
| `app/summary.js` | v144: the workout context the PC reads (`writeWorkoutCtx`), the `workout-summary` entries and their Home card, the summary's status line |
| `app/sync.js` | the shared-log inbox merge and the device push; `renderAfterInbox(t)` (v179) is the one place a merge's result picks its re-renders |
| `app/settings.js` | v213: the Settings sheet (`openSettings`, the gear on every tab): one row per `UI_PREFS` list, why Glass is Solid when the phone asks for it, when the PC last got this phone's data and "Sync now" (`syncPhone`, `app/sync.js`: the foreground sync's own function), and the 3D demos and Licences lines |
| `app/main.js` | startup renders, the hero (`renderHero`: timeline, countdown), rest timer, foreground re-sync (`onForeground`; v166: after a day roll `renderAfterRoll` re-renders the hero, the Workout tab and the food cards, and `dayRoll` has moved the tab to today if it was on the old today), service-worker registration and update flow |

`docs/data-contract.md` documents every global the `data/` files must declare. The engine checks them all
at startup (`DATA_CONTRACT`) and stops with a banner naming any that are missing.

### Pages

Every page opens with its large title (`.pgh`), and one fixed button beside it, outside the pages (`#topbar`, v213), opens Settings.

Four tabs (v141): **Home** (`pg-home`: hero, the game's Progress card (v195), a slot for the workout summary, goal, the Ranks card (v196), weigh-in, the week, workout
history, then collapsed sections Records (v199: the Weeks board, the Records ladder, Share), Fuel, Body scan and Why this plan (v185: the Google Sheet sync section is gone), whose open/closed state is
`dj-home-open`), **Workout** (`pg-plan`), **Meals** (`pg-log`) and **Money** (`pg-money`, only with
`SERVER.money`; v149: the Car card above the budget, `#carBody`, read-only from the Gas Log; v150: `#carCapture` and `#carPending` above the card, with `SERVER.car`). `nav()` sends any other page id to Home.

### What a day shows: read-time resolution

Nothing about the schedule is stored per day. `dayObj(weekday, date)` computes it every time it is asked.
With no date, a weekday resolves on its own date in the current tab week (`tabDate`: the `DAYS` week that
contains today), so the Friday tab on a Thursday shows Friday's program, not Thursday's:

1. **Base epoch.** `BASE_EPOCHS` is an ascending list of `{from, days, why}`. The epoch whose `from` is the
   latest one on or before the date supplies the base week. A program change adds an epoch instead of
   editing the old week, so every past date still resolves against the week that was live then.
2. **Monday rotation.** In the first epoch, Monday's main block rotates weekly through `MON_VARIANTS`,
   picked by the date's program week (`progWeekOf`).
3. **Dated override.** If a `WEEK_OVERRIDES` block covers the date and names that weekday, its fields merge
   over the base (`{...base, ...override, secs: {...base.secs, ...override.secs}}`). Blocks expire on their
   own and are never deleted.
4. **Picked session.** In an epoch with a session picker, a gym session picked for that date
   (`dj-session-<date>`) wins over both, because it records what was actually trained. A base day can
   name a default session (`sess`, sharing that session's `secs` by reference); its chip is lit with no
   tap, and the `GYM_REST` pick records a skipped day.
5. **Custom workout** (v146). A date's `dj-custom-<date>` fills the `cust` section with its exercises (each one from
   `exLibrary()`, so load type, rx, targets and the "last" line work as for any lift). When the date's pick is the
   reserved `custom` (replace mode), every other exercise section is blanked (cardio stays) and the day takes the
   custom workout's name, body map and note; such a day does not advance the session rotation (`nextSession`). In add
   mode the resolved day keeps its program and gains the Custom tab.
6. **Day edits: adds** (v147). The date's `dj-dayedit-<date>` `add` list appends each exercise (from `exLibrary()`,
   marked `_add`) to the end of its section, so programmed ids never move. An add whose name is already in the day
   is inert; a custom workout that replaces the day makes them all inert.
7. **Exercise swaps** (v137). The date's `dj-swap-<date>` entries apply only while a slot still holds what was
   swapped out (custom cards and added cards are never swapped).
8. **Day edits: removals** (v147), last of all. Each `rm` entry marks its slot `_rm` while the slot still holds that
   name (so a swapped card can be removed, and undo of either works). The entry stays in the list: ids never shift,
   the card renders as a slim "removed for today · ↩ undo" row, the section tab counts live cards only.

Logged sets and notes are keyed by `day + section + index` (`dj-exlog-wedmain0`) plus a date, so
`exNameFromExlogKey(slot, date)` resolves any historical note back to an exercise name through the same
function. v181: a note also stores the exercise its card showed when it was written (`{d, t, ex}`), and
`noteExercise` prefers it, so a swap of the slot after the note never re-labels it; the slot resolution is the
fallback for notes written before v181. That is why old overrides and epochs stay in the data forever: deleting one would re-label history.

### Storage

All keys start with `dj-` (a contract with the PC side, see `docs/data-contract.md`):

| Key | Holds |
|---|---|
| `dj-workout-log` | every logged set `{id, date, day, exercise, weight, sets, reps, sec?, unit?, ld?, plates?, note?, drops?, dropsFrom?, slot?, swapFor?, wu?}`; a timed hold has `sec` (seconds) and `reps: null`; `drops` `[{weight, reps}]` are drop sets done straight after that set, in its unit (never on a timed set or a warm-up, never read for targets); v152 `wu: true` = a warm-up / hold set, shown but never a working set (`isWorkSet`; `docs/data-contract.md`); v157 `dropsFrom` = the inbox `workout-drops` entry ids already applied to the set (so a replay never doubles them); v176: a new row passes `validSetInput` (app/plan.js: in the library, a real date, `day` its weekday, `sets` 1, whole reps ≥ 1 or whole `sec`, weight within `LOAD_TYPES[ld].wMax`, `ld` and `unit` from the load type); rows from before stay as logged |
| `dj-foodlog-YYYY-MM-DD` | that food day's entries; a meal is `pending` until it is counted. v140: a member of a multi-photo meal group also carries `g` (group id, shared), `gi` (0-based), `gn` (size at creation, display only) and `gd` (the shared description); its `n` starts empty and Claude names each photo. v151: `moved: {from, why?}` (moved by an inbox `food-move`, shown with Undo) and `dateNote` (a stated day the PC refused, shown with Change day); a re-date in the app clears both |
| `dj-bw-log`, `dj-cardio-log` | weigh-ins, cardio minutes (v176: a weigh-in passes `validWeighIn`: above 0, at most `BW_MAX`, not after today) |
| `dj-migrations` | v176: one record per one-time data fill, `{name: {at, …counts}}`, pushed so the PC sees it; `v176-set-load-fields` = `{ld, unit, unknown: {name: rows}}` (the rows under names not in the library, left as they were) |
| `dj-exlog-<slot>`, `dj-exlog-archive` | free-text notes per exercise slot (`{d, t, ex}`; v181: `ex` = the exercise the card showed when the note was written); the archive they move into once a day when not written today (`rollNotes`), and straight away for the trained tab on End Workout. The CSV NOTES block and the CHECK UNITS flags read both |
| `dj-done-<date>`, `dj-plates-<date>`, `dj-session-<date>` | today's checkmarks and plate picks; the gym session picked for a date |
| `dj-game-seen` | v197: what the game has already shown the owner `{v:1, level, xp, tiers:{region: tier}, prs:[record keys, newest 200], at}` — level and tiers are high-water marks, record keys (`pr|date|exercise|e1RM`, `nw|date|exercise|weight`) only accumulate, so a moment (toast) fires once. The game's only stored key (everything else is derived from the logs); read as a cache (`readCache`): unreadable → seeded fresh, no moments. Written by `gameSeenSync` (boot and inbox silently; a logged set announces). ~1.5 KB on the owner's data |
| `dj-workout-ctx`, `dj-workout-summaries` | v144: today's workout context for the PC (lifts with their `targetFor` targets, phase, goal, day targets, shakes; `lastSetAt`, `endedAt`) and the summaries the PC wrote (newest first, capped) |
| `dj-order` | the display order of a section's cards (v143) `{"<session or weekday>\|<epoch from>\|<section>": {sig, order}}`: indexes into the programmed list, used only while `order` is a permutation and `sig` (the programmed names, a swapped slot counting as what it replaced) still matches; card ids never change. Per date instead (`"<date>\|<section>"`) for the custom section (v146) and for a section that gained exercises for the day (v147): with no per-date order there, the session's order applies to the programmed cards and the added ones follow in the order added; a move writes the per-date key and never the session's |
| `dj-user-exercises` | custom exercises created in the swap picker `[{n, ld, region, regions?, rx?, std?, form3d?, at, edited?, hidden?}]` (v142; v153 `regions` = other muscles, editable in place except the name; v196 `std` = its strength class for the Ranks card, set by an `exercise-update` inbox entry, kept by an edit that names none; v203 `form3d` = its 3D demo's catalogue id, picked in the form or set by `exercise-update`): part of the exercise library, never pruned, hide-only |
| `dj-formchecks` | v204: the video form checks `[{id: 'fc-…', date, exercise, slot?, state: pending\|done\|unreadable\|unavailable, at, …the PC's result}]`, newest first, at most `FORM_CHECK.listMax` (50); `pending` is the phone's own record of an upload, replaced by the PC's `form-check` inbox entry with the same id |
| `dj-custom-<date>` | that date's custom workout `{v:1, ex, name?, mode:'replace'\|'add', was?, at, src?}` (v146): its exercises fill the `cust` section; in replace mode the pick `dj-session-<date>` is `custom` and `was` keeps the replaced pick; never pruned |
| `dj-dayedit-<date>` | that date's day edits `{v:1, add:[{sec, n, at, src?}], rm:[{slot, n, sess, at, src?}]}` (v147): exercises added to a programmed day and cards removed from it, for that date only; removed when both lists are empty; never pruned. Sets logged on a removed card stay in the log, history, CSV and Sheet |
| `dj-swap-<date>` | that date's exercise swaps `[{slot, from, to, sess, at, src?, srcId?}]` (v137; v157 `srcId` = the inbox entry that added the row), applied by `dayObj` only while the slot still resolves to `from`; never pruned |
| `dj-home-open` | which collapsed Home sections are open `{fuel, scan, why, sheet}` (v141); a malformed value is quarantined (v174) |
| `dj-ui` | v207: how the app looks `{theme: auto\|light\|dark, glass: regular\|clear\|solid (v212: clear), accent: deep\|bright\|ice}`; absent or unknown = the default of each. Read before the first paint with `readCache` (`app/theme.js`); v213: written by the Settings sheet (`setUiPref`), see docs/data-contract.md |
| `dj-corrupt-<key>-<ms>` | v174: the raw string of a stored value that could not be read, copied once before its key was quarantined (`app/store.js`); kept until the owner deletes it |
| `dj-plate-base`, `dj-load-mode` | per exercise: a changed bar/machine base (it wins over the program's `BASE_BY_NAME` and the load type's `base`: `baseFor`, v193), and whether a plate lift is entered with the plate picker or as a typed total (`loadModeFor`; default = the load type's `entry`, else plates) |
| `dj-shared-imported-ids` | the inbox ledger (v185: the Sheet sync's `dj-workout-log-synced` and `dj-food-synced-ids` are retired, with `dj-sheet-url`, by the `v185-retire-sheet-keys` migration; v157: the inbox ledger is saved after each entry's data; an unreadable one stops the import; v175: the inbox ledger is `{id: day}`, compacted after `INBOX_LEDGER_KEEP_DAYS` once the entry left the inbox) |
| `dj-inbox-status` | v175: what the phone did with each entry still in the inbox, `{id: {state, why?, at}}`, at most `INBOX_STATUS_MAX` rows; read by `inbox.py status` |
| `inbox-sync` | v157 (not a `dj-` key, never pushed): the last inbox fetch failure `{at, error}` for the status strip, removed by a good sync |
| `push-fail` | v190 (not a `dj-` key, never pushed): the last failed device push `{at, status}` (HTTP status; 0 = no answer) for the status strip, removed by a good push. The strip also warns from `CAPACITY_WARN_FRAC` (70%) of the push cap (`SHARED.PUSH_MAX_BYTES`, which `serve.py` enforces) and of the notes archive (`NOTES_ARCHIVE_MAX`) |
| `dj-push-seq`, `dj-push-last` | the device push's counter and last success time |
| `dj-device-id` | v156: this install's random id, made once and sent as `device` with every push; the PC pins its mirror to one id |
| `dj-car-log` | v150: gas fills and odometer readings for the PC to read and log (the request channel: photos, who paid, DJ's confirmed numbers; `docs/agent-contracts.md` §10). Done and cancelled entries trimmed to `CAR_LOG_KEEP`. The PC's answer is cached under `car-state` (not a `dj-` key, never pushed) |

Every read and write goes through `app/store.js` (v174). `lsSet()` turns a full store into a visible banner instead
of a lost save. Reads parse through a per-render memo that is checked against the stored string and dropped on every
write. A stored value that does not parse, or is not the shape its reader expects, is **quarantined**, never read as
empty and saved over: its raw string is copied once to `dj-corrupt-<key>-<ms>` (a `dj-` key, so it reaches the PC
with the next push), a banner names the key, and `lsSet` refuses every write to it until it holds something else (a
restore, or the banner's "Start it fresh", which needs the copy saved and a confirm). Caches of PC state files
(`af-state`, `draft-state`, `money-state`, `money-statements`, `car-state`, `ws-state`, `inbox-sync`) and the derived `dj-workout-ctx`
and `dj-game-seen` (v197) are read with `readCache`: unreadable is `null`, and the next fetch or write replaces them.

The **food day** rolls at `FOOD_DAY_ROLL_HOUR` (4 AM), so a meal eaten after midnight counts toward the
previous day (`todayKey()`); v182: the workout side rolls the same way at `WORKOUT_DAY_ROLL_HOUR`
(`workoutDayKey()`), so a session that runs past midnight stays one day (sets, cards, checkmarks, swaps, notes, the
week and phase, End Workout and the day review). `localDayKey()` is left for dates that are not a training day. v151: a meal can be logged for
an earlier food day (the Log a Meal day picker: today and the `FOOD_BACKDATE_DAYS` before it, back on today after
every add and on the roll) and re-dated from its row (the edit form's Day select, Meal History's "↔ day"), never while
its photo is still queued. Every re-date, the inbox's `food-move` included, goes through `moveFoodEntry`
(`app/food.js`). The PC's count may also move a meal to a day its description states ("this was Tuesday",
`docs/agent-contracts.md` §3); a day the owner picked or moved is never overridden.

### Service worker

`sw.js` precaches the shell (`SHELL`: every file `index.html` and the manifest load) under a versioned
cache name. v165: the shell is **fixed per version**: the install of a new `VERSION` fetches all of it fresh
(`cache: 'reload'`; one failure and the install fails, the old worker stays), and from then on a shell request is
answered from that cache only and never written back (before v165 every response was also written into the running
cache, so an interrupted background refresh could pair files from two versions). A shell file missing from the cache
comes from the network unstored. Only the shell (and page navigations) is intercepted: the files the PC writes
(`serve.STATE_FILES`: `shared-log.json`, `autofill-state.json`, `draft-state.json`,
`summary-state.json`, `money.json`, `statements.json`, `car-state.json`), media (`serve.LIVE_DIRS`: `food-photos/`, `videos/`) and every
POST go straight to the network. An offline navigation (query strings included) falls back to the cached
`index.html`; any other miss is an explicit 503. A new version reloads by itself right after launch, or shows a "New version ready" toast when the
user is mid-edit. `tests/test_shell_consistency.py` keeps `SHELL`, the `index.html` tags and the server
allowlist identical; `tests/test_sw_registry.py` keeps the state files out of `SHELL` and requires every JSON file the
app fetches to be in `serve.STATE_FILES`; harness P60 runs the worker's handlers against stand-in caches.

## The PC side

| Process | What it does |
|---|---|
| `serve.py` | static server on `127.0.0.1` with an allowlist (everything else is a 404, nothing is listed); `POST /push-logs`, `/request-fill`, `/upload-food`, `/upload-video`, `/upload-car` (v150, into `private/car-photos/`, never served); serves the private data overlay |
| `autofill-food.py` | the only thing that **counts** a meal: one headless `claude -p` call for the pending meals, per meal as it lands (v138, spawned by `serve.py`), nightly at 04:30 as the sweep and on "Count now"; answers through `shared-log.json`; a failed call backs off (`autoRetryAt`) and wakes the draft |
| `workout-summary.py` | v144: the **post-workout summary** — one headless `claude -p` call (no tools) after a workout (End Workout, or idle since the last set), from the phone's `dj-workout-ctx` plus the logs and the food days around it; one `workout-summary` inbox entry; rules in `summary_common.py` (`summary_due`, `build_context`, `validate_summary`) |
| `draft-food.py` | a quick **draft** estimate per pending meal from a local model (Ollama, on the configured GPU), v138: the fallback while Claude is off, missing or backed off (spawned by `serve.py` after a push or a photo upload, or by a failed count); counted provisionally on the Today card only |
| `car-log.py` | v150: **gas fills and odometer readings** — one headless `claude -p` call (Read only) per entry's photos, the checks against the sheet's own car summary, and one POST of the clean rows to the budget sheet's web app; anything uncertain goes back to the phone as a form (`car-state.json`). Rules in `car_common.py` (`load_car_cfg`, `car_work`, `validate_fill`, `fill_row`), shared with `serve.py` |
| `form-check.py` | v204: the **video form check** — for each upload in `private/form-videos/`, runs the pose engine (`form-pose.py` in `.venv-form`: MediaPipe Pose, CPU, below-normal priority) and measures it with `form_common.py` (reps, lifting / pause / lowering time, range, torso swing, score, one cue); one `form-check` inbox entry per upload; no model call. Spawned by `serve.py` after each form upload; deletes each job's files after `FORM_CHECK.keepDays`. v205: draws a done check's annotated replay (`form-pose.py render` + ffmpeg) as `<id>.replay.mp4`, served at `form-replay/<id>.mp4` |
| `server-keeper.py` | restarts `serve.py` and the GPU-pinned Ollama instance if they are down, and checks the GPU placement after each start |
| `inbox.py` | v158: the **only writer of `shared-log.json`**: `add` (locked, shape-checked against what `app/sync.js` applies, `at`-stamped, prunes only acknowledged entries) for the scripts and chat sessions, `validate` (read-only report) |
| `pin_common.py` | v156: the device pin's state file (`private/device-pin.json`) and its rule, shared by `serve.py` and `tools/device-pin.py`; v159 the restore grant (`restore_code`, `restore_decision`) |
| `worker_common.py` | v188: the **worker registry** (`WORKERS`: one line per background worker) and `WorkerPaths` (script, state file, lock, poke, off switch, log — one naming rule), the one log maker, `spawn_if_work`, `wake_draft`, and the ports / draft model (`private/server.json` `"ports"`, `"draftModel"`). `serve.py` takes its worker paths, its `STATE_FILES` and its spawns from it; each worker takes its own paths from it |
| `statements_common.py` | v210: the **statement totals feed**: where it is (`private/server.json` `"statements"`), its closed shape and its sums (`check_feed`). It reads a file a separate program writes; it holds no money data and never writes |
| `local_model.py` | v209: the **GPU-safe local model client** (`LocalModel`), moved out of `draft-food.py` so any program on the PC that asks the local model obeys one rule: `gate` (the configured card must have the free VRAM), every layer on the GPU, `placement` (an answer computed partly on the CPU is thrown away), `unload` after the last question. `load_client` reads the owner's port, model and card from `private/server.json`; it logs counts and reasons, never a question or an answer |
| `food_common.py` | the helpers they share: `run_claude` (v160: every headless call is built by `claude_command` with the sandbox - no MCP server, user settings ignored, `dontAsk`, Read only inside the call's photo folder - and its init event is checked, fail closed; `CLAUDE_TOOLS` lists each call's tools; `tools/check-claude-sandbox.py` probes them live), `append_inbox` (v158: called only through `inbox.py`; `file_lock`, the retention setting, the acknowledged-ids prune) and `counted_meals` (v144, shared with the summary), atomic writes, run locks, the pending-meal scan, the "needs a draft" rule, the photo-name rule, nutrient keys from `app/config.js`, the draft-GPU config (`load_draft_gpu`) and nvidia-smi parsing |

The data paths, end to end:

- **Phone → PC (device push).** After any change (4 s debounce), on load and on foreground, the app POSTs a
  snapshot of every `dj-` key to `/push-logs`. `serve.py` writes it atomically to `device-logs.json`
  (keeping the previous one) and refuses a snapshot whose `seq` is older than the stored one. Agents read
  this file; it is never served. v155: each accepted push is also kept as that PC day's dated copy in
  `private/snapshots/` (the newest `snapshotDays`, default 90), never served. v156: the mirror is pinned to one
  install's `dj-device-id` (`pin_common.py`); any other browser gets `409 foreign-device`, never retried, and a
  banner. v159: that banner's "Restore from PC" (`POST /restore`, after a PC-side grant) is the one PC → phone copy
  of the whole store; the pin moves when the restored install pushes.
- **PC → phone (inbox).** Agents append entries to `shared-log.json`. The app fetches it on load and on
  foreground and merges new entries by id: new meals, sets, weigh-ins, cardio, and patches to existing
  meals or sets (`food-update`, `workout-update`, `food-move`). Unknown types are skipped, not imported. v157: one
  handler per type (`INBOX_HANDLERS`), every add idempotent, and each entry committed on its own (data first, then
  its id in the ledger), so a lost ledger, a full store or one bad entry can no longer duplicate or lose anything.
  v158: every write goes through `inbox.py` (one locked writer that refuses what the phone would not apply), and an
  entry is pruned only after the phone has acknowledged it.
- **Meal counting.** A logged meal is saved instantly as `pending` (not in any total). v138: Claude counts
  it as soon as the push lands (a burst of photos is one call); the nightly sweep and "Count now" catch the
  rest. Each run sends the pending meals with the owner's food defaults and writes one `food-update` per meal.
  Errors and skips stay pending with a reason the app shows; a failed call backs off (a usage limit until its
  reset) and the draft covers new meals meanwhile. Photos picked for a new meal are staged with an optional
  description until "Add meal", so the count always gets the description. v140: several photos staged together
  are one **meal group** (one meal per photo, the description shared as `gd`); the count waits until every
  member's photo has landed, sends the group as one block, and each member gets its own numbers and name.
- **Drafts.** The fallback: while Claude is off or backed off, `draft-food.py` writes an approximate estimate to `draft-state.json`;
  the Today card, Meal History and the verdict count it provisionally (≈, named) until the final count replaces
  it; then the meal shows how far off the estimate was. The CSV's macros count finals only.

- **Statement totals (v210).** A separate program on the PC, outside this repository, turns the owner's statement downloads into
  monthly totals per category and writes one feed file. `serve.py` reads and checks that file on `GET /statements.json`; the app
  keeps the last good copy under `money-statements` (not a `dj-` key, so it never comes back with a push). Nothing flows the other
  way: there is no write route.

- **Car log (v150).** ⛽ Log a fill on the Money tab stages the photos (date from EXIF, who paid required),
  pushes one `dj-car-log` entry and uploads the photos to `private/car-photos/`. Once they have all landed,
  `car-log.py` reads them with Claude, checks the numbers against the Gas Log (via the budget script) and posts
  the row; a cut-off total, a trip-only dash or anything else uncertain comes back as a form on the phone. The
  sheet stays the source of truth; the Car card re-reads it after a post.

`docs/agent-contracts.md` has the exact shapes and rules; `docs/operations.md` covers running it.

## Testing

- `harness/harness.js` runs the real app files in order inside one Node `vm` context with DOM,
  `localStorage` and `Date` stubs, at pinned dates. Public sections assert behaviour derived from the
  loaded data, so they pass on the demo and on a private overlay. The owner's private sections add dated
  checks and a byte-diff of rendered output against the last single-file version, which is how the
  module split was proven to change nothing.
- Render comparisons (the P3 snapshot, the private byte-diffs) compare structure and text, not styling:
  `normRender()` in `harness/harness.js` drops every inline `style` value, keeping only whether an element
  is `display:none` (that is behaviour), and `sameRender(a, b)` is the one comparator (v167). Styling has
  its own rule-based test from v168 on (section 62: no colour literals, every `var()` defined, contrast).
- `tests/` (pytest) covers the server allowlist, POST hardening, the seq rule, `food_common`, the draft
  requests to Ollama, and shell consistency.
- CI runs both (the harness under UTC and under a time zone with daylight saving, since day keys are local time).
