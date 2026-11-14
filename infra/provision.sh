#!/usr/bin/env bash
# Create Bluff's Azure resources (plan task 3, full spec per decision 10). Lewis reads and runs this
# himself, signed in as himself. Claude Code never runs it.
#
# Creates, in resource group rg-bluff (the group and Key Vault in Sweden Central; the database and the
# apps in Denmark East, where Azure had capacity):
#   - Key Vault (RBAC mode), with Lewis as Key Vault Secrets Officer so the script can store secrets;
#   - generated secrets, stored straight into Key Vault: the database admin password, the test pass
#     (plan task 5) and the two database role passwords (plan task 4). Nobody types or sees any of them;
#   - PostgreSQL flexible server, Burstable B1ms, 32 GB, with databases bluff and bluff_test, in Denmark
#     East (PG_LOCATION), reachable only from Azure services and this Mac's current IP address;
#   - an App Service plan, Basic B1 Linux, in Denmark East (APP_LOCATION), with two apps (site and api): Always On, WebSockets,
#     HTTPS only, TLS 1.2 at least, FTP off, each with its own identity and Key Vault Secrets User.
#
# Secrets never appear on screen, on disk, in shell history or on a command line. They are held in
# shell variables and handed to az through a /dev/fd pipe (`--file` or `--body @`), so az's own
# command logs record only the pipe's path. az output that could echo a secret goes to --output none.
#
# Safe to re-run: anything that exists is kept, and existing secrets are reused, never regenerated.
# Costs about $32 a month while it all exists (docs/PHASE3_PLAN.md, Cost).
set -euo pipefail
# Any failing command that set -e catches says so on the way out, so a stop is never silent. (No -E: the trap
# must not fire inside the command substitutions whose failure is expected and handled.)
trap 'echo "STOP: the step on line $LINENO failed (see the error above). Nothing after it ran. Paste this back to Claude Code." >&2' ERR

LOCATION="swedencentral" # the student subscription does not allow uksouth (DECISIONS.md, 2026-11-14)
RESOURCE_GROUP="rg-bluff"
# The database only goes elsewhere. B1ms was refused for capacity on this subscription in swedencentral and
# polandcentral (SkuNotAvailable) and belgiumcentral (RegionalAllocationFailed); denmarkeast worked
# (DECISIONS.md, 2026-11-14). Override with PG_LOCATION=...
PG_LOCATION="${PG_LOCATION:-denmarkeast}"
# The App Service plan (and so both apps) sits next to the database. swedencentral refused the B1 plan with
# "No available instances to satisfy this request" (DECISIONS.md, 2026-11-14). Override with APP_LOCATION=...
APP_LOCATION="${APP_LOCATION:-denmarkeast}"
PG_ADMIN="bluffadmin"
PG_VERSION="16"
NODE_RUNTIME="NODE:22-lts"

sub_id=$(az account show --query id -o tsv)
quota=$(az rest --method get --url "https://management.azure.com/subscriptions/$sub_id?api-version=2022-12-01" \
  --query subscriptionPolicies.quotaId -o tsv)
if [[ "$quota" != AzureForStudents* ]]; then
  echo "STOP: the active subscription is not Azure for Students. Nothing was changed."
  echo "Run 'bash infra/check.sh' for how to choose the right one."
  exit 2
fi

# Names that must be unique across Azure get a short suffix from the subscription ID.
SUFFIX=$(printf '%s' "$sub_id" | shasum | cut -c1-6)
VAULT="kv-bluff-$SUFFIX"
PG_SERVER="bluff-db-$PG_LOCATION-$SUFFIX" # region in the name: a failed attempt can hold its name for a while
PLAN="plan-bluff"
SITE_APP="bluff-site-$SUFFIX"
API_APP="bluff-api-$SUFFIX"

# Stores a secret from a shell variable without putting it on the command line. Retries for a few
# minutes, because a new role assignment can take that long to apply.
store_secret() {
  local name=$1 value=$2
  for attempt in $(seq 1 18); do
    if az keyvault secret set --vault-name "$VAULT" --name "$name" --file <(printf '%s' "$value") \
      --encoding utf-8 --output none 2>/dev/null; then
      return 0
    fi
    echo "   waiting for Key Vault access to apply (attempt $attempt of 18)"
    sleep 10
  done
  echo "STOP: could not store $name in Key Vault. Paste this message back to Claude Code."
  exit 1
}

# A command substitution inside [[ ]], an `if` condition or a `for` list does not stop the script under
# set -e when az fails, and nor does anything inside a function called from an `if`. That is how the first
# real run printed "Done" after a failed role assignment. So every az result is assigned to a variable,
# and a failure where set -e cannot see it stops the script explicitly.
secret_exists() {
  local count
  if ! count=$(az keyvault secret list --vault-name "$VAULT" --query "length([?name=='$1'])" -o tsv); then
    echo "STOP: could not check Key Vault for $1 (see the error above). Nothing after it ran. Paste this back to Claude Code."
    exit 1
  fi
  [[ "$count" != "0" ]]
}

