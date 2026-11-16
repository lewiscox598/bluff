#!/usr/bin/env bash
# Sets up Bluff's sign-in in the External ID tenant (task P3-02b; infra/README.md step 2), with no portal
# clicks. Run it in Azure Cloud Shell (Bash):
#
#   bash entra-setup.sh <tenant ID or domain>          for example: bash entra-setup.sh bluffcustomers.onmicrosoft.com
#   DRY_RUN=1 bash entra-setup.sh <tenant>             prints every call without making it
#
# It creates, or finds and reuses (by display name, never twice), only Microsoft Graph objects, which are
# free: the Bluff API, Bluff extension and Bluff site app registrations with their service principals,
# admin consent for the extension to use the API's audio.stream scope, and the SignUpSignIn user flow
# (email with password) with the extension and the site in it. It creates no secret, no password and no
# Azure resource, and it never touches a subscription. Every call is Microsoft Graph v1.0; no beta.
# Admin consent is an oauth2PermissionGrant made through Graph, not `az ad app permission admin-consent`.
#
# On any failure it prints the step, Graph's error message and "STOP: paste this back to Claude Code".
set -euo pipefail

GRAPH=https://graph.microsoft.com/v1.0
EXTENSION_REDIRECT=https://ijmnaofgeenpabmhgglmpcibjnepacgf.chromiumapp.org/
SITE_REDIRECT=http://localhost:3000/auth/callback
SCOPE=audio.stream
SCOPE_NAME='Stream tab audio to Bluff'
SCOPE_DESCRIPTION='Lets the Bluff extension send tab audio for analysis.'
FLOW=SignUpSignIn
DRY_RUN=${DRY_RUN:-}
STEP='starting'

if [ $# -ne 1 ] || [ -z "$1" ]; then
  echo 'Usage: bash entra-setup.sh <tenant ID or domain of the Bluff External ID tenant>'
  exit 1
fi
TENANT_ARG=$1

stop() {
  echo
  echo "FAILED at: $STEP"
  [ -n "${1:-}" ] && printf '%s\n' "$1"
  echo 'STOP: paste this back to Claude Code'
  exit 1
}

# A fresh GUID for the scope's id. Cloud Shell has python3; uuidgen is the fallback.
new_guid() {
  python3 -c 'import uuid; print(uuid.uuid4())' 2>/dev/null || uuidgen | tr 'A-Z' 'a-z'
}

# One Microsoft Graph call through az rest. graph METHOD PATH [BODY] [QUERY]: BODY is JSON text or empty,
# QUERY a JMESPath for the value to print (tsv). In a dry run the call is only printed, and a placeholder
# comes back instead.
graph() {
  local method=$1 path=$2 body=${3:-} query=${4:-}
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: az rest --method $method --uri '$GRAPH$path'${body:+ --body '$body'}${query:+ --query '$query'}" >&2
    [ -n "$query" ] && echo "<$(printf '%s' "$STEP" | tr ' ' _ | tr -d "'")>"
    return 0
  fi
  local out err status bodyfile=''
  err=$(mktemp)
  if [ -n "$body" ]; then
    bodyfile=$(mktemp)
    printf '%s' "$body" > "$bodyfile"
  fi
  set +e
  if [ -n "$query" ]; then
    out=$(az rest --method "$method" --uri "$GRAPH$path" --headers 'Content-Type=application/json' ${bodyfile:+--body "@$bodyfile"} --query "$query" --output tsv 2>"$err")
  else
    out=$(az rest --method "$method" --uri "$GRAPH$path" --headers 'Content-Type=application/json' ${bodyfile:+--body "@$bodyfile"} --output none 2>"$err")
  fi
  status=$?
  set -e
  [ -n "$bodyfile" ] && rm -f "$bodyfile"
  if [ $status -ne 0 ]; then
    local message
    message=$(cat "$err")
    rm -f "$err"
    stop "Graph said: $message"
  fi
  rm -f "$err"
  [ -n "$query" ] && printf '%s\n' "$out"
  return 0
}

# Exactly one object or none: a second one with the same name means something went wrong before. az
# prints a list as tab-separated values, and an id has no spaces, so the words are counted. A dry run finds
# nothing, so it prints every create call.
one_or_none() {
  local ids=$1 what=$2
  if [ -n "$DRY_RUN" ]; then return 0; fi
  # shellcheck disable=SC2086
  set -- $ids
  if [ $# -gt 1 ]; then
    stop "There is more than one $what. Nothing was changed by this step; tell Claude Code which one to keep."
  fi
  printf '%s' "${1:-}"
}

# ---------------------------------------------------------------------------------------------------
# 1. Sign in to the Bluff tenant, and make sure it is the right one.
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
    az login --tenant "$TENANT_ARG" --allow-no-subscriptions --use-device-code --output none || stop 'az login did not complete.'
  fi
fi

# https://learn.microsoft.com/en-us/graph/api/organization-list?view=graph-rest-1.0
STEP='1. read the tenant'
TENANT_ID=$(graph GET "/organization?\$select=id" '' 'value[0].id')
TENANT_NAME=$(graph GET "/organization?\$select=displayName" '' 'value[0].displayName')
DOMAIN=$(graph GET "/organization?\$select=verifiedDomains" '' 'value[0].verifiedDomains[?isInitial].name | [0]')
if [ -z "$DRY_RUN" ]; then
  case "$TENANT_ARG" in
    "$TENANT_ID"|"$DOMAIN") ;;
    *) stop "Signed in to tenant $TENANT_ID ($DOMAIN), which is not $TENANT_ARG." ;;
  esac
  echo
  echo "Signed in to the tenant named: $TENANT_NAME"
  echo "Tenant ID: $TENANT_ID   Domain: $DOMAIN"
  printf 'Is this the Bluff tenant? Type yes to continue: '
  read -r answer < /dev/tty
  [ "$answer" = yes ] || { echo 'Stopped. Nothing was changed.'; exit 1; }
