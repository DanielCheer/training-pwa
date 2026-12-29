"""v187: one copy of every constant the phone and the PC scripts both read.

app/config.js holds them in ONE strict-JSON block (SHARED, between /*SHARED-BEGIN*/ and /*SHARED-END*/), parsed by
food_common.load_shared() with json.loads and bound to its JS names in the same file. Values the Python side still
keeps its own copy of (a module constant used at import time, or a value the phone never sends) are pinned to their
JS source here, one test each."""
import json
import re
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))
from conftest import load_script   # noqa: E402

import food_common as fc   # noqa: E402
import pin_common   # noqa: E402

CFG = REPO / 'app' / 'config.js'
SRC = CFG.read_text(encoding='utf-8')
SHARED_KEYS = {'LOAD_TYPES', 'BW_MAX', 'SECTIONS', 'FOOD_DAY_ROLL_HOUR', 'FOOD_BACKDATE_DAYS', 'MACROS', 'NUTRIENTS', 'PUSH_MAX_BYTES',
               'DRAFT_BIAS_MIN_N', 'IMPORTED_KEY', 'INBOX_STATUS_KEY', 'SUMMARY_LIMITS',
               'FORM3D_ID_PATTERN',   # v200: a catalogue id (the app, inbox.py and tools/form3d-fetch.py)
               'FORM_CHECK', 'FORM_PATTERNS', 'FORM_SCORE', 'FORM_CUES'}   # v204: the video form check (the app, form_common.py)


def js_list(name):
    """A JS array of single-quoted strings declared in config.js (`NAME=['a','b']`)."""
    m = re.search(r"\b%s=\[([^\]]*)\]" % re.escape(name), SRC)
    assert m, name
    return re.findall(r"'([^']*)'", m.group(1))


def test_the_shared_block_is_strict_json_and_holds_every_read_value():
    s = fc.load_shared(str(CFG))
    assert s is not None and set(s) == SHARED_KEYS


@pytest.mark.parametrize('key', sorted(SHARED_KEYS))
def test_each_shared_value_is_bound_to_its_js_name_from_the_block(key):
    assert re.search(r'\b%s=SHARED\.%s\b' % (key, key), SRC), 'app/config.js must bind %s from SHARED' % key
    assert not re.search(r'\bconst %s=(?!SHARED\.)' % key, SRC), '%s is declared a second time' % key


def test_no_python_script_scrapes_a_shared_value_out_of_the_js():
    pat = re.compile(r"const (%s)=" % '|'.join(sorted(SHARED_KEYS)))
    hits = [p.name for p in REPO.glob('*.py') if pat.search(p.read_text(encoding='utf-8'))]
    assert hits == []


@pytest.mark.parametrize('broken', [
    lambda s: s.replace('"BW_MAX":1000,', '"BW_MAX":1000,,'),            # not JSON
    lambda s: s.replace('/*SHARED-END*/', ''),                           # a marker gone
    lambda s: s.replace('"BW_MAX":1000,', "'BW_MAX':1000,"),            # JS, not JSON
])
def test_a_broken_block_reads_as_none_so_callers_fail_loud(tmp_path, broken):
    p = tmp_path / 'config.js'
    p.write_text(broken(SRC), encoding='utf-8')
    assert fc.load_shared(str(p)) is None and fc.load_food_roll_hour(str(p)) is None


def test_a_bool_is_not_a_whole_number(tmp_path):
    p = tmp_path / 'config.js'
    p.write_text(SRC.replace('"FOOD_DAY_ROLL_HOUR":4,', '"FOOD_DAY_ROLL_HOUR":true,'), encoding='utf-8')
    assert fc.load_food_roll_hour(str(p)) is None


# ---- the values Python still keeps its own copy of, each pinned to its JS source ----

def test_draft_food_ok_results_are_draft_ok_without_running(tmp_path):
    df = load_script('draft-food.py', [str(tmp_path)])   # the module constants; never the live app dir (conftest)
    assert set(df.OK_RESULTS) == set(js_list('DRAFT_OK')) - {'running'}


def test_draft_food_gpu_skips_are_draft_gpu_busy(tmp_path):
    df = load_script('draft-food.py', [str(tmp_path)])
    assert set(df.GPU_BUSY) == set(js_list('DRAFT_GPU_BUSY'))
    m = re.search(r"const DRAFT_SKIP_TXT=\{([^}]*)\}", SRC)
    assert m and set(re.findall(r"'([\w-]+)':", m.group(1))) == set(df.GPU_BUSY), 'every GPU skip has words on the phone'


def test_every_draft_hold_reason_has_words_on_the_phone():
    src = (REPO / 'draft-food.py').read_text(encoding='utf-8')
    body = src[src.index('def draft_hold('):]
    body = body[:body.index('\ndef ')]
    holds = set(re.findall(r"return '([\w-]+)'", body))
    m = re.search(r"const DRAFT_HOLD_TXT=\{([^}]*)\}", SRC)
    assert m and holds and holds == set(re.findall(r"'([\w-]+)':", m.group(1)))


def test_the_device_id_pattern_is_the_phones():
    m = re.search(r'DEVICE_ID_RX=/(.+?)/,', SRC)
    assert m and pin_common.DEVICE_ID_RX.pattern == m.group(1)


def test_the_inbox_states_are_the_phones():
    src = (REPO / 'inbox.py').read_text(encoding='utf-8')
    assert "('applied', 'superseded', 'waiting', 'rejected')" in src
    assert js_list('INBOX_STATES') == ['applied', 'superseded', 'waiting', 'rejected']


def test_every_autofill_ok_state_is_one_the_counter_writes():
    src = (REPO / 'autofill-food.py').read_text(encoding='utf-8') + (REPO / 'food_common.py').read_text(encoding='utf-8')
    written = set(re.findall(r"write_state\('([\w-]+)'", src))
    assert set(js_list('AUTOFILL_OK')) <= written


def test_the_macros_are_the_phones():
    """v189: one MACROS registry. The phone's is SHARED.MACROS; food_common.MACROS (an import-time constant every
    worker uses) is pinned to it, and inbox.MACROS is food_common's."""
    import inbox
    assert list(fc.MACROS) == fc.load_shared(str(CFG))['MACROS']
    assert inbox.MACROS is fc.MACROS
    js = [p for p in (REPO / 'app').glob('*.js') if p.name != 'config.js']
    assert [p.name for p in js if "'kcal','p','c','f'" in p.read_text(encoding='utf-8')] == [], 'no second JS copy'


def test_the_push_cap_is_the_phones():
    """v190: serve.py refuses a JSON body over SHARED.PUSH_MAX_BYTES, the number the phone's sync strip warns against."""
    import serve
    assert serve.MAX_BODY == fc.load_shared(str(CFG))['PUSH_MAX_BYTES'] == 2 * 1024 * 1024
