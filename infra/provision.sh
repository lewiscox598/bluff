#!/usr/bin/env bash
# Create Bluff's Azure resources. Lewis reads and runs this himself, signed in as himself.
# Claude Code never runs it.
#
# This first part (plan task 2) only:
#   - creates the resource group rg-bluff in Sweden Central, which the External ID tenant is linked to;
#   - registers the Microsoft.KeyVault resource provider on the subscription.
# Neither has a running cost. The rest (App Service, PostgreSQL, Key Vault) is added in task 3.
# Safe to re-run: an existing group is kept, and registering an already registered provider does nothing.
set -euo pipefail

LOCATION="swedencentral" # the student subscription does not allow uksouth (DECISIONS.md, 2026-11-14)
RESOURCE_GROUP="rg-bluff"

sub_id=$(az account show --query id -o tsv)
quota=$(az rest --method get --url "https://management.azure.com/subscriptions/$sub_id?api-version=2022-12-01" \
  --query subscriptionPolicies.quotaId -o tsv)
if [[ "$quota" != AzureForStudents* ]]; then
  echo "STOP: the active subscription is not Azure for Students. Nothing was changed."
  echo "Run 'bash infra/check.sh' for how to choose the right one."
  exit 2
fi

echo "== Resource group $RESOURCE_GROUP in $LOCATION"
az group create --name "$RESOURCE_GROUP" --location "$LOCATION" --output none

echo "== Registering Microsoft.KeyVault (can take a few minutes the first time)"
az provider register --namespace Microsoft.KeyVault --wait

echo
echo "Done. Now run 'bash infra/check.sh' and paste its output back to Claude Code."
