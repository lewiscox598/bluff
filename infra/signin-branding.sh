#!/usr/bin/env bash
# Brands the Bluff External ID tenant's sign-in page (task P4-03), through Microsoft Graph's company branding,
# with no portal clicks. For review before it is run; run it in Azure Cloud Shell (Bash), from the folder
# holding this script and branding/:
#
#   bash signin-branding.sh <tenant ID or domain>          for example: bash signin-branding.sh bluffcustomers.onmicrosoft.com
#   DRY_RUN=1 bash signin-branding.sh <tenant>             prints every call without making it
#
# It changes only the tenant's default branding (localization 0): the page's background colour, a line of
# text, the username hint, the privacy and terms links, and two logos (branding/banner-logo.png and
# branding/square-logo.png, made by site/scripts/brand-assets.js in the brand, direction A). It creates no
# app, user, secret or Azure resource. Every call is Microsoft Graph v1.0; no beta.
#
# Graph's documentation (read 19 November 2026):
# - Update: https://learn.microsoft.com/en-us/graph/api/organizationalbranding-update?view=graph-rest-1.0
#   PATCH /organization/{id}/branding with Accept-Language: 0 for the default branding; images go up one at a
#   time by PUT to /organization/{id}/branding/localizations/0/{bannerLogo|squareLogo}; text and images can't
#   share a request. The least permission is OrganizationalBranding.ReadWrite.All, and the least role
#   Organizational Branding Administrator.
# - Limits: banner logo at most 245 by 36; square logo at most 240 by 240 and 10 KB; sign-in text up to 1024
#   characters; username hint up to 64, with no links; each link up to 128 characters.
# - Get: https://learn.microsoft.com/en-us/graph/api/organizationalbranding-get?view=graph-rest-1.0
#   GET answers 404 when the tenant has no default branding. Whether PATCH then creates one is not stated, so
#   a 404 is reported, and Graph's answer to the PATCH decides.
#
# Images are sent with curl (--data-binary), since az rest may not send bytes unchanged. The token for that
# comes from az, is written only to a mode-600 header file that is deleted on exit, and is never printed.
#
# On any failure it prints the step, Graph's error message and "STOP: paste this back to Claude Code".
set -euo pipefail

GRAPH=https://graph.microsoft.com/v1.0
SITE=https://bluff-site-3e5ed6.azurewebsites.net
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
BANNER="$HERE/branding/banner-logo.png"
SQUARE="$HERE/branding/square-logo.png"
# The brand's light --background (extension/tokens.css), and plain words in the site's tone.
BRANDING_BODY=$(cat <<JSON
{"backgroundColor":"#F7F5F0","signInPageText":"Sign in to Bluff with the email address you use for your Bluff account.","usernameHintText":"Email address","customPrivacyAndCookiesUrl":"$SITE/privacy","customPrivacyAndCookiesText":"Privacy","customTermsOfUseUrl":"$SITE/terms","customTermsOfUseText":"Terms"}
JSON
)
DRY_RUN=${DRY_RUN:-}
STEP='starting'

