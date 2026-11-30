#!/usr/bin/env bash
# Deploy the Bluff site (site/, Next.js) to the App Service app bluff-site-<suffix> (task P3-15). Run by the
# orchestrator with Lewis's az sign-in, after review, and only after Lewis has run infra/site-credential.sh
# and infra/site-settings.sh. Claude Code never runs it against Azure.
#
#   bash infra/deploy-site.sh
#   DRY_RUN=1 bash infra/deploy-site.sh <subscription ID>     prints every call, changes and builds nothing
#   PACKAGE_ONLY=1 bash infra/deploy-site.sh                   builds and checks the zip only; no az at all
#
# Safe to re-run. It adds no cost: the site runs on the B1 plan the API already uses.
#
# Secrets: none pass through this script. The site's three secret settings are Key Vault references set by
# site-settings.sh, resolved by the site's own identity; its signing key never leaves Key Vault.
#
# Steps:
#   1. Read-only checks. The app exists and runs. Its settings exist by name: SITE_KEY_ID and
#      SITE_CERT_X5T_S256 (from site-credential.sh); BLUFF_SITE_URL, SESSION_KEY, BLUFF_APP_DB_PASSWORD,
#      STRIPE_RESTRICTED_KEY, STRIPE_PRICE_ID, PGHOST and PGDATABASE (from site-settings.sh). Key Vault holds
#      site-session-key, bluff-app-db-password and stripe-restricted-key (names only). The signing certificate
#      bluff-site-signin exists, the site's identity has Key Vault Crypto User on the vault, and the database
#      lets Azure services in. Each STOP names the script that has not been run.
#   2. Settings: NODE_ENV=production, telemetry off, no build on App Service, BLUFF_TRUST_PROXY=1 (the rate
#      limits key on App Service's forwarded address); the startup command; file logs.
#   3. Build on this Mac: the site's own files (git's list, without tests and scripts) are copied to a work
#      folder, `npm ci --ignore-scripts`, then `next build` with the build ID. The package is Next.js's
#      standalone output (only the files and node_modules it runs on) plus .next/static. It is checked for a
#      server.js, for no .env, tests or screenshots, and scanned for keys as deploy.sh does; then zipped.
#   4. Upload with --async; step 5 is the readiness gate.
#   5. /healthz answers "ok <build>", then all 3 Key Vault references resolve, then: the home page is 200
#      with HSTS, nosniff, the referrer and permissions policies and a nonce CSP; /log-in is 200; /account
#      sends a signed-out visitor to /log-in and /auth/callback stays on the site, both by their raw Location
#      header, on https://<site>; /auth/log-in sends the browser to the tenant (so the settings
#      and session key loaded). If that last one fails, the app is restarted once and checked again.
#
# https://learn.microsoft.com/en-us/cli/azure/webapp
# https://learn.microsoft.com/en-us/cli/azure/webapp/config/appsettings
# https://learn.microsoft.com/en-us/azure/app-service/deploy-zip
# https://learn.microsoft.com/en-us/azure/app-service/app-service-key-vault-references
# https://nextjs.org/docs/app/api-reference/config/next-config-js/output
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
RESOURCE_GROUP=rg-bluff
# Practise mode (task P4-21): on or off. Off until Lewis and the solicitor sign off its notice; then
# PRACTISE=on here and in infra/deploy.sh, and run both. Off, /practise and its routes answer 404.
PRACTISE=on

# The web app (task P4-09): on or off, as in infra/deploy.sh. Off, /listen answers 404.
WEBAPP=on

# The scroll demo on /how-it-works (task P4-04b): on or off. Off until Lewis's real footage is in; off, the
# page shows the earlier 14-second demo video.
SCROLL_DEMO=off

