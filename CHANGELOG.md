# Changelog

Release notes for each `sw.js` VERSION.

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