# Grants a role at a scope once; re-runs find it and do nothing. A just-created app identity can take a
# minute or two to reach Microsoft Graph ("Cannot find user or service principal in graph database"), so
# this retries for about 2 minutes, then stops. The lookup uses the object ID, which needs no Graph search.
grant() {
  local principal=$1 type=$2 role=$3 scope=$4 count
  for attempt in $(seq 1 12); do
    if count=$(az role assignment list --assignee-object-id "$principal" --role "$role" --scope "$scope" \
      --query 'length(@)' -o tsv 2>/dev/null) && [[ "$count" != "0" ]]; then
      return 0
    fi
    if az role assignment create --assignee-object-id "$principal" --assignee-principal-type "$type" \
      --role "$role" --scope "$scope" --output none 2>/dev/null; then
      return 0
    fi
    echo "   waiting for the identity to reach Microsoft Graph before granting $role (attempt $attempt of 12)"
    sleep 10
  done
  echo "STOP: could not grant $role to $principal after 2 minutes. Run the script again in a few minutes;"
  echo "if it stops here again, paste this back to Claude Code."
  exit 1
}

echo "== Resource group $RESOURCE_GROUP in $LOCATION"
az group create --name "$RESOURCE_GROUP" --location "$LOCATION" --output none

echo "== Registering Microsoft.KeyVault (first run only takes time)"
az provider register --namespace Microsoft.KeyVault --wait

echo "== Key Vault $VAULT"
if ! az keyvault show --name "$VAULT" --resource-group "$RESOURCE_GROUP" --output none 2>/dev/null; then
  az keyvault create --name "$VAULT" --resource-group "$RESOURCE_GROUP" --location "$LOCATION" \
    --enable-rbac-authorization true --output none
fi
vault_id=$(az keyvault show --name "$VAULT" --resource-group "$RESOURCE_GROUP" --query id -o tsv)
me=$(az ad signed-in-user show --query id -o tsv)
grant "$me" User "Key Vault Secrets Officer" "$vault_id"
echo "   waiting until this account can use the vault (a new role can take a few minutes)"
for attempt in $(seq 1 18); do
  az keyvault secret list --vault-name "$VAULT" --output none 2>/dev/null && break
  if [[ $attempt == 18 ]]; then echo "STOP: no access to Key Vault after 3 minutes. Paste this back to Claude Code."; exit 1; fi
  sleep 10
done

echo "== Secrets (generated here, stored straight into Key Vault, never shown)"
pg_password_new=""
if secret_exists pg-admin-password; then
  echo "   pg-admin-password: kept"
else
  pg_password="$(openssl rand -hex 24)Aa1-" # hex, plus the upper-case and symbol classes Azure's password rule asks for
  store_secret pg-admin-password "$pg_password"
  pg_password_new=1
  echo "   pg-admin-password: stored"
fi
if secret_exists bluff-test-pass; then
  echo "   bluff-test-pass: kept"
else
  store_secret bluff-test-pass "$(openssl rand -hex 32)" # 32 random bytes
  echo "   bluff-test-pass: stored"
fi
# The database roles' passwords (plan task 4). infra/db.sh sets them on the roles.
for name in bluff-app-db-password bluff-billing-db-password; do
  if secret_exists "$name"; then
    echo "   $name: kept"
  else
    store_secret "$name" "$(openssl rand -hex 24)"
    echo "   $name: stored"
  fi
done

echo "== PostgreSQL $PG_SERVER in $PG_LOCATION (Burstable B1ms, 32 GB; creation takes 5 to 15 minutes)"
server_url="https://management.azure.com/subscriptions/$sub_id/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.DBforPostgreSQL/flexibleServers/$PG_SERVER?api-version=2024-08-01"
if az postgres flexible-server show --name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" --output none 2>/dev/null; then
  if [[ -n "$pg_password_new" ]]; then
    echo "STOP: the server exists, but its password was not in Key Vault, so the one just stored cannot be"
    echo "confirmed to match. Nothing else was changed. Paste this back to Claude Code."
    exit 1
  fi
  echo "   kept"
