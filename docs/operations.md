# Operations

How the owner's install runs day to day. The public demo needs none of this: it is static files.

Paths below are relative to the app folder (`<app>`), the checkout that `serve.py` lives in. Every
script derives its paths from its own location, so the folder can live anywhere.

## Layout of a real install

```
<app>/                      the git checkout (code + demo data)
<app>/private/              gitignored: the owner's overlay and config
    data/profile.js program.js overrides.js seed.js
    manifest.json
    food-defaults.md        shorthand → numbers for the meal estimator (required by autofill)
    server.json             {"allowedOrigins": ["https://<machine>.<your-tailnet-domain>:<port>"], "snapshotDays": 90,
                             "inboxRetentionDays": 14, "statements": {"feed": "<absolute path>"}}
    snapshots/              v155: device-logs-<YYYY-MM-DD>.json, the last push of each PC day (never served)
    device-pin.json         v156: server state (which install the mirror is pinned to); never hand-edited
    summary-brief.md        the owner's rules for the post-workout summary (required by workout-summary.py)
    car-photos/             v150: gas-fill and odometer photos (never served; the evidence behind the sheet rows)
    harness/                private harness sections + the single-file baseline
<app>/device-logs.json      runtime state written by the scripts (all gitignored)
<app>/shared-log.json  autofill-state.json  draft-state.json  summary-state.json  car-state.json
<app>/food-photos/  videos/  exports/
<app>/*.log  *.lock  *.off  draft.poke  car.poke
```

## The server

```bash
python serve.py                    # 127.0.0.1:8000, serving this folder
python serve.py --port 8003 --dir /path/to/a/copy
```

`serve.py` only ever binds `127.0.0.1`. The phone reaches it through **Tailscale Serve**, which terminates
HTTPS on the tailnet name and proxies to the loopback port, for example:

```bash
tailscale serve --bg --https=<port> http://127.0.0.1:8000
```

The app must be opened over http(s) for the service worker and install to work; `file://` renders but
can't install or work offline. On the phone: open the tailnet URL, then Share → Add to Home Screen (iOS)
or the install prompt (Android).

`serve-access.log` gets one line per request (trimmed to its newest half past 400 KB), which is how you
answer "did the phone fetch the new `sw.js`?".

## The keeper

`server-keeper.py` keeps the services up. Run it once to check, or in a loop:

```bash
python server-keeper.py          # one check, then exit
pythonw server-keeper.py --loop  # every 5 minutes, forever
```

On Windows a small launcher in the user's Startup folder starts the loop at login, so the server comes
back after a reboot with no admin rights. It exists because the server once died on a reboot and the
phone-to-PC sync froze silently for days.

It supervises a list of services (`services()`):

