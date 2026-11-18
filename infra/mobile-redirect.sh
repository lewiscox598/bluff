#!/usr/bin/env bash
# Lets the phone app sign in (task P4-14), with no portal clicks. Run it in Azure Cloud Shell (Bash). It needs
# its companion, entra-setup.sh, in the same folder: upload both files (Cloud Shell's Upload button), then run
# it from that folder:
#
#   bash mobile-redirect.sh <tenant ID or domain>
#       for example: bash mobile-redirect.sh bluffauth.onmicrosoft.com
#   DRY_RUN=1 bash mobile-redirect.sh <tenant>      prints every call without making it
#
# In the Bluff tenant it changes only the "Bluff extension" app registration: it adds the phone app's address,
# bluff://auth, as a mobile and desktop ("publicClient") redirect, keeping every address already there (Graph's
# PATCH replaces the whole list, so the list is read first and the new address added to it). The extension's
# own SPA redirect is a separate list and is not touched. One registration can hold both platforms.
#
# Why this registration and not a new one: it already has permission to use the Bluff API's audio.stream scope,
# admin consent for every user, and its place in the SignUpSignIn user flow, so the phone needs nothing else.
# The app signs in in the system browser with PKCE, which is what protects a custom-scheme address.
#
# It creates no secret, no new registration and no Azure resource, touches no subscription and uses Graph v1.0
# only. The API admits the phone only once BLUFF_PHONE=on is set (it is off until then).
#
# Undo: remove bluff://auth from "Bluff extension" (the same PATCH without it).
#
# On any failure it prints the step, Graph's error message and "STOP: paste this back to Claude Code".
set -euo pipefail

REDIRECT='bluff://auth'

if [ $# -ne 1 ] || [ -z "$1" ]; then
  echo 'Usage: bash mobile-redirect.sh <tenant ID or domain of the Bluff tenant>'
  exit 1
fi
TENANT_ARG=$1

# The Graph call, stop and one_or_none from entra-setup.sh (tested there), without running its setup. It must
# be beside this script; without it, stop before anything is called.
COMPANION="$(dirname "$0")/entra-setup.sh"
if [ ! -f "$COMPANION" ]; then
  echo 'STOP: entra-setup.sh is missing. Upload entra-setup.sh as well, into the same folder as this script, then run this again. Nothing was changed.'
  exit 1
fi
ENTRA_SETUP_FUNCTIONS_ONLY=1 source "$COMPANION" "$TENANT_ARG"
STEP='starting'

# 1. Signed in to the Bluff tenant (signing in with a device code if not, as entra-setup.sh does), and the
# person says it is the right one.
STEP='1. sign in to the Bluff tenant'
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: az account show --query tenantId --output tsv" >&2
  echo "DRY RUN: az login --tenant '$TENANT_ARG' --allow-no-subscriptions --use-device-code --output none (if not already in it)" >&2
else
  current=$(az account show --query tenantId --output tsv 2>/dev/null || true)
  inside=''
  if [ "$current" = "$TENANT_ARG" ]; then
    inside=yes
  elif [ -n "$current" ]; then
    # The argument may be a domain: ask Graph for this tenant's domains.
    domains=$(az rest --method GET --uri "$GRAPH/organization?\$select=verifiedDomains" --query 'value[0].verifiedDomains[].name' --output tsv 2>/dev/null || true)
    for d in $domains; do [ "$d" = "$TENANT_ARG" ] && inside=yes; done
  fi
  if [ -z "$inside" ]; then
    echo "Signing in to $TENANT_ARG. Follow the device-code instructions below, as the account that created the tenant."
    az login --tenant "$TENANT_ARG" --allow-no-subscriptions --use-device-code --output none || stop 'az login did not complete. Nothing was changed.'
  fi
fi
STEP='1. check the tenant'
TENANT_ID=$(graph GET "/organization?\$select=id" '' 'value[0].id')
DOMAIN=$(graph GET "/organization?\$select=verifiedDomains" '' 'value[0].verifiedDomains[?isInitial].name | [0]')
if [ -z "$DRY_RUN" ]; then
  case "$TENANT_ARG" in "$TENANT_ID"|"$DOMAIN") ;; *) stop "Signed in to tenant $TENANT_ID ($DOMAIN), which is not $TENANT_ARG. Nothing was changed." ;; esac
  echo "Tenant: $TENANT_ID ($DOMAIN). Adding $REDIRECT as a mobile redirect to Bluff extension."
  printf 'Type yes to continue: '
  read -r answer < /dev/tty
  [ "$answer" = yes ] || { echo 'Stopped. Nothing was changed.'; exit 1; }
fi

# 2. The extension's registration: read its mobile redirects, add ours (one PATCH).
STEP="find the app registration 'Bluff extension'"
EXT_OBJECT=$(one_or_none "$(graph GET "/applications?\$filter=displayName%20eq%20'Bluff%20extension'&\$select=id" '' 'value[].id')" "app registration called 'Bluff extension'")
[ -n "$EXT_OBJECT" ] || [ -n "$DRY_RUN" ] || stop 'There is no Bluff extension app registration: run entra-setup.sh first. Nothing was changed.'
STEP='read Bluff extension'
CURRENT=$(graph GET "/applications/${EXT_OBJECT:-<extension>}?\$select=publicClient" '' 'publicClient.redirectUris | to_string(@)')
STEP='merge the mobile redirects'
if [ -n "$DRY_RUN" ]; then
  BODY="{\"publicClient\":{\"redirectUris\":[<current>, \"$REDIRECT\"]}}"
else
  BODY=$(CURRENT="$CURRENT" REDIRECT="$REDIRECT" python3 -c '
import json, os
now = json.loads(os.environ["CURRENT"]) if os.environ["CURRENT"] not in ("", "null", "None") else []
uris = list(now or [])
if os.environ["REDIRECT"] not in uris: uris.append(os.environ["REDIRECT"])
print(json.dumps({"publicClient": {"redirectUris": uris}}))
') || stop 'The current settings could not be read as JSON. Nothing was changed.'
fi
STEP='update Bluff extension'
graph PATCH "/applications/${EXT_OBJECT:-<extension>}" "$BODY"
echo "Bluff extension: mobile redirect $REDIRECT added (existing ones kept; the SPA redirect untouched)."
echo 'Done. The phone app can sign in; the API admits it once BLUFF_PHONE=on is set.'
