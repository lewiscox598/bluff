#!/usr/bin/env bash
# Lets the website ask for the API's token, for practise mode and the web app (tasks P4-21, P4-09), with
# no portal clicks. Run it in Azure Cloud Shell (Bash). It needs its companion, entra-setup.sh, in the same
# folder: upload both files (Cloud Shell's Upload button), then run it from that folder:
#
#   bash site-practise-scope.sh <tenant ID or domain> <site origin>
#       for example: bash site-practise-scope.sh bluffauth.onmicrosoft.com https://bluff-site-3e5ed6.azurewebsites.net
#   DRY_RUN=1 bash site-practise-scope.sh <tenant> <site origin>      prints every call without making it
#
# In the Bluff tenant it changes only the "Bluff site" app registration, and adds, keeping everything there:
#   1. the redirect address <site origin>/practise/token/callback (Graph's PATCH replaces the whole list, so
#      the list is read first and the new address added to it);
#   2. permission to use the Bluff API's audio.stream scope (requiredResourceAccess, read and merged too);
#   3. admin consent, for every user, for the site to use audio.stream (an oauth2PermissionGrant), as
#      entra-setup.sh made for the extension.
# It creates no secret and no Azure resource, touches no subscription and uses Graph v1.0 only. Practise mode
# stays hidden until BLUFF_PRACTISE=on; this only lets the site get a token when it is on.
#
# Undo: remove the address and the API permission from "Bluff site" (the same PATCH without them), and
# DELETE /oauth2PermissionGrants/<id> for the grant this printed.
#
# On any failure it prints the step, Graph's error message and "STOP: paste this back to Claude Code".
set -euo pipefail

SCOPE=audio.stream

if [ $# -ne 2 ] || [ -z "$1" ] || [ -z "$2" ]; then
  echo 'Usage: bash site-practise-scope.sh <tenant ID or domain of the Bluff tenant> <site origin, https://...>'
  exit 1
fi
TENANT_ARG=$1
ORIGIN=$2
case "$ORIGIN" in
  https://*/*|https://*\?*|https://*\#*) echo 'The site origin must be https://<host> with nothing after it.'; exit 1 ;;
  https://?*) ;;
  *) echo 'The site origin must be https://<host> with nothing after it.'; exit 1 ;;
esac
CALLBACK="$ORIGIN/practise/token/callback"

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
  echo "Tenant: $TENANT_ID ($DOMAIN). Adding $CALLBACK and the API's $SCOPE scope to Bluff site."
  printf 'Type yes to continue: '
  read -r answer < /dev/tty
  [ "$answer" = yes ] || { echo 'Stopped. Nothing was changed.'; exit 1; }
fi

find_app() {
  STEP="find the app registration '$1'"
  one_or_none "$(graph GET "/applications?\$filter=displayName%20eq%20'$(printf '%s' "$1" | sed 's/ /%20/g')'&\$select=id" '' 'value[].id')" "app registration called '$1'"
}
sp_of() {
  STEP="find the service principal of '$1'"
  one_or_none "$(graph GET "/servicePrincipals?\$filter=appId%20eq%20'$2'&\$select=id" '' 'value[].id')" "service principal for '$1'"
}

# 2. The API: its client ID, the audio.stream scope's id and its service principal.
API_OBJECT=$(find_app 'Bluff API')
[ -n "$API_OBJECT" ] || [ -n "$DRY_RUN" ] || stop 'There is no Bluff API app registration: run entra-setup.sh first. Nothing was changed.'
STEP='read the Bluff API'
API_APP_ID=$(graph GET "/applications/${API_OBJECT:-<api>}?\$select=appId" '' 'appId')
SCOPE_ID=$(graph GET "/applications/${API_OBJECT:-<api>}?\$select=api" '' "api.oauth2PermissionScopes[?value=='$SCOPE'].id | [0]")
[ -n "$DRY_RUN" ] || { [ -n "$SCOPE_ID" ] && [ "$SCOPE_ID" != None ]; } || stop "The Bluff API has no $SCOPE scope: run entra-setup.sh first. Nothing was changed."
API_SP=$(sp_of 'Bluff API' "$API_APP_ID")

