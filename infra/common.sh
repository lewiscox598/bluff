# Shared by infra/db.sh, infra/api-local.sh and infra/deploy.sh: everything in vault.sh, plus Bluff's
# database server, and lets this Mac through the database firewall.
# Source it after `set -euo pipefail`; it sets what vault.sh sets, plus server and host.
# Every az call here reads, except one: if this Mac's IP address has changed, it updates the firewall rule
# lewis-mac to the new address, and says so first.

source "$(dirname "${BASH_SOURCE[0]}")/vault.sh"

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
