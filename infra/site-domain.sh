#!/usr/bin/env bash
# Puts the site on its domain (task P4-06): callbluff.app and www.callbluff.app on the site app
# bluff-site-<suffix>, each with a free App Service managed certificate bound by SNI. Run by the orchestrator
# with Lewis's az sign-in, after review, and only after the records from infra/domain-records.sh are in
# Cloudflare as DNS only. Claude Code never runs it against Azure.
#
#   bash infra/site-domain.sh
#   DRY_RUN=1 bash infra/site-domain.sh <subscription ID>     prints every call, changes nothing
#
# Safe to re-run: each step skips what is already there. It adds no cost: managed certificates are free on
# the Basic plan the site already uses. The API stays on its azurewebsites.net address (moving it is
# deferred), and the site's own address setting (BLUFF_SITE_URL) is switched in P4-07, not here.
#
# Steps:
#   1. Read-only checks. The app exists and runs, and is HTTPS only. Public DNS holds the 4 records as
#      domain-records.sh printed them: A @ at the app's inbound IP (so not proxied by Cloudflare), TXT asuid
#      and TXT asuid.www with the verification ID, CNAME www straight to <app>.azurewebsites.net. If the
#      domain has CAA records, one allows digicert.com. Any gap STOPs before anything changes.
#   2. The two host names are added to the app (az webapp config hostname add).
#   3. A managed certificate for each (az webapp config ssl create; DigiCert issues it, which can take a few
#      minutes), then each is bound by SNI with its thumbprint.
#   4. Both addresses answer the site's /healthz over HTTPS.
#
# https://learn.microsoft.com/azure/app-service/app-service-web-tutorial-custom-domain
# https://learn.microsoft.com/azure/app-service/configure-ssl-certificate#create-a-free-managed-certificate
# https://learn.microsoft.com/cli/azure/webapp/config/hostname
# https://learn.microsoft.com/cli/azure/webapp/config/ssl
set -euo pipefail

DOMAIN=callbluff.app
HOSTS="callbluff.app www.callbluff.app"
RESOURCE_GROUP=rg-bluff
DRY_RUN=${DRY_RUN:-}
STEP='starting'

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

