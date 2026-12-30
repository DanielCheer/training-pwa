#!/bin/bash
# Public-tree audit. Run before the repository goes public, and any time after:  bash tools/audit-public.sh
#   1. every tracked file matches the expected list below, and nothing on the forbidden list is tracked;
#   2. every file the app and its docs need is tracked;
#   3. no line of any commit on any ref (diffs AND messages: git log --all -p) matches the private PII
#      patterns (private/pii-patterns.txt, gitignored, so the list itself is never published);
#   4. every author and committer email is a GitHub noreply address.
# Exit 0 = clean. A missing pattern list is a failure: this audit must never pass by default.
# R1 modes (the same lists, so there is one copy of them):
#   --staged  only check 1, on the files a commit adds or changes (tools/hooks/pre-commit runs it on every commit)
#   --tree    checks 1 and 2, the tracked tree - for CI, which has no private/pii-patterns.txt and a shallow checkout
#             (a pull request's merge commit is GitHub's, not a noreply author); the history checks run locally
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
PATTERNS=private/pii-patterns.txt
MODE=${1:-full}
case "$MODE" in full|--staged|--tree) ;; *) echo "usage: $0 [--staged|--tree]"; exit 2;; esac
fail=0
bad() { echo "FAIL: $*"; fail=1; }

# 1. Expected list: the shell, the PC scripts, tests, docs. A new kind of file has to be added here on purpose.
EXPECTED='^(\.gitattributes|\.gitignore|\.github/workflows/(ci|pages)\.yml|CHANGELOG\.md|LICENSE|README\.md'
EXPECTED+='|index\.html|styles\.css|sw\.js|manifest\.json|app/[a-z][a-z0-9]*\.js|data/(profile|program|overrides|seed)\.js'
EXPECTED+='|icons/[a-z0-9-]+\.png|docs/[a-z-]+\.md|docs/img/[a-z-]+\.png|docs/verification/v[0-9]+-v[0-9]+\.md'
EXPECTED+='|harness/(harness|dom|theme)\.js|harness/draft-calibration\.py|harness/baseline/demo\.json|harness/sections/[0-9]{2}-[a-z0-9-]+\.js'
EXPECTED+='|tests/(conftest|test_[a-z0-9_]+)\.py|tools/(precommit-pii|audit-public)\.sh|tools/(device-pin|check-claude-sandbox)\.py|tools/hooks/pre-commit'
# v200: the 3D form demos' vendored code, licences and pin (the asset pack, vendor/form3d/data/, is gitignored and forbidden)
EXPECTED+='|vendor/form3d/(player/[a-z]+\.js|three/(three\.core|three\.module|OrbitControls)\.js|LICENSE-[a-z0-9]+\.txt|pin\.json|README\.md)|tools/form3d-(fetch\.py|vendor\.mjs)'
# v204: the video form check - its scripts, the engine's exact pins and the model's pin (the venv, the model and the
# uploads are gitignored and forbidden)
EXPECTED+='|form-(check|pose)\.py|form_common\.py|requirements-form\.txt|tools/form-(model-fetch|selftest)\.py|tools/form-model-pin\.json'
EXPECTED+='|(serve|server-keeper|autofill-food|draft-food|workout-summary|car-log|food_common|summary_common|budget_common|statements_common|car_common|pin_common|worker_common|local_model|inbox)\.py|budget-apps-script\.gs|pytest\.ini|requirements(-dev)?\.txt|constraints\.txt)$'
FORBIDDEN='(^|/)private/|device-logs|shared-log\.json|server-synced\.json|autofill-state|draft-state|summary-state|car-state|car-photos|food-photos/|videos/|exports/'
FORBIDDEN+='|\.log$|\.lock$|food-defaults|index\.orig\.html|(^|/)\.env|\.db$|\.key$|\.pem$|server\.json$|upload-budget'
FORBIDDEN+='|^vendor/form3d/data/'
FORBIDDEN+='|form-state|form-videos/|^models/|^\.venv-form/|\.task$|\.pose\.json$'
if [ "$MODE" = --staged ]; then
  files=$(git diff --cached --name-only --diff-filter=ACMR)
  unexpected=$(echo "$files" | grep -v '^$' | grep -vE "$EXPECTED" || true)
  [ -n "$unexpected" ] && bad "staged files not on the expected list (tools/audit-public.sh EXPECTED - add a new kind of file there on purpose):"$'\n'"$unexpected"
  forbidden=$(echo "$files" | grep -v '^$' | grep -E "$FORBIDDEN" || true)
  [ -n "$forbidden" ] && bad "forbidden files are staged:"$'\n'"$forbidden"
  [ $fail -eq 0 ] && echo "staged tree: clean ($(echo "$files" | grep -c .) files)" || echo "staged tree: REFUSED"
  exit $fail
fi
files=$(git ls-files)
unexpected=$(echo "$files" | grep -vE "$EXPECTED" || true)
[ -n "$unexpected" ] && bad "tracked files not on the expected list:"$'\n'"$unexpected"
forbidden=$(echo "$files" | grep -E "$FORBIDDEN" || true)
[ -n "$forbidden" ] && bad "forbidden files are tracked:"$'\n'"$forbidden"

# 2. Required files.
for f in README.md LICENSE CHANGELOG.md index.html styles.css sw.js manifest.json data/profile.js data/program.js \
         data/overrides.js data/seed.js serve.py harness/harness.js docs/data-contract.md docs/threat-model.md; do
  echo "$files" | grep -qx "$f" || bad "required file not tracked: $f"
done
echo "tree: $(echo "$files" | grep -c .) tracked files checked"

# 3. PII patterns over every commit of every ref, diffs and messages.
if [ "$MODE" = --tree ]; then
  echo "history: skipped (--tree checks the tracked tree only - run the full audit locally)"
  [ $fail -eq 0 ] && echo "AUDIT (tree): clean" || echo "AUDIT (tree): FAILED"
  exit $fail
elif [ ! -s "$PATTERNS" ]; then
  bad "$PATTERNS missing or empty: cannot check history"
else
  hits=$(git log --all -p --format='commit %H%n%an <%ae>%n%B' | grep -niE -f "$PATTERNS" || true)
  if [ -n "$hits" ]; then
    bad "personal-data patterns in git history ($(echo "$hits" | wc -l) lines):"
    echo "$hits" | cut -c1-160 | head -40
  fi
  echo "history: $(git rev-list --all | wc -l) commits on $(git for-each-ref --format=x refs/heads refs/remotes refs/tags | wc -l) refs scanned"
fi

# 4. Identities.
ids=$(git log --all --format='%ae%n%ce' | sort -u)
nonnoreply=$(echo "$ids" | grep -vE '@users\.noreply\.github\.com$' || true)
[ -n "$nonnoreply" ] && bad "author/committer emails that are not GitHub noreply:"$'\n'"$nonnoreply"

[ $fail -eq 0 ] && echo "AUDIT: clean" || echo "AUDIT: FAILED"
exit $fail
