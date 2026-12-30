# vendor/form3d — the 3D form demos (v200)

Third-party code and the tools around it for the exercise cards' "3D form" demos. Nothing here is loaded at boot: the
app imports `player/index.js` only when a card's 3D button is tapped.

| Path | What | Committed |
| --- | --- | --- |
| `player/*.js` | The upstream web player (`web/src/player/*.ts`), converted to plain ES modules by `tools/form3d-vendor.mjs` | yes |
| `three/three.core.js`, `three/three.module.js` | three.js 0.188.0, byte for byte from the npm tarball upstream's `package-lock.json` pins | yes |
| `three/OrbitControls.js` | three.js's orbit controls, its `'three'` import rewritten to `./three.module.js` | yes |
| `LICENSE-talktofit.txt`, `LICENSE-gym3d.txt`, `LICENSE-three.txt` | The MIT texts that must ship with the code and the assets | yes |
| `pin.json` | The upstream repo, the full commit SHA, three's tarball + sha512, and a size + SHA-256 per vendored file (`code`) and per demo-program asset (`files`) | yes |
| `data/` | The asset pack: catalogue, clips, bodies, skin, equipment, and `index.json` (what is installed) | **no** (gitignored) |

Upstream: [cihataykas/talktofit-3d-exercises](https://github.com/cihataykas/talktofit-3d-exercises), MIT,
© 2026 Mustafa Cihat Aykaş (players, exercises, body models). The gym machines, benches and cable towers
(`data/equipment/gym-*`) are from [devteamdrew/gym3d](https://github.com/devteamdrew/gym3d), MIT, © 2026 devteamdrew.
three.js is MIT, © 2010–2026 three.js authors. The upstream project's name and logo are not part of its licence: the app
credits it in words (Settings › Licences, and a line under each demo) and never uses its name or logo as branding.

**Why the assets are not committed.** The pack is ~35 MB of third-party binaries; upstream's `PROVENANCE.md` says the
body models were generated with an AI model generator and an open upstream issue (#12) questions their provenance. The
repository therefore redistributes none of them: `tools/form3d-fetch.py` downloads exactly the mapped subset from the
pinned commit on the PC that serves the app, and the phone only ever talks to `serve.py` (no CDN at runtime).

## Fetch or update the pack

```
python tools/form3d-fetch.py                 # fetch / verify what the served program maps (FORM3D_BY_NAME + custom form3d)
python tools/form3d-fetch.py --update-pin    # a newly mapped exercise: admit its files (each must be upstream's git blob)
python tools/form3d-fetch.py --check         # verify the disk against the pins; download nothing
```

The demo program's files are pinned in `pin.json`; an owner's other files in `private/form3d-pin.json`, so the public
repository never lists which exercises the owner does. Review the new pin lines `--update-pin` writes.

## Re-vendor the code (a new upstream commit)

1. Set `commit` (and, if upstream's `package-lock.json` moved, `three`) in `pin.json`; empty `files`.
2. `python tools/form3d-fetch.py --sources <a scratch dir outside the app>` — the player's sources (each checked against
   upstream's git blob at the commit) and three's tarball (checked against the sha512 in upstream's lock).
3. `node tools/form3d-vendor.mjs <that dir>` — converts with Node's built-in type stripping (no install), rewrites the
   imports, writes the files and their hashes into `pin.json` `code`.
4. `python tools/form3d-fetch.py --update-pin`, review the diff.
5. Set `FORM3D_CACHE` in `sw.js` to `dj-form3d-` + the commit's first 12 characters (v202;
   `tests/test_sw_registry.py` fails until it matches), bump `VERSION`, run the suites. The phones' saved offline demos
   belong to the old commit's cache, which the new worker's activate deletes: the owner taps "Download this week's
   demos" again.

Never edit the files in `player/` or `three/` by hand: `tests/test_form3d_pin.py` pins each one to `pin.json`.