DRY_RUN=${DRY_RUN:-}
PACKAGE_ONLY=${PACKAGE_ONLY:-}
STEP='starting'
CERT=bluff-site-signin
CRYPTO_USER=12338af0-0e69-4776-bea7-57ae8d297424   # Key Vault Crypto User (built-in role ID)
TENANT_HOST=https://bluffauth.ciamlogin.com/
REFERENCES=3
FROM_CREDENTIAL="SITE_KEY_ID SITE_CERT_X5T_S256"
FROM_SETTINGS="BLUFF_SITE_URL SESSION_KEY BLUFF_APP_DB_PASSWORD STRIPE_RESTRICTED_KEY STRIPE_PRICE_ID PGHOST PGDATABASE"
SECRETS="site-session-key bluff-app-db-password stripe-restricted-key"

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
need() { [ -n "$DRY_RUN" ] || eval "$1" || stop "$2"; }

# The build ID: the git commit, with -dirty if the working tree has uncommitted changes. Not a secret.
build=$(git -C "$ROOT" rev-parse --short HEAD)
[[ -z "$(git -C "$ROOT" status --porcelain)" ]] || build="$build-dirty"
work="${TMPDIR:-/tmp}/bluff-site-deploy"
zip_file="$work/bluff-site.zip"

package() {
  STEP='3. build the package'
  echo "== 3. Package (build $build)"
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: copy git's list of site/ files (no test/, scripts/ or screenshots/) to $work/src" >&2
    echo "DRY RUN: npm ci --ignore-scripts; BLUFF_BUILD=$build next build; standalone + .next/static to $work/package" >&2
    echo "DRY RUN: check server.js, no .env, tests or screenshots; key scan; zip to $zip_file" >&2
    return 0
  fi
  rm -rf "$work"
  mkdir -p "$work/src" "$work/package"
  local count=0 file
  while IFS= read -r file; do
    [ -f "$ROOT/$file" ] || continue # deleted in the working tree
    case "$file" in site/test/*|site/scripts/*|site/screenshots/*|*.env|*/.env*) continue ;; esac
    mkdir -p "$work/src/$(dirname "$file")"
    cp "$ROOT/$file" "$work/src/$file"
    count=$((count + 1))
  done < <(git -C "$ROOT" ls-files --cached --others --exclude-standard site)
  echo "   $count source files copied"
  (cd "$work/src/site" && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error) || stop 'npm ci failed (see above). Nothing was deployed.'
  echo '   dependencies installed from package-lock.json'
  (cd "$work/src/site" && BLUFF_BUILD="$build" NEXT_TELEMETRY_DISABLED=1 npx --no-install next build > "$work/build.log" 2>&1) \
    || { tail -30 "$work/build.log" >&2; stop 'next build failed (the end of its log is above). Nothing was deployed.'; }
  echo '   next build done'
  local standalone="$work/src/site/.next/standalone"
  [ -f "$standalone/server.js" ] || stop 'The build has no .next/standalone/server.js (is output: standalone in next.config.mjs?). Nothing was deployed.'
  cp -R "$standalone/." "$work/package/"
  mkdir -p "$work/package/.next"
  cp -R "$work/src/site/.next/static" "$work/package/.next/static"
  [ -d "$work/src/site/public" ] && cp -R "$work/src/site/public" "$work/package/public"
  # .env anywhere; tests and screenshots of the site's own (node_modules is vendor code).
  if find "$work/package" -name '.env*' | grep -q . \
    || find "$work/package" -path '*/node_modules' -prune -o \( -name '*.test.js' -o -name screenshots -o -name test \) -print | grep -q .; then
    stop 'The package holds a .env file, a test or screenshots. Nothing was deployed.'
  fi
  # Key scan of the site's own files in the package (counts only; node_modules is vendor code). Two kinds of
  # 64-hex value that every Next.js build writes are allowed: its Draft Mode keys (previewModeSigningKey and
  # previewModeEncryptionKey, random per build; the site never uses draftMode) and route-cache hashes.
  local hits
  hits=$({ grep -rnE 'sk-ant-|sk_[0-9a-f]{20,}|rk_(test|live)_[A-Za-z0-9]{20,}|whsec_[A-Za-z0-9]{20,}|[0-9a-f]{64}' --exclude-dir=node_modules "$work/package" || true; } \
    | { grep -vE '"previewMode(Signing|Encryption)Key": "[0-9a-f]{64}",?$|"key": "/route-cache/[A-Z_]+/[0-9a-f]{64}/' || true; } | cut -d: -f1 | sort -u | wc -l | tr -d ' ')
  [[ "$hits" == 0 ]] || stop "The package holds $hits file(s) that look like they contain a key. Nothing was deployed."
  echo '   checks: server.js present; no .env, tests or screenshots; key scan 0 hits'
  (cd "$work/package" && zip -qr "$zip_file" .)
  echo "   package: $zip_file ($(du -h "$zip_file" | cut -f1 | tr -d ' '))"
}