if [ $# -ne 1 ] || [ -z "$1" ]; then
  echo 'Usage: bash signin-branding.sh <tenant ID or domain of the Bluff External ID tenant>'
  exit 1
fi
TENANT_ARG=$1

stop() {
  {
    echo
    echo "FAILED at: $STEP"
    [ -n "${1:-}" ] && printf '%s\n' "$1"
    echo 'STOP: paste this back to Claude Code'
  } >&2
  exit 1
}

for f in "$BANNER" "$SQUARE"; do [ -f "$f" ] || { STEP='check the logos'; stop "Missing $f"; }; done

TMP=$(mktemp -d)
chmod 700 "$TMP"
trap 'rm -rf "$TMP"' EXIT

# One JSON Graph call through az rest: graph METHOD PATH [BODY] [QUERY] [HEADER]. A dry run only prints it.
graph() {
  local method=$1 path=$2 body=${3:-} query=${4:-} header=${5:-}
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: az rest --method $method --uri '$GRAPH$path'${header:+ --headers '$header'}${body:+ --body '$body'}${query:+ --query '$query'}" >&2
    [ -n "$query" ] && echo "<$(printf '%s' "$STEP" | tr ' ' _ | tr -d "'")>"
    return 0
  fi
  local out status
  [ -n "$body" ] && printf '%s' "$body" > "$TMP/body.json"
  set +e
  out=$(az rest --method "$method" --uri "$GRAPH$path" --headers 'Content-Type=application/json' ${header:+"$header"} \
    ${body:+--body "@$TMP/body.json"} ${query:+--query "$query"} --output "$([ -n "$query" ] && echo tsv || echo none)" 2>"$TMP/err")
  status=$?
  set -e
  [ $status -eq 0 ] || stop "Graph said: $(cat "$TMP/err")"
  [ -n "$query" ] && printf '%s\n' "$out"
  return 0
}

# One image upload: put_image NAME FILE. The token goes in a header file, never on the command line.
put_image() {
  local name=$1 file=$2 url="$GRAPH/organization/$TENANT_ID/branding/localizations/0/$1"
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: curl -X PUT '$url' -H 'Content-Type: image/png' --data-binary @$(basename "$file")" >&2
    return 0
  fi
  local code
  code=$(curl -sS -o "$TMP/answer" -w '%{http_code}' -X PUT "$url" -H @"$TMP/auth" -H 'Content-Type: image/png' --data-binary @"$file") \
    || stop 'curl could not reach Graph.'
  [ "$code" = 204 ] || [ "$code" = 200 ] || stop "Graph answered $code: $(head -c 400 "$TMP/answer")"
}

# For the offline tests only: load the functions above and do nothing else.
if [ -n "${SIGNIN_BRANDING_FUNCTIONS_ONLY:-}" ]; then return 0 2>/dev/null || exit 0; fi

# ---------------------------------------------------------------------------------------------------
# 1. Sign in to the Bluff tenant, and make sure it is the right one (as entra-setup.sh does).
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
  printf 'Is this the Bluff tenant? Type yes to change its sign-in page: '
  read -r answer < /dev/tty
  [ "$answer" = yes ] || { echo 'Stopped. Nothing was changed.'; exit 1; }
fi

# ---------------------------------------------------------------------------------------------------
# 2. Read the default branding, if there is one, so the run says what it is changing.
STEP='2. read the current branding'
if [ -n "$DRY_RUN" ]; then
  graph GET "/organization/$TENANT_ID/branding" '' 'backgroundColor' 'Accept-Language=0' > /dev/null
else
  set +e
  before=$(az rest --method GET --uri "$GRAPH/organization/$TENANT_ID/branding" --headers 'Accept-Language=0' --query '[backgroundColor, signInPageText]' --output tsv 2>"$TMP/err")
  status=$?
  set -e
  if [ $status -eq 0 ]; then
    echo "Current branding: ${before:-none set}"
  elif grep -Eq 'NotFound|404' "$TMP/err"; then
    echo 'The tenant has no default branding yet; the next step asks Graph to set it.'
  else
    stop "Graph said: $(cat "$TMP/err")"
  fi
fi

# ---------------------------------------------------------------------------------------------------
# 3. The colour, the text and the links (one PATCH; images can't go in the same request).
STEP='3. set the colour, text and links'
graph PATCH "/organization/$TENANT_ID/branding" "$BRANDING_BODY" '' 'Accept-Language=0'
echo 'Set: background colour, sign-in text, username hint, privacy and terms links.'

# ---------------------------------------------------------------------------------------------------
# 4. The two logos.
STEP='4. upload the logos'
if [ -z "$DRY_RUN" ]; then
  token=$(az account get-access-token --resource-type ms-graph --query accessToken --output tsv) || stop 'az could not give a Graph token.'
  ( umask 077; printf 'Authorization: Bearer %s\n' "$token" > "$TMP/auth" )
  unset token
fi
put_image bannerLogo "$BANNER"
put_image squareLogo "$SQUARE"
echo 'Uploaded: banner logo, square logo.'

echo
echo 'Done. Open the sign-in page from the extension or the site to see it; changes can take a few minutes.'