- `serve.py` on its port.
- A **separate Ollama instance** (`ollama-draft`) on `127.0.0.1:11435` for the local drafts. v188: the ports are
  `private/server.json` `"ports": {"serve": 8000, "draft": 11435}` and the draft model `"draftModel"` (each optional;
  the defaults are these values and `qwen3.8-27b-local`); a malformed entry is `FAULT ports-config` in the keeper
  (nothing starts), an exit with the reason from `serve.py`, and `config-error` in `draft-food.py`. Its GPU is
  `private/server.json` `draftGpu`: `{"uuid": "GPU-…", "name": "<as nvidia-smi prints it>", "pciId":
  "0000:2b:00.0", "minFreeMiB": N}` (pciId in the form Ollama's log uses; minFreeMiB = the free VRAM a
  draft needs before it loads the model: its measured full-offload footprint plus headroom). Missing or
  malformed config, or an nvidia-smi row that doesn't match it, is `FAULT gpu-config` and nothing starts;
  there is no default card. The instance is started with `CUDA_VISIBLE_DEVICES=<uuid>` (Vulkan disabled,
  which would otherwise expose other cards), below-normal priority and a short `OLLAMA_KEEP_ALIVE`
  backstop. After every start the keeper reads the instance's log and requires exactly one `inference
  compute` device with the configured name and pci_id (`gpu ok` line); anything else is logged as `FAULT
  gpu-placement` and the instance is killed (fails closed). The owner's own Ollama on the default port is
  never touched. To move the drafts to another card: edit `draftGpu`, stop the :11435 instance, run
  `python server-keeper.py` once, and check the log for the `gpu ok` line.

`server-keeper.log` gets a line for every fault or restart and one `ok` heartbeat per day, so a quiet log
still proves the keeper is alive.

## Scheduled meal count

`autofill-food.py` runs from a scheduled task daily at 04:30, after the 4 AM food-day roll:

- Windows Task Scheduler: action `pythonw <app>\autofill-food.py`, "run only when user is logged on",
  "run as soon as possible after a missed start". The Claude CLI must be on that user's PATH and signed in.
- The model: `private/server.json` `"autofill": {"model": null, "perMeal": true, "quietS": 10}` (`null` = the CLI
  default); the `AUTOFILL_MODEL` env var overrides it. `AUTOFILL_DIR` (or the first argument) overrides the app folder.
- v138: `serve.py` also runs it per meal (`--trigger=meal`) when `perMeal` is true. Restart `serve.py` after
  changing the block. A failed count backs off until `autoRetryAt` in `autofill-state.json` (see
  `docs/agent-contracts.md` §3); the local draft covers new meals until then.

Pause it with an `autofill.off` file in `<app>`. To stop it entirely, disable or unregister the task.

## Post-workout summary (v144)

`serve.py` starts `workout-summary.py` after a push once a workout is due (End Workout tapped, or `idleMin` since
the last set), or from its one timer when that moment comes; see `docs/agent-contracts.md` §9. Setup:

- `private/server.json` `"summary": {"model": null, "enabled": true, "idleMin": 30, "minSets": 3, "foodDays": 7,
  "maxAgeH": 48, "maxPerDay": 2}` (`null` = the CLI default model). No block = off. Restart `serve.py` after
  changing it.
- `private/summary-brief.md`: the owner's rules (training rules, goal, food targets, allergies). Required; start
  from `docs/workout-summary-brief-template.md`.
- `SERVER.summary: true` in `private/data/profile.js` shows the card's status line and polls after End Workout.
- Test against a scratch copy: `python workout-summary.py /path/to/scratch --trigger=manual`.

## Gas fills by photo (v150)

`serve.py` starts `car-log.py` after a push or a car-photo upload when the phone's car log has work; see
`docs/agent-contracts.md` §10. Setup:

- `private/budget.json` connected and the budget script at **v2** (`/money.json` shows `"v": 2`); with an older
  script entries wait as `script-old` and nothing is written.
- `private/server.json` `"car": {"model": null, "enabled": true, "fullTankHintTotal": 60, "fullTankHintFrac": 0.75,
  "maxKmPerDay": 800, "priceCentsRange": [80, 300], "totalTolAbs": 0.05, "totalTolFrac": 0.005, "tripTolKm": 25,
  "oilSoonKm": 1000, "litresOverTankFrac": 1.05}` (`null` = the CLI default model). No block = off; a malformed one
  is logged to `car.log` and nothing runs. Restart `serve.py` after changing it.
- `SERVER.car: true` in `private/data/profile.js` shows the capture buttons on the Money tab.
- Photos land in `private/car-photos/` and are kept (they back the sheet rows); they count against the upload day
  budget and the disk floor like meal photos.
- Test against a scratch copy, never the live sheet: copy the app folder, point its `private/budget.json` at a
  loopback stand-in (`http://127.0.0.1:<port>/exec` is allowed), run `python serve.py --port 8011 --dir <scratch>`,
  then `curl` an `/upload-car` and a `/push-logs` with a `dj-car-log` entry; or run
  `python car-log.py <scratch> --trigger=manual` on a seeded `device-logs.json`. `curl -i
  http://127.0.0.1:8011/private/car-photos/<name>` must be a 404.

