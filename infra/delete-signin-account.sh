#!/usr/bin/env bash
# Removes one customer's sign-in account from the Bluff External ID tenant, by its object ID, after they
# deleted their Bluff account on the site (task P3-10c, decision 7). Run it in Azure Cloud Shell (Bash), or on
# the Mac, as the account that created the Bluff tenant. No portal clicks.
#
#   bash delete-signin-account.sh <object ID>
#   DRY_RUN=1 bash delete-signin-account.sh <object ID>     prints every call, changes nothing
#
# The object IDs to remove come from `bash infra/db.sh deletion-requests bluff`. Afterwards, clear the request
# with `bash infra/db.sh deletion-done bluff <object ID>` (printed at the end).
#
# Steps, each with its Microsoft Graph page:
#   1. Sign in to the Bluff tenant and check it is that tenant, by ID, so nothing in any other directory
#      (such as the university's) can be touched. https://learn.microsoft.com/en-us/graph/api/organization-list?view=graph-rest-1.0
#   2. Read the account: it must exist, must not be you, and must hold no directory role (so no administrator
#      can be removed). https://learn.microsoft.com/en-us/graph/api/user-get?view=graph-rest-1.0
#      https://learn.microsoft.com/en-us/graph/api/user-list-memberof?view=graph-rest-1.0
#   3. Ask you to type yes.
#   4. Delete it, which moves it to deleted items for 30 days, then delete it from there for good.
#      https://learn.microsoft.com/en-us/graph/api/user-delete?view=graph-rest-1.0
#      https://learn.microsoft.com/en-us/graph/api/directory-deleteditems-delete?view=graph-rest-1.0
# On any failure it prints the step, az's own error and "STOP: paste this back to Claude Code".
set -euo pipefail

TENANT=9d348d6b-409c-4c2c-9e03-4f63e0b8b830
GRAPH=https://graph.microsoft.com/v1.0
DRY_RUN=${DRY_RUN:-}
STEP='starting'

if [ $# -ne 1 ] || ! [[ "$1" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  echo 'Usage: bash delete-signin-account.sh <object ID, from db.sh deletion-requests>'
  exit 1
fi
OID=$1

# To stderr: most calls run inside $(...), where stdout would be captured and the message lost.
stop() {
  {
    echo
    echo "FAILED at: $STEP"
    [ -n "${1:-}" ] && printf '%s\n' "$1"
    echo 'STOP: paste this back to Claude Code'
  } >&2
  exit 1
}

# az_do STEP az ...: printed in a dry run (answering a placeholder), run otherwise, stopping with az's error.
az_do() {
  STEP=$1
  shift
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: $*" >&2
    echo "<$(printf '%s' "$STEP" | tr ' ' _ | tr -d "'")>"
    return 0
  fi
  local err out
  err=$(mktemp)
  if ! out=$("$@" 2>"$err"); then
    local message
    message=$(cat "$err")
    rm -f "$err"
    stop "az said: $message"
  fi
  rm -f "$err"
  printf '%s\n' "$out"
}

echo '== 1. The Bluff tenant'
STEP='1. sign in to the Bluff tenant'
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: az login --tenant '$TENANT' --allow-no-subscriptions --use-device-code --output none" >&2
else
  echo 'Sign in with the account that created the Bluff tenant. Follow the device-code instructions below.'
  az login --tenant "$TENANT" --allow-no-subscriptions --use-device-code --output none || stop 'az login did not complete.'
fi
tenant_id=$(az_do '1. read the tenant ID' az rest --method GET --uri "$GRAPH/organization?\$select=id" --query 'value[0].id' --output tsv)
[ -n "$DRY_RUN" ] || [ "$tenant_id" = "$TENANT" ] || stop "Signed in to another tenant ($tenant_id), not Bluff's. Nothing was changed."
echo '   signed in to the Bluff tenant (checked by its ID)'

echo '== 2. The account'
me=$(az_do '2. read your own object ID' az ad signed-in-user show --query id --output tsv)
[ -n "$DRY_RUN" ] || [ "$me" != "$OID" ] || stop 'That is your own account. Nothing was changed.'
STEP='2. read the account'
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: az rest --method GET --uri $GRAPH/users/$OID?\$select=id,createdDateTime --query createdDateTime --output tsv" >&2
  created='<when it was created>'
else
  err=$(mktemp)
  if ! created=$(az rest --method GET --uri "$GRAPH/users/$OID?\$select=id,createdDateTime" --query createdDateTime --output tsv 2>"$err"); then
    if grep -q 'Request_ResourceNotFound' "$err"; then
      rm -f "$err"
      echo "   there is no account $OID in the tenant: it is already removed."
      echo "Clear the request with: bash infra/db.sh deletion-done bluff $OID"
      exit 0
    fi
    message=$(cat "$err"); rm -f "$err"
    stop "az said: $message"
  fi
  rm -f "$err"
fi
roles=$(az_do '2. check the account holds no directory role' az rest --method GET --uri "$GRAPH/users/$OID/memberOf?\$select=id" \
  --query "length(value[?\"@odata.type\"=='#microsoft.graph.directoryRole'])" --output tsv)
[ -n "$DRY_RUN" ] || [ "$roles" = 0 ] || stop "Account $OID holds $roles directory role(s): it is not a customer account. Nothing was changed."
echo "   account $OID, created $created, a customer account (no directory role)"

echo '== 3. Confirm'
if [ -z "$DRY_RUN" ]; then
  printf 'Remove sign-in account %s for good? Type yes to continue: ' "$OID"
  read -r answer < /dev/tty
  [ "$answer" = yes ] || { echo 'Stopped. Nothing was changed.'; exit 1; }
fi

echo '== 4. Remove it'
az_do '4. delete the account' az rest --method DELETE --uri "$GRAPH/users/$OID" > /dev/null
echo '   deleted (now in deleted items)'
STEP='4. delete it from deleted items for good'
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: az rest --method DELETE --uri $GRAPH/directory/deletedItems/$OID" >&2
else
  # The deleted item can take a few seconds to appear.
  for attempt in $(seq 1 12); do
    err=$(mktemp)
    if az rest --method DELETE --uri "$GRAPH/directory/deletedItems/$OID" 2>"$err" > /dev/null; then rm -f "$err"; break; fi
    if [ "$attempt" = 12 ] || ! grep -q 'Request_ResourceNotFound' "$err"; then message=$(cat "$err"); rm -f "$err"; stop "az said: $message"; fi
    rm -f "$err"
    echo "   waiting for it to appear in deleted items (attempt $attempt of 12)"
    sleep "${WAIT_SECONDS:-5}"
  done
fi
echo '   removed for good'

echo
echo "Done. Now clear the request on the Mac with:"
echo "bash infra/db.sh deletion-done bluff $OID"
