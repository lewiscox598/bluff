#!/usr/bin/env bash
# Start the Bluff API on this Mac, at 127.0.0.1:8787, against the real database `bluff` (plan task 5).
# Run by the orchestrator with Lewis's az sign-in, or by Lewis. Claude Code never runs it.
#
#   bash infra/api-local.sh                           normal logging: no transcript text
#   BLUFF_DEBUG_TRANSCRIPTS=1 bash infra/api-local.sh  local debug: logs transcript and quote text too
#
# Secrets:
# - The test pass and the bluff_app database password are read from Key Vault into shell variables and
#   exported only inside the subshell that becomes the one Node process. They are never printed, written
#   to disk or put on a command line.
# - The two vendor keys come from ../.env, which Node reads itself (--env-file). This script never reads
#   that file.
# - Exposure, honestly: while the API runs, those values are in its environment, which other processes of
#   the same macOS user (and root) could read, for example with `ps eww`.
#
# It runs until stopped with Ctrl-C (or a kill of its process).
set -euo pipefail
trap 'echo "STOP: the step on line $LINENO failed (see the error above). Paste this back to Claude Code." >&2' ERR

# Finds the server and vault, refreshes the firewall rule, and defines read_secret.
source "$(dirname "$0")/common.sh"
echo "== Bluff API on 127.0.0.1:8787, database bluff on $server"

test_pass=$(read_secret bluff-test-pass)
app_password=$(read_secret bluff-app-db-password)

cd "$(dirname "$0")/../proxy"
status=0
(
  export PGHOST="$host" PGDATABASE="bluff" BLUFF_APP_DB_PASSWORD="$app_password" BLUFF_TEST_PASS="$test_pass"
  exec node --env-file=../.env server.js
) || status=$?
unset test_pass app_password
# 130 and 143 are Ctrl-C and a plain kill: a normal stop.
if [[ $status -ne 0 && $status -ne 130 && $status -ne 143 ]]; then
  echo "The API stopped with an error (exit $status, see above). Paste this back to Claude Code."
  exit 1
fi
echo "The API has stopped."
