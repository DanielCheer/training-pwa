#!/usr/bin/env python3
"""DJ Training - the device pin, PC side only (v156). No button in the app can change it.

  python tools/device-pin.py --show     which browser install the mirror is pinned to (and the refused ids)
  python tools/device-pin.py --clear    unpin: the next push from an install with a workout or food log pins it

Options: --dir APP_DIR (default: the folder above tools/). The state file is <app>/private/device-pin.json (pin_common).
--clear is the recovery when the real phone is refused (a new home-screen install, cleared site data): its data is
in private/snapshots/ meanwhile. Exit status: 0 done, 1 the state file is unreadable (--show), 2 a write failed."""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import pin_common  # noqa: E402


def main(argv=None, out=print):
    ap = argparse.ArgumentParser(description='Show or clear the device pin (PC side only).')
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--show', action='store_true')
    g.add_argument('--clear', action='store_true')
    ap.add_argument('--dir', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    a = ap.parse_args(argv)
    app = os.path.abspath(a.dir)
    if a.show:
        try:
            st = pin_common.load_pin(app)
        except pin_common.PinError as ex:
            out('UNREADABLE: %s' % ex); return 1
        out('pinned to: %s%s' % (st['device'] or '(nothing yet)', ' since ' + st['pinnedAt'] if st.get('pinnedAt') else ''))
        out('refused while unpinned (adopted a seq): %d id(s)%s' % (len(st['staleSeen']), (': ' + ', '.join(st['staleSeen'])) if st['staleSeen'] else ''))
        return 0
    try:
        before = pin_common.load_pin(app).get('device')
    except pin_common.PinError:
        before = '(unreadable state, replaced)'
    if not pin_common.save_pin(app, pin_common.empty_state()):
        out('FAILED to write %s' % pin_common.pin_path(app)); return 2
    out('cleared (was: %s). The next push from an install with a workout or food log pins it.' % (before or 'nothing'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
