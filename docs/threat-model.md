# Threat model

A single-user app: one owner, one phone, one PC. The goal is that nothing reachable from outside the
owner's private network can read their data, change it, or use the PC's resources, and that the public
repository and demo carry none of it.

## Assets

| Asset | Where it lives |
|---|---|
| Training and food history, body measurements, meal photos | the phone's localStorage and IndexedDB; mirrored to `device-logs.json` and `food-photos/` on the PC |
| The budget sheet web-app URL + key (anyone holding both can read the month summary and append Expenses / Gas Log rows) | `private/budget.json` on the PC only, never sent to the phone or logged |
| The month's finances (income, spending, debts) | the budget Google Sheet; the phone caches the last summary under `money-state`, outside the `dj-` device push |
| Monthly statement totals per category (v210) | one feed file written by a separate program on the PC; the phone caches it under `money-statements`, outside the `dj-` device push. The statements, payments, merchants and account details behind it stay in that program's own folder and are never read by anything here |
| Gas-fill and odometer photos and their read numbers (v150) | the phone's IndexedDB until the entry is done; `private/car-photos/` on the PC (EXIF, GPS included, stripped on the phone by the downscale); the numbers in `car-state.json` (no URL, no key) and in the budget sheet's Gas Log |
| The PC's disk, GPU and the owner's Claude usage | the agents |
| The cleanliness of the public repository | git history |

## Trust boundaries

```
phone browser ──HTTPS (tailnet only)──> Tailscale Serve ──> serve.py on 127.0.0.1
                                                              │
                     device-logs.json, shared-log.json  <─────┤
                                                              ├──> autofill-food.py ──> claude -p (Anthropic)
                                                              ├──> car-log.py       ──> claude -p (Read only) + the budget web app (POST)
                                                              └──> draft-food.py   ──> Ollama on 127.0.0.1
public demo: static files on GitHub Pages, no server, different origin
```

## Threats and mitigations

**1. Reaching the server from outside.** `serve.py` binds `127.0.0.1` only (there is no option to bind
anything else) and is published to the owner's devices through Tailscale Serve, not Funnel. Membership in
the tailnet is the authentication; the app itself has no login. The model server also binds `127.0.0.1`.

**2. Reading files the app doesn't need.** GET and HEAD go through an allowlist (`public_rel`): a fixed
set of files plus one level of `icons/`, `app/`, `data/`, `food-photos/` and `videos/`. It is checked on
the URL-decoded, normalized path, so `/./x`, `/a/../x`, encoded dots and backslashes can't route around
it; dotfiles are refused and no directory is ever listed. `device-logs.json` (the phone's whole store),
logs, sources, tests and `private/` are all 404 — v150: so are the car photos (`private/car-photos/`, no GET
route at all); `car-state.json` is served no-store like the other state files. `tests/test_public_rel.py` covers the
bypass spellings. v178: the path is parsed **once** per request (`_rel`), and the routes, the file served, its
`Content-Type` and its cache headers all come from that parse. Before, the routes read the raw path, so
`/%76ideos/a.html` or `/./videos/a.html` passed the allowlist as `videos/a.html`, skipped the video route and was
served as `text/html`: a page uploaded as a "video" would have run on the app's origin. Now a live folder serves only
its own types (`LIVE_TYPES`: JPEG photos; MP4 / M4V / MOV videos), anything else there as
`application/octet-stream`; `/upload-video` refuses any other extension (`415`); and every response carries
`X-Content-Type-Options: nosniff`.
v200: one served tree is deeper than one file, `vendor/form3d/` (the 3D demos' vendored code, licence texts and the
fetched asset pack): at most three path segments below it, each `[A-Za-z0-9._-]+` not starting with a dot, and only
`.js`, `.json`, `.bin`, `.jpg` and `.txt`, each with its one `Content-Type` (`FORM3D_TYPES`; anything else, a `.html`
included, is a 404). Everything in it is third-party public material; the asset pack is written only by
`tools/form3d-fetch.py`, which keeps every byte equal to a SHA-256 pin and, for a new pin line, to upstream's git blob
at the pinned commit (the supply-chain control: a moved tag or a tampered download cannot reach the phone). The tree is
revalidated (`no-cache`), never `immutable`, because its paths do not carry the commit.

v204: a **form-check video** (`/upload-video` with the form fields) lands in `private/form-videos/` — not `videos/` —
under the server's own name (`fc-<time>-<random>` + the checked extension), so it has **no GET route** and is never
served back; the fields are checked before the body is read (`400 bad-form-fields`), the exercise name may hold no
quote, angle bracket or control character. The phone's file name is not kept (`serve-access.log` has the request
line, as for every upload: the exercise, date and pattern; `form.log` the job id, exercise and result). The
worker deletes every job's files after `FORM_CHECK.keepDays`. The pose engine runs locally (no network at run time);
its model file is downloaded only from Google's model storage and checked against a SHA-256 pin
(`tools/form-model-pin.json`) by the fetch tool **and** before every run, so a swapped model is refused
("form check unavailable"), never run. The engine's packages are exact pins in their own venv
(`requirements-form.txt`), audited in CI. v205: one GET route reaches into that folder, `form-replay/<id>.mp4`, and
only for the exact pattern `fc-<14 digits>-<6 hex>`; it maps to `<id>.replay.mp4` and nothing else (the upload, the
job file and the body points stay unrouted; `../` spellings are normalised away first), served `no-store` so the
phone keeps no copy of a video of its owner.

