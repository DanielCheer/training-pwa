#!/usr/bin/env python3
"""DJ Training - the device pin, PC side only (v156). No button in the app can change it.

  python tools/device-pin.py --show     which browser install the mirror is pinned to (the refused ids, any grant)
  python tools/device-pin.py --clear    unpin: the next push from an install with a workout or food log pins it
  python tools/device-pin.py --grant-restore CODE [--from YYYY-MM-DD] [--minutes N]
                                        v159: let the install showing CODE on its "not the paired device" banner
                                        restore the PC's copy ONCE ("Restore from PC"): the mirror, or with --from that
                                        day's snapshot in private/snapshots/. Usable for N minutes (default 60).

Options: --dir APP_DIR (default: the folder above tools/). The state file is <app>/private/device-pin.json (pin_common).
--clear is the recovery when the real phone is refused but still has its data; when it lost its data (a reinstall,
cleared site data), use --grant-restore instead. Exit status: 0 done, 1 refused (the
state file is unreadable, a bad code, no such snapshot), 2 a write failed."""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import food_common  # noqa: E402
import pin_common  # noqa: E402


def snapshot_path(app, day):
    return os.path.join(app, 'private', 'snapshots', 'device-logs-%s.json' % day)


def main(argv=None, out=print):
    ap = argparse.ArgumentParser(description='Show or clear the device pin, or grant a restore (PC side only).')
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--show', action='store_true')
    g.add_argument('--clear', action='store_true')
    g.add_argument('--grant-restore', metavar='CODE')
    ap.add_argument('--from', dest='source_day', metavar='YYYY-MM-DD', help='restore from that day\'s snapshot')
    ap.add_argument('--minutes', type=int, default=pin_common.GRANT_MINUTES_DEFAULT)
    ap.add_argument('--dir', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    a = ap.parse_args(argv)
    app = os.path.abspath(a.dir)
    if (a.source_day is not None or a.minutes != pin_common.GRANT_MINUTES_DEFAULT) and not a.grant_restore:
        out('--from and --minutes go with --grant-restore'); return 1
    if a.show:
        try:
            st = pin_common.load_pin(app)
        except pin_common.PinError as ex:
            out('UNREADABLE: %s' % ex); return 1
        out('pinned to: %s%s' % (st['device'] or '(nothing yet)', ' since ' + st['pinnedAt'] if st.get('pinnedAt') else ''))
        out('refused while unpinned (adopted a seq): %d id(s)%s' % (len(st['staleSeen']), (': ' + ', '.join(st['staleSeen'])) if st['staleSeen'] else ''))
        gr = st.get('grant')
        if gr:
            state = ('served to %s at %s (seq %s): waiting for its first push' % (gr['servedTo'], gr['servedAt'], gr['seq'])
                     if gr.get('servedTo') else 'expired' if pin_common.grant_expired(gr) else 'open until ' + gr['expiresAt'])
            out('restore grant: code %s from the %s, %s' % (gr['code'], 'snapshot of ' + gr['from'] if gr.get('from') else 'mirror', state))
        return 0
    if a.clear:
        try:
            before = pin_common.load_pin(app).get('device')
        except pin_common.PinError:
            before = '(unreadable state, replaced)'
        if not pin_common.save_pin(app, pin_common.empty_state()):
            out('FAILED to write %s' % pin_common.pin_path(app)); return 2
        out('cleared (was: %s). The next push from an install with a workout or food log pins it.' % (before or 'nothing'))
        return 0
    code = pin_common.normalize_code(a.grant_restore)
    if not code:
        out('REFUSED: the code is the 6 letters/digits on the phone\'s banner (got %r)' % a.grant_restore); return 1
    if a.minutes < 1:
        out('REFUSED: --minutes must be at least 1'); return 1
    if a.source_day is not None:
        d = food_common.read_json(snapshot_path(app, a.source_day), retries=0) if pin_common.DATE_RX.match(a.source_day) else None
        if not isinstance(d, dict) or not isinstance(d.get('ls'), dict):
            out('REFUSED: no readable snapshot %s' % snapshot_path(app, a.source_day)); return 1
    try:
        st = pin_common.load_pin(app)
    except pin_common.PinError as ex:
        out('REFUSED: %s (look at it first; --clear rewrites it)' % ex); return 1
    st['grant'] = pin_common.new_grant(code, a.source_day, a.minutes)
    if not pin_common.save_pin(app, st):
        out('FAILED to write %s' % pin_common.pin_path(app)); return 2
    out('granted: the install showing %s may restore the %s once, until %s. On the phone tap "Restore from PC".'
        % (code, 'snapshot of ' + a.source_day if a.source_day else 'current mirror', st['grant']['expiresAt']))
    return 0


if __name__ == '__main__':
    sys.exit(main())