fi
SUBDOMAIN=${DOMAIN%%.*}

# ---------------------------------------------------------------------------------------------------
# Helpers for app registrations, each found by display name first.
# https://learn.microsoft.com/en-us/graph/api/application-list?view=graph-rest-1.0
find_app() {
  STEP="find the app registration '$1'"
  one_or_none "$(graph GET "/applications?\$filter=displayName%20eq%20'$(printf '%s' "$1" | sed 's/ /%20/g')'&\$select=id,appId" '' 'value[].id')" "app registration called '$1'"
}

# https://learn.microsoft.com/en-us/graph/api/application-post-applications?view=graph-rest-1.0
create_app() {
  STEP="create the app registration '$1'"
  graph POST /applications "$2" 'id'
}

# https://learn.microsoft.com/en-us/graph/api/application-update?view=graph-rest-1.0
update_app() {
  STEP="update the app registration '$1'"
  graph PATCH "/applications/$2" "$3"
}

app_id_of() {
  STEP="read the client ID of '$1'"
  graph GET "/applications/$2?\$select=appId" '' 'appId'
}

# https://learn.microsoft.com/en-us/graph/api/serviceprincipal-post-serviceprincipals?view=graph-rest-1.0
# https://learn.microsoft.com/en-us/graph/permissions-grant-via-msgraph?tabs=http&pivots=grant-delegated-permissions (list by appId)
ensure_sp() {
  STEP="find the service principal of '$1'"
  local sp
  sp=$(one_or_none "$(graph GET "/servicePrincipals?\$filter=appId%20eq%20'$2'&\$select=id" '' 'value[].id')" "service principal for '$1'")
  if [ -z "$sp" ]; then
    STEP="create the service principal of '$1'"
    sp=$(graph POST /servicePrincipals "{\"appId\":\"$2\"}" 'id')
  fi
  printf '%s' "$sp"
}

# ---------------------------------------------------------------------------------------------------
# 2. Bluff API: single tenant, App ID URI api://<client ID>, the audio.stream scope (admins consent),
# version 2 access tokens. Application resource:
# https://learn.microsoft.com/en-us/graph/api/resources/application?view=graph-rest-1.0
# https://learn.microsoft.com/en-us/graph/api/resources/apiapplication?view=graph-rest-1.0
# https://learn.microsoft.com/en-us/graph/api/resources/permissionscope?view=graph-rest-1.0
API_OBJECT=$(find_app 'Bluff API')
if [ -z "$API_OBJECT" ]; then
  API_OBJECT=$(create_app 'Bluff API' '{"displayName":"Bluff API","signInAudience":"AzureADMyOrg"}')
  echo 'Created Bluff API.'
else
  echo 'Found Bluff API: reusing it.'