# az_do STEP az ...: printed in a dry run (answering a placeholder), run otherwise, stopping with az's error.
az_do() {
  STEP=$1
  shift
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: $*" >&2
    echo "<$(printf '%s' "$STEP" | tr ' ' _ | tr -d "'()")>"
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

# In a dry run the checks cannot see real answers, so they are printed and passed.
need() {
  if [ -n "$DRY_RUN" ]; then echo "DRY RUN: check $3" >&2; return 0; fi
  eval "$1" || stop "$2"
}

# --- 1. Read-only checks --------------------------------------------------------------------------------
echo '== 1. Checks (read-only)'
if [ -n "$DRY_RUN" ]; then
  [ $# -eq 1 ] || { echo 'Usage: DRY_RUN=1 bash site-domain.sh <subscription ID>'; exit 1; }
  sub_id=$1
else
  [ $# -eq 0 ] || { echo 'Usage: bash site-domain.sh   (it uses the subscription you are signed in to)'; exit 1; }
  sub_id=$(az_do 'read the active subscription' az account show --query id --output tsv)
fi
quota=$(az_do 'check the subscription' az rest --method get --url "https://management.azure.com/subscriptions/$sub_id?api-version=2022-12-01" --query subscriptionPolicies.quotaId --output tsv)
need '[[ "$quota" == AzureForStudents* ]]' "The active subscription is not Azure for Students ($quota). Nothing was changed." 'the subscription is Azure for Students'
SUFFIX=$(printf '%s' "$sub_id" | { shasum 2>/dev/null || sha1sum; } | cut -c1-6)
APP="bluff-site-$SUFFIX"

state=$(az_do 'find the site app' az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query state --output tsv)
need '[ "$state" = Running ]' "The site app $APP is not running ($state). Nothing was changed." "$APP is Running"
https_only=$(az_do 'read HTTPS only' az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query httpsOnly --output tsv)
need '[ "$https_only" = true ]' "$APP is not HTTPS only. Nothing was changed." "$APP is HTTPS only"
verification=$(az_do 'read the verification ID' az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query customDomainVerificationId --output tsv)
# az webapp show gives no inboundIpAddress on az 2.91; the site's resource properties do.
inbound=$(az_do 'read the inbound IP address' az resource show --name "$APP" --resource-group "$RESOURCE_GROUP" --resource-type Microsoft.Web/sites --query properties.inboundIpAddress --output tsv)
default_host=$(az_do 'read the default host name' az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query defaultHostName --output tsv)

STEP='1. check the DNS records'
records='Add it as bash infra/domain-records.sh prints it, with Proxy status DNS only (grey cloud), then run this again. Nothing was changed.'
lookup() { [ -n "$DRY_RUN" ] && return 0; dig +short "$1" "$2" | tr -d '"' | sed 's/\.$//'; }
a=$(lookup A "$DOMAIN")
need '[ "$a" = "$inbound" ]' "$DOMAIN resolves to '${a:-nothing}', not only to the app's $inbound. If it shows other addresses, the record is proxied (orange cloud) or another A record is there. $records" "A @ is $inbound alone (so not proxied)"
need 'lookup TXT "asuid.$DOMAIN" | grep -qx "$verification"' "TXT asuid.$DOMAIN does not hold the verification ID. $records" "TXT asuid holds the verification ID"
need 'lookup TXT "asuid.www.$DOMAIN" | grep -qx "$verification"' "TXT asuid.www.$DOMAIN does not hold the verification ID. $records" "TXT asuid.www holds the verification ID"
www=$(lookup CNAME "www.$DOMAIN")
need '[ "$www" = "$default_host" ]' "www.$DOMAIN points to '${www:-nothing}', not straight to $default_host. $records" "CNAME www is $default_host"
caa=$(lookup CAA "$DOMAIN")
need '[ -z "$caa" ] || grep -qi "issue.*digicert.com" <<<"$caa"' "$DOMAIN has CAA records that do not allow DigiCert. Add CAA @ 0 issue \"digicert.com\" (domain-records.sh says so), then run this again. Nothing was changed." 'no CAA, or one allowing digicert.com'
echo '   app running and HTTPS only; the 4 records are in public DNS as printed, not proxied'

# --- 2. Host names --------------------------------------------------------------------------------------
echo '== 2. Host names'
bound=$(az_do 'list the host names' az webapp config hostname list --webapp-name "$APP" --resource-group "$RESOURCE_GROUP" --query '[].name' --output tsv)
for host in $HOSTS; do
  if grep -qx "$host" <<<"$bound"; then
    echo "   $host is already on $APP"
  else
    az_do "add the host name $host" az webapp config hostname add --webapp-name "$APP" --resource-group "$RESOURCE_GROUP" --hostname "$host" --output none >/dev/null
    echo "   $host added"
  fi
done

# --- 3. Managed certificates, bound by SNI ----------------------------------------------------------------
echo '== 3. Certificates (free, managed by App Service; DigiCert can take a few minutes for each)'
# On az 2.91 a managed certificate's subjectName and hostNames are null in ssl list; its canonicalName and name
# are the host, so those find it (and an existing one is reused, never made twice).
for host in $HOSTS; do
  thumb=$(az_do "find the certificate for $host" az webapp config ssl list --resource-group "$RESOURCE_GROUP" --query "[?canonicalName=='$host' || name=='$host'].thumbprint | [0]" --output tsv)
  if [ -n "$DRY_RUN" ] || [ -z "$thumb" ]; then
    az_do "create the managed certificate for $host" az webapp config ssl create --resource-group "$RESOURCE_GROUP" --name "$APP" --hostname "$host" --output none >/dev/null
    thumb=$(az_do "read the new certificate's thumbprint for $host" az webapp config ssl list --resource-group "$RESOURCE_GROUP" --query "[?canonicalName=='$host' || name=='$host'].thumbprint | [0]" --output tsv)
    need '[ -n "$thumb" ]' "The certificate for $host was created but no thumbprint was found." "a thumbprint for $host"
    echo "   certificate for $host created"
  else
    echo "   certificate for $host already exists"
  fi
  ssl_state=$(az_do "read the binding of $host" az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query "hostNameSslStates[?name=='$host'].sslState | [0]" --output tsv)
  if [ -z "$DRY_RUN" ] && [ "$ssl_state" = SniEnabled ]; then
    echo "   $host is already bound by SNI"
  else
    az_do "bind the certificate to $host" az webapp config ssl bind --name "$APP" --resource-group "$RESOURCE_GROUP" --certificate-thumbprint "$thumb" --ssl-type SNI --hostname "$host" --output none >/dev/null
    echo "   $host bound by SNI"
  fi
done

# --- 4. Both addresses answer ------------------------------------------------------------------------------
echo '== 4. Check'
STEP='4. check the site answers on its domain'
for host in $HOSTS; do
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: curl https://$host/healthz, expecting \"ok ...\"" >&2
    continue
  fi
  body=''
  for _ in 1 2 3 4 5 6; do
    body=$(curl -fsS --max-time 15 "https://$host/healthz" 2>/dev/null || true)
    [[ "$body" == ok* ]] && break
    sleep 10
  done
  [[ "$body" == ok* ]] || stop "https://$host/healthz did not answer \"ok\" within a minute (it said: ${body:-nothing}). The certificate may still be propagating: wait 10 minutes and run this again."
  echo "   https://$host/healthz: $body"
done

if [ -n "$DRY_RUN" ]; then
  echo 'Dry run complete: nothing was changed.'
else
  echo "Done: the site answers on https://$DOMAIN and https://www.$DOMAIN. The site's own links still use its"
  echo 'azurewebsites.net address until P4-07, and www serves the site itself until its redirect is decided.'
fi
