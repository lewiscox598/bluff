#!/usr/bin/env bash
# The security pass (plan task 12, task P3-12s): every offline test in the security table, run together, then
# the report of which plan security items each test covers. Run on the Mac from the repo:
#
#   bash infra/security-pass.sh
#
# It changes nothing in Azure and makes no az call. It needs the network only for `npm audit`, which asks the
# npm registry about the dependencies' versions. The live tests are listed at the end, for the orchestrator
# (bash infra/db.sh test bluff_test). Secret scans print counts only, never a match. Exit 1 if any step fails.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
failed=()
step() {
  local name=$1
  shift
  echo
  echo "== $name"
  if "$@"; then echo "   ok: $name"; else echo "   FAILED: $name"; failed+=("$name"); fi
}
quiet_tests() { (cd "$1" && npm test 2>&1 | grep -E '^ℹ (tests|pass|fail|cancelled|skipped)|^✖' ; exit "${PIPESTATUS[0]}"); }
audit() { (cd "$1" && npm audit --omit=dev --audit-level=high); }
repo_scan() {
  local hits
  hits=$(cd "$ROOT" && { git ls-files; git ls-files --others --exclude-standard; } | grep -v -E '(^|/)\.env$|node_modules|package-lock' \
    | xargs grep -l -E 'sk-ant-[A-Za-z0-9_-]{20,}|sk_(live|test)_[A-Za-z0-9]{20,}|rk_(live|test)_[A-Za-z0-9]{20,}|whsec_[A-Za-z0-9]{20,}|eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY' 2>/dev/null | wc -l | tr -d ' ')
  echo "   repo secret scan: $hits file(s)"
  [[ "$hits" == 0 ]]
}

step 'proxy tests (offline)' quiet_tests "$ROOT/proxy"
step 'site tests (production build, offline)' quiet_tests "$ROOT/site"
step 'az arguments in infra/*.sh (az --help only)' bash -c "python3 '$ROOT/infra/check-az-args.py' | tail -1 | grep -qx '0 problem(s)' && echo '   0 problems'"
step 'npm audit, proxy (no high or critical)' audit "$ROOT/proxy"
step 'npm audit, site (no high or critical)' audit "$ROOT/site"
step 'repo secret scan' repo_scan
step 'Web Store package and its secret scan' node "$ROOT/proxy/package-extension.js" "${TMPDIR:-/tmp}/bluff-extension.zip"
echo
echo '== Coverage of the plan security table'
node "$ROOT/proxy/security-report.js"

echo
if [ ${#failed[@]} -eq 0 ]; then
  echo 'Security pass: every step passed. The live tests and the open items above remain.'
else
  printf 'Security pass FAILED: %s\n' "${failed[@]}"
  exit 1
fi
