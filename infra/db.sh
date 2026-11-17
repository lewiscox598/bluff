#!/usr/bin/env bash
# Migrate or test one of Bluff's databases (plan task 4), and set the test user's subscription. Run by the orchestrator with Lewis's az sign-in,
# or by Lewis. Claude Code never runs it.
#
#   bash infra/db.sh migrate bluff_test   apply the migrations to the test database
#   bash infra/db.sh test bluff_test      run the live tests: row-level security, the API, usage, billing and consent (bluff_test only)
#   bash infra/db.sh migrate bluff        apply the migrations to the real database
#   bash infra/db.sh entitle-test-user bluff   set the fixed test user's subscription to active (one row,
#                                         as the billing role; the test pass then streams)
#   bash infra/db.sh reset-test-user bluff     set it back to none with no Stripe IDs (one row, as the
#                                         billing role), before a test-mode Checkout (plan task 8)
#   bash infra/db.sh deletion-requests bluff        list the accounts deleted on the site whose sign-in account
#                                         is still to be removed by hand (task P3-10c), with their object IDs
#   bash infra/db.sh deletion-done bluff <oid>      clear one, after infra/delete-signin-account.sh removed it
#
# Secrets: the passwords are read from Key Vault into shell variables (az's output goes straight into a
# command substitution, never to the screen), then exported only inside a subshell that becomes the one
# Node process. They are never on disk, on a command line or in shell history.
# Exposure, honestly: while it runs, the values sit in this script's memory and in the Node process's
# environment, which other processes running as the same macOS user (and root) could read, for example
# with `ps eww`. They travel to Azure only over TLS, and PostgreSQL login uses SCRAM, so the password itself
# is not sent. migrate.js sends role passwords as SCRAM verifiers, not as plain text.
#
# It may change one thing in Azure: if this Mac's IP address has changed, it updates the database firewall
# rule lewis-mac to the new address (it says so first).
set -euo pipefail
trap 'echo "STOP: the step on line $LINENO failed (see the error above). Paste this back to Claude Code." >&2' ERR

action=${1:-}
database=${2:-}
oid=${3:-}
case "$action $database" in
  "migrate bluff"|"migrate bluff_test"|"test bluff_test"|"entitle-test-user bluff"|"entitle-test-user bluff_test"|"reset-test-user bluff"|"reset-test-user bluff_test") ;;
  "deletion-requests bluff"|"deletion-requests bluff_test") ;;
  "deletion-done bluff"|"deletion-done bluff_test")
    [[ "$oid" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]] || { echo "Usage: bash infra/db.sh deletion-done bluff <sign-in object ID>"; exit 1; } ;;
  *)
    echo "Usage: bash infra/db.sh migrate bluff_test | test bluff_test | migrate bluff | entitle-test-user bluff | entitle-test-user bluff_test | reset-test-user bluff | reset-test-user bluff_test"
    echo "       bash infra/db.sh deletion-requests bluff | deletion-done bluff <oid>"
    echo "(The live tests run only against bluff_test.)"
    exit 1 ;;
esac

# Finds the server and vault, refreshes the firewall rule, and defines read_secret.
source "$(dirname "$0")/common.sh"
echo "== $action $database on $server"

app_password=$(read_secret bluff-app-db-password)
billing_password=$(read_secret bluff-billing-db-password)

cd "$(dirname "$0")/../proxy"
if [[ "$action" == migrate ]]; then
  admin_password=$(read_secret pg-admin-password)
  # The failure check is explicit: macOS's bash 3.2 does not run the ERR trap for a failed subshell here.
  if ! (
    export PGHOST="$host" PGDATABASE="$database" BLUFF_DB_ADMIN_USER="bluffadmin"
    export BLUFF_DB_ADMIN_PASSWORD="$admin_password" BLUFF_APP_DB_PASSWORD="$app_password" BLUFF_BILLING_DB_PASSWORD="$billing_password"
    exec node db/migrate.js
  ); then
    echo "STOP: the migration of $database failed (see above). Paste this back to Claude Code."
    exit 1
  fi
  unset admin_password
elif [[ "$action" == test ]]; then
  # One file at a time: api.live.js changes the test user's subscription, which rls.live.js reads.
  if ! (
    export PGHOST="$host" PGDATABASE="$database"
    export BLUFF_APP_DB_PASSWORD="$app_password" BLUFF_BILLING_DB_PASSWORD="$billing_password"
    exec node --test --test-concurrency=1 db/rls.live.js db/api.live.js db/usage.live.js db/billing.live.js db/consent.live.js db/signin.live.js db/token.live.js db/deletion.live.js db/injection.live.js
  ); then
    echo "STOP: the live tests on $database failed (see above). Paste this back to Claude Code."
    exit 1
  fi
elif [[ "$action" == deletion-* ]]; then
  # Only the admin can read or clear deletion_requests (migration 006).
  admin_password=$(read_secret pg-admin-password)
  if ! (
    export PGHOST="$host" PGDATABASE="$database" BLUFF_DB_ADMIN_USER="bluffadmin" BLUFF_DB_ADMIN_PASSWORD="$admin_password"
    exec node db/deletion-requests.js "$([[ "$action" == deletion-done ]] && echo done || echo list)" $oid
  ); then
    echo "STOP: $action on $database failed (see above). Paste this back to Claude Code."
    exit 1
  fi
  unset admin_password
else
  if ! (
    export PGHOST="$host" PGDATABASE="$database" BLUFF_BILLING_DB_PASSWORD="$billing_password"
    exec node db/entitle-test-user.js "$([[ "$action" == reset-test-user ]] && echo reset || echo entitle)"
  ); then
    echo "STOP: setting the test user's subscription in $database failed (see above). Paste this back to Claude Code."
    exit 1
  fi
fi
unset app_password billing_password
echo "Done: $action $database."
