#!/usr/bin/env bash
# Prints the DNS records Lewis adds in Cloudflare so the site can answer on callbluff.app and
# www.callbluff.app (task P4-06). Read-only: it reads the site app's values with az and looks the domain up in
# public DNS with dig. It changes nothing in Azure or Cloudflare. Run it before infra/site-domain.sh.
#
#   bash infra/domain-records.sh
#   DRY_RUN=1 bash infra/domain-records.sh <subscription ID>     prints the az calls, with placeholders
#
# The records (https://learn.microsoft.com/azure/app-service/app-service-web-tutorial-custom-domain):
#   A     @          the app's inbound IP address (an apex must use an A record, never a CNAME)
#   TXT   asuid      the app's custom domain verification ID (proves the domain is ours; stops takeover)
#   CNAME www        <app>.azurewebsites.net, directly (an intermediate CNAME blocks the managed certificate)
#   TXT   asuid.www  the same verification ID
# Each one must be "DNS only" (grey cloud) in Cloudflare: proxied, @ would resolve to Cloudflare's addresses
# and www would stop pointing at azurewebsites.net, and the free managed certificate needs both to point at
# the app directly, at issue and at every renewal
# (https://learn.microsoft.com/azure/app-service/configure-ssl-certificate#create-a-free-managed-certificate).
#
# Cloudflare Email Routing adds its own records later: MX at @ (route1, route2 and route3.mx.cloudflare.net),
# one SPF TXT at @ and a DKIM TXT at cf2024-1._domainkey
# (https://developers.cloudflare.com/email-routing/setup/email-routing-dns-records/). Nothing printed here
# uses those names or types: an A and an MX at @ live side by side, and no TXT is added at @.
set -euo pipefail

DOMAIN=callbluff.app
RESOURCE_GROUP=rg-bluff
DRY_RUN=${DRY_RUN:-}
STEP='starting'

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

if [ -n "$DRY_RUN" ]; then
  [ $# -eq 1 ] || { echo 'Usage: DRY_RUN=1 bash domain-records.sh <subscription ID>'; exit 1; }
  sub_id=$1
else
  [ $# -eq 0 ] || { echo 'Usage: bash domain-records.sh   (it uses the subscription you are signed in to)'; exit 1; }
  sub_id=$(az_do 'read the active subscription' az account show --query id --output tsv)
fi
quota=$(az_do 'check the subscription' az rest --method get --url "https://management.azure.com/subscriptions/$sub_id?api-version=2022-12-01" --query subscriptionPolicies.quotaId --output tsv)
[ -n "$DRY_RUN" ] || [[ "$quota" == AzureForStudents* ]] || stop "The active subscription is not Azure for Students ($quota)."
SUFFIX=$(printf '%s' "$sub_id" | { shasum 2>/dev/null || sha1sum; } | cut -c1-6)
APP="bluff-site-$SUFFIX"

verification=$(az_do 'read the verification ID' az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query customDomainVerificationId --output tsv)
# az webapp show gives no inboundIpAddress on az 2.91; the site's resource properties do.
inbound=$(az_do 'read the inbound IP address' az resource show --name "$APP" --resource-group "$RESOURCE_GROUP" --resource-type Microsoft.Web/sites --query properties.inboundIpAddress --output tsv)
default_host=$(az_do 'read the default host name' az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query defaultHostName --output tsv)
if [ -z "$DRY_RUN" ]; then
  [ -n "$verification" ] && [ -n "$inbound" ] && [ -n "$default_host" ] || stop "The app $APP did not give its verification ID, inbound IP and host name."
  # The inbound IP az reports should be where the default host name resolves.
  resolved=$(dig +short A "$default_host" | grep -E '^[0-9.]+$' | tail -1 || true)
  [ "$resolved" = "$inbound" ] || echo "Note: $default_host resolves to ${resolved:-nothing} but Azure gives $inbound. Use the Azure value; if they still differ tomorrow, paste this back." >&2
fi

row() { printf '%-6s %-10s %-48s %-5s %s\n' "$1" "$2" "$3" "$4" "$5"; }
echo
echo "Add these 4 records in Cloudflare (dash.cloudflare.com > $DOMAIN > DNS > Records > Add record)."
echo "Every one: Proxy status DNS only (grey cloud), not Proxied. TTL Auto."
echo
row Type Name Content TTL 'Proxy status'
row A '@' "$inbound" Auto 'DNS only (grey cloud)'
row TXT asuid "$verification" Auto 'DNS only (grey cloud)'
row CNAME www "$default_host" Auto 'DNS only (grey cloud)'
row TXT asuid.www "$verification" Auto 'DNS only (grey cloud)'
echo
echo "Name '@' is the domain itself; Cloudflare shows it as $DOMAIN."
echo "Leave any MX, SPF or DKIM records from Email Routing as they are: these 4 do not touch them."

if [ -z "$DRY_RUN" ]; then
  # What public DNS holds now, so a clash or a missing CAA permission is seen before site-domain.sh runs.
  caa=$(dig +short CAA "$DOMAIN" || true)
  if [ -n "$caa" ] && ! grep -qi 'issue[^w]*"digicert.com"' <<<"$caa"; then
    echo
    echo "The domain has CAA records that do not allow DigiCert, which issues the free certificate. Also add:"
    row CAA '@' '0 issue "digicert.com"' Auto 'DNS only (grey cloud)'
  fi
  existing_a=$(dig +short A "$DOMAIN" || true)
  if [ -n "$existing_a" ] && [ "$existing_a" != "$inbound" ]; then
    echo
    echo "Note: $DOMAIN already resolves to $(tr '\n' ' ' <<<"$existing_a"). Delete any other A or AAAA record at @ (and any"
    echo "proxied record there) so only the A record above is left."
  fi
  if dig +short AAAA "$DOMAIN" | grep -q .; then
    echo "Note: $DOMAIN has an AAAA record. Delete it: App Service is reached by the A record only."
  fi
else
  echo
  echo 'Dry run complete: nothing was read from DNS or changed.'
fi