fi
API_APP_ID=$(app_id_of 'Bluff API' "$API_OBJECT")
STEP='read the audio.stream scope of Bluff API'
SCOPE_ID=$(graph GET "/applications/$API_OBJECT?\$select=api" '' "api.oauth2PermissionScopes[?value=='$SCOPE'].id | [0]")
if [ -z "$SCOPE_ID" ] || [ "$SCOPE_ID" = None ]; then SCOPE_ID=$(new_guid); fi
# One PATCH sets the whole api object: the scope (keeping its id if it existed) and the token version.
update_app 'Bluff API' "$API_OBJECT" "{\"identifierUris\":[\"api://$API_APP_ID\"],\"api\":{\"requestedAccessTokenVersion\":2,\"oauth2PermissionScopes\":[{\"id\":\"$SCOPE_ID\",\"value\":\"$SCOPE\",\"type\":\"Admin\",\"isEnabled\":true,\"adminConsentDisplayName\":\"$SCOPE_NAME\",\"adminConsentDescription\":\"$SCOPE_DESCRIPTION\"}]}}"
API_SP=$(ensure_sp 'Bluff API' "$API_APP_ID")

# 3. Bluff extension: single tenant, the SPA redirect, permission to use audio.stream, no secret.
# https://learn.microsoft.com/en-us/graph/api/resources/spaapplication?view=graph-rest-1.0
# https://learn.microsoft.com/en-us/graph/api/resources/requiredresourceaccess?view=graph-rest-1.0
EXT_BODY="{\"signInAudience\":\"AzureADMyOrg\",\"spa\":{\"redirectUris\":[\"$EXTENSION_REDIRECT\"]},\"requiredResourceAccess\":[{\"resourceAppId\":\"$API_APP_ID\",\"resourceAccess\":[{\"id\":\"$SCOPE_ID\",\"type\":\"Scope\"}]}]}"
EXT_OBJECT=$(find_app 'Bluff extension')
if [ -z "$EXT_OBJECT" ]; then
  EXT_OBJECT=$(create_app 'Bluff extension' "{\"displayName\":\"Bluff extension\",${EXT_BODY#\{}")
  echo 'Created Bluff extension.'
else
  echo 'Found Bluff extension: reusing it.'
  update_app 'Bluff extension' "$EXT_OBJECT" "$EXT_BODY"
fi
EXT_APP_ID=$(app_id_of 'Bluff extension' "$EXT_OBJECT")
EXT_SP=$(ensure_sp 'Bluff extension' "$EXT_APP_ID")

# Admin consent, for every user, for the extension to use audio.stream on the API.
# https://learn.microsoft.com/en-us/graph/api/oauth2permissiongrant-post?view=graph-rest-1.0
STEP='find the admin consent for Bluff extension'
GRANT=$(one_or_none "$(graph GET "/oauth2PermissionGrants?\$filter=clientId%20eq%20'$EXT_SP'" '' "value[?resourceId=='$API_SP' && consentType=='AllPrincipals'].id")" 'admin consent from Bluff extension to Bluff API')
if [ -z "$GRANT" ]; then
  STEP='grant admin consent for Bluff extension'
  graph POST /oauth2PermissionGrants "{\"clientId\":\"$EXT_SP\",\"consentType\":\"AllPrincipals\",\"resourceId\":\"$API_SP\",\"scope\":\"$SCOPE\"}" 'id' > /dev/null
  echo 'Granted admin consent for Bluff extension.'
else
  echo 'Admin consent for Bluff extension already granted.'
fi

# 4. Bluff site: single tenant, the web redirect for building the site on the Mac, no secret.
# https://learn.microsoft.com/en-us/graph/api/resources/webapplication?view=graph-rest-1.0
SITE_BODY="{\"signInAudience\":\"AzureADMyOrg\",\"web\":{\"redirectUris\":[\"$SITE_REDIRECT\"]}}"
SITE_OBJECT=$(find_app 'Bluff site')
if [ -z "$SITE_OBJECT" ]; then
  SITE_OBJECT=$(create_app 'Bluff site' "{\"displayName\":\"Bluff site\",${SITE_BODY#\{}")
  echo 'Created Bluff site.'
else
  echo 'Found Bluff site: reusing it.'
  update_app 'Bluff site' "$SITE_OBJECT" "$SITE_BODY"
fi
SITE_APP_ID=$(app_id_of 'Bluff site' "$SITE_OBJECT")
ensure_sp 'Bluff site' "$SITE_APP_ID" > /dev/null