if [ -n "$PACKAGE_ONLY" ]; then
  package
  echo "Package only: nothing was sent to Azure."
  exit 0
fi

# The subscription: the active one, which must be Azure for Students (as vault.sh checks).
if [ -n "$DRY_RUN" ]; then
  [ $# -eq 1 ] || { echo 'Usage: DRY_RUN=1 bash deploy-site.sh <subscription ID>'; exit 1; }
  sub_id=$1
else
  [ $# -eq 0 ] || { echo 'Usage: bash deploy-site.sh   (it uses the subscription you are signed in to)'; exit 1; }
  sub_id=$(az_do 'read the active subscription' az account show --query id --output tsv)
fi
quota=$(az_do 'check the subscription' az rest --method get --url "https://management.azure.com/subscriptions/$sub_id?api-version=2022-12-01" --query subscriptionPolicies.quotaId --output tsv)
need '[[ "$quota" == AzureForStudents* ]]' "The active subscription is not Azure for Students ($quota). Nothing was changed."
SUFFIX=$(printf '%s' "$sub_id" | { shasum 2>/dev/null || sha1sum; } | cut -c1-6)
VAULT="kv-bluff-$SUFFIX"
APP="bluff-site-$SUFFIX"
# The live checks use the site's address (task P4-07). The app is still deployed to by its name.
HOST=callbluff.app
WWW=www.callbluff.app
site_url="https://management.azure.com/subscriptions/$sub_id/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.Web/sites/$APP"

echo "== 1. Checks (read only)"
state=$(az_do 'find the site app' az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query state --output tsv)
need '[[ "$state" == Running ]]' "The app $APP is $state, not Running. Nothing was changed."
echo "   app $APP: ${state}"
settings=$(az_do 'list the site setting names' az webapp config appsettings list --name "$APP" --resource-group "$RESOURCE_GROUP" --query '[].name' --output tsv)
for name in $FROM_CREDENTIAL; do
  need 'grep -qx "$name" <<<"$settings"' "The site has no $name setting: infra/site-credential.sh has not been run. Nothing was changed."
done
for name in $FROM_SETTINGS; do
  need 'grep -qx "$name" <<<"$settings"' "The site has no $name setting: infra/site-settings.sh has not been run. Nothing was changed."
done
echo '   the site has the settings from both credential scripts (names checked, values not read)'
# The site's address (task P4-07), not secret: every link and redirect the site sends is built on it.
site_address=$(az_do 'read the site address setting' az webapp config appsettings list --name "$APP" --resource-group "$RESOURCE_GROUP" --query "[?name=='BLUFF_SITE_URL'].value | [0]" --output tsv)
need '[ "$site_address" = "https://$HOST" ]' "The site's BLUFF_SITE_URL is $site_address, not https://$HOST: run infra/site-settings.sh first (it sets it). Nothing was changed."
echo "   BLUFF_SITE_URL is https://$HOST"
secrets=$(az_do 'list the Key Vault secret names' az keyvault secret list --vault-name "$VAULT" --query '[].name' --output tsv)
for name in $SECRETS; do
  if [ "$name" = site-session-key ]; then by='infra/site-settings.sh has not been run'; else by='it comes from provision.sh or put-stripe-secret.sh'; fi
  need 'grep -qx "$name" <<<"$secrets"' "Key Vault has no $name: $by. Nothing was changed."
done
echo '   Key Vault has the three secrets the site reads (names checked, values not read)'
certs=$(az_do 'check the signing certificate (made by infra/site-credential.sh)' az keyvault certificate list --vault-name "$VAULT" --query "[?ends_with(id, '/certificates/$CERT')] | length(@)" --output tsv)
need '[[ "$certs" == 1 ]]' "Key Vault has no certificate $CERT: infra/site-credential.sh has not been run. Nothing was changed."
echo "   signing certificate $CERT exists"
principal=$(az_do 'read the site identity' az webapp identity show --name "$APP" --resource-group "$RESOURCE_GROUP" --query principalId --output tsv)
vault_id=$(az_do 'find the vault' az keyvault show --name "$VAULT" --resource-group "$RESOURCE_GROUP" --query id --output tsv)
roles=$(az_do 'check the site signing role (made by infra/site-credential.sh)' az role assignment list --assignee "$principal" --role "$CRYPTO_USER" --scope "$vault_id" --query 'length(@)' --output tsv)
need '[[ "$roles" -ge 1 ]]' "The site's identity has no Key Vault Crypto User role: infra/site-credential.sh has not been run. Nothing was changed."
echo '   the site can ask Key Vault to sign (Key Vault Crypto User)'
server=$(az_do 'find the database server' az postgres flexible-server list --resource-group "$RESOURCE_GROUP" --query '[0].name' --output tsv)
rule=$(az_do 'check the database firewall' az postgres flexible-server firewall-rule list --server-name "$server" --resource-group "$RESOURCE_GROUP" \
  --query "[?startIpAddress=='0.0.0.0' && endIpAddress=='0.0.0.0'] | length(@)" --output tsv)
need '[[ "$rule" -ge 1 ]]' 'The database firewall has no rule letting Azure services in. Nothing was changed.'
echo '   database firewall lets Azure services in'

echo "== 2. Settings"
az_do 'set the run settings' az webapp config appsettings set --name "$APP" --resource-group "$RESOURCE_GROUP" --output none --settings \
  "NODE_ENV=production" \
  "NEXT_TELEMETRY_DISABLED=1" \
  "BLUFF_TRUST_PROXY=1" \
  "BLUFF_PRACTISE=$PRACTISE" \
  "BLUFF_API_URL=wss://bluff-api-$SUFFIX.azurewebsites.net" \
  "BLUFF_WEBAPP=$WEBAPP" \
  "BLUFF_SCROLL_DEMO=$SCROLL_DEMO" \
  "SCM_DO_BUILD_DURING_DEPLOYMENT=false" > /dev/null
echo "   NODE_ENV=production, telemetry off, no build on App Service, rate limits by the forwarded address; practise mode $PRACTISE"
# Next.js's standalone server listens on PORT (App Service sets it) and HOSTNAME, which in the container is
# the container's own name, so it is set to all addresses here.
az_do 'set the startup command' az webapp config set --name "$APP" --resource-group "$RESOURCE_GROUP" --startup-file "HOSTNAME=0.0.0.0 node server.js" --output none > /dev/null
echo '   startup command: HOSTNAME=0.0.0.0 node server.js'
az_do 'turn on file logging' az webapp log config --name "$APP" --resource-group "$RESOURCE_GROUP" --docker-container-logging filesystem --output none > /dev/null
echo "   logs: az webapp log tail --name $APP --resource-group $RESOURCE_GROUP"

package

echo "== 4. Deploy"
az_do 'upload the package' az webapp deploy --name "$APP" --resource-group "$RESOURCE_GROUP" --src-path "$zip_file" --type zip \
  --clean true --restart true --async true --track-status false --output none > /dev/null
echo '   uploaded; App Service is unpacking and restarting it (step 5 waits for it)'

echo "== 5. Checks after the deploy"
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: curl https://$HOST/healthz until it answers \"ok $build\" (10 minutes at most)" >&2
  az_do 'read the Key Vault reference status' az rest --method get --url "$site_url/config/configreferences/appsettings?api-version=2022-03-01" \
    --query "value[?properties.status!='Resolved'].[name, properties.status]" --output tsv > /dev/null
  echo "DRY RUN: curl -D - https://$HOST/ (200, HSTS, nosniff, referrer and permissions policies, nonce CSP); /log-in 200; /practise 404 while practise mode is off;" >&2
  echo "DRY RUN: /account to https://$HOST/log-in, https://$WWW/pricing 301 to https://$HOST/pricing and /auth/callback to https://$HOST/log-in?... (raw Location headers); /auth/log-in to $TENANT_HOST (else az webapp restart once, then again)" >&2
  echo "Dry run complete: nothing was changed or built."
  exit 0
fi

wait_for_build() {
  STEP='5. wait for the new build'
  local attempt body
  for attempt in $(seq 1 60); do
    body=$(curl -fsS --max-time 10 "https://$HOST/healthz" 2>/dev/null || true)
    [[ "$body" == "ok $build" ]] && { echo "   https://$HOST/healthz answers ok $build: the new code is running"; return 0; }
    echo "   waiting for build $build to start (attempt $attempt of 60; now: ${body:-no answer})"
    sleep "${WAIT_SECONDS:-10}"
  done
  stop "https://$HOST/healthz did not answer \"ok $build\" within 10 minutes. Run: az webapp log tail --name $APP --resource-group $RESOURCE_GROUP"
}
wait_for_build

for attempt in $(seq 1 12); do
  unresolved=$(az_do 'read the Key Vault reference status' az rest --method get --url "$site_url/config/configreferences/appsettings?api-version=2022-03-01" \
    --query "value[?properties.status!='Resolved'].[name, properties.status]" --output tsv)
  resolved=$(az_do 'count the resolved Key Vault references' az rest --method get --url "$site_url/config/configreferences/appsettings?api-version=2022-03-01" \
    --query "length(value[?properties.status=='Resolved'])" --output tsv)
  [[ -z "$unresolved" && "$resolved" == "$REFERENCES" ]] && break
  [[ $attempt == 12 ]] && stop "Not every Key Vault reference resolved after 3 minutes ($resolved of $REFERENCES). The others: $unresolved"
  echo "   Key Vault references: $resolved of $REFERENCES resolved, checking again (attempt $attempt of 12)"
  sleep "${WAIT_SECONDS:-15}"
done
echo "   Key Vault references: $REFERENCES of $REFERENCES resolved"

STEP='5. check the pages'
headers=$(mktemp)
code=$(curl -sS --max-time 15 -D "$headers" -o /dev/null -w '%{http_code}' "https://$HOST/" || true)
[[ "$code" == 200 ]] || stop "The home page answered $code, not 200."
for header in 'strict-transport-security: max-age=63072000; includeSubDomains' 'x-content-type-options: nosniff' \
  'referrer-policy: strict-origin-when-cross-origin' 'permissions-policy: camera=(), microphone=(), geolocation=(), display-capture=()'; do
  grep -qiF "$header" "$headers" || stop "The home page has no \"$header\" header."
done
grep -qiE "^content-security-policy: default-src 'self'; script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic';" "$headers" \
  || stop 'The home page has no nonce Content-Security-Policy.'
rm -f "$headers"
echo '   home page: 200, with HSTS, nosniff, the referrer and permissions policies and a nonce CSP'
code=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "https://$HOST/log-in" || true)
[[ "$code" == 200 ]] || stop "/log-in answered $code, not 200."
echo '   /log-in: 200'
# The raw Location header, as the browser gets it (curl's redirect_url would resolve a relative or wrong one
# against the address asked for, and hide the bug where the site sent browsers to http://0.0.0.0:8080).
raw_redirect() { # url -> "status location"
  local h code
  h=$(mktemp)
  code=$(curl -sS --max-time 20 -o /dev/null -D "$h" -w '%{http_code}' "$1" || echo none)
  printf '%s %s\n' "$code" "$(tr -d '\r' < "$h" | awk 'tolower($1) == "location:" { print $2; exit }')"
  rm -f "$h"
}
read -r code location < <(raw_redirect "https://$HOST/account")
[[ "$code" =~ ^30[378]$ && "$location" == "https://$HOST/log-in" ]] || stop "/account answered $code to ${location:-nothing}, not a redirect to https://$HOST/log-in."
echo "   /account: a signed-out visitor is sent to https://$HOST/log-in"
# www (task P4-07): a permanent redirect to the same path and query on the site's address.
read -r code location < <(raw_redirect "https://$WWW/pricing?from=www")
[[ "$code" == 301 && "$location" == "https://$HOST/pricing?from=www" ]] || stop "https://$WWW/pricing answered $code to ${location:-nothing}, not a 301 to https://$HOST/pricing?from=www."
echo "   https://$WWW redirects to https://$HOST, path and query kept"
# The web app (task P4-09): while off, the listening page is not there.
if [ "$WEBAPP" != on ]; then
  listen_code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://$HOST/listen" || true)
  [ "$listen_code" = 404 ] || stop "The web app is off, but https://$HOST/listen answered $listen_code, not 404. Check BLUFF_WEBAPP in the app settings."
  echo '   /listen answers 404 (web app off)'
fi
# Practise mode (task P4-21): while off, the page is not there.
if [ "$PRACTISE" != on ]; then
  practise_code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://$HOST/practise" || true)
  [ "$practise_code" = 404 ] || stop "Practise mode is off, but https://$HOST/practise answered $practise_code, not 404. Check BLUFF_PRACTISE in the app settings."
  echo '   /practise answers 404 (practise mode off)'
fi
read -r code location < <(raw_redirect "https://$HOST/auth/callback")
[[ "$code" == 303 && "$location" == "https://$HOST/log-in?"* ]] || stop "/auth/callback answered $code to ${location:-nothing}, not to https://$HOST/log-in."
echo "   /auth/callback: its redirect is on https://$HOST"


# /auth/log-in needs the tenant settings and the session key: it answers 303 to the tenant when they loaded,
# and to /log-in?problem=unavailable when not (for example, the app started before the references resolved).
sign_in_check() { raw_redirect "https://$HOST/auth/log-in"; }
read -r code location < <(sign_in_check)
if [[ "$code" != 303 || "$location" != "$TENANT_HOST"* ]]; then
  echo "   /auth/log-in went to ${location%%\?*}, not the tenant; restarting the app once"
  az_do 'restart the site' az webapp restart --name "$APP" --resource-group "$RESOURCE_GROUP" --output none > /dev/null
  wait_for_build
  STEP='5. check sign-in'
  for attempt in $(seq 1 6); do
    read -r code location < <(sign_in_check)
    [[ "$code" == 303 && "$location" == "$TENANT_HOST"* ]] && break
    [[ $attempt == 6 ]] && stop "/auth/log-in still goes to ${location%%\?*}, not the tenant. The log's \"sign-in: could not start\" line says why (az webapp log tail --name $APP --resource-group $RESOURCE_GROUP)."
    sleep "${WAIT_SECONDS:-10}"
  done
fi
echo '   /auth/log-in: sends the browser to the tenant'

echo "Done: the site is live at https://$HOST"
echo "First real sign-in: the log line \"auth: token exchange ok\" shows the tenant accepted the Key Vault assertion;"
echo "\"auth: token exchange failed (<code>)\" gives the reason (az webapp log tail --name $APP --resource-group $RESOURCE_GROUP)."