**2b. DNS rebinding (v178).** A page on another site whose DNS name is pointed at this PC would be same-origin with
itself and could read the app. Every request's `Host` must name loopback (`127.0.0.1`, `localhost`, `::1`) or the
host of an origin in `private/server.json` `allowedOrigins` (by name, any port, any case); anything else is
`421 Misdirected Request`, before any route runs, with a line in `serve-error.log` naming the refused host (so a proxy
change that locks the phone out says which name to add).

**3. Another website making the phone post to the server (CSRF).** The phone's browser can reach the
tailnet URL, so a malicious page could try. Every POST needs an exact `Content-Type` and the custom header
`X-Train-Client: 1`; an `Origin`, when sent, must be on the allowlist in `private/server.json` (or match
the Host when there is none). A cross-origin page can't send a custom header or `application/json` without
a CORS preflight, and the server never answers one. `/push-logs` accepts JSON without the header (for
`sendBeacon`) and is still covered by the JSON content type and the Origin check.

**4. Exhausting the PC.** Body caps per route (2 MB push — v190: `SHARED.PUSH_MAX_BYTES`, so the phone warns at 70% —, 15 MB photo, 2 GB video); a 4 GB per-day upload
budget and a 10 GB free-disk floor, past which uploads get `507`; uploads never overwrite an existing file.
"Count now" is rate-limited (60 s) and shares a lock with the nightly run, so one tap can't start parallel
paid model calls. Refused POSTs close the connection after a short lingering read so the client still
gets the error.

