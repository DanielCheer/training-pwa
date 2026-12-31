"""autofill-food.py (the FINAL count) - v132: the prompt lists what is already counted on the pending meals'
food days, so a repeat is estimated as the remainder or skipped as a duplicate (recorded as a structured
`duplicateOf`); a local draft's numbers never reach the prompt; a failed Claude call leaves shared-log.json
untouched. Never calls the real Claude CLI: run_claude is replaced, and the app dir is a tmp fixture."""
import json
from datetime import datetime, timezone

import pytest

from conftest import load_script, REPO

D = '2026-12-07'


@pytest.fixture
def af(tmp_path, monkeypatch):
    (tmp_path / 'app').mkdir()
    (tmp_path / 'app' / 'config.js').write_text((REPO / 'app' / 'config.js').read_text(encoding='utf-8'), encoding='utf-8')
    (tmp_path / 'private').mkdir()
    (tmp_path / 'private' / 'food-defaults.md').write_text('Milk is 2%.', encoding='utf-8')
    mod = load_script('autofill-food.py', [str(tmp_path), '--trigger=request'])
    # pin the clock to the fixture's day: the inbox prune (PRUNE_DAYS) is measured from "now", so the real date
    # would start deleting these 2026-12-07 entries 14 days later and fail the tests for no code change
    monkeypatch.setattr(mod, 'now_utc', lambda: datetime(2026, 12, 7, 16, 0, tzinfo=timezone.utc))
    return mod


def write_app(tmp_path, meals, shared_entries=()):
    (tmp_path / 'device-logs.json').write_text(json.dumps(
        {'v': 2, 'pushedAt': '2026-12-07T15:00:00Z', 'seq': 3, 'ls': {'dj-foodlog-' + D: json.dumps(meals)}}), encoding='utf-8')
    (tmp_path / 'shared-log.json').write_text(json.dumps({'entries': list(shared_entries)}), encoding='utf-8')


MEALS = [{'id': 'f-muffin', 'n': 'Blueberry muffin from tims', 'kcal': 420, 'p': 6, 'c': 58, 'f': 18},
         {'id': 'f-photo', 'n': '', 'pending': True, 'photo': 'food-photos/x.jpg', 'at': '2026-12-07T14:00:00Z',
          'draft': {'kcal': 777.7, 'p': 11, 'c': 99, 'f': 33, 'of': {'n': '', 'photo': 'food-photos/x.jpg'}}},
         {'id': 'f-text', 'n': 'muffin', 'pending': True, 'at': '2026-12-07T14:05:00Z',
          'draft': {'kcal': 654.3, 'p': 7, 'c': 77, 'f': 21, 'of': {'n': 'muffin', 'photo': ''}}}]
INBOX = [{'id': 'c-1', 'date': D, 'n': 'Coffee with cream', 'kcal': 60, 'p': 1, 'c': 1, 'f': 5},
         {'id': 'c-2', 'date': '2026-12-01', 'n': 'Other day', 'kcal': 999, 'p': 1, 'c': 1, 'f': 1},
         {'id': 'u-1', 'type': 'food-update', 'date': D, 'target': 'f-oats', 'n': 'Oats', 'kcal': 380, 'p': 13, 'c': 60, 'f': 7}]


def test_counted_context_lists_counted_meals_and_inbox_food_for_those_days(af):
    oats = {'id': 'f-oats', 'n': 'oats', 'pending': True, 'kcal': 0}   # its count is in the inbox, not on the phone yet
    ls = {'dj-foodlog-' + D: json.dumps(MEALS + [oats])}
    rows = af.counted_context(ls, INBOX + [dict(INBOX[0])], {D})
    assert rows == [(D, 'f-muffin', 'Blueberry muffin from tims', 420), (D, 'c-1', 'Coffee with cream', 60),
                    (D, 'f-oats', 'Oats', 380)], 'one row per id; other days and pending meals left out'


def test_a_meal_deleted_on_the_phone_is_not_already_counted(af):
    """A meal was logged, counted, deleted, then logged again with photos. The count of the deleted one was still
    in the inbox, so the new one was skipped as its duplicate and stayed uncounted."""
    again = {'id': 'f-again', 'n': 'Noodles', 'pending': True, 'kcal': 0}
    late = {'id': 'u-9', 'type': 'food-update', 'date': D, 'target': 'f-gone', 'n': 'Noodles', 'kcal': 900, 'p': 40, 'c': 100, 'f': 30}
    meal = {'id': 'c-9', 'date': D, 'n': 'Toast', 'kcal': 90, 'p': 3, 'c': 17, 'f': 1}
    ls = {'dj-foodlog-' + D: json.dumps([again]), 'dj-shared-imported-ids': json.dumps({'c-9': D})}
    assert af.counted_context(ls, [late, meal], {D}) == [], 'neither the deleted meal nor the deleted inbox meal'
    ls['dj-shared-imported-ids'] = json.dumps({})
    assert af.counted_context(ls, [late, meal], {D}) == [(D, 'c-9', 'Toast', 90)], 'an inbox meal still on its way counts'
    ls['dj-foodlog-2026-01-01'] = json.dumps([{'id': 'f-gone', 'n': 'Noodles', 'pending': True, 'kcal': 0}])
    assert ('f-gone' in [r[1] for r in af.counted_context(ls, [late], {D})]), 'a meal moved to another day still exists'