# 3. The site: read its redirect addresses and API permissions, and add ours to them (one PATCH).
SITE_OBJECT=$(find_app 'Bluff site')
[ -n "$SITE_OBJECT" ] || [ -n "$DRY_RUN" ] || stop 'There is no Bluff site app registration: run entra-setup.sh first. Nothing was changed.'
STEP='read the Bluff site'
SITE_APP_ID=$(graph GET "/applications/${SITE_OBJECT:-<site>}?\$select=appId" '' 'appId')
CURRENT=$(graph GET "/applications/${SITE_OBJECT:-<site>}?\$select=web,requiredResourceAccess" '' '{web: web.redirectUris, access: requiredResourceAccess} | to_string(@)')
STEP='merge the site settings'
if [ -n "$DRY_RUN" ]; then
  BODY="{\"web\":{\"redirectUris\":[<current>, \"$CALLBACK\"]},\"requiredResourceAccess\":[<current>, {\"resourceAppId\":\"<api>\",\"resourceAccess\":[{\"id\":\"<scope>\",\"type\":\"Scope\"}]}]}"
else
  BODY=$(CURRENT="$CURRENT" CALLBACK="$CALLBACK" API="$API_APP_ID" SCOPE_ID="$SCOPE_ID" python3 -c '
import json, os
now = json.loads(os.environ["CURRENT"])
uris = list(now.get("web") or [])
if os.environ["CALLBACK"] not in uris: uris.append(os.environ["CALLBACK"])
access = list(now.get("access") or [])
api = next((a for a in access if a.get("resourceAppId") == os.environ["API"]), None)
if api is None: access.append({"resourceAppId": os.environ["API"], "resourceAccess": [{"id": os.environ["SCOPE_ID"], "type": "Scope"}]})
elif not any(r.get("id") == os.environ["SCOPE_ID"] for r in api.get("resourceAccess", [])): api.setdefault("resourceAccess", []).append({"id": os.environ["SCOPE_ID"], "type": "Scope"})
print(json.dumps({"web": {"redirectUris": uris}, "requiredResourceAccess": access}))
') || stop 'The current settings could not be read as JSON. Nothing was changed.'
fi
STEP='update Bluff site'
graph PATCH "/applications/${SITE_OBJECT:-<site>}" "$BODY"
echo "Bluff site: redirect $CALLBACK and the API's $SCOPE scope added (existing ones kept)."

# 4. Admin consent for the site to use audio.stream, unless it is there already.
SITE_SP=$(sp_of 'Bluff site' "$SITE_APP_ID")
[ -n "$SITE_SP" ] || [ -n "$DRY_RUN" ] || stop 'Bluff site has no service principal: run entra-setup.sh first. The redirect and permission were added; nothing else changed.'
STEP='find the admin consent for Bluff site'
GRANT=$(one_or_none "$(graph GET "/oauth2PermissionGrants?\$filter=clientId%20eq%20'${SITE_SP:-<site sp>}'" '' "value[?resourceId=='$API_SP' && consentType=='AllPrincipals'].id")" 'admin consent from Bluff site to Bluff API')
if [ -z "$GRANT" ]; then
  STEP='grant admin consent for Bluff site'
  GRANT=$(graph POST /oauth2PermissionGrants "{\"clientId\":\"${SITE_SP:-<site sp>}\",\"consentType\":\"AllPrincipals\",\"resourceId\":\"${API_SP:-<api sp>}\",\"scope\":\"$SCOPE\"}" 'id')
  echo "Granted admin consent for Bluff site (grant $GRANT)."
else
  echo 'Admin consent for Bluff site already granted.'
fi
echo 'Done. Practise mode can now get its token once BLUFF_PRACTISE=on (deploy-site.sh) and BLUFF_SITE_ORIGIN (deploy.sh) are set.'
