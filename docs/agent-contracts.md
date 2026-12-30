# Agent contracts

The phone and the PC never share memory. They exchange a handful of files and endpoints (listed below), and every agent that
touches them (the PC scripts, or a Claude session working for the owner) follows the rules below. The rules
exist because each one was broken once.

Shared ground rules:

- **Atomic writes only.** Write a temp file in the same folder, flush, `os.replace` it over the target, then
  read it back. A phone must never fetch a half-written file. `food_common.atomic_write` does this.
- **Errors never become data.** A failed or uncertain estimate is a skip with a reason, never a zero or a
  guess. Unreadable input files abort the run without touching anything.
- **Dates are local days.** Food entries use the *food day* (it rolls at `FOOD_DAY_ROLL_HOUR`, 4 AM, so a
  meal eaten at 01:00 belongs to the previous day). v182: workout entries use the *workout day*, which rolls at
  `WORKOUT_DAY_ROLL_HOUR` (the same 4 AM), so a set done at 00:10 after a late session belongs to the session's date
  and its weekday (`day`). Before v182 they used the calendar day.
- **The phone owns its data.** Agents add entries or patch specific ones by id. They never rewrite the
  phone's state wholesale, and they cannot delete what is already on the phone.

## 1. Device push: `POST /push-logs` → `device-logs.json`

The phone snapshots every `dj-` localStorage key and posts it after any change (4 s debounce), on load, on
foreground and right after End Workout; a backgrounded app flushes a pending push with `sendBeacon`.

```json
{"v": 3, "pushedAt": "2026-10-26T15:00:00.000Z", "seq": 412, "device": "d-<24 random base-36 characters>",
 "day": "thu", "sec": "main", "phase": 1, "done": {"thumain0": true},
 "ls": {"dj-workout-log": "[…]", "dj-foodlog-2026-10-26": "[…]"}}
```

- `ls` maps each key to its raw string (JSON, except a few plain values).
- `seq` is a persisted counter. The server refuses a snapshot whose `seq` is lower than the stored one with
  `409 {"state": "stale-seq", "seq": N}`; the app adopts `N` and retries once. An equal `seq` (a retry) is
  accepted. `v` became 2 in v122, when `tueMode` was dropped, and 3 in v156, which added `device`.
- **Device pinning (v156).** `device` is the install's random id (`dj-device-id`, made once; `^[A-Za-z0-9_-]{8,64}$`,
  anything else is a `400`). The mirror is pinned to one id (`private/device-pin.json`, server state written by
  `serve.py` and `tools/device-pin.py` only; rules in `pin_common.py`): the first id whose push passes the seq guard
  without a `stale-seq` refusal first and carries a non-empty `dj-workout-log` or `dj-foodlog-<date>` is pinned once
  its mirror is written. Pinned: any other id, or no id, is `409 {"state": "foreign-device"}` and nothing is written;
  the pinned id still gets `stale-seq`. Unpinned: an id refused `stale-seq` is recorded (`staleSeen`) and refused
  `foreign-device` afterwards; a push with no id is accepted (an app older than v156). The app adopts a `seq` only on
  `stale-seq`; on `foreign-device` it stops pushing for the session and shows a banner. An unreadable pin file is
  `503 {"state": "pin-unreadable"}` for every push. Re-pairing: `python tools/device-pin.py --show | --clear`.
