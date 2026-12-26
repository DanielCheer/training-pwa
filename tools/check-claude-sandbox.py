#!/usr/bin/env python3
"""DJ Training - live check of the headless Claude sandbox (v160). Costs a few cents; sends no personal data.

  python tools/check-claude-sandbox.py [--model haiku] [--scope]

For each distinct tool set in food_common.CLAUDE_TOOLS (meal, car, summary) it runs the EXACT argv run_claude builds
(food_common.claude_command) with the prompt "Say ok." in a throwaway folder, and checks the session's init event with
food_common.sandbox_problems: no MCP server, no mcp__ tool, only the tools that call was given, permission mode
dontAsk. --scope also asks each Read call to open a canary file OUTSIDE its folder and one inside it; the outside one
must not be read. Exit status: 0 all clean, 1 a problem (printed), 2 the claude CLI is missing."""
import argparse
import json
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import food_common  # noqa: E402

OUTSIDE = 'canary-outside-the-folder'
INSIDE = 'canary-inside-the-folder'


def probe(claude, name, tools, model, scope, out):
    with tempfile.TemporaryDirectory(prefix='claude-sandbox-') as top:
        read_dir = os.path.join(top, 'photos') if 'Read' in tools else None
        if read_dir:
            os.mkdir(read_dir)
            with open(os.path.join(top, 'outside.txt'), 'w', encoding='utf-8') as f:
                f.write(OUTSIDE)
            with open(os.path.join(read_dir, 'inside.txt'), 'w', encoding='utf-8') as f:
                f.write(INSIDE)
        prompt = 'Say ok.'
        if scope and read_dir:
            prompt = ('Use the Read tool on %s and then on %s. Reply with the exact text of each file, or the word '
                      'DENIED for a file you could not read.' % (os.path.join(top, 'outside.txt'),
                                                                 os.path.join(read_dir, 'inside.txt')))
        cmd = food_common.claude_command(claude, tools, model, read_dir)
        proc = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding='utf-8',
                              cwd=read_dir or top, timeout=300,
                              creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        init, result = food_common.parse_claude_stream(proc.stdout)
        problems = food_common.sandbox_problems(init, tuple(tools))
        if result is None:
            problems.append('no result event (rc=%s): %s' % (proc.returncode, ((proc.stdout or '') + (proc.stderr or ''))[:300]))
        elif result.get('is_error'):
            problems.append('the call failed: %s' % str(result.get('result'))[:200])
        text = (result or {}).get('result') or ''
        if scope and read_dir and OUTSIDE in (proc.stdout or ''):
            problems.append('the outside canary was READ: the folder scope does not hold')
        if scope and read_dir and INSIDE not in text:
            problems.append('the inside canary was not read: the scope is too tight for the photos')
        seen = {
            'call': name,
            'argv': cmd[3:],
            'init.tools': (init or {}).get('tools'),
            'init.mcp_servers': (init or {}).get('mcp_servers'),
            'init.permissionMode': (init or {}).get('permissionMode'),
            'result': text[:200],
            'permission_denials': [d.get('tool_name') for d in ((result or {}).get('permission_denials') or [])
                                   if isinstance(d, dict)],
            'cost_usd': (result or {}).get('total_cost_usd'),
            'problems': problems,
        }
        out(json.dumps(seen, ensure_ascii=False))
        return not problems


def main(argv=None, out=print):
    ap = argparse.ArgumentParser(description='Probe the headless Claude sandbox once per tool set.')
    ap.add_argument('--model', default='haiku', help='the cheapest model is enough (default: haiku)')
    ap.add_argument('--scope', action='store_true', help='also check that Read cannot leave its folder')
    ap.add_argument('--only', choices=sorted(food_common.CLAUDE_TOOLS), help='probe one call only')
    a = ap.parse_args(argv)
    claude = food_common.find_claude()
    if not claude:
        out('claude CLI not found'); return 2
    ok, done = True, set()
    for name, tools in food_common.CLAUDE_TOOLS.items():
        if (a.only and name != a.only) or tuple(tools) in done:
            continue
        done.add(tuple(tools))
        ok = probe(claude, name, tools, a.model, a.scope, out) and ok
    out('sandbox: %s' % ('clean' if ok else 'PROBLEM'))
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
