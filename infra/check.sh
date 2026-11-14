#!/usr/bin/env bash
# Plan task 1: list what Bluff needs to know about Lewis's Azure subscription. Changes nothing.
# Lewis reads and runs this himself, signed in as himself. Claude Code never runs it.
#
# Every az command here only reads: account show, rest --method get, policy assignment list,
# group list and provider show. Nothing is created, set, updated, deleted or registered.
# It prints names, IDs, regions and states only, never keys or tokens.
set -euo pipefail

REGION="uksouth"
PROVIDERS=(Microsoft.App Microsoft.Web Microsoft.DBforPostgreSQL Microsoft.KeyVault)
# Built-in policy definitions that limit regions.
ALLOWED_LOCATIONS="e56962a6-4747-49cd-b67b-bf8b01975c4c"
ALLOWED_RG_LOCATIONS="e765b5de-1225-4ba3-bd56-1ac6695af988"

for tool in az jq; do
  if ! command -v "$tool" >/dev/null; then
    echo "This needs '$tool', which was not found. Tell Claude Code."
    exit 1
  fi
done

if ! account=$(az account show --output json 2>/dev/null); then
  echo "Not signed in to Azure. Run 'az login', then run this again."
  exit 1
fi
sub_id=$(jq -r '.id' <<<"$account")

echo "== Account and subscription"
echo "Signed in as:  $(jq -r '.user.name' <<<"$account")"
echo "Subscription:  $(jq -r '.name' <<<"$account")"
echo "ID:            $sub_id"
echo "State:         $(jq -r '.state' <<<"$account")"

# The offer type is only in the subscription's own record, read with a plain GET.
quota=$(az rest --method get --url "https://management.azure.com/subscriptions/$sub_id?api-version=2022-12-01" --output json \
  | jq -r '.subscriptionPolicies.quotaId // "unknown"')
echo "Offer:         $quota"
if [[ "$quota" != AzureForStudents* ]]; then
  echo
  echo "STOP: the active subscription is not Azure for Students. Nothing was changed."
  echo "List your subscriptions with:  az account list --output table"
  echo "Then choose the student one:   az account set --subscription <its ID>"
  exit 2
fi

echo
echo "== Region policy"
# Includes assignments inherited from above the subscription.
assignments=$(az policy assignment list --disable-scope-strict-match --output json)
location_policies=$(jq --arg a "$ALLOWED_LOCATIONS" --arg b "$ALLOWED_RG_LOCATIONS" \
  '[.[] | select((.policyDefinitionId | ascii_downcase | endswith($a) or endswith($b))
                 or ([.parameters // {} | to_entries[] | select(.key | test("location"; "i"))] | length > 0))]' <<<"$assignments")
count=$(jq 'length' <<<"$location_policies")
if [[ "$count" == "0" ]]; then
  echo "No region policy is visible to this account."
  echo "$REGION allowed: probably (no policy found, but Azure can still refuse a region when something is created)"
else
  jq -r '.[] | "Policy: \(.displayName // .name)\n  Allowed regions: \([.parameters // {} | to_entries[] | select(.key | test("location"; "i")) | .value.value // empty | .[]?] | if length == 0 then "not listed in the assignment" else join(", ") end)"' <<<"$location_policies"
  listed=$(jq -r '[.[] | .parameters // {} | to_entries[] | select(.key | test("location"; "i")) | .value.value // empty | .[]?] | map(ascii_downcase) | unique | join(" ")' <<<"$location_policies")
  if [[ -z "$listed" ]]; then
    echo "$REGION allowed: unknown (a region policy exists, but its region list is not visible)"
  elif [[ " $listed " == *" $REGION "* ]]; then
    echo "$REGION allowed: yes"
  else
    echo "$REGION allowed: NO"
  fi
fi

echo
echo "== Resource groups"
az group list --output json | jq -r 'if length == 0 then "(none)" else .[] | "\(.name)  \(.location)" end'

echo
echo "== Resource providers"
for ns in "${PROVIDERS[@]}"; do
  echo "$ns: $(az provider show --namespace "$ns" --output json | jq -r '.registrationState')"
done

echo
echo "Done. Nothing was changed. Copy everything above and paste it back to Claude Code."
