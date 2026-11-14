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

RG="rg-bluff"
if [[ "$(az group exists --name "$RG" --output tsv)" == "true" ]]; then
  echo
  echo "== Bluff's resources in $RG"
  az resource list --resource-group "$RG" --output json | jq -r '.[] | "\(.type)  \(.name)  \(.location)  \(.sku.name // "")"'

  echo
  echo "== Web apps"
  for app in $(az webapp list --resource-group "$RG" --query '[].name' -o tsv); do
    az webapp show --name "$app" --resource-group "$RG" --output json | jq -r '"\(.name): state \(.state), HTTPS only \(.httpsOnly), identity \(if .identity.principalId then "yes" else "no" end)"'
    az webapp config show --name "$app" --resource-group "$RG" --output json \
      | jq -r '"  Always On \(.alwaysOn), WebSockets \(.webSocketsEnabled), minimum TLS \(.minTlsVersion), FTP \(.ftpsState), runtime \(.linuxFxVersion)"'
  done

  echo
  echo "== PostgreSQL"
  for pg in $(az postgres flexible-server list --resource-group "$RG" --query '[].name' -o tsv); do
    az postgres flexible-server show --name "$pg" --resource-group "$RG" --output json \
      | jq -r '"\(.name): \(.sku.name), version \(.version), \(.storage.storageSizeGb) GB, state \(.state), public access \(.network.publicNetworkAccess)"'
    base="https://management.azure.com$(az postgres flexible-server show --name "$pg" --resource-group "$RG" --query id -o tsv)"
    echo "  databases: $(az rest --method get --url "$base/databases?api-version=2024-08-01" --output json | jq -r '[.value[].name] | join(" ")')"
    # Rule names and whether the Mac's IP is covered. The IP itself is not printed.
    my_ip=$(curl -fsS https://api.ipify.org || echo unknown)
    az rest --method get --url "$base/firewallRules?api-version=2024-08-01" --output json \
      | jq -r --arg ip "$my_ip" '.value[] | .properties + {name} | "  firewall rule \(.name): \(if .startIpAddress == "0.0.0.0" then "Azure services" elif .startIpAddress == $ip then "this Mac (current IP)" else "another address (not this Mac now)" end)"'
  done

  echo
  echo "== Key Vault"
  for kv in $(az keyvault list --resource-group "$RG" --query '[].name' -o tsv); do
    az keyvault show --name "$kv" --resource-group "$RG" --output json | jq -r '"\(.name): RBAC mode \(.properties.enableRbacAuthorization)"'
    # Names only. Listing never returns secret values.
    echo "  secret names: $(az keyvault secret list --vault-name "$kv" --query '[].name' -o tsv 2>/dev/null | tr '\n' ' ' || echo '(not visible to this account)')"
    az role assignment list --scope "$(az keyvault show --name "$kv" --resource-group "$RG" --query id -o tsv)" --output json \
      | jq -r '.[] | "  role: \(.roleDefinitionName) for a \(.principalType)"'
  done
fi

echo
echo "== Spend"
# Usage details for the current billing period, read with a GET. The student credit balance itself has no
# read command that Claude Code could find; the portal's Cost Management shows it.
if usage=$(az consumption usage list --output json 2>/dev/null); then
  jq -r --arg rg "$RG" '
    def total(f): [.[] | select(f) | (.pretaxCost // "0" | tonumber)] | add // 0 | . * 100 | round / 100;
    "This billing period so far: $\(total(true)) in total, of which rg-bluff $\(total(.instanceId // "" | ascii_downcase | contains("/resourcegroups/" + $rg + "/")))"' <<<"$usage"
else
  echo "Spend to date is not available from the command line for this subscription. See Cost Management in the portal."
fi

echo
echo "Done. Nothing was changed. Copy everything above and paste it back to Claude Code."
