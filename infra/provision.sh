#!/usr/bin/env bash
# Create Bluff's Azure resources (plan task 3, full spec per decision 10). Lewis reads and runs this
# himself, signed in as himself. Claude Code never runs it.
#
# Creates, in resource group rg-bluff in Sweden Central:
#   - Key Vault (RBAC mode), with Lewis as Key Vault Secrets Officer so the script can store secrets;
#   - two generated secrets, stored straight into Key Vault: the database admin password and the
#     test pass (plan task 5). Nobody types or sees either;
#   - PostgreSQL flexible server, Burstable B1ms, 32 GB, with databases bluff and bluff_test,
#     reachable only from Azure services and this Mac's current IP address;
#   - an App Service plan, Basic B1 Linux, with two apps (site and api): Always On, WebSockets,
#     HTTPS only, TLS 1.2 at least, FTP off, each with its own identity and Key Vault Secrets User.
#
# Secrets never appear on screen, on disk, in shell history or on a command line. They are held in
# shell variables and handed to az through a /dev/fd pipe (`--file` or `--body @`), so az's own
# command logs record only the pipe's path. az output that could echo a secret goes to --output none.
#
# Safe to re-run: anything that exists is kept, and existing secrets are reused, never regenerated.
# Costs about $32 a month while it all exists (docs/PHASE3_PLAN.md, Cost).
set -euo pipefail

LOCATION="swedencentral" # the student subscription does not allow uksouth (DECISIONS.md, 2026-11-14)
RESOURCE_GROUP="rg-bluff"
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
PG_SERVER="bluff-db-$SUFFIX"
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

secret_exists() {
  [[ "$(az keyvault secret list --vault-name "$VAULT" --query "length([?name=='$1'])" -o tsv)" != "0" ]]
}

# Grants a role at a scope once. Re-runs find it and do nothing.
grant() {
  local principal=$1 type=$2 role=$3 scope=$4
  if [[ "$(az role assignment list --assignee "$principal" --role "$role" --scope "$scope" --query 'length(@)' -o tsv)" == "0" ]]; then
    az role assignment create --assignee-object-id "$principal" --assignee-principal-type "$type" \
      --role "$role" --scope "$scope" --output none
  fi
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
if secret_exists pg-admin-password; then
  echo "   pg-admin-password: kept"
else
  pg_password="$(openssl rand -hex 24)Aa1-" # hex, plus the upper-case and symbol classes Azure's password rule asks for
  store_secret pg-admin-password "$pg_password"
  echo "   pg-admin-password: stored"
fi
if secret_exists bluff-test-pass; then
  echo "   bluff-test-pass: kept"
else
  store_secret bluff-test-pass "$(openssl rand -hex 32)" # 32 random bytes
  echo "   bluff-test-pass: stored"
fi

echo "== PostgreSQL $PG_SERVER (Burstable B1ms, 32 GB; creation takes 5 to 15 minutes)"
if ! az postgres flexible-server show --name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" --output none 2>/dev/null; then
  if [[ -z "${pg_password:-}" ]]; then
    echo "STOP: the server does not exist but a password was already stored. Paste this back to Claude Code."
    exit 1
  fi
  # Created through the REST API so the password travels in a request body read from a pipe,
  # not as a command-line argument.
  body=$(jq -n --arg loc "$LOCATION" --arg user "$PG_ADMIN" --rawfile pass <(printf '%s' "$pg_password") --arg ver "$PG_VERSION" '{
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
  az rest --method put \
    --url "https://management.azure.com/subscriptions/$sub_id/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.DBforPostgreSQL/flexibleServers/$PG_SERVER?api-version=2024-08-01" \
    --body @<(printf '%s' "$body") --output none
  unset body
  for _ in $(seq 1 90); do
    state=$(az postgres flexible-server show --name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" --query state -o tsv 2>/dev/null || true)
    [[ "$state" == "Ready" ]] && break
    sleep 20
  done
  if [[ "$state" != "Ready" ]]; then
    echo "STOP: the database server is not ready after 30 minutes (state: ${state:-unknown}). Paste this back to Claude Code."
    exit 1
  fi
fi
unset pg_password
for db in bluff bluff_test; do
  if ! az postgres flexible-server db show --server-name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" \
    --database-name "$db" --output none 2>/dev/null; then
    az postgres flexible-server db create --server-name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" \
      --database-name "$db" --output none
  fi
done
echo "   firewall: Azure services, and this Mac's current IP address"
az postgres flexible-server firewall-rule create --server-name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" \
  --name allow-azure-services --start-ip-address 0.0.0.0 --end-ip-address 0.0.0.0 --output none
my_ip=$(curl -fsS https://api.ipify.org)
az postgres flexible-server firewall-rule create --server-name "$PG_SERVER" --resource-group "$RESOURCE_GROUP" \
  --name lewis-mac --start-ip-address "$my_ip" --end-ip-address "$my_ip" --output none

echo "== App Service plan $PLAN (Basic B1, Linux)"
if ! az appservice plan show --name "$PLAN" --resource-group "$RESOURCE_GROUP" --output none 2>/dev/null; then
  az appservice plan create --name "$PLAN" --resource-group "$RESOURCE_GROUP" --location "$LOCATION" \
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
echo "Done. Created or kept, in $RESOURCE_GROUP ($LOCATION):"
echo "  Key Vault        $VAULT"
echo "  PostgreSQL       $PG_SERVER (Standard_B1ms, databases bluff and bluff_test)"
echo "  App Service plan $PLAN (B1 Linux)"
echo "  Web apps         $SITE_APP, $API_APP"
echo "Now run 'bash infra/check.sh' and paste its output back to Claude Code."