**5. Corrupting the data.** Writes are atomic (temp file, fsync, replace, verify). A push older than the
stored snapshot is refused (`409 stale-seq`), but that guard only orders pushes from one device: the app adopts the
stored `seq` and retries, so before v156 a second browser or a reset phone with empty storage **could** replace the
mirror on its second request. v155: every accepted push is also kept as a dated copy on the PC
(`private/snapshots/device-logs-<date>.json`, the newest `snapshotDays` days, default 90) and `.prev` is no longer
rotated on an equal-`seq` retry, so one bad push can no longer destroy the last good copy.
v156: **device pinning**. Each install makes a random id once (`dj-device-id`) and sends it in the push body. The
server pins its mirror to the first id whose push passes the seq guard without a `stale-seq` refusal first and carries
a non-empty workout or food log (`pin_common.py`, state in `private/device-pin.json`). Any other id, or a push with no
id once a pin exists, gets `409 foreign-device` and the mirror is untouched; an id refused `stale-seq` while nothing is
pinned is remembered and refused from then on, so a fresh browser that adopts the stored `seq` can neither write nor
pin. The app never retries a `foreign-device`, pushes nothing more that session and shows a banner. Re-pairing is
PC-side only (`python tools/device-pin.py --clear`); no tap in any browser can take over the mirror. Residual: until
the phone's first v156 push pins it, a push without an id (an app older than v156) is still accepted as before; the
v155 snapshots cover that window. An unreadable `device-pin.json` refuses every push (`503 pin-unreadable`, fail
closed). v159 **restore** (`POST /restore`) serves the whole mirror to one install, so it
is gated on the PC: only after `tools/device-pin.py --grant-restore <code>`, only to the install whose id ends in that
6-character code, once, within the grant's minutes (default 60), under the same POST rules as every other endpoint.
A tailnet client that knew a live code could pick an id ending in it; the code is shown only on the refused install's
screen and the grant is short and single-use. The pin moves only when that install pushes the restored store. Inbox entries are merged by id, field by field, with type checks; unknown entry types are skipped;
photo paths must match `food-photos/<safe name>`. Agents append to the inbox and never rewrite it.
v150: the PC now WRITES to the budget sheet (`car-log.py`, through the script's POST with the key). Every row is
checked in Python first (who paid, litres, dates, the odometer against the sheet's own readings), anything uncertain
goes back to the owner instead of being written, the script plans every row before writing any, dedupes by Id,
refuses a row older than the last fill and reports a hand-typed match instead of copying it; `dryRun` checks the
path without writing. `/upload-car` takes only `c-<digits>-<lowercase>` ids and a one-digit index.

**6. Prompt injection into the headless Claude calls.** Meal text and photos go into a headless Claude call (the
meal count); so do workout logs (the summary) and car photos (the car read). Before v160 these calls set their
built-in tools but inherited everything else from the owner's own Claude settings: a review's probe of the meal
count's flags saw **76 connector tools** (Drive, Sheets, Docs, paid image generation) and `permissionMode: auto`, and
`Read` could open any file the user can. A restaurant page fetched by the meal count is the realistic place for an
injected instruction, and it could have used any of those.
v160: every call is built by one function (`food_common.claude_command`), so no caller can leave the sandbox out:
- `--strict-mcp-config` with no `--mcp-config`: zero MCP servers, zero `mcp__` tools.
- `--restricted`: the user, project and local settings files are ignored (no inherited default mode, hooks or allow
  rules), and the file tools are confined to the working directory.
- `--permission-mode dontAsk`: explicit, never auto; anything not allowed is denied and nobody is asked.
- `--tools` names the only built-in tools: the meal count `Read`, `WebSearch`, `WebFetch` (decision 10: the
  restaurant-menu rule needs the web); the car read `Read`; the summary none (`--tools ""`). `Bash`, `PowerShell`,
  `Edit`, `Write` and `NotebookEdit` are also disallowed by name.
- `Read` is allowed only as `Read(./**)` and the call runs **in** the one folder it needs (`food-photos/` for the meal
  count, `private/car-photos/` for the car read), with absolute photo paths in the prompt. It can open nothing else.
- Fail closed: the call streams its events (`--output-format stream-json --verbose`) and `run_claude` checks the
  session's init event (`sandbox_problems`). No init event, any MCP server, any `mcp__` tool, a tool it was not given
  or a mode other than `dontAsk` discards the answer and logs `ERROR: claude sandbox check failed`.
- It runs with no saved session and never writes files: Python parses the answer, accepts only numbers in range plus
  an optional name string (the car read: the fixed JSON shape), and does every write.
Live evidence (2026-12-25, `tools/check-claude-sandbox.py --scope`, cheapest model, no personal data): each of the
three tool sets showed `mcp_servers: []`, only its own tools and `permissionMode: dontAsk`; a `Read` of a file one
folder above the working folder was denied and one inside it was read. Re-run that tool after a Claude CLI upgrade.
Residual, accepted: the meal count can still `WebFetch` a URL an injected instruction names, but with `Read` confined
to the photos there is nothing private for it to send beyond the prompt itself (meal text, the food-defaults file,
the already-counted rows). The CLI flags are the enforcement; if a future CLI changes their meaning, the init check
catches tool and mode changes, not a widened file scope (the `--scope` probe does).

**7. Escaping into the page (XSS).** Text the owner types or the inbox supplies is escaped (`escHtml`,
`escAttr`) before it reaches `innerHTML`. Profile strings in `data/profile.js` may contain inline HTML by
design; they are the owner's own file. The app uses inline `onclick` handlers, so a strict
Content-Security-Policy is not possible today (a known gap).

**7b. Statement totals leaking into places that are read or published (v210).** The feed's shape is a closed list
(`statements_common.py`): an unknown key, a category name that is not on the feed's own list or a string over its cap is a `500`, so a
payment or a merchant cannot ride along. Errors name a place in the file, never a value. The route takes no query, so the access log
holds only its path; it is `no-store`, behind the same host-name check as every route, and there is no write route. The phone's copy is
not under a `dj-` key, so it never reaches `device-logs.json`, `.prev` or the snapshots that agents read (`tests/test_statements.py`,
harness P93). As with the budget summary, the device pin does not guard reads: anything that reaches the app through the owner's tailnet
can read these totals. The names of the owner's banks are in the private pattern list, so the commit hook and the audit refuse them.

**8. Leaking secrets and personal data into the repository.** No secrets are in the code: the budget sheet's URL
and key live in `private/budget.json` (v185: the phone holds no credential), the Origin allowlist and the estimator defaults live in `private/`. The private
overlay is gitignored, `tools/precommit-pii.sh` blocks personal files and pattern matches on every commit,
and `tools/audit-public.sh` checks the tracked tree against an expected list and greps all of history.

**9. The public demo.** It is the same code with `SERVER = null`: it never fetches the inbox, pushes, or
uploads, and its data is a fictional persona seeded into the visitor's own browser. It is served from a
different origin than the owner's install, so the two can never share storage.

## Out of scope

- A compromised phone, PC or tailnet device, or a compromised Tailscale, Google or Anthropic account. With
  any of those the attacker already has the data.
- Physical access to an unlocked phone. localStorage and the PC's state files are not encrypted at rest.
- Multiple users. There are no accounts, roles or per-user data; the design assumes exactly one owner.
- Availability guarantees. If the PC is off, the app keeps working offline and syncs later.
