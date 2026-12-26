"""v160 (S1): every headless Claude call runs sandboxed - no MCP server or connector tool, an explicit non-auto
permission mode, nothing from the owner's own settings files, Read only inside the one folder that call needs - and an
answer from a session that was not sandboxed is discarded. Never calls the real claude CLI (subprocess.run is replaced);
every app dir is a tmp fixture. The live check is tools/check-claude-sandbox.py (a few cents, run by hand)."""
import os

import pytest

from conftest import assert_tmp, load_script, write_server_json, claude_stream, FakeClaudeRun, REPO
import food_common as fc

SANDBOX = ['--strict-mcp-config', '--restricted', '--permission-mode', 'dontAsk']


def flag(cmd, name):
    return cmd[cmd.index(name) + 1]


def assert_sandboxed(cmd):
    i = cmd.index('--strict-mcp-config')
    assert cmd[i:i + 4] == SANDBOX
    assert '--mcp-config' not in cmd, 'no MCP config is ever passed: the server list stays empty'
    assert flag(cmd, '--permission-mode') not in ('auto', 'bypassPermissions', 'acceptEdits')
    assert '--dangerously-skip-permissions' not in cmd and '--allow-dangerously-skip-permissions' not in cmd
    assert flag(cmd, '--output-format') == 'stream-json' and '--verbose' in cmd, 'the init event is needed for the check'
    assert flag(cmd, '--disallowedTools') == fc.CLAUDE_DENY and '--no-session-persistence' in cmd


# ---------- each caller's argv ----------

def test_the_meal_count_reads_only_the_food_photo_folder_and_keeps_the_web(tmp_path, monkeypatch):
    d = assert_tmp(tmp_path)
    (d / 'app').mkdir()
    (d / 'app' / 'config.js').write_text((REPO / 'app' / 'config.js').read_text(encoding='utf-8'), encoding='utf-8')
    write_server_json(d, autofill={'model': None, 'perMeal': True, 'quietS': 1})
    af = load_script('autofill-food.py', [str(d), '--trigger=meal'])
    monkeypatch.setattr(af, 'find_claude', lambda: 'claude')
    run = FakeClaudeRun(claude_stream('[]', tools=fc.CLAUDE_TOOLS['meal']))
    monkeypatch.setattr(af.subprocess, 'run', run)
    assert af.run_claude('x') == ('[]', None)
    cmd, kw = run.calls[0]
    assert_sandboxed(cmd)
    assert flag(cmd, '--tools') == 'Read,WebSearch,WebFetch'   # decision 10: the web stays
    assert flag(cmd, '--allowedTools') == 'Read(./**),WebSearch,WebFetch', 'a bare Read would allow any path'
    assert kw['cwd'] == os.path.join(str(d), 'food-photos'), 'the call runs in (and may Read only) the photo folder'


def test_the_car_read_reads_only_the_car_photo_folder_and_has_no_web(tmp_path, monkeypatch):
    d = assert_tmp(tmp_path)
    mod = load_script('car-log.py', [str(d), '--trigger=push'])
    run = FakeClaudeRun(claude_stream('{}', tools=('Read',)))
    monkeypatch.setattr(fc.subprocess, 'run', run)
    monkeypatch.setattr(fc, 'find_claude', lambda: 'claude')
    assert mod.run_claude('x', None) == ('{}', None)
    cmd, kw = run.calls[0]
    assert_sandboxed(cmd)
    assert flag(cmd, '--tools') == 'Read' and flag(cmd, '--allowedTools') == 'Read(./**)'
    assert kw['cwd'] == os.path.join(str(d), 'private', 'car-photos')


def test_the_workout_summary_has_no_tools_at_all(tmp_path, monkeypatch):
    d = assert_tmp(tmp_path)
    ws = load_script('workout-summary.py', [str(d), '--trigger=push'])
    run = FakeClaudeRun(claude_stream('{}'))
    monkeypatch.setattr(fc.subprocess, 'run', run)
    monkeypatch.setattr(fc, 'find_claude', lambda: 'claude')
    assert ws.run_claude('x', None) == ('{}', None)
    cmd, kw = run.calls[0]
    assert_sandboxed(cmd)
    assert flag(cmd, '--tools') == '' and '--allowedTools' not in cmd and kw['cwd'] == str(d)


def test_no_caller_can_leave_the_sandbox_out_or_read_without_a_folder():
    for tools in fc.CLAUDE_TOOLS.values():
        rd = 'C:/x' if 'Read' in tools else None
        assert_sandboxed(fc.claude_command('claude', tools, None, rd))
    with pytest.raises(ValueError):
        fc.claude_command('claude', ('Read',), None)          # Read with no folder = Read anywhere
    with pytest.raises(ValueError):
        fc.claude_command('claude', ('WebSearch',), None, 'C:/x')   # a folder with no Read is a mistake


# ---------- fail closed on the session it actually ran in ----------

@pytest.mark.parametrize('why, stream', [
    ('an mcp__ tool', claude_stream('[1]', tools=('Read', 'mcp__claude_ai_Google_Drive__search_files'))),
    ('an MCP server', claude_stream('[1]', tools=('Read',), mcp_servers=('claude.ai Google Drive',))),
    ('auto mode', claude_stream('[1]', tools=('Read',), mode='auto')),
    ('a tool it was not given', claude_stream('[1]', tools=('Read', 'Bash'))),
    ('no init event', claude_stream('[1]', init=False)),
])
def test_an_answer_from_a_session_that_was_not_sandboxed_is_discarded(tmp_path, monkeypatch, why, stream):
    logged = []
    monkeypatch.setattr(fc.subprocess, 'run', FakeClaudeRun(stream))
    text, err = fc.run_claude(str(tmp_path), 'x', None, ('Read',), 60, logged.append, claude='claude',
                              read_dir=str(tmp_path))
    assert text is None and err.startswith('claude sandbox check failed'), why
    assert any(m.startswith('ERROR: claude sandbox check failed') for m in logged)


def test_a_clean_session_answers_and_logs_ok(tmp_path, monkeypatch):
    logged = []
    monkeypatch.setattr(fc.subprocess, 'run', FakeClaudeRun(claude_stream('[1]', tools=('WebFetch', 'Read', 'WebSearch'))))
    text, err = fc.run_claude(str(tmp_path), 'x', None, fc.CLAUDE_TOOLS['meal'], 60, logged.append, claude='claude',
                              read_dir=str(tmp_path))
    assert (text, err) == ('[1]', None) and logged[-1].startswith('claude ok:')


def test_an_error_result_and_a_plain_text_limit_are_still_errors(tmp_path, monkeypatch):
    monkeypatch.setattr(fc.subprocess, 'run', FakeClaudeRun(claude_stream('boom', is_error=True)))
    assert fc.run_claude(str(tmp_path), 'x', None, (), 60, lambda m: None, claude='claude') == (None, 'claude error: boom')
    monkeypatch.setattr(fc.subprocess, 'run', FakeClaudeRun("You've hit your weekly limit · resets 7am (America/Toronto)", returncode=1))
    text, err = fc.run_claude(str(tmp_path), 'x', None, (), 60, lambda m: None, claude='claude')
    assert text is None and fc.is_limit_error(err)


def test_the_probe_runs_the_exact_argv_run_claude_builds():
    """tools/check-claude-sandbox.py builds its argv with fc.claude_command, so the live check proves the real flags."""
    src = (REPO / 'tools' / 'check-claude-sandbox.py').read_text(encoding='utf-8')
    assert 'food_common.claude_command(' in src and 'food_common.sandbox_problems(' in src
    assert 'food_common.CLAUDE_TOOLS.items()' in src