else
  if [[ -z "$pg_password_new" ]]; then
    # A re-run after a failed create: reuse the stored password. It goes from az's output straight into
    # a variable, never onto the screen or a command line.
    pg_password=$(az keyvault secret show --vault-name "$VAULT" --name pg-admin-password --query value -o tsv)
    echo "   reusing the stored pg-admin-password"
  fi
  # Created through the REST API so the password travels in a request body read from a pipe,
  # not as a command-line argument.
  body=$(jq -n --arg loc "$PG_LOCATION" --arg user "$PG_ADMIN" --rawfile pass <(printf '%s' "$pg_password") --arg ver "$PG_VERSION" '{
    location: $loc,
    sku: { name: "Standard_B1ms", tier: "Burstable" },
    properties: {
      version: $ver, administratorLogin: $user, administratorLoginPassword: $pass,
      storage: { storageSizeGB: 32, autoGrow: "Disabled" },
      backup: { backupRetentionDays: 7, geoRedundantBackup: "Disabled" },
      highAvailability: { mode: "Disabled" },
      network: { publicNetworkAccess: "Enabled" },
      authConfig: { passwordAuth: "Enabled", activeDirectoryAuth: "Disabled" }
    }
  }')
  az rest --method put --url "$server_url" --body @<(printf '%s' "$body") --output none
  unset body
  # Poll the server itself. A server that has vanished means the create failed: read Azure's reason from
  # the activity log and stop. Every poll prints what it saw.
  missing=0
  state=""
  for poll in $(seq 1 90); do
    sleep 20
    if server=$(az rest --method get --url "$server_url" --output json 2>/dev/null); then
      state=$(jq -r '.properties.state // "unknown"' <<<"$server")
      echo "   poll $poll: $state"
      [[ "$state" == "Ready" ]] && break
      if [[ "$state" == "Failed" || "$state" == "Disabled" || "$state" == "Dropping" ]]; then
        echo "STOP: the database server went to $state. Paste this back to Claude Code."
        exit 1
      fi
    else
      missing=$((missing + 1))
      reason=$(az monitor activity-log list --resource-group "$RESOURCE_GROUP" --offset 2h --output json \
        | jq -r --arg s "$PG_SERVER" '[.[] | select((.resourceId // "" | ascii_downcase | contains($s)) and .status.value == "Failed")
            | (.properties.statusMessage // "") | (fromjson? // .) | if type == "object" then "\(.error.code // .code // ""): \(.error.message // .message // "")" else tostring end][0] // empty')
      if [[ -n "$reason" ]]; then
        echo "STOP: Azure refused the database server: ${reason:0:400}"
        echo "Nothing is left of it. Paste this back to Claude Code."
        exit 1
      fi
      echo "   poll $poll: server not visible yet ($missing of 6)"
      if [[ $missing -ge 6 ]]; then
        echo "STOP: the database server has not appeared after 2 minutes and Azure records no reason yet. Paste this back to Claude Code."
        exit 1
      fi
    fi
  done
  if [[ "$state" != "Ready" ]]; then
    echo "STOP: the database server is not ready after 30 minutes (state: ${state:-unknown}). Paste this back to Claude Code."
    exit 1
  fi
fi
unset pg_password
for db in bluff bluff_test; do
  if ! az postgres flexible-server db show --server-name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" \
    --name "$db" --output none 2>/dev/null; then
    az postgres flexible-server db create --server-name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" \
      --name "$db" --output none
  fi
done
echo "   firewall: Azure services, and this Mac's current IP address"
az postgres flexible-server firewall-rule create --server-name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" \
  --name allow-azure-services --start-ip-address 0.0.0.0 --end-ip-address 0.0.0.0 --output none
my_ip=$(curl -fsS https://api.ipify.org)
az postgres flexible-server firewall-rule create --server-name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" \
  --name lewis-mac --start-ip-address "$my_ip" --end-ip-address "$my_ip" --output none

echo "== App Service plan $PLAN in $APP_LOCATION (Basic B1, Linux)"
if plan_location=$(az appservice plan show --name "$PLAN" --resource-group "$RESOURCE_GROUP" --query location -o tsv 2>/dev/null); then
  # Azure reports a display name ("Denmark East"); compare without spaces or case.
  if [[ "$(tr -d ' ' <<<"$plan_location" | tr '[:upper:]' '[:lower:]')" != "$APP_LOCATION" ]]; then
    echo "STOP: $PLAN already exists in $plan_location, not $APP_LOCATION. Nothing else was changed. Paste this back to Claude Code."
    exit 1
  fi
else
  # A capacity refusal ("No available instances ...") stops the script here with az's message, and
  # creates nothing, so a re-run starts this step again cleanly.
  az appservice plan create --name "$PLAN" --resource-group "$RESOURCE_GROUP" --location "$APP_LOCATION" \
    --sku B1 --is-linux --output none
fi

for app in "$SITE_APP" "$API_APP"; do
  echo "== Web app $app"
  if ! az webapp show --name "$app" --resource-group "$RESOURCE_GROUP" --output none 2>/dev/null; then
    az webapp create --name "$app" --resource-group "$RESOURCE_GROUP" --plan "$PLAN" \
      --runtime "$NODE_RUNTIME" --output none
  fi
  az webapp config set --name "$app" --resource-group "$RESOURCE_GROUP" \
    --always-on true --web-sockets-enabled true --min-tls-version 1.2 --ftps-state Disabled --output none
  az webapp update --name "$app" --resource-group "$RESOURCE_GROUP" --https-only true --output none
  principal=$(az webapp identity assign --name "$app" --resource-group "$RESOURCE_GROUP" --query principalId -o tsv)
  grant "$principal" ServicePrincipal "Key Vault Secrets User" "$vault_id"
done

echo
echo "Done. Created or kept, in $RESOURCE_GROUP:"
echo "  Key Vault        $VAULT ($LOCATION)"
echo "  PostgreSQL       $PG_SERVER (Standard_B1ms, databases bluff and bluff_test; $PG_LOCATION)"
echo "  App Service plan $PLAN (B1 Linux; $APP_LOCATION)"
echo "  Web apps         $SITE_APP, $API_APP (on the plan, so $APP_LOCATION)"
echo "Now run 'bash infra/check.sh' and paste its output back to Claude Code."