- **Restore (v159): `POST /restore {"device": id}` → the PC's copy, once.** The refused banner shows a restore code
  (the id's last 6 characters, upper case; `pin_common.restore_code`). `tools/device-pin.py --grant-restore <code>
  [--from YYYY-MM-DD] [--minutes N]` writes a one-time `grant` into `device-pin.json` (default 60 minutes). The
  install whose id gives that code gets `200 {ok, source: "mirror" | "snapshot-<date>", pushedAt, seq, ls}`: the
  mirror's (or that snapshot's) `ls` and the mirror's current `seq`; the grant is marked used before the answer is
  sent. Otherwise `403 {"state": "no-grant" | "grant-used" | "grant-expired" | "wrong-device"}` and nothing changes;
  `503 source-unreadable` keeps the grant. The app replaces its `dj-` keys with `ls` (its own `dj-device-id` stays),
  sets `dj-push-seq` to `seq` last and reloads. The pin moves on that id's first push with `seq` above the served one
  and a log (the restored store); until then every push from it is `foreign-device`, never `stale-seq`, so the empty
  store it had cannot adopt a seq and overwrite the mirror. Same POST rules as §7 (JSON + `X-Train-Client`).
- `serve.py` keeps the previous snapshot as `device-logs.prev.json` (v155: rotated atomically, and not on an
  equal-`seq` retry, so `.prev` is never a copy of the current file). v155: it also keeps the day's last push as
  `private/snapshots/device-logs-<PC local date>.json`, pruned by count to the newest `snapshotDays` (private/server.json,
  default 90). The reply is `{ok, bytes, snapshot}`; `snapshot: false` means the dated copy failed (the reason is in
  `serve-error.log`) while the push itself succeeded. **None of these files is ever served**: they hold the phone's
  whole store. (Before v185 that included `dj-sheet-url`, a credential; v185 removed it, §6.)

Reading it:

- Everything is as of `pushedAt`. If it predates the question meaningfully, ask the owner to open the app
  once rather than exporting a hole.
- Tolerate a read during a replace (retry once); if the file is unparseable, use `.prev.json` and say so.

## 2. Inbox: `shared-log.json` → the phone

Agents write `{"v": 1, "entries": [ … ]}`. The app fetches it network-only on load and on foreground
(60 s cooldown) and merges each entry whose `id` it has not imported yet. Imported ids are recorded in
`dj-shared-imported-ids`, so an entry the owner deleted on the phone never comes back. Since v175 the ledger is
`{id: the local day it was imported}` (a list from before v175 converts on first read); an id leaves it only once its
entry has left `shared-log.json` and it is older than `INBOX_LEDGER_KEEP_DAYS` (60, `app/config.js`).

The phone says what it did with each entry still in the inbox in `dj-inbox-status` (v175), which rides the push:
`{id: {state, why?, at}}`, state `applied` (written, or already there), `superseded` (the phone's own change won, e.g. a
weigh-in for that day exists, a meal re-dated on the phone), `waiting` (tried again next sync; why says what it waits
for) or `rejected` (malformed, no date, or its handler threw: never retried). `python inbox.py status` joins it with
the inbox: anything not applied, ranked (see below). Ask for a rejected entry again, fixed.

How the phone applies them (v157, `INBOX_HANDLERS` in `app/sync.js`; the type list is that table's keys):

- One entry at a time. Its data is written first; its id is recorded (and the ledger saved) only after that write
  succeeded, or when the entry is a noop or rejected. An entry that must wait (target not on the phone yet, photo
  still queued, store full, the stored list it would write unreadable) is not recorded and is tried again next sync.
- Every add is idempotent, so a lost ledger can never duplicate anything: a set is added only if no set has its id; a
  meal only if no food day has its id (it may have been re-dated); cardio by id; a weigh-in one per date; drops are
  added once per entry (the set keeps the entry ids in `dropsFrom`; on a set from before v157, drops already ending its
  list count as added); a swap once per entry (the row keeps `srcId`) or when an identical row exists. Patches
  (`workout-update`, `food-update`) and moves re-apply to the same result.
- A malformed entry is rejected: a console error, recorded, never retried. An entry whose handler throws is rejected
  the same way and shown once in a banner; the rest of the batch still applies.
- A ledger that exists but does not parse stops the import with a banner (nothing is imported: without it a deleted
  meal would come back). A stored list that does not parse is never overwritten by an inbox write.
- A failed fetch of `shared-log.json` (an HTTP error, a malformed file, a throw in the merge) is shown on the Meals
  tab's status strip until a sync succeeds; offline and a 404 (no file yet) are not failures.

Writing (v158): **`inbox.py` is the only writer.** The PC scripts call `inbox.add()`; a chat session runs the CLI.
Never edit `shared-log.json` by hand or with your own script.

```
python inbox.py add '<one entry as JSON, or a JSON list of entries>'
python inbox.py add --file entry.json        # or: ... | python inbox.py add -
python inbox.py validate                     # read-only: problems in the file, old entries the phone has not taken
python inbox.py status                       # read-only (v175): what the phone did with each entry, as of its last push
```

`status` lists REJECTED, then UNEXPLAINED (the phone pushed after the entry was added and has no record of it), then
WAITING, then NOT-SEEN (added after its last push), then the counts. Exit 1 when anything is rejected or unexplained,
2 when the mirror or the inbox cannot be read.

Run it from the app folder (or pass `--dir <app folder>`). Example, a set logged in chat (PowerShell: wrap the JSON in
single quotes as here; or write it to a file and use `--file`):

```
python inbox.py add '{"id": "c-20261225T181500Z-bench", "type": "workout", "date": "2026-12-25", "exercise": "Barbell Bench Press", "weight": 185, "sets": 1, "reps": 6}'
```

It prints `added 1: c-20261225T181500Z-bench` (exit 0), or one `PROBLEM <id>: <what>` line per problem and
`REFUSED: invalid, nothing written` (exit 1). Exit 2 = the file is unreadable, the lock stayed busy (10 s), a write
failed, or `private/server.json` is malformed: nothing was written, report it.

What `add` does, under `shared-log.lock` (an OS lock: a writer that dies releases it, so it never goes stale):

1. Re-reads the file. If it is unparseable it stops (`unreadable`) and never regenerates it.
2. Checks every entry against the shapes below - the checks `app/sync.js` makes, plus a wrong-typed optional field
   the phone would silently drop. One bad entry refuses the whole batch. Also refused: an `id` already in the file
   or repeated in the batch, an unknown `type` (the type list is the phone's `INBOX_HANDLERS`; a pytest keeps the
   two equal), a `date` that is not a real `YYYY-MM-DD`.
3. Stamps `at` (UTC, ISO) on each entry that has none.
4. Prunes: an entry is removed only when the phone has **acknowledged** it (its id is in `dj-shared-imported-ids` in
   `device-logs.json`) **and** its `at` - for an entry from before v158, its `date` - is older than
   `inboxRetentionDays` (`private/server.json`, default 14, the one retention setting; `draft-food.py` keeps drafts
   as long). An unacknowledged entry is never pruned, however old; `validate` lists them as `WARN`.
5. Appends, writes atomically, reads back (`write-lost` if an entry is missing after the write).

Other rules for whoever builds an entry:

- `id` is unique per logical event: `c-<UTC timestamp>-<slug>` for chat-sourced entries, `u-…` for updates. Fix a
  sent entry with an update entry, never by editing it.
- The phone skips an unknown `type` without marking it imported (so a newer app can apply it later); `inbox.py`
  refuses one, since nothing on this PC should write a type the phone does not know yet.

Entry types:

| `type` | Shape | Effect |
|---|---|---|
| *(none)* | `{id, date, n, kcal, p, c, f, sugar?, fiber?, satf?, photo?}` | a new counted meal on that food day |
| `workout` | `{id, date, day?, exercise, weight, sets?, reps, sec?, note?, unit?, ld?, plates?, drops?, wu?}` | a logged set, checked as the card checks one (v176, `validSetInput`; `inbox.py` refuses the same): `exercise` must be in the library (the program's `LD_BY_NAME`, the phone's custom exercises, or one a `custom-session` / `day-edit` entry defines: send that first; on the phone a set under an unknown name waits, status `waiting`, and applies in the sync that brings the definition); `sets` is 1 (one entry per set); `reps` a whole number ≥ 1, or for a timed hold `sec` (whole seconds ≥ 1) with `reps: null`; `weight` null or within the load type's bounds (`LOAD_TYPES[ld].wMax`, signed for bodyweight: assisted is negative); `day`, `ld` and `unit` are derived from the date and the exercise when left out, and refused when they disagree; `plates` is type-checked before it is kept; `drops` is `[{weight, reps}]` (weight in the set's unit, or null for bodyweight; reps a whole number ≥ 1) and is dropped with a console error if malformed, on a timed set or on a warm-up; v152 `wu: true` = a warm-up / hold set (`docs/data-contract.md`, never a working set: no target, no drops, not counted), with reps or `sec` + `reps: null`; `wu: false` or absent = a working set; any other `wu` is not logged (console error, marked imported: a set is never guessed to be one or the other) |
| `workout-update` | `{id, date, target, weight?, reps?, sec?, unit?, ld?, note?, plates?, exercise?, wu?}` | patches the set whose `id === target`; `reps: null` / `sec: null` clear the field; v152 `wu: true` makes it a warm-up, `wu: false` / `null` a working set again. Checked before anything changes: a malformed `wu`, or `wu: true` on a set with drops (a warm-up never has drops), changes nothing (console error, marked imported) |
| `workout-drops` | `{id, date, target, drops}` | appends drop sets (`[{weight, reps}]`, as on `workout`) to the set whose `id === target`; ignored on a timed set (v136) or a warm-up (v152) |
| `swap` | `{id, date, slot, from, to, sess?}` | swaps the exercise in `slot` (section key + index, e.g. `main1`) on that date, as the card's ⇄ does; `to` must be an exercise in the program or one of the owner's custom exercises (`dj-user-exercises`, v142); applies only while the slot still resolves to `from` (v137) |
| `custom-session` | `{id, date, name?, mode?: 'replace'\|'add', exercises: [{n, ld?, region?, regions?, rx?}]}` | the date's custom workout (v146, `dj-custom-<date>`), as "＋ Custom workout" builds one: a name the app does not know needs `ld` + `region` (v153: optionally `regions`, the other muscles it works — distinct `MUSCLE_GROUPS` keys other than `region`) and is added to `dj-user-exercises` (`validUserExercise`; bad `regions` refuse the whole entry); a definition given for a name the app already has is ignored — the inbox never re-tags an exercise (DJ's Edit in the picker does); `replace` (the default for a new one) picks `custom` for that date and keeps the replaced pick in `was`. An existing record for the date is merged: new names are appended, `name`/`mode` replace its own when given. Validated before anything is written; a malformed entry is skipped with a console error and marked imported |
| `day-edit` | `{id, date, add?: [{n, sec, ld?, region?, regions?, rx?}], remove?: [{n, slot?}]}` | v147: adds exercises to / removes cards from that date's programmed day (`dj-dayedit-<date>`), as "＋ Add exercise" and the card's ✕ do. `sec` is one of the editable sections (`warm`, `power`, `main`, `core`, `prep`); an unknown name needs `ld` + `region` (v153: optionally `regions`, as in `custom-session`) and is added to `dj-user-exercises`; a removal without `slot` is found by name in the day as it resolves now (a `slot` must hold that name). A name already in the day, or a card already removed, is skipped (idempotent); a name swapped out of the day is refused. Validated before anything is written; a malformed entry is skipped with a console error and marked imported. A phone older than v147 leaves the entry unimported until it updates; to add for such a phone, send a `custom-session` with `mode: 'add'` |
| `cardio` | `{id, date, activity, min}` | a cardio entry |
| `weigh` | `{id, date, w}` | a weigh-in (one per day; an existing one wins); v176: `w` above 0 and at most `BW_MAX` (1000 lb), `date` not after today |
| `food-update` | `{id, date, target, kcal?, p?, c?, f?, n?, photo?, sugar?, fiber?, satf?, dateNote?, ifPending?}` | patches a meal in place; carrying **all four** of kcal/p/c/f also clears `pending`. v151: `dateNote` (text, ≤ 200 chars) = why a day the description stated was **not** applied; the meal keeps it and its row reads "day not changed: … · Change day"; v177 `ifPending: true` (the meal count sets it): applies only while the meal is still pending, so a meal DJ counted himself stays his (status `superseded`) |
| `food-move` | `{id, date, from, target, why?}` | moves a meal whole from food day `from` to `date`. v151: the meal keeps `moved: {from, why?}` and its row reads "moved from <day>: “<why>” · Undo"; `why` (≤ 200 chars) is the owner's words that said which day. A move whose meal is no longer on `from` but is on the phone under another day was re-dated by the owner: it is **superseded** (marked imported, the phone's day wins) |
| `workout-summary` | `{id: 'ws-<date>-<n>', date, day, sess, sets, model, at, sections: {headline, progress[], improve[], add[], goal, next[], food: {verdict, changes[]}, flags[]}}` | the post-workout summary (v144, §9): stored in `dj-workout-summaries` (newest first, one per id, capped) and shown on Home; a malformed one is skipped with a console error and marked imported |
| `workout-delete` | `{id, date, target, expect?}` | v177: deletes the set whose `id === target`; already gone = done |
| `food-delete` | `{id, date, target, expect?}` | v177: deletes the meal whose `id === target`, on whatever food day it now sits (its queued photo too); already gone = done |
| `weigh-update` | `{id, date, target, w, expect?}` | v177: sets the weight of the weigh-in on day `target` (weigh-ins are one per day); checked as `weigh`; no weigh-in that day yet = waits |
| `cardio-update` | `{id, date, target, activity?, min?, expect?}` | v177: patches the cardio entry whose `id === target`; not there yet = waits |
| `cardio-delete` | `{id, date, target, expect?}` | v177: deletes the cardio entry whose `id === target`; already gone = done |
| `exercise-update` | `{id, date, target, renameTo?, ld?, region?, regions?, rx?, std?, form3d?, expect?}` | v177: `target` is an exercise name. `ld` / `region` / `regions` / `rx` change one of DJ's custom exercises; v196 `std` names its strength class (a `STRENGTH_CLASSES` key, `app/config.js`; `null` clears it), which ranks it on the Ranks card; v203 `form3d` names its 3D form demo (a catalogue id, `SHARED.FORM3D_ID_PATTERN`; when the pack is fetched, one of `vendor/form3d/data/catalog.json`; `null` clears it — run `python tools/form3d-fetch.py --update-pin` after the phone syncs it). `renameTo` renames it everywhere a record names it (sets, custom workouts, day edits, swaps; into a library name its definition is hidden), or moves sets logged under a name the library never had onto a library name (the repair for those rows). Nothing under `target` = done. `expect` may name `rows` (sets under `target`), `ld`, `region` |
| `form-check` | `{id: 'fc-<YYYYMMDDTHHMMSS>-<6 hex>', date, exercise, slot?, at, state: 'done'\|'unreadable'\|'unavailable', why?, pattern?, side?, frames?, held?, reps?, partials?, cut?, score?, cue?, cueKey?, fade?, cm?, video?, tookS?}` (v205 `video`: `form-replay/<its own id>.mp4`, done only) | v204: the PC's video form check of one uploaded set video (`form-check.py`, §11), stored in `dj-formchecks` (newest `FORM_CHECK.listMax`); it replaces the phone's own `pending` record with the same id (the upload's job id). Written only by `form-check.py`; `inbox.py` checks it with `form_common.entry_problems`, the worker's own rule |

`expect` (v177, on every correction type): `{field: value}` that must match the record as it is on the phone now —
the version the PC saw. A mismatch rejects the entry (status `rejected`, `expect: <field> is …`) and leaves the record
alone, so an edit DJ made since is never overwritten. Read the record from the mirror (`device-logs.json`) first.

Retry semantics: an update or move whose target is not on the phone yet is **not** marked imported, so it
is retried on every sync. A move also waits while the meal's photo is still queued for upload. A move is
idempotent once the meal is at its destination; any later `food-update` for that meal must use the
destination date and come after the move in the file. `photo` must match `food-photos/<safe name>`.
The phone applies every move through one function, `moveFoodEntry` (`app/food.js`), the same one its own re-date
controls use (v151).

## 3. Meal counting: `autofill-food.py`

Runs **per meal** (v138), nightly at 04:30 as the sweep (after the 4 AM food-day roll), and when the owner
taps **Count now** (`POST /request-fill` → `202 started`, `409 running`, `429 rate-limited` with `retryIn`, or
`400 stale-snapshot` when the phone's last push is older than 120 s, meaning the push before the button
failed). One lock (`autofill.lock`, with a `staleAfter` time) keeps the paths from overlapping.

- **Per meal.** After a push or an `/upload-food` with a meal `fill_work()` can count, `serve.py` touches
  `autofill.poke` and spawns `autofill-food.py --trigger=meal` (or leaves the poke for the run in flight). The
  run waits for `quietS` seconds without a push or poke (at most 60 s), so a burst of photos is one call, and
  counts again when meals land mid-run (only the new ones, at most 3 passes). Config: `private/server.json`
  `"autofill": {"model": null, "perMeal": true, "quietS": 10}` — `model` null = the claude CLI default
  (the `AUTOFILL_MODEL` env var overrides it); no block = no per-meal count.
- **Failsafe.** A failed Claude call leaves the meals pending and sets the backoff in the state:
  `autoRetryAt` is a minute after the reset a usage-limit message names ("resets 7am (America/Toronto)",
  "resets Nov 3, 7am (…)", "resets 7:30 pm", "resets 19:00"), else 15 min doubling to 6 h; `limit`,
  `limitReset` and `failures` say why. The run wakes `draft-food.py` (`--trigger=fallback`). Until
  `autoRetryAt`, `serve.py` sends new meals to the draft instead (also while `perMeal` is false, the block is
  missing or malformed, `autofill.off` exists or the CLI is missing). Count now and the nightly sweep ignore
  the backoff; the next successful call clears it and its `food-update`s (each with `date`) replace the drafts.

1. Read `device-logs.json` (falling back to `.prev.json`) and collect every `pending` meal across all dates
   (`food_common.fill_work`). Skip meals whose photo is still queued and not yet on disk (`waiting-photo`) or
   missing on disk (`photo-missing`), and meals that already have a full `food-update` waiting in the inbox.
   **Meal groups (v140).** Meals sharing a `g` (several photos staged with one description `gd`, across all
   dates, so a re-dated member stays in its group) are counted together: while any pending member is
   `waiting-photo`, its ready siblings are skipped `waiting-group` (`group-photo-missing` when a member's photo
   is missing). Membership is what the snapshot holds: a deleted, counted or already-answered member never blocks.
2. Send all of them in **one** headless call: `claude -p` with `Read,WebSearch,WebFetch` allowed (`Read` only
   inside `food-photos/`, where the call runs; v160 sandbox: no MCP server, user settings ignored, permission mode
   `dontAsk` - `docs/threat-model.md` §6) and `Bash,PowerShell,Edit,Write,NotebookEdit` disallowed, plus the owner's food-defaults file (shorthand → numbers),
   which lives in `private/` and is required (missing → `config-error`). Nutrient keys come from
   `NUTRIENTS` in `app/config.js`, never a hand-kept copy. A group is one block: the shared description once,
   then each member's id, food day and photo. The rules: match each part of the description to the photo that
   shows it, each member's numbers cover only its own photo, every described item is counted exactly once
   across the group (one with no photo goes on the most related member, whose `n` says so), `n` is required for
   group members, and a second photo of the same food is `{skip, duplicateOf: <sibling id>}`. Siblings counted in
   an earlier run are listed under "already counted" tagged "same group".
3. The model returns a JSON array, one object per id, or `{id, skip: true, reason}`. Python validates every
   number and does all file I/O: valid answers become `food-update` entries; anything else stays pending
   with its reason. **Stated day (v151).** Each meal line names its food day and its logged time with the weekday
   (`food day: Thu 2026-12-24 | logged: Thu 2026-12-24 13:05 local`), and the model may add `"day": "YYYY-MM-DD"` and
   `"dayQuote": "<the exact words>"` when the description says the food was eaten on an earlier day (a group: the
   same on every member). `food_common.resolve_stated_day` decides, and every check fails closed: (1) the meal must
   still sit on the food day of its `at` (otherwise the owner picked or moved its day, which wins); (2) `day` is a
   real date, before that day, at most `FOOD_BACKDATE_DAYS` before it and before today; (3) `dayQuote` is in the
   description (`n` or `gd`, any case); (4) the quote names exactly one day and it is `day` (a weekday = the latest
   one before the food day, a full weekday name with one typo counts; yesterday / last night = the day before; a
   month and day); (5) a relative word logged between midnight and `FOOD_DAY_ROLL_HOUR` is ambiguous; (6) a group's
   members agree and are all in this run (`resolve_stated_days`). A passing day writes a `food-move` (`mv-<stamp>-auto-<meal id>`,
   `why` = the quote) and then the `food-update` dated to the destination; a refused one still writes the count, at
   the meal's own day, with `dateNote` = the reason. Both go to `autofill.log`. (v158: the old rule that
   `FOOD_BACKDATE_DAYS` stay below `PRUNE_DAYS` is gone - the inbox prunes only acknowledged entries.) Known gap: the "already
   counted" list covers the meal's current day only, so a moved meal is not checked against its destination day. A `duplicateOf` is kept when it names a counted meal, or (v140) a sibling in the same
   group that this same answer estimates. A group member answered without `n` keeps its numbers (WARN in the
   log; the row reads "Photo i of N"); a member the answer omits stays pending for the next run.
4. Write `autofill-state.json` (served network-only to the status strip):
   `{v: 3, lastRun, startedBy, lastResult, filled[], skipped[{id, reason, duplicateOf?}], pending, snapshotAt, durationS, error,
   failures, autoRetryAt, limit, limitReset}`. v3: skips carry forward while their meal is still pending (so a
   `duplicateOf` survives a later run that says nothing about that meal); a meal run writes `lastResult: "running"` first.
   v132: the prompt lists what is already counted on the pending meals' food days (the phone's counted meals
   and the inbox's food entries, final numbers only). A pending meal that repeats one is estimated as the
   remainder, or skipped with `duplicateOf: <counted id>` (kept only when that id really is in the list);
   the app then stops counting that meal's draft.

An empty run never calls the model. `autofill.off` in the app folder pauses it.

## 4. Drafts: `draft-food.py` → `draft-state.json`

A draft is a quick, local, approximate number for a meal that waits for the final count. **A draft is never
the record.** v132: it counts *provisionally* in one place only, the Today card (marked ≈), until the final
count replaces it.

- **Trigger.** After each successful push, and after an `/upload-food` that lands a queued meal's photo,
  `serve.py` checks `food_common.draft_work()` (a queued photo whose file is already on disk counts as
  ready) and spawns the worker when a pending meal needs a draft. If one is already running it touches
  `draft.poke`, and the worker re-scans before it exits.
- **Model.** A separate Ollama instance on `127.0.0.1:11435`, on the GPU named in `private/server.json`
  `draftGpu` (`{uuid, name, pciId, minFreeMiB}`, read only by `food_common.load_draft_gpu`; no default card).
  One meal per request, photo downscaled to at most 896 px, `num_gpu` = all of the model's layers. Each
  request names its own `keep_alive` (2 min per meal), and the model is unloaded explicitly after the batch
  so the VRAM goes back right away. A timed-out meal is asked once more.
- **Full offload or no draft.** Before loading, the card needs `minFreeMiB` free, else the meal gets the
  transient skip `gpu-busy`. After an answer `/api/ps` must show `size_vram == size`, else the answer is
  discarded, the model unloaded and the skip is `gpu-partial`. Both retry after 60 s and 180 s, then on the
  next push; the meal stays pending and the row says "PC GPU busy". Never a CPU fallback.
- **Answer contract.** `{items: [{name, kcal}], kcal, p, c, f, unsure, basis}`. `unsure`, items that don't
  add up to the total (beyond max(50 kcal, 10 %)), or macros that don't match the calories by Atwater
  (beyond 25 %) become a skip (`estimator-unsure`, `inconsistent`, `invalid-numbers`, `parse-error`). No
  clamping, no correction factor. Transient failures (`ollama-down`, `timeout`, `http-error`, `gpu-busy`,
  `gpu-partial`) retry on the next push; other skips wait until the meal's text or photo changes.
- **Guard.** A valid answer can still be one of the model's known misses. It is kept with `hold` and is not
  counted: `placeholder` (exactly 1000 kcal) or `off-history` (more than 2.5x above or below the median of
  the owner's final meals with the same name in the last 30 days, at least 3 of them; else of all his final
  meals, at least 10; with less history there is no check). The row shows "≈N unsure — not counted".
- **State.** `{v: 1, lastRun, startedBy, lastResult, error, model, durationS, snapshotAt,
  drafts: {<id>: {date, of: {n, photo}, kcal, p, c, f, src, basis, at, model, ms, hold?}}, skipped: [{id, reason, of, transient, at}]}`.
  `of` records the inputs; if the meal's name or photo changes, the draft is stale.
- **Meal groups (v140).** Still one photo per request. A nameless group member's prompt carries the shared
  description as context ("one of N photos of one meal") with the rule "estimate ONLY what is visible in this photo".
- **On the phone.** `applyDrafts()` copies a newer draft onto the meal as `entry.draft`. It never clears
  `pending`. `dayFoodTotals()` returns `{n, pend, final, draft, prov, est, unknown, unsure, waiting}` and no flat
  macros: `prov` (= `final` + drafts that pass `draftCountable()`: current, not held, not a reported duplicate)
  feeds the Today card, Meal History (every day) and the day verdict and review, always marked ≈ while a draft
  is in it; `est` names those meals and `unknown` the pending meals with nothing countable ("not counted yet",
  never 0; the verdict makes no "under" call while any exist). The CSV's macro columns (blank while pending),
  and the autofill read `final`. When the final count lands (the `food-update` merge clears `pending`
  and sets `countedBy: 'claude'`; typing all four numbers sets `'manual'`), the draft leaves `prov` by
  construction and stays on the entry, shown as "local est. A kcal / B g → Claude C / D (local was N% low)".
  `draftAccuracy()` gives the median signed error over every compared meal (held drafts excluded), shown once
  `DRAFT_BIAS_MIN_N` meals have both numbers; display only, it never scales a draft (v145).
  `draft-food.py` keeps a draft `inboxRetentionDays` (v158; 14 by default) whether or not its meal is still pending (v145), so a count that
  lands before the phone copies the draft no longer loses the comparison.
- **Agent rules.** Never copy draft numbers into a `food-update`, never write drafts to the inbox, and never
  include `entry.draft` in the counting prompt, so the final estimate stays independent.

`draft.off` pauses it (the keeper then also stops starting the model server).

## 5. Uploads

- `POST /upload-food?date=YYYY-MM-DD&id=<meal id>` (image body): saves `food-photos/<date>-<id>.jpg`,
  no-clobber, 15 MB cap, returns `{ok, saved: "food-photos/…"}`. The app queues photos in IndexedDB and
  uploads them when it can, so capture works offline. v132: idempotent - the same bytes again (a retry whose
  answer was lost) return the stored name and refund the bytes, never a new `-1.jpg`; a landed photo wakes
  the draft worker straight away. The app pushes a new meal at once and retries a failed push after 5, 15
  and 45 s; coming back online pushes, and every return to the app refetches `draft-state.json`.
- v150: `POST /upload-car?id=<car entry id>&i=<0-9>` (image body): saves `private/car-photos/car-<id>-<i>.jpg`
  with the same rules (no-clobber, idempotent, 15 MB) and returns `{ok, saved: "car-…jpg"}`; there is **no GET
  route** for it. A bad id or index is a `400`. See §10.
- `POST /upload-video` (the `/upload` page): large files to `videos/`, served back with range support.
- v204: `POST /upload-video?name=…&ex=…&date=…&pattern=…&held=0|1[&slot=…][&h=<cm>]` is a **form check** (§11): the
  fields are checked before the body is read (`400 bad-form-fields` with the problems; `503 form-off` while `form.off`
  exists), the video lands as `private/form-videos/<job id><ext>` (no GET route) with `<job id>.job.json`, and the
  answer is `{ok, job, bytes}`.
- All uploads share a per-day byte budget and a free-disk floor; past either the server answers `507`.

## 6. Google Sheet sync (removed in v185)

The phone used to POST its sets and counted meals to an Apps Script web app (`apps-script.gs`) on End Workout and
Review meals, and read `server-synced.json` for ids a server-side export had sent. v185 removed all of it (plan
decision 2): it had no URL configured on the phone, and the URL was a bearer credential carried in every device push
and dated snapshot. The startup migration `v185-retire-sheet-keys` removes `dj-sheet-url`, `dj-workout-log-synced`
and `dj-food-synced-ids` once (recorded in `dj-migrations`). `server-synced.json` is no longer served (404). The
records of truth are the phone's store, its mirror and the v183 CSVs.

## 8. Money tab: `GET /money.json` → the budget sheet (v128, optional)

The owner's budget Google Sheet is the source of truth; the app only reads it. `budget-apps-script.gs` is
bound to that sheet as a web app (Execute as: owner, access: anyone holding the URL **and** the key). It
finds every block by its column-A label and every column by header text, so rows can move. v185: text it writes
that starts with `= + - @` (or a tab / CR) is written with a leading apostrophe, so a note or an agent's name can never
become a formula; `autofill-food.py` also refuses a meal name like that (`food_common.formula_like`).

- `private/budget.json` = `{"url": "https://script.google.com/macros/s/.../exec", "key": "..."}`, read by
  `budget_common.py`. No file = 404 `{state: "not-configured"}`; a malformed file = 500 `config-error`.
- `GET /money.json?month=YYYY-MM` → `{ok, fetchedAt, summary}`, cached 60 s per month in `serve.py`,
  sent `Cache-Control: no-store`. A timeout, a non-JSON reply (Google's sign-in page) or `{ok:false}` from
  the sheet = 502 `{state: "upstream-error", error}`. The URL and key never appear in a reply or a log.
- `summary` = `{month, income, spent, leftOver, categories:[{name, budget, actual}], eatingOut:{category,
  budget, actual, daysPerWeek, perDay, days:[wd], occasional:[wd], entries:[{date, amount}]},
  debts:[{name, balance, rate, monthly, months}], expenseCategories, errors}`. Blank cells are `null`,
  never 0; an error cell is `null` plus an `errors[]` line. The eat-out weekdays are sheet cells.
- The phone keeps the last good copy in `money-state` (not a `dj-` key, so it never rides the device push).
- **v149: the car.** The reply carries `v: 2` and `summary.car` = the Gas Log summary (`carSummary`, pure and
  harness-tested), or `{ok: false, error}` when the Gas Log can't be read (the budget still answers):
  `{ok, month, thisMonth: {fills, litres, spend, km, costPerKm, unpaidFills} | null, prevMonth | null, avgCentsPerL,
  odometer: {km, date, src: 'fill'|'reading'} | null, kmPerDay, readings: [{date, km, src}], l100: {last: {value, date} | null,
  avg, check, stretches}, tankL, oil: {intervalKm, lastAtKm, dueAtKm, kmLeft} | null, lastFill, lastFullFill, recent[≤5], errors}`.
  Month numbers come from the **Gas by Month** tab (by header); `spend` is what the owner paid (a fill someone else
  paid for is written with `Total $ (receipt)` = 0 and counted as `unpaidFills`: total 0 with litres, never a Notes
  match). The settings (tank, `Avg L/100 km`, the two oil labels) are the Gas Log's `Setting | Value` block, found by
  its header. `l100.avg` is the sheet's own cell; `l100.check` recomputes it as total litres ÷ total km between the
  first and last full fill (never a mean of per-tank values), and a gap over 0.1 is an `errors[]` line (the sheet's
  formulas stop at a fixed row). A fill without litres inside that stretch is an error line too. `kmPerDay` = (latest −
  earliest reading) ÷ days over last month and this month. No `Gas by Month` tab or row = `null`, never zeros. The Car
  card (`app/car.js`) renders it from the same `money-state` cache; an old script (`v: 1`, no `car`) shows how to update.
- **POST (`doPost`, v149; first caller: v150's `car-log.py` via `budget_common.post_rows`).**
  `{key, dryRun?, rows: [...]}` with rows `{tab: 'Expenses', id, date, category, amount, notes, force?}`,
  `{tab: 'Gas Log', id, date, total?, litres?, centsPerL?, odometer?, gaugeBefore?, filledTo?, notes?, force?}` or
  `{tab: 'Odometer', id, date, odometer, notes?, fillDate?}` → `{ok, v: 2, dryRun, results: [{id, state, row?,
  lastDate?, cells?, filled?, fillSkip?}]}`. `state`: `added` (`row` = the sheet row), `duplicate` (the `Id` column
  already has it), `manual-match` (a hand-typed row with no Id: same date + amount, + category on Expenses, + litres on
  the Gas Log when both have them, the odometer on the Odometer tab; skipped unless `force`), `out-of-order` (a Gas Log
  row dated before the tab's last row: never added, even with `force`, because `km since last fill` and `L/100 km` are
  positional formulas; it goes in by hand). A Gas Log row needs a total or litres; `total: 0` is written as 0. Only
  input columns are written; the formula columns are copied down. Every row is checked before anything is written.
  The `Id` header (the Gas Log's blank spacer column N) and the `Odometer` tab (frozen header `Date | Odometer (km) |
  Notes | Id`) are created on the first real write. An Odometer row with `fillDate` also fills that day's Gas Log
  odometer when exactly one row that day has it blank (`filled: 'row N'`, else `fillSkip: 'no-row' | 'has-odometer' |
  'ambiguous'`). `dryRun: true` runs every plan and returns the `cells` each added row would get, writing nothing (no
  Id header, no tab, no row): the write-free live check of the POST path.

## 8b. Statement totals: `GET /statements.json` (v210, optional)

Monthly totals per category from the owner's own statement downloads. A separate program on the PC, outside this repository, reads
the downloads and writes **one feed file**; this side only reads it. Neither side imports the other's code: the contract is the shape
below, versioned by `v`.

- `private/server.json` `"statements": {"feed": "<absolute path of statements.json>"}`. The file is read and checked on every request
  (`statements_common.py`), sent whole as `{ok: true, feed}` with `Cache-Control: no-store`. No query, no POST.
- Errors, never an empty feed: no block = 404 `not-configured`; a malformed block = 500 `config-error`; no file = 503 `no-feed`; an
  unreadable file, another `v`, a key that is not in the shape, a wrong type or a month that does not add up = 500 `bad-feed` with the
  place (`months[3].income: …`), never the value.
- The shape (`v: 1`, amounts in cents):
  `{v, generatedAt, currency, needsYou, categoryNames: [name], months: [{month, status: "complete"|"partial", accountsMissing, income,
  spending, net, savingsRate|null, savedIn, savedOut, fixed, variable, uncategorised: {amount, count, in}, categories: [{name, amount,
  count, fixed}]}], typical: {months, categories: [{name, median, suggested}]} | null, plan: {goal, target, saved, needPerMonth|null,
  typicalSurplus|null, gap|null, reachedMonth|null} | null, otherCurrencies: [{currency, in, out}]}`.
  The categories plus `uncategorised.amount` are `spending`; `income - spending` is `net`; `uncategorised.in` is money that came in and
  is not placed yet (in no total). A category name must be in `categoryNames` and is at most 40 characters.
- The phone keeps the last good copy under `money-statements` (not a `dj-` key: harness P93).
- **What an agent may read.** Not this feed, neither the file nor the route, and nothing in the folder it comes from: it is the owner's
  own screen, and a category with one payment in it is that payment. The other program writes a second file for agents, with small
  categories folded together; that one is the source for any review.

## 9. Post-workout summary: `workout-summary.py` (v144, optional)

After a workout, headless Claude writes a short summary of the session **and the food around it**, shown at the
top of Home. Config: `private/server.json` `"summary": {"model": null, "enabled": true, "idleMin": 30,
"minSets": 3, "foodDays": 7, "maxAgeH": 48, "maxPerDay": 2}` (exact keys, validated loudly; no block = off) plus
the owner's rules in `private/summary-brief.md` (required; missing = `config-error`; template:
`docs/workout-summary-brief-template.md`).

- **The context comes from the phone.** The target engine is JS; Python never re-implements it nor parses
  `data/*.js`. Every set logged or deleted and End Workout write `dj-workout-ctx` (one, overwritten, today only):
  `{v:1, date, day, sess, focus, note, custom?, name, phase:{i,n,held}, week, goal, repCap, dayTargets, nutrients[], shakes[],
  lifts:[{slot, sec, exercise, swapFor?, rx, ld, timed, hold, target:{kind, weight, unit, text}|null}], lastSetAt,
  endedAt}`. `target` is `targetFor()`, the rule the card shows; `phase` and each `rx` are the programme's phase (v163:
  never a phase chip being previewed); `hold` is the `TARGETS` hold reason. v146: `custom`
  (the custom workout's name, or `true`) is present only when a custom workout replaced the program that day (`sess`
  is then `custom`): the context gets `workout.custom`, an empty `previousNext`, one "Off-program session" rule in the
  prompt, and the run writes no `lastNext`. v147: `removed: [{slot, exercise}]` (after `lifts`) is present only when
  something was taken off today's program, and a lift added for the day carries `added: true` (a removed one is not
  in `lifts`): the context gets `workout.removed` and one "Day edits" rule (removed = on purpose, never a miss).
  v205: the day's form checks come from the mirror, not the context (`dj-formchecks`: done, that date, the newest per
  exercise, each passing `form_common.result_problems`): `workout.formChecks: [{exercise, reps (measured + cut), score,
  cue (null on a held lift), held, lowerS, liftS (the median rep's seconds), romDeg (the median), fade}]` and one
  "Form checks" rule (a measurement of tempo and range, never a diagnosis; mention at most one). No extra call; a
  broken form config leaves them out, with a line in `summary.log`.
- **When.** `summary_common.summary_due`: the context's date has `minSets` working sets (v152: `is_work_set`, warm-ups
  are not counted, and the entry's `sets` is the same count); End Workout was tapped
  (`endedAt`) or `idleMin` passed since `lastSetAt`; at most `maxAgeH` old; not summarised yet (a second one only
  when End Workout is tapped again with more sets, up to `maxPerDay`); neither this summary nor the meal count is
  backed off. `serve.py` checks after every push and spawns `workout-summary.py` (`summary.lock`, never
  `autofill.lock`); otherwise it arms ONE re-armable timer for the next moment that could change the answer
  (`lastSetAt + idleMin`, or a backoff's `autoRetryAt`), also at server start from `device-logs.json`. No polling.
- **The call.** One `claude -p` with no tools (`--tools ""`; v160: and no MCP server, threat model §6), the brief, generic rules (no diagnosis; rehab
  stays within the program's own rx and says stop + see a professional if pain rises; no RIR/RPE terms; an
  incomplete food day is never a shortfall) and the context: today's sets with drops (v152: a warm-up row is marked
  `warmUp: true`, never has drops, and brings one "Warm-ups" rule — not a working set, not a top set or a missed
  target, not in a set total — into the prompt), the last 4 sessions of each lift trained (dates with a working set
  of it), the targets and rx, today's notes (the archive rows for the date + live slot notes, named through the
  context's slots), cardio, the last 8 weigh-ins, the dates trained in the last 14 days (dates with a working set),
  the previous summary's `next` list for the same session; and the last `foodDays` food days (today marked "in progress as of HH:MM"):
  counted meals with their hour and every number, totals against the day targets. A pending meal whose full
  `food-update` waits in the inbox counts with those numbers; one still pending is listed by name as uncounted,
  left out of the totals, and its day is flagged incomplete. v145: a pending meal with a countable local draft
  (`food_common.countable_draft`, the phone's `entry.draft` or `draft-state.json`) is listed under `estimated`
  `[{name, by:'local model', kcal, p, c, f}]` instead, with `totalsWithEstimates`; `totals` stay finals only, and
  `food.localEstimateBias` `{meals, kcalPct, proteinPct}` (or null below `DRAFT_BIAS_MIN_N`) says how far off
  the local model usually is. A meal count in flight
  (`autofill.lock`) is waited for up to 2 minutes.
- **The answer.** One JSON object `{headline, progress[], improve[], add[], goal, next[], food:{verdict,
  changes[]}, flags[]}`; lists and texts within `SUMMARY_LIMITS` (`app/config.js`, read by Python too). Wrong
  types, too long, or any `RIR` / `RPE` / "reps in reserve" is rejected (`summary_common.validate_summary`), asked
  once more, and then recorded (`rule-violation` / `invalid-output`), never written.
- **Failure.** No local-model fallback. A failed or rejected call keeps the workout `queued` and backs off with the
  meal count's rule (a usage limit's reset + 1 min, else 15 min doubling to 6 h).
- **State.** `summary-state.json` (served network-only): `{v:1, lastRun, startedBy, lastResult, error,
  queued:{date, sets}|null, done:{<date>:{count, sets, endedAt, at, id, entry?, resent?}} (v175: `entry` = the newest summary, kept to re-send it if the phone never stores it), lastNext:{<session>:[...]}, failures,
  autoRetryAt, limit, limitReset, durationS}`. The Home card's status line reads it ("Writing…", "waiting for the
  Claude limit until ~7:00 AM", "failed: …").

`summary.off` in the app folder pauses it.

## 10. Gas fills and odometer readings by photo: `car-log.py` (v150, optional)

The Money tab's Car card gets **⛽ Log a fill · 🔢 Odometer only · Type it instead**. The budget sheet's Gas Log stays
the source of truth; the PC writes one row per entry through the budget script's POST (§8), and only once nothing
is uncertain. Config: `private/server.json` `"car": {"model": null, "enabled": true, "fullTankHintTotal": 60,
"fullTankHintFrac": 0.75, "maxKmPerDay": 800, "priceCentsRange": [80, 300], "totalTolAbs": 0.05, "totalTolFrac":
0.005, "tripTolKm": 25, "oilSoonKm": 1000, "litresOverTankFrac": 1.05}` (exact keys, typed and ranged,
`car_common.load_car_cfg`; no block = off, never a default). The tank size is not config: it is the sheet's
(`car.tankL`). Needs `private/budget.json` (§8) and script v2.

The four rules (`car_common.py` header): spend is what DJ paid (someone else paid → Total $ **0**, never blank, and
the litres are mandatory); "full tank" is only DJ's word (the chip or the form; a full-looking fill only *asks*);
a trip meter is never the odometer (it is its own read, a cross-check, and lives only in the Notes); a fill dated
before the sheet's last fill is never appended.

- **The request channel: `dj-car-log`** (a `dj-` key, so it rides the push): `[{id:'c-<ms>-<rand>', v:1, at, kind:
  'fill'|'odometer', date, dateSrc:'exif'|'today'|'typed', shotAt:'HH:MM'|null, paidBy:'me'|'other' (fill only,
  required, never defaulted), full:true|false|null (fill only), text, photos:[{i, queued?:true, saved?}],
  confirmed?:{date, pumpTotal, paid, litres, centsPerL, odometer, noOdometer, full, gaugeBefore, filledTo, litresCalc,
  fillDate?, force?, at}, cancelled?:true, done?:{state, at}}]`. The date is the earliest photo's EXIF
  `DateTimeOriginal`, read on the phone before the downscale (which strips EXIF, GPS included), else today; never
  shifted after midnight (DJ edits it). Done and cancelled entries are trimmed to the newest `CAR_LOG_KEEP`. A
  malformed entry is skipped with its reason in `car.log` and recorded `invalid`, never repaired.
- **Photos: `POST /upload-car?id=<entry id>&i=<0-9>`** (image body) → `private/car-photos/car-<id>-<i>.jpg`, same
  rules as `/upload-food` (no-clobber, idempotent, the day budget, the disk floor), **never served back** (no GET
  route). The phone keeps each photo in IndexedDB (`kind:'car'`, `up:true` once uploaded) for its thumbnail until
  the entry is done or cancelled.
- **When.** `car_common.car_work(ls, state, photo_exists)`, shared by `serve.py` and the worker: an entry is
  *read* once every photo has landed (new photos, or a failed read), *posted* when its numbers are known (a kept
  read, or DJ's `confirmed`), *waiting* while a photo is still on the phone; one the worker already answered with the
  same inputs (`sig`) is left alone. After every push and every `/upload-car`, `serve.py` spawns `car-log.py`
  (`car.lock`; a live run gets `car.poke` and re-scans before it exits). Reads wait while a Claude backoff runs (this
  one's or the meal count's); posts never do.
- **The read.** One `claude -p` per entry with only the `Read` tool, run in `private/car-photos/` and allowed to
  Read only there (v160 sandbox, threat model §6), the photos passed as absolute paths in that folder. Answer (JSON only): `{id, photos:[{i, kind:'pump'|'receipt'|'odometer'|'trip'|'other'}], pump:{total,
  litres, centsPerL, grade, otherPricesSeen[], confidence}|null, odometer:{km (whole), unit:'km'|'mi',
  confidence}|null, trip:{km, label, confidence}|null, gauge:{level 0-1, confidence}|null, receiptDate|null}`. Only
  what the photos show, never a computed number; other grades' prices go in `otherPricesSeen`. Shape-checked
  (`validate_read`: an odometer with a decimal is the trip meter → rejected); a bad answer is asked once more, then
  `read-failed`. The same photos are never read twice.
- **The checks** (`validate_fill` / `validate_odometer`; hard ones stay after DJ confirms, soft ones are his to
  answer): hard `no-amount`, `unpaid-no-litres` (the form offers total ÷ price, flagged `litresCalc`),
  `date-future`, `out-of-order`, `odometer-unit` (miles), `odometer-low`; soft `total-mismatch` / `price-label` (the
  total matches another price seen → offered), `price-range`, `litres-over-tank`, `low-confidence`, `receipt-date`,
  `total-missing`, `odometer-missing` (incl. a trip-only read), `odometer-jump` / `odometer-first`, `trip-mismatch`,
  `full-hint`, `litres-missing`. No problem → the row posts without a second tap.
- **The rows.** Gas Log `{tab, id, date, total (paid: the pump total, or 0), litres?, centsPerL?, odometer?,
  gaugeBefore?, filledTo? (1 only when DJ said full; else his "filled to"), notes, force?}`; Odometer `{tab, id, date,
  odometer, notes, fillDate?}`. The Notes are deterministic: every number says photo or typed, "paid by someone
  else" verbatim, the trip reading only here, DJ's note quoted, ` · app` last. All rows of a run go in one POST; the
  script dedupes by Id (`duplicate`), and a hand-typed row is a `manual-match` (DJ: different fill → `force`).
- **State: `car-state.json`** (single writer `car-log.py`; served no-store, network-only, cached on the phone under
  the non-`dj-` key `car-state`): `{v:1, lastRun, startedBy, lastResult, error, failures, autoRetryAt, limit,
  limitReset, lastPostAt, scriptV, cfg:{oilSoonKm}, durationS, entries:{<id>:{kind, sig, photoSig, state, read,
  problems, hint, values, row, posted, error, at}}}`. States: `waiting-photo`, `reading`, `needs-confirm`,
  `read-failed`, `posting`, `post-failed` (the read is kept; only the post is retried, next push), `script-old`
  (script older than v2: nothing posted), `logged`, `duplicate`, `manual-match`, `out-of-order`, `invalid`. `values`
  is what the phone's form starts from (`car_common.form_values`). The phone marks `logged` / `duplicate` entries
  done; the Money tab shows a dot while one needs DJ (`needs-confirm`, `manual-match`, `read-failed`,
  `out-of-order`). A post moves `lastPostAt`, which drops `/money.json`'s cached month so the card shows the fill.

`car.off` in the app folder pauses it; `car.log` is its log.

## 11. Video form check: `form-check.py` (v204, optional)

The exercise card's **Check my form** (only for an exercise the program's `FORM_BY_NAME` maps to a pattern, and only
with `SERVER.form`) uploads one set video; the PC measures it and answers with one `form-check` inbox entry (§2). **No
model call of any kind**: pose tracking (MediaPipe Pose Landmarker, the pinned model in `tools/form-model-pin.json`) and
arithmetic, on the PC's CPU; nothing leaves the PC.

- **The upload** (§5): the job file `private/form-videos/<id>.job.json` = `{v:1, id, ex, date, slot, pattern, held,
  heightCm, video, bytes, at}`. `held` = the exercise was on a `TARGETS` hold when it was filmed (the result then
  carries no cue); `heightCm` = `PROFILE.heightCm` when the profile has it (then cm and m/s; never estimated without).
  The phone stores `{id, date, exercise, slot?, state:'pending', at}` in `dj-formchecks` at once.
- **The engine**: `form-check.py` (standard library) runs `form-pose.py extract` with the dedicated Python
  (`.venv-form`, or `private/server.json` `"form": {"python": path}`), below-normal priority, `FORM_CHECK.timeoutS`.
  Exit 0 = body points written (`<id>.pose.json`: `{v, fps, width, height, durationS, truncated, frames:[{t, lm:
  33×[x, y, visibility] | null}]}`); 3 = the video cannot be read; 2 = the engine cannot run. The model is checked
  against its SHA-256 pin before every run.
- **The measuring** (`form_common.py`, pure): the side the camera sees best; a frame is left out (and counted) when it
  has no body (`noBody`), the pattern's joints are below `minVisibility` (`hidden`), or the shoulder is farther than
  `maxDriftFrac` of the frame from its usual place (`drift`: someone else, a slip). Too few usable frames, or no
  complete rep, = `unreadable` with the reason. Reps: the joint angle, gaps up to `maxGapS` filled, smoothed over
  `smoothS`; a rep leaves the rest zone, reaches the top zone (`zoneFrac` of the set's range from each end) and comes
  back; lifting / pause / lowering are timed between `bandFrac` of the rep's own range from each end. A rep whose start
  or end was not seen (a gap, the video's edge, under `settleS` of rest in view) is `cut`: counted, never measured; an
  excursion that turns back early is a `partial`. Per rep: `liftS, pauseS, lowerS, romDeg, torsoDeg, upperArmDeg?
  (curl), cm?, mps?, score`. The score (0–100) weighs each check of the pattern (`FORM_SCORE`); the cue is the check
  with the lowest mean score, worded from `FORM_CUES` with the set's median and the bound, or `FORM_CUES.ok`; a held
  exercise gets none. `fade` = first rep → last rep: range % and lifting-time %.
- **Failures fail closed**: no engine, a model that does not match its pin, a timeout, a crash, or a result the
  validator refuses = `unavailable` with "form check unavailable: <why>"; never a score. An inbox write that fails
  leaves the job unanswered; the next run sends it.
- **State: `form-state.json`** (single writer `form-check.py`; served network-only): `{v:1, lastRun, startedBy,
  lastResult, error, running, durationS, jobs:{<id>:{state, at, doneAt, exercise, date, reps?, score?, why?}}}`.
- **Retention**: every run first deletes each job's files (video, body points, job file) `FORM_CHECK.keepDays` (14)
  days after its upload. The videos are never served, logged or sent anywhere.

- **The replay (v205)**: a `done` check is drawn onto its own video (`form-pose.py render`: the measured side's bones
  and joints from the body points, "Rep n of N" and each finished rep's score at the top, the cue at the bottom —
  from `<id>.overlay.json`, `form_common.overlay_doc`), scaled to `FORM_CHECK.replayMaxSide` and encoded by ffmpeg
  (H.264, yuv420p, `+faststart`, CRF `replayCrf`, no audio) as `<id>.replay.mp4` beside the upload; the entry then
  carries `video`. `GET /form-replay/<id>.mp4` serves that one file (byte ranges, `no-store`); nothing else in the
  folder has a route. The card's "▶ Watch the replay" plays it while the PC keeps it (`keepDays`). The replay is an
  extra: no ffmpeg (PATH, or `private/server.json` `"form": {"ffmpeg": path}`), a failed or crashed render = the
  entry without `video`, the reason in `form.log` and the job's state row (`replay: false, replayWhy`), never instead
  of the numbers.

`form.off` in the app folder pauses it (an upload is then refused `503 form-off`); `form.log` is its log.

## 7. POST hardening (every endpoint)

Every POST needs the right `Content-Type` and the header `X-Train-Client: 1` (`/push-logs` accepts JSON
alone, because `sendBeacon` can't set headers). An `Origin`, when present, must be in
`private/server.json` `{"allowedOrigins": [...]}` (same host when that file is absent). A cross-site page
can't send any of these without a CORS preflight, which the server never grants. `/upload-car` (v150) is held to the
same rules as `/upload-food`, and `/restore` (v159, §1) to the same as `/request-fill`. See `docs/threat-model.md`.
