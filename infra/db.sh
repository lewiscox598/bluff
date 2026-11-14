#!/usr/bin/env bash
# Migrate or test one of Bluff's databases (plan task 4). Run by the orchestrator with Lewis's az sign-in,
# or by Lewis. Claude Code never runs it.
#
#   bash infra/db.sh migrate bluff_test   apply the migrations to the test database
#   bash infra/db.sh test bluff_test      run the live row-level security tests (bluff_test only)
#   bash infra/db.sh migrate bluff        apply the migrations to the real database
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

RESOURCE_GROUP="rg-bluff"
action=${1:-}
database=${2:-}
case "$action $database" in
  "migrate bluff"|"migrate bluff_test"|"test bluff_test") ;;
  *)
    echo "Usage: bash infra/db.sh migrate bluff_test | test bluff_test | migrate bluff"
    echo "(The live tests run only against bluff_test.)"
    exit 1 ;;
esac

sub_id=$(az account show --query id -o tsv)
quota=$(az rest --method get --url "https://management.azure.com/subscriptions/$sub_id?api-version=2022-12-01" \
  --query subscriptionPolicies.quotaId -o tsv)
if [[ "$quota" != AzureForStudents* ]]; then
  echo "STOP: the active subscription is not Azure for Students. Nothing was changed."
  exit 2
fi
SUFFIX=$(printf '%s' "$sub_id" | shasum | cut -c1-6)
VAULT="kv-bluff-$SUFFIX"

servers=$(az postgres flexible-server list --resource-group "$RESOURCE_GROUP" --query '[].name' -o tsv)
if [[ $(wc -w <<<"$servers") -ne 1 ]]; then
  echo "STOP: expected exactly one database server in $RESOURCE_GROUP, found: ${servers:-none}. Paste this back to Claude Code."
  exit 1
fi
server=$servers
host=$(az postgres flexible-server show --name "$server" --resource-group "$RESOURCE_GROUP" --query fullyQualifiedDomainName -o tsv)
echo "== $action $database on $server"

# The firewall admits this Mac by IP address, which changes between networks.
my_ip=$(curl -fsS https://api.ipify.org)
rule_ip=$(az rest --method get --output tsv --query properties.startIpAddress \
  --url "https://management.azure.com/subscriptions/$sub_id/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.DBforPostgreSQL/flexibleServers/$server/firewallRules/lewis-mac?api-version=2024-08-01")
if [[ "$rule_ip" != "$my_ip" ]]; then
  echo "   this Mac's IP address has changed: updating the firewall rule lewis-mac (no cost)"
  az postgres flexible-server firewall-rule create --server-name "$server" --resource-group "$RESOURCE_GROUP" \
    --name lewis-mac --start-ip-address "$my_ip" --end-ip-address "$my_ip" --output none
fi

read_secret() {
  az keyvault secret show --vault-name "$VAULT" --name "$1" --query value -o tsv
}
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
else
  if ! (
    export PGHOST="$host" PGDATABASE="$database"
    export BLUFF_APP_DB_PASSWORD="$app_password" BLUFF_BILLING_DB_PASSWORD="$billing_password"
    exec node --test db/rls.live.js
  ); then
    echo "STOP: the live tests on $database failed (see above). Paste this back to Claude Code."
    exit 1
  fi
fi
unset app_password billing_password
echo "Done: $action $database."