## The headless Claude sandbox (v160)

The meal count, the workout summary and the car read each run one `claude -p` with no MCP server, the owner's
settings files ignored, permission mode `dontAsk`, and `Read` only inside its photo folder (`docs/threat-model.md`
§6). After a Claude CLI upgrade, check that the flags still mean that:

```
python tools/check-claude-sandbox.py --scope   # cheapest model, "Say ok." + a canary read; a few cents, no personal data
```

Each line is one tool set; `sandbox: clean` and exit 0 is the pass. A real run whose session is not sandboxed
discards its answer and logs `ERROR: claude sandbox check failed: ...` in `autofill.log`, `summary.log` or
`car.log`; the call counts as failed like any other (the meal count backs off and the draft covers).

## Backups of the phone's data (v155)

The phone is the source of truth; the PC keeps copies of what it pushed:

- `device-logs.json`: the latest push. `device-logs.prev.json`: the one before it (not rotated by an equal-`seq` retry).
- `private/snapshots/device-logs-<YYYY-MM-DD>.json`: the last push of each PC local day, written atomically after the
  mirror. The newest `snapshotDays` files are kept (`private/server.json`, a whole number >= 1, default 90; a malformed
  value stops the server); older ones are deleted by count, never by file age, and only files with that exact name
  pattern are touched (a hand-made folder there, such as `manual-<date>/`, is left alone). About 0.3 MB a day.
- A snapshot that cannot be written is a line in `serve-error.log` and `"snapshot": false` in the push reply; the push
  still succeeds.
- Check: `python -c "import json; print(json.load(open('private/snapshots/device-logs-<today>.json'))['seq'])"` equals
  the same for `device-logs.json` after the phone's next push.

## The paired device (v156)

