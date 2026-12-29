"""R1: the dependency and CI rules hold in the tree, not by memory."""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORKFLOWS = sorted((ROOT / '.github' / 'workflows').glob('*.yml'))


def tracked_python():
    from conftest import repo_python_files   # v204: git's list, so .venv-form/ (MediaPipe's own files) is never read
    return repo_python_files()


def test_every_action_is_pinned_to_a_commit():
    uses = [(w.name, m.group(1)) for w in WORKFLOWS for m in re.finditer(r'uses:\s*(\S+)', w.read_text(encoding='utf-8'))]
    assert uses, 'no workflow steps found'
    loose = [(w, u) for w, u in uses if not re.fullmatch(r'[\w.-]+/[\w.-]+@[0-9a-f]{40}', u)]
    assert not loose, 'pin every action to a full commit SHA: %s' % loose


def test_constraints_meet_the_requirement_floors():
    pins = {}
    for line in (ROOT / 'constraints.txt').read_text(encoding='utf-8').splitlines():
        m = re.match(r'^([A-Za-z0-9_.-]+)==([0-9.]+)', line.strip())
        if m:
            pins[m.group(1).lower()] = tuple(int(x) for x in m.group(2).split('.'))
    reqs = (ROOT / 'requirements-dev.txt').read_text(encoding='utf-8')
    for name, lo, hi in re.findall(r'^([A-Za-z0-9_.-]+)>=([0-9]+),<([0-9]+)', reqs, re.M):
        assert name.lower() in pins, '%s has no pin in constraints.txt' % name
        assert int(lo) <= pins[name.lower()][0] < int(hi), '%s pin outside %s..%s' % (name, lo, hi)
    assert pins['pillow'][0] >= 13, 'Pillow 13 is the floor (R1)'


def ignored_advisories():
    ci = (ROOT / '.github' / 'workflows' / 'ci.yml').read_text(encoding='utf-8')
    return re.findall(r'--ignore-vuln\s+(\S+)', ci)


def test_every_ignored_advisory_is_documented():
    ops = (ROOT / 'docs' / 'operations.md').read_text(encoding='utf-8')
    for vid in ignored_advisories():
        assert re.search(r'^\s*- `%s` \S.{20,}' % re.escape(vid), ops, re.M), \
            '%s is ignored in CI but has no reason (a "- `ID` why" item) in docs/operations.md' % vid


def test_the_imagemath_advisory_stays_unreachable():
    """GHSA-rr9w-vmjp-9cg9 (Pillow ImageMath integer divide) is ignored because nothing here uses ImageMath."""
    if 'GHSA-rr9w-vmjp-9cg9' not in ignored_advisories():
        return
    users = [p.name for p in tracked_python() if p.name != 'test_dependencies.py' and 'ImageMath' in p.read_text(encoding='utf-8')]
    assert not users, 'ImageMath is used in %s: the pip-audit ignore no longer holds - drop it' % users


def test_the_form_check_engine_is_pinned_exactly_and_audited():
    """v204: requirements-form.txt (the optional MediaPipe venv) pins every package to one version, is never pulled into
    the runtime or test requirements, and CI audits it."""
    lines = [l.split('#')[0].strip() for l in (ROOT / 'requirements-form.txt').read_text(encoding='utf-8').splitlines()]
    pins = [l for l in lines if l]
    assert pins and all(re.fullmatch(r'[A-Za-z0-9_.-]+==[0-9][0-9A-Za-z.]*', p) for p in pins), pins
    assert any(p.startswith('mediapipe==') for p in pins)
    for f in ('requirements.txt', 'requirements-dev.txt', 'constraints.txt'):
        assert 'mediapipe' not in (ROOT / f).read_text(encoding='utf-8').lower(), f
    ci = (ROOT / '.github' / 'workflows' / 'ci.yml').read_text(encoding='utf-8')
    assert re.search(r'pip-audit -r requirements-form\.txt --no-deps --disable-pip', ci)
    assert set(re.findall(r'requirements-form\.txt.*?--ignore-vuln\s+(\S+)', ci)) <= set(ignored_advisories())


def test_the_commit_hook_runs_both_checks():
    hook = (ROOT / 'tools' / 'hooks' / 'pre-commit').read_text(encoding='utf-8')
    run = [l.strip() for l in hook.splitlines() if l.strip() and not l.lstrip().startswith('#')]
    assert hook.startswith('#!/bin/bash') and 'set -e' in run
    assert 'bash tools/precommit-pii.sh' in run and 'bash tools/audit-public.sh --staged' in run, run
