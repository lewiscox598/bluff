#!/usr/bin/env bash
# Plan task 1: list what Bluff needs to know about Lewis's Azure subscription. Changes nothing.
# Lewis reads and runs this himself, signed in as himself. Claude Code never runs it.
#
# Every az command here only reads: account show, rest --method get, policy assignment list,
# group list and provider show. Nothing is created, set, updated, deleted or registered.
# It prints names, IDs, regions and states only, never keys or tokens.
set -euo pipefail
trap 'echo "STOP: the check on line $LINENO failed (see the error above). Paste this back to Claude Code." >&2' ERR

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
  state=$(az provider show --namespace "$ns" --output json | jq -r '.registrationState')
  echo "$ns: $state"
done

# Every az result is assigned to a variable before it is tested or looped over: a command substitution
# inside [[ ]], an `if` condition or a `for` list does not stop the script under set -e when az fails.
RG="rg-bluff"
rg_exists=$(az group exists --name "$RG" --output tsv)
if [[ "$rg_exists" == "true" ]]; then
  echo
  echo "== Bluff's resources in $RG"
  resources=$(az resource list --resource-group "$RG" --output json)
  jq -r '.[] | "\(.type)  \(.name)  \(.location)  \(.sku.name // "")"' <<<"$resources"

  echo
  echo "== Web apps"
  apps=$(az webapp list --resource-group "$RG" --query '[].name' -o tsv)
  for app in $apps; do
    app_json=$(az webapp show --name "$app" --resource-group "$RG" --output json)
    jq -r '"\(.name): state \(.state), HTTPS only \(.httpsOnly), identity \(if .identity.principalId then "yes" else "no" end), region \(.location)"' <<<"$app_json"
    config=$(az webapp config show --name "$app" --resource-group "$RG" --output json)
    jq -r '"  Always On \(.alwaysOn), WebSockets \(.webSocketsEnabled), minimum TLS \(.minTlsVersion), FTP \(.ftpsState), runtime \(.linuxFxVersion)"' <<<"$config"
  done

  echo
  echo "== PostgreSQL"
  servers=$(az postgres flexible-server list --resource-group "$RG" --query '[].name' -o tsv)
  my_ip=$(curl -fsS https://api.ipify.org || echo unknown)
  for pg in $servers; do
    server_json=$(az postgres flexible-server show --name "$pg" --resource-group "$RG" --output json)
    jq -r '"\(.name): \(.sku.name), version \(.version), \(.storage.storageSizeGb) GB, state \(.state), public access \(.network.publicNetworkAccess), region \(.location)"' <<<"$server_json"
    base="https://management.azure.com$(jq -r '.id' <<<"$server_json")"
    databases=$(az rest --method get --url "$base/databases?api-version=2024-08-01" --output json)
    echo "  databases: $(jq -r '[.value[].name] | join(" ")' <<<"$databases")"
    # Rule names and whether the Mac's IP is covered. The IP itself is not printed.
    rules=$(az rest --method get --url "$base/firewallRules?api-version=2024-08-01" --output json)
    jq -r --arg ip "$my_ip" '.value[] | .properties + {name} | "  firewall rule \(.name): \(if .startIpAddress == "0.0.0.0" then "Azure services" elif .startIpAddress == $ip then "this Mac (current IP)" else "another address (not this Mac now)" end)"' <<<"$rules"
  done

  echo
  echo "== Key Vault"
  vaults=$(az keyvault list --resource-group "$RG" --query '[].name' -o tsv)
  for kv in $vaults; do
    kv_json=$(az keyvault show --name "$kv" --resource-group "$RG" --output json)
    jq -r '"\(.name): RBAC mode \(.properties.enableRbacAuthorization)"' <<<"$kv_json"
    # Names only. Listing never returns secret values.
    if names=$(az keyvault secret list --vault-name "$kv" --query '[].name' -o tsv 2>/dev/null); then
      echo "  secret names: $(tr '\n' ' ' <<<"$names")"
    else
      echo "  secret names: (not visible to this account)"
    fi
    roles=$(az role assignment list --scope "$(jq -r '.id' <<<"$kv_json")" --output json)
    jq -r '.[] | "  role: \(.roleDefinitionName) for a \(.principalType)"' <<<"$roles"
  done
fi

echo
echo "== Spend"
# Usage details for the current billing period, read with plain GETs of the Consumption API, so the JSON is
# Azure's own. (`az consumption usage list` printed a missing cost as the string "None", which broke jq.)
# Costs that are missing or not numbers count as 0. Any failure falls back to the portal message.
# The student credit balance itself has no read command that Claude Code could find.
spend_line() {
  local url="https://management.azure.com/subscriptions/$sub_id/providers/Microsoft.Consumption/usageDetails?api-version=2023-05-01"
  local pages="" page pages_read=0
  while [[ -n "$url" && $pages_read -lt 20 ]]; do
    page=$(az rest --method get --url "$url" --output json 2>/dev/null) || return 1
    pages+="$page"$'\n'
    url=$(jq -r '.nextLink // empty' <<<"$page" 2>/dev/null) || return 1
    pages_read=$((pages_read + 1))
  done
  jq -ser --arg rg "$RG" '
    [.[].value[]?.properties] as $rows
    | def cost: (.costInBillingCurrency // .cost // .pretaxCost // 0) | if type == "number" then . else (tonumber? // 0) end;
      def in_rg: ((.resourceGroup // "") | ascii_downcase) == $rg
        or ((.resourceId // .instanceName // .instanceId // "") | ascii_downcase | contains("/resourcegroups/" + $rg + "/"));
      def money: . * 100 | round / 100;
    ([$rows[] | cost] | add // 0 | money) as $total
    | ([$rows[] | select(in_rg) | cost] | add // 0 | money) as $bluff
    | ([$rows[] | (.billingCurrency // .billingCurrencyCode // empty)] | first // "USD") as $cur
    | "This billing period so far: \($total) \($cur) in total, of which rg-bluff \($bluff) \($cur) (from \($rows | length) usage rows)"' <<<"$pages" 2>/dev/null
}
if ! spend_line; then
  echo "Spend to date is not available from the command line for this subscription. See Cost Management in the portal."
fi

echo
echo "Done. Nothing was changed. Copy everything above and paste it back to Claude Code."
