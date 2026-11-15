# Shared by every infra script that uses Key Vault: checks the active subscription is Lewis's Azure for
# Students one, and finds Bluff's vault. Source it after `set -euo pipefail`; it sets RESOURCE_GROUP,
# sub_id, SUFFIX and VAULT, and defines read_secret. It only reads.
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

read_secret() {
  az keyvault secret show --vault-name "$VAULT" --name "$1" --query value -o tsv
}