def test_prompt_has_the_dedupe_section_and_never_a_draft_number(af, tmp_path, monkeypatch):
    write_app(tmp_path, MEALS, INBOX)
    (tmp_path / 'food-photos').mkdir()
    (tmp_path / 'food-photos' / 'x.jpg').write_bytes(b'x')
    seen = {}

    def fake(prompt):
        seen['p'] = prompt
        return json.dumps([{'id': 'f-photo', 'kcal': 500, 'p': 10, 'c': 60, 'f': 20},
                           {'id': 'f-text', 'skip': True, 'duplicateOf': 'f-muffin', 'reason': 'duplicate'}]), None
    monkeypatch.setattr(af, 'run_claude', fake)
    assert af.main() == 0
    p = seen['p']
    assert '## Already counted on these food days - do not count again' in p
    assert 'id: f-muffin | "Blueberry muffin from tims" | 420 kcal' in p and 'id: c-1' in p and 'id: c-2' not in p
    assert 'ONLY the part not already counted' in p and '"duplicateOf"' in p
    for n in ('777.7', '654.3', '777', '654'):
        assert n not in p, 'a local draft number reached the final count prompt'
    st = json.loads((tmp_path / 'autofill-state.json').read_text(encoding='utf-8'))
    assert st['filled'] == ['f-photo']
    assert st['skipped'] == [{'id': 'f-text', 'reason': 'estimator-skip: duplicate', 'duplicateOf': 'f-muffin'}]


@pytest.mark.parametrize('wrap', [
    '%s\n\nSources:\n- [Burger place nutrition](https://example.com/a)\n- [Drinks](https://example.com/b)\n',
    'I looked these up [1] and [here](https://example.com):\n%s',
    '```json\n%s\n```'], ids=['sources-after', 'links-before', 'fenced'])
def test_prose_with_brackets_around_the_answer_does_not_lose_the_count(af, tmp_path, monkeypatch, wrap):
    """12/30: a web search made Claude append a "Sources:" list of links; the count was read as a parse error."""
    write_app(tmp_path, MEALS)
    (tmp_path / 'food-photos').mkdir()
    (tmp_path / 'food-photos' / 'x.jpg').write_bytes(b'x')
    answer = json.dumps([{'id': 'f-text', 'kcal': 500, 'p': 10, 'c': 60, 'f': 20, 'n': 'Burger [est.: menu]'},
                         {'id': 'f-photo', 'kcal': 300, 'p': 5, 'c': 30, 'f': 9}])
    monkeypatch.setattr(af, 'run_claude', lambda prompt: (wrap % answer, None))
    assert af.main() == 0
    st = json.loads((tmp_path / 'autofill-state.json').read_text(encoding='utf-8'))
    assert sorted(st['filled']) == ['f-photo', 'f-text']


@pytest.mark.parametrize('text', ['', 'Sorry, no numbers [see here](https://example.com).', '[{"id":"f-text","kcal":'])
def test_an_answer_with_no_whole_array_is_still_a_parse_error(af, tmp_path, monkeypatch, text):
    write_app(tmp_path, MEALS, INBOX)
    (tmp_path / 'food-photos').mkdir()
    (tmp_path / 'food-photos' / 'x.jpg').write_bytes(b'x')
    before = (tmp_path / 'shared-log.json').read_bytes()
    monkeypatch.setattr(af, 'run_claude', lambda prompt: (text, None))
    assert af.main() == 1
    assert json.loads((tmp_path / 'autofill-state.json').read_text(encoding='utf-8'))['lastResult'] == 'parse-error'
    assert (tmp_path / 'shared-log.json').read_bytes() == before


def test_a_duplicate_of_an_id_that_is_not_counted_is_not_recorded_as_one(af, tmp_path, monkeypatch):
    write_app(tmp_path, MEALS)
    (tmp_path / 'food-photos').mkdir()
    (tmp_path / 'food-photos' / 'x.jpg').write_bytes(b'x')
    monkeypatch.setattr(af, 'run_claude', lambda prompt: (json.dumps(
        [{'id': 'f-text', 'skip': True, 'duplicateOf': 'f-made-up', 'reason': 'duplicate'},
         {'id': 'f-photo', 'kcal': 500, 'p': 10, 'c': 60, 'f': 20}]), None))
    assert af.main() == 0
    st = json.loads((tmp_path / 'autofill-state.json').read_text(encoding='utf-8'))
    assert st['skipped'] == [{'id': 'f-text', 'reason': 'estimator-skip: duplicate'}]


def test_an_estimator_error_leaves_the_shared_log_untouched(af, tmp_path, monkeypatch):
    write_app(tmp_path, MEALS, INBOX)
    (tmp_path / 'food-photos').mkdir()
    (tmp_path / 'food-photos' / 'x.jpg').write_bytes(b'x')
    before = (tmp_path / 'shared-log.json').read_bytes()
    monkeypatch.setattr(af, 'run_claude', lambda prompt: (None, "claude error: You've hit your weekly limit · resets 7am (America/Toronto)"))
    assert af.main() == 1
    assert (tmp_path / 'shared-log.json').read_bytes() == before
    st = json.loads((tmp_path / 'autofill-state.json').read_text(encoding='utf-8'))
    assert st['lastResult'] == 'estimator-error' and 'weekly limit' in st['error'] and st['filled'] == []
