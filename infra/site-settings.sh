#!/usr/bin/env bash
# The site's settings for sign-in and the account page (task P3-09b), in the Azure for Students
# subscription, with no portal clicks. Run it in Azure Cloud Shell (Bash) as your student account, or on
# the Mac, after infra/site-credential.sh:
#
#   bash site-settings.sh <student subscription name or ID>
#   DRY_RUN=1 bash site-settings.sh <student subscription name or ID>     prints every call, changes nothing
#
# 1. site-session-key: 32 random bytes made by openssl and put straight into Key Vault through a pipe, never
#    printed or put on a command line. Made once; reused after that.
# 2. The site's app settings. Secrets are Key Vault references, which the site's own identity reads (it has
#    Key Vault Secrets User from provision.sh):
#    https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references
#      SESSION_KEY, BLUFF_APP_DB_PASSWORD, STRIPE_RESTRICTED_KEY   references
#      BLUFF_SITE_URL, PGHOST, PGDATABASE, NODE_ENV                 plain, not secret
#      STRIPE_PRICE_ID                                              plain, copied from the API app's settings
#                                                                   (task P3-14: the site's Subscribe button)
# It does not deploy the site. On any failure it prints the step, az's own error and
# "STOP: paste this back to Claude Code".
set -euo pipefail

RESOURCE_GROUP=rg-bluff
DRY_RUN=${DRY_RUN:-}
STEP='starting'

if [ $# -ne 1 ]; then
  echo 'Usage: bash site-settings.sh <student subscription name or ID>'
  exit 1
fi
SUB=$1

# To stderr: most calls run inside $(...), where stdout would be captured and the message lost.
stop() {
  {
    echo
    echo "FAILED at: $STEP"
    [ -n "${1:-}" ] && printf '%s\n' "$1"
    echo 'STOP: paste this back to Claude Code'
  } >&2
  exit 1
}

# As in site-credential.sh: az_do STEP az ..., printed in a dry run, run otherwise.
az_do() {
  STEP=$1
  shift
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: $*" >&2
    echo "<$(printf '%s' "$STEP" | tr ' ' _ | tr -d "'")>"
    return 0
  fi
  local err out
  err=$(mktemp)
  if ! out=$("$@" 2>"$err"); then
    local message
    message=$(cat "$err")
    rm -f "$err"
    stop "az said: $message"
  fi
  rm -f "$err"
  printf '%s\n' "$out"
}

STEP='sign in to the student subscription'
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: az account set --subscription '$SUB'" >&2
  echo "DRY RUN: (only if that fails) az login --use-device-code --output none" >&2
elif ! az account set --subscription "$SUB" 2>/dev/null; then
  echo 'Sign in with your student account. Follow the device-code instructions below.'
  az login --use-device-code --output none || stop 'az login did not complete.'
  az account set --subscription "$SUB" 2>/dev/null || stop "Your student account cannot see subscription $SUB."
fi
# The argument may be the subscription's name, such as "Azure for Students": use its ID from here on.
[ -n "$DRY_RUN" ] || SUB=$(az account show --query id --output tsv)
quota=$(az_do 'check the subscription' az rest --method get --url "https://management.azure.com/subscriptions/$SUB?api-version=2022-12-01" --query subscriptionPolicies.quotaId --output tsv)
[ -n "$DRY_RUN" ] || case "$quota" in AzureForStudents*) ;; *) stop "Subscription $SUB is not Azure for Students ($quota). Nothing was changed." ;; esac
suffix=$(printf '%s' "$SUB" | { shasum 2>/dev/null || sha1sum; } | cut -c1-6)
VAULT="kv-bluff-$suffix"
SITE_APP="bluff-site-$suffix"
API_APP="bluff-api-$suffix"
host=$(az_do 'find the database server' az postgres flexible-server list --resource-group "$RESOURCE_GROUP" --query '[0].fullyQualifiedDomainName' --output tsv)
[ -n "$DRY_RUN" ] || [ -n "$host" ] || stop "No database server in $RESOURCE_GROUP."
# The subscription's price, the same one the API's dev route uses. A price ID is not secret.
price=$(az_do 'read the price ID from the API app' az webapp config appsettings list --name "$API_APP" --resource-group "$RESOURCE_GROUP" --query "[?name=='STRIPE_PRICE_ID'].value | [0]" --output tsv)
[ -n "$DRY_RUN" ] || case "$price" in price_*) ;; *) stop "The API app $API_APP has no STRIPE_PRICE_ID. Nothing was changed." ;; esac

# The secrets the site reads must already be there, apart from the session key made below.
# https://learn.microsoft.com/en-us/cli/azure/keyvault/secret
names=$(az_do 'list the Key Vault secret names' az keyvault secret list --vault-name "$VAULT" --query '[].name' --output tsv)
if [ -z "$DRY_RUN" ]; then
  for needed in bluff-app-db-password stripe-restricted-key; do
    printf '%s\n' "$names" | grep -qx "$needed" || stop "Key Vault has no $needed. Nothing was changed."
  done
fi

# 1. The session key: random bytes into Key Vault through a pipe, never printed.
if [ -n "$DRY_RUN" ] || ! printf '%s\n' "$names" | grep -qx site-session-key; then
  STEP='make the session key'
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: az keyvault secret set --vault-name $VAULT --name site-session-key --file <(openssl rand -base64 32) --encoding utf-8 --output none" >&2
  else
    az keyvault secret set --vault-name "$VAULT" --name site-session-key --file <(openssl rand -base64 32 | tr -d '\n') \
      --encoding utf-8 --output none 2>/dev/null || stop 'Key Vault would not store the session key (your account needs Key Vault Secrets Officer, from provision.sh).'
  fi
  echo '   made the session key in Key Vault (never shown)'
else
  echo '   found the session key in Key Vault: reusing it'
fi

# 2. The settings. https://learn.microsoft.com/en-us/cli/azure/webapp/config/appsettings
# The form the docs show: https://<vault>.vault.azure.net/secrets/<name>, with no version, so the newest is used.
ref() { printf '@Microsoft.KeyVault(SecretUri=https://%s.vault.azure.net/secrets/%s)' "$VAULT" "$1"; }
az_do 'set the site s settings' az webapp config appsettings set --name "$SITE_APP" --resource-group "$RESOURCE_GROUP" --output none --settings \
  "BLUFF_SITE_URL=https://$SITE_APP.azurewebsites.net" \
  "SESSION_KEY=$(ref site-session-key)" \
  "BLUFF_APP_DB_PASSWORD=$(ref bluff-app-db-password)" \
  "STRIPE_RESTRICTED_KEY=$(ref stripe-restricted-key)" \
  "STRIPE_PRICE_ID=$price" \
  "PGHOST=$host" \
  "PGDATABASE=bluff" \
  "NODE_ENV=production" > /dev/null
echo '   set the site s settings (3 Key Vault references, no secret values)'

echo
echo '=== Paste everything from here back to Claude Code (none of it is secret) ==='
echo "Site app:   $SITE_APP"
echo "Settings:   BLUFF_SITE_URL, SESSION_KEY, BLUFF_APP_DB_PASSWORD, STRIPE_RESTRICTED_KEY, STRIPE_PRICE_ID, PGHOST, PGDATABASE, NODE_ENV"
echo '=== end ==='
