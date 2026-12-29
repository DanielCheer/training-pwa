"""v165: the service worker owns only the shell, and the server names what it writes for the app to read live.
sw.js intercepts exactly SHELL (served from the version's cache, never written back) and passes everything else to
the network, so a PC-written state file can be stale only if it were put in SHELL. These checks keep the two
registries apart and complete: serve.STATE_FILES never joins SHELL, every JSON file the app fetches is a state file
the server lists (a new one cannot be added to the app alone), and sw.js has no per-response cache write and no
substring URL match left. The fetch handler's behaviour itself is tested in Node (harness P60)."""
import re

from conftest import REPO

import serve
from test_shell_consistency import sw_shell, rel


def app_fetched_json():
    names = set()
    for f in (REPO / 'app').glob('*.js'):
        names |= set(re.findall(r"fetch\('([a-z-]+\.json)", f.read_text(encoding='utf-8')))
    return names


def test_no_state_file_or_live_folder_is_in_the_shell():
    shell = {rel(p) for p in sw_shell()}
    assert not (shell & serve.STATE_FILES), 'a state file in SHELL would be served stale: %s' % sorted(shell & serve.STATE_FILES)
    assert not [p for p in shell for d in serve.LIVE_DIRS if p.startswith(d)], 'photos / videos are never shell'
    assert serve.SHELL_FILES <= shell, 'serve.SHELL_FILES are shell files: %s' % sorted(serve.SHELL_FILES - shell)


def test_every_json_the_app_fetches_is_a_state_file_the_server_lists():
    fetched = app_fetched_json()
    assert fetched, 'the scan found the app\'s fetches'
    assert fetched == serve.STATE_FILES, 'app fetches vs serve.STATE_FILES: missing on the server %s, never fetched %s' % (
        sorted(fetched - serve.STATE_FILES), sorted(serve.STATE_FILES - fetched))


def test_the_allowlist_is_exactly_shell_state_and_pages():
    assert serve.PUBLIC_FILES == serve.SHELL_FILES | serve.STATE_FILES | serve.PAGE_FILES
    for f in serve.STATE_FILES:
        assert serve.public_rel('/' + f) == f


def test_sw_never_writes_a_response_into_the_cache_and_matches_no_substrings():
    src = (REPO / 'sw.js').read_text(encoding='utf-8')
    code = re.sub(r'/\*.*?\*/|//[^\n]*', '', src, flags=re.S)
    assert '.put(' not in code, 'the shell changes only through the install of a new VERSION'
    assert '.includes(' not in code, 'no substring URL matching (v165 replaced the nine includes() checks)'
    assert 'addAll(' in code and "cache: 'reload'" in code


def test_the_3d_cache_is_named_from_the_pinned_commit():
    """v202: sw.js keeps one more cache, the offline 3D demos, named from the pinned upstream commit, so a new pin
    starts a new cache and activate removes the old one (the cache can never hold two commits' files)."""
    import json
    src = (REPO / 'sw.js').read_text(encoding='utf-8')
    m = re.search(r"^const FORM3D_CACHE = '([^']+)';", src, flags=re.M)
    assert m, 'sw.js declares FORM3D_CACHE'
    commit = json.loads((REPO / 'vendor' / 'form3d' / 'pin.json').read_text(encoding='utf-8'))['commit']
    assert m.group(1) == 'dj-form3d-' + commit[:12], 'FORM3D_CACHE must follow vendor/form3d/pin.json commit %s' % commit[:12]
    app = (REPO / 'app' / 'form3d.js').read_text(encoding='utf-8')
    assert "'dj-form3d-'+String(ix.commit).slice(0,12)" in app, 'the page names the cache the same way (from index.json\'s commit)'
    code = re.sub(r'/\*.*?\*/|//[^\n]*', '', src, flags=re.S)
    assert 'k !== VERSION && k !== FORM3D_CACHE' in code, 'activate keeps exactly the shell version and the 3D cache'