# 5. The SignUpSignIn user flow: email with password, sign-up allowed, collecting the email address.
# https://learn.microsoft.com/en-us/graph/api/identitycontainer-list-authenticationeventsflows?view=graph-rest-1.0
STEP="find the user flow $FLOW"
FLOW_ID=$(one_or_none "$(graph GET /identity/authenticationEventsFlows '' "value[?displayName=='$FLOW'].id")" "user flow called $FLOW")
if [ -z "$FLOW_ID" ]; then
  # https://learn.microsoft.com/en-us/graph/api/identitycontainer-post-authenticationeventsflows?view=graph-rest-1.0
  STEP="create the user flow $FLOW"
  FLOW_ID=$(graph POST /identity/authenticationEventsFlows "{\"@odata.type\":\"#microsoft.graph.externalUsersSelfServiceSignUpEventsFlow\",\"displayName\":\"$FLOW\",\"onAuthenticationMethodLoadStart\":{\"@odata.type\":\"#microsoft.graph.onAuthenticationMethodLoadStartExternalUsersSelfServiceSignUp\",\"identityProviders\":[{\"id\":\"EmailPassword-OAUTH\"}]},\"onInteractiveAuthFlowStart\":{\"@odata.type\":\"#microsoft.graph.onInteractiveAuthFlowStartExternalUsersSelfServiceSignUp\",\"isSignUpAllowed\":true},\"onAttributeCollection\":{\"@odata.type\":\"#microsoft.graph.onAttributeCollectionExternalUsersSelfServiceSignUp\",\"attributes\":[{\"id\":\"email\",\"displayName\":\"Email Address\",\"description\":\"Email address of the user\",\"userFlowAttributeType\":\"builtIn\",\"dataType\":\"string\"}],\"attributeCollectionPage\":{\"views\":[{\"inputs\":[{\"attribute\":\"email\",\"label\":\"Email Address\",\"inputType\":\"Text\",\"hidden\":true,\"editable\":false,\"writeToDirectory\":true,\"required\":true}]}]}}}" 'id')
  echo "Created the user flow $FLOW."
else
  echo "Found the user flow $FLOW: reusing it."
fi

# 6. The extension and the site in the user flow. An app can be in only one user flow, and needs its
# service principal first (both made above).
# https://learn.microsoft.com/en-us/graph/api/authenticationconditionsapplications-post-includeapplications?view=graph-rest-1.0
for pair in "Bluff extension:$EXT_APP_ID" "Bluff site:$SITE_APP_ID"; do
  name=${pair%%:*}
  app=${pair#*:}
  STEP="check whether $name is in the user flow"
  # The list call shows each flow's conditions.applications.includeApplications (page above).
  present=$(graph GET /identity/authenticationEventsFlows '' "value[?id=='$FLOW_ID'] | [0].conditions.applications.includeApplications[?appId=='$app'].appId | [0]")
  if [ -z "$present" ] || [ "$present" = None ] || [ -n "$DRY_RUN" ]; then
    STEP="add $name to the user flow"
    graph POST "/identity/authenticationEventsFlows/$FLOW_ID/conditions/applications/includeApplications" "{\"@odata.type\":\"#microsoft.graph.authenticationConditionApplication\",\"appId\":\"$app\"}"
    echo "Added $name to the user flow."
  else
    echo "$name is already in the user flow."
  fi
done

# ---------------------------------------------------------------------------------------------------
# 7. The OpenID Connect metadata address. Microsoft's docs show the authority as
# https://<tenant subdomain>.ciamlogin.com/ (https://learn.microsoft.com/en-us/entra/external-id/customers/
# tutorial-protect-web-api-dotnet-core-build-app) but not the full discovery address, so it is checked
# here against the tenant itself: the address must answer, and name this tenant in its issuer.
METADATA="https://$SUBDOMAIN.ciamlogin.com/$TENANT_ID/v2.0/.well-known/openid-configuration"
STEP='check the OpenID Connect metadata address'
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: curl --silent --fail '$METADATA'" >&2
  METADATA_CHECK='not checked (dry run)'
elif issuer=$(curl --silent --fail --max-time 20 "$METADATA" | python3 -c 'import json,sys; print(json.load(sys.stdin)["issuer"])' 2>/dev/null) && [[ "$issuer" == *"$TENANT_ID"* ]]; then
  METADATA_CHECK="answers, issuer $issuer"
else
  METADATA_CHECK='DID NOT ANSWER as expected: say so when you paste this back'
fi

echo
echo '=== Paste everything from here back to Claude Code (none of it is secret) ==='
echo "Tenant ID:                $TENANT_ID"
echo "Tenant name:              $TENANT_NAME"
echo "Domain:                   $DOMAIN"
echo "OpenID metadata address:  $METADATA"
echo "  check:                  $METADATA_CHECK"
echo "Bluff API client ID:      $API_APP_ID"
echo "Bluff extension client ID: $EXT_APP_ID"
echo "Bluff site client ID:     $SITE_APP_ID"
echo "Scope:                    api://$API_APP_ID/$SCOPE"
echo "User flow:                $FLOW ($FLOW_ID)"
echo '=== end ==='