The PC's mirror accepts pushes from one browser install only: the first one whose push is in step with the stored
`seq` and has a workout or food log (normally the phone's home-screen app, on its first v156 push). Safari and the
home-screen app have separate storage, so Safari on the same phone is a different install and is refused.

```bash
python tools/device-pin.py --show    # the pinned id and since when, plus ids refused while unpinned
python tools/device-pin.py --clear   # unpin; the next push from an install with a log pins it
```

- A refused browser shows "This browser is not the paired device. Nothing was sent to the PC." and pushes nothing
  more that session. `serve-access.log` shows its `POST /push-logs 409`.
- The real phone refused (a reinstall, cleared site data): its old data is in `private/snapshots/`; run `--clear`,
  then open the app on the phone once. No restart needed (the server reads the pin on every push).
- An unreadable `device-pin.json` refuses every push (`503`, a line in `serve-error.log`); `--clear` rewrites it.

### Restoring a phone that lost its data (v159)

Use this when the phone's home-screen app was reinstalled or its site data cleared: it opens empty and shows
"This browser is not the paired device. … Restore code: K3X9QZ" with a **Restore from PC** button.

```bash
python tools/device-pin.py --grant-restore K3X9QZ                    # the current mirror (device-logs.json)
python tools/device-pin.py --grant-restore K3X9QZ --from 2026-12-20  # or that day's snapshot in private/snapshots/
python tools/device-pin.py --show                                    # the grant: open / served, waiting for its push
```

- Then tap **Restore from PC** on the phone and confirm. It replaces that browser's data with the PC's copy and
  reloads; its next push moves the pin to it (`--show` names it, the grant is gone). Needs the v159 `serve.py`
  (restarted); an older server answers "cannot restore yet" and nothing changes.
- A grant is one use, for one code, for `--minutes` (default 60). A second tap after a success, a lost answer, an
  expired grant or another browser's code all need a new grant; nothing on the phone changes until one is served.
- A restore from a snapshot replaces the mirror at the restored install's first push (that is the point); the
  mirror it replaced is then only in `device-logs.prev.json` (the restored push also becomes today's snapshot):
  copy it aside first if it matters.
- **Never rehearse this on the real phone** (rehearsing means wiping it); the tests run it against a temp-dir server.

## The inbox (v158)

`shared-log.json` (PC → phone) is written only by `inbox.py` (docs/agent-contracts.md §2): the meal count and the
workout summary call it, a chat session runs its CLI. It holds `shared-log.lock` (an OS lock, so a crashed writer
never leaves it stuck) and refuses an entry the phone would not apply.

```bash
python inbox.py validate     # read-only: PROBLEM lines (malformed entries), WARN lines (old entries the phone has not taken)
python inbox.py status       # v175: what the phone did with each entry (rejected / unexplained / waiting / not seen first)
python inbox.py add '<entry JSON>'
```

- An entry is pruned only once the phone has acknowledged it (its id in the mirror's `dj-shared-imported-ids`) and it
  is older than `inboxRetentionDays` (`private/server.json`, a whole number >= 1, default 14; `draft-food.py` keeps
  its drafts as long). A malformed value: every inbox write fails (`config-error` in `autofill.log` / `summary.log`)
  and nothing is pruned; fix the value.
- A WARN entry stays until the phone takes it: an update whose target is gone, or a phone that has not synced.
  `inbox.py status` says which (the phone's `dj-inbox-status` row: why it waits or was rejected).
- A workout summary counts as done only once its id is in the mirror (v175: the phone's stored summaries or its
  ledger). One written, gone from the inbox and not on the phone (its storage was wiped) is appended again by the next
  `workout-summary.py` run: the same entry, no model call, at most twice (`resent` in `summary-state.json`).
- `inbox.py` and the scripts are new processes on every run: changing them needs no restart.

## Pausing things

| File in `<app>` | Effect |
|---|---|
| `autofill.off` | the meal count exits immediately (per meal, nightly and Count now); new meals go to the local draft |
| `summary.off` | no post-workout summary is started (queued workouts wait) |
| `car.off` | no gas fill or odometer entry is read or posted (entries wait on the phone) |
| `form.off` | v204: no form check runs, and a form upload is refused (`503 form-off`) |
| `draft.off` | no drafts are spawned, and the keeper stops (re)starting the model server, freeing its memory |

## Logs and state

| File | Written by | Contents |
|---|---|---|
| `serve-access.log` | serve.py | one line per request |
| `serve-error.log` | serve.py | v155: what the server could not do without failing the request (a dated snapshot, the `.prev` rotation); v178: also a failed access-log write, a failed upload, and every `421` (the refused `Host`) |
| `server-keeper.log` | keeper | faults, restarts, daily heartbeat |
| `ollama-draft.log` | the model server | its own log, rotated at 5 MB (the keeper reads it for the GPU check); `ollama-3070.log` is the pre-v132 one |
| `autofill.log`, `autofill-state.json` | autofill-food.py | one line per counted meal and errors with the call's cost; the status strip's state |
| `summary.log`, `summary-state.json` | workout-summary.py (+ serve.py's spawn lines) | one line per summary written, rejected answer or error; the Home card's status |
| `draft.log`, `draft-state.json` | draft-food.py | one line per draft or skip with timing; the drafts themselves |
| `car.log`, `car-state.json` | car-log.py (+ serve.py's spawn lines) | one line per read, check and posted row, errors; each car entry's state for the phone |
| `form.log`, `form-state.json` | form-check.py (+ serve.py's spawn lines) | v204: one line per checked video (job id, state, reps, seconds; never a file name) and errors; each job's state for the phone |

## Deploying a change

1. Make the change in a working copy, never in the live folder.
2. Run `node harness/harness.js` (with and without the overlay: `--demo`) and `python -m pytest -q`.
3. Bump `VERSION` in `sw.js` for any shell change and add a `CHANGELOG.md` entry; without a new version,
   phones keep serving the old cached shell.
4. In the live folder: `git pull`. Restart `serve.py` only if `serve.py`, `food_common.py`, `summary_common.py`, `budget_common.py`, `car_common.py` or `pin_common.py` changed (stop
   it; the keeper restarts it within 5 minutes, or run the keeper once).
5. Open the app on the phone. It picks up the new version on the next launch (or shows the reload toast).
   Check `serve-access.log` for `GET /sw.js` and a `POST /push-logs 200`.

## The 3D form demos' assets (v200)

The exercise cards' 3D demos need an asset pack the repository does not carry (third-party binaries, `vendor/form3d/README.md`).
On the PC that serves the app, from the app folder:

```
python tools/form3d-fetch.py --update-pin    # after the program's FORM3D_BY_NAME (or a custom exercise's form3d) changed
python tools/form3d-fetch.py                 # any time: fetch what is missing, verify everything, drop what is unmapped
python tools/form3d-fetch.py --check         # verify only, no network
```

It downloads from the pinned upstream commit only (`vendor/form3d/pin.json`), writes `vendor/form3d/data/` (gitignored)
and its `index.json`, which the app reads to know what is installed. A refused file (`not pinned`, `do not match the
pin`, `not the git blob`) is never written. New pin lines go to `vendor/form3d/pin.json` (the demo program's files) or
`private/form3d-pin.json` (the rest); review them. `serve.py` needs a restart once after v200 (the `vendor/form3d/`
tree rule); the pack itself needs none.

Offline (v202): on the phone, Settings (the gear) › 3D demos offline › "Download this week's demos" saves the week's demos (its day
tabs, and every gym session where the session picker is on) into one Cache Storage cache named from the pinned
commit; the cache holds that week only (each download removes the rest; at most the whole installed pack, ~28 MB for
the owner's map at 12/29). Tap it again after changing the week's sessions or after the PC fetched new demos.

## The video form check's engine (v204, optional)

"Check my form" on a card needs `SERVER.form` in the profile and the pose engine on the PC, in its own virtual
environment (`.venv-form/`, gitignored; ~410 MB) so the Python that runs `serve.py` stays standard-library only. Once,
from the app folder (Python 3.12, already installed; MediaPipe has no wheel for every version):

```
py -3.12 -m venv .venv-form
.venv-form\Scripts\python -m pip install --no-deps -r requirements-form.txt
python tools/form-model-fetch.py              # the pose model (~9 MB) into models/, checked against its SHA-256 pin
.venv-form\Scripts\python tools/form-selftest.py   # a drawn stick figure through the real engine: "all passed"
```

`tools/form-model-fetch.py` downloads only from Google's MediaPipe model storage (the URL in
`tools/form-model-pin.json`) and writes nothing that does not match the pin; `--check` verifies without the network.
Another Python for the engine: `private/server.json` `"form": {"python": "<path>"}`. `serve.py` needs one restart
after v204 (the form upload route). Nothing is scheduled: `serve.py` starts `form-check.py` after each form upload.

v205: the annotated replay needs ffmpeg (on PATH here: 8.1; else `private/server.json` `"form": {"ffmpeg": "<path>"}`);
without it the check still answers, with no replay. `serve.py` needs one more restart after v205 (the
`/form-replay/` route).

Uploads go to `private/form-videos/` (never served; the server names the file by its job id; v205: only its replay is served), with the job file and the body points;
every run of the worker first deletes each job's files `FORM_CHECK.keepDays` (14) days after its upload. A check
took ~6 s for a 10.6 s clip at 720p, 30 fps on this PC's CPU, start-up included (below-normal priority; the GPU is
never used, so it does not compete with the draft model or the studio renders). A result that cannot be measured
says why on the card (`unreadable`); a missing engine, model or a crash says "form check unavailable: …", never a
score.

## Dependencies (R1)

- The runtime is the standard library. Pillow is optional, imported only when `draft-food.py` drafts a photo
  meal; install `Pillow>=13,<14` for it, which needs Python 3.11+ (older Pillow has open image-parsing advisories).
- Tests: `pip install -r requirements-dev.txt -c constraints.txt`. `constraints.txt` pins the exact set CI tests and
  audits; change a pin only with pytest and `pip-audit -r requirements-dev.txt --ignore-vuln GHSA-rr9w-vmjp-9cg9`
  re-run.
- v204: the form check's engine pins (`requirements-form.txt`, exact, MediaPipe 1.5.0 and its declared
  dependencies) are installed only into `.venv-form/`; CI audits them as written
  (`pip-audit -r requirements-form.txt --no-deps --disable-pip`). They carry Pillow 13.0.0 too, under the same ignore.
- Ignored advisories (each has no fixed release and does not reach this code; `tests/test_dependencies.py` fails if
  the reason stops holding):
  - `GHSA-rr9w-vmjp-9cg9` (CVE-2026-137940), Pillow `ImageMath` integer divide/modulo of `INT32_MIN` by `-1`.
    Nothing here uses `ImageMath`; `draft-food.py` only opens, converts, thumbnails and re-encodes. Drop the ignore
    when a fixed Pillow ships.
- The commit hook: `git config core.hooksPath tools/hooks` once per clone. It runs `tools/precommit-pii.sh` and
  `tools/audit-public.sh --staged`; a new kind of file has to be added to the expected list in
  `tools/audit-public.sh` on purpose.

## Connecting the budget sheet (Money tab)

1. Open the budget Google Sheet → Extensions → Apps Script; paste `budget-apps-script.gs`.
2. Project Settings → Script Properties → add `KEY` = a long random string.
3. Deploy → New deployment → Web app, Execute as **Me**, Who has access **Anyone**. Authorize; copy the
   `/exec` URL. Later script changes: Manage deployments → edit → Version: New version (keeps the URL).
   v185 changed the script (text starting with `= + - @` is written quoted): redeploy it as a new version.
4. On the PC write `private/budget.json` = `{"url": "<the /exec URL>", "key": "<KEY>"}` and add `money:true`
   to `SERVER` in `private/data/profile.js`. No restart needed for the JSON; the profile change ships with
   the next app load.
5. Check: `curl -s http://127.0.0.1:8000/money.json` → `{"ok": true, ...}`.

Updating the script (v149 and later): Extensions → Apps Script → select all in `Code.gs`, paste the new
`budget-apps-script.gs`, Save → **Deploy → Manage deployments** → the existing Web app → pencil (Edit) → Version:
**New version** → Deploy (never "New deployment": that mints a new URL). Re-authorize with the same account if asked;
the `KEY` property and the URL stay. Then, after `serve.py`'s 60 s cache:

- Read check: `curl -s "http://127.0.0.1:8000/money.json" | python -m json.tool` → `"v": 2` and `"car": {"ok": true, ...}`.
- Write-free POST check: `python -c "import budget_common as b, json; print(json.dumps(b.post_rows(b.load_config('.'),
  [{'tab': 'Gas Log', 'id': 'dry-1', 'date': '<today>', 'total': 1.0, 'litres': 1.0}], dry_run=True), indent=1))"` →
  `ok: true, v: 2, dryRun: true`, the row `added` with its `cells`; the sheet is unchanged (no `Id` header, no row,
  no Odometer tab).

## Statement totals (v210, optional)

A separate program on the PC writes the feed file (its own folder and documentation; not in this repository). To connect it:

1. `private/server.json`: `"statements": {"feed": "<absolute path of statements.json>"}`. Read per request, no restart for this key; the
   route itself needs one restart of `serve.py` (through the keeper) after v210.
2. `statements:true` in `SERVER` in `private/data/profile.js` (needs `money:true`).
3. Check on the phone: Money tab. A problem is named there (`not-configured`, `no-feed`, `bad-feed` with the place in the file).

## Testing the agents against a scratch copy

```bash
python autofill-food.py /path/to/scratch --trigger=request   # with a seeded device-logs.json + shared-log.json
python draft-food.py /path/to/scratch --trigger=manual
python car-log.py /path/to/scratch --trigger=manual          # v150, with private/budget.json pointing at a loopback stand-in
```

Never point a test at the live folder: the scripts write `shared-log.json`, which the phone imports.
