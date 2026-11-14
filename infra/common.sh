# Shared by infra/db.sh and infra/api-local.sh: finds Bluff's database and Key Vault on Lewis's
# student subscription, lets this Mac through the database firewall, and reads secrets.
# Source it after `set -euo pipefail`; it sets sub_id, VAULT, server and host, and defines read_secret.
# Every az call here reads, except one: if this Mac's IP address has changed, it updates the firewall rule
# lewis-mac to the new address, and says so first.
# read_secret prints a secret's value to its caller's command substitution only. Never call it bare.

RESOURCE_GROUP="rg-bluff"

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
