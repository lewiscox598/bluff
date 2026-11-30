#!/usr/bin/env bash
# Deploy the Bluff API to the App Service app bluff-api-<suffix> (plan task 7). Run by the orchestrator with
# Lewis's az sign-in, after review, and after infra/put-vendor-keys.sh. Claude Code never runs it.
#
#   bash infra/deploy.sh
#
# Safe to re-run: each run sets the same settings again and deploys the current code. It adds no cost: the
# B1 plan already runs, and logs go to the app's own file system (35 MB, rotated).
#
# Secrets: none pass through this script. The seven secret settings are Key Vault references
# (@Microsoft.KeyVault(SecretUri=...) with no version), which App Service resolves with the app's own
# identity (Key Vault Secrets User, granted by provision.sh). A new secret version is picked up when the app
# restarts (or within a day). The script stops if any reference does not resolve.
#
# Steps:
#   1. Check the app, the seven secrets (names only) and the database firewall rule for Azure services.
#      The two Stripe secrets come from infra/put-stripe-secret.sh; the price ID from billing-settings.sh.
#   2. App settings, the startup command and file-system logging.
#   3. Build the package: the run-time files only (proxy/deploy-files.js), with production dependencies from
#      `npm ci --omit=dev --ignore-scripts`, scanned for keys, zipped. Oryx does not build on App Service.
#   4. Upload the zip without waiting (--async): az's own startup poller can keep printing "Starting the
#      site..." long after the site is up, so step 5 is the readiness gate instead.
#   5. Wait for /healthz to answer "ok <build>" with this run's build ID (so the new code is the one
#      running), then for every Key Vault reference to resolve, then for a websocket upgrade from the
#      extension's origin to be accepted (and one from another origin refused), then for an unsigned
#      webhook to be refused (400), which shows billing is on. If it is not, the app is restarted once
#      (it may have started before the Key Vault references resolved) and checked again.
#
# Expected in the logs: when step 2 changes the settings, App Service restarts the app with the code that is
# already there. On the first deploy that old code can exit with code 1 (for example, it has no
# proxy/server.js yet) until step 4's code lands. That is not a failure; step 5 decides.
set -euo pipefail

# The analyser's second stage (task P3-13d, proxy/verifier.js): off, sonnet or opus, and the first stage's
# confidence floor. Plain app settings, not secrets. A floor under 0.7 needs a verifier, or the API will not
# start. To turn the check off again: VERIFIER=off and PROPOSER_FLOOR=0.7, then run this script.
VERIFIER=sonnet
PROPOSER_FLOOR=0.6

# The fair version and a question to ask on each opened flag (task P4-18, proxy/review.js): on or off. A plain
# app setting. On since Lewis approved the second sample's wording (2026-11-17); FAIR=off turns it off.
FAIR=on

# Practise mode (task P4-21): on or off. On, the API also accepts the website's origin, for practise
# connections only (BLUFF_SITE_ORIGIN); off, only the extension may connect. Off until Lewis and the solicitor
# sign off its notice; then PRACTISE=on here and in infra/deploy-site.sh, and run both.
PRACTISE=on

# The web app (task P4-09): on or off. On, the website may also listen and review (by token); off, as before.
# Set the same in infra/deploy-site.sh.
WEBAPP=on

# Other kinds of note (task P4-22; docs/BEYOND_FALLACIES.md), by family: dodging, tactics, unsupported, loaded,
# comma-separated, or one kind alone by its exact name. Empty: none, as before. Each is switched on only after it
# is measured and Lewis approves it. Listening, per Lewis 2026-11-17: dodging and unsupported (3.2 an hour), then
# loaded and "slogan instead of a reason" after the Sonnet-verified run; then, per Lewis 2026-11-29, false
# urgency and bandwagon appeal from the 20 November measure. Single story as proof stays off.
KINDS="dodging,unsupported,loaded,slogan instead of a reason,false urgency,bandwagon appeal"
PRACTISE_KINDS=""

# The argument map (task P4-22d): on or off. Off until its cost is measured and Lewis approves its wording.
MAP=off

trap 'echo "STOP: the step on line $LINENO failed (see the error above). Paste this back to Claude Code." >&2' ERR

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# Finds the vault, the database server and host; refreshes this Mac's firewall rule.
source "$ROOT/infra/common.sh"
APP="bluff-api-$SUFFIX"
APP_HOST="$APP.azurewebsites.net"
# The site's address, then its old one while that still serves (task P4-07).
SITE_ORIGIN=""
{ [ "$PRACTISE" = on ] || [ "$WEBAPP" = on ]; } && SITE_ORIGIN="https://callbluff.app,https://bluff-site-$SUFFIX.azurewebsites.net"
ORIGIN="chrome-extension://ijmnaofgeenpabmhgglmpcibjnepacgf"
SECRETS="elevenlabs-api-key anthropic-api-key bluff-app-db-password bluff-billing-db-password bluff-test-pass stripe-restricted-key stripe-webhook-secret"
REFERENCES=7
# STRIPE_PRICE_ID and BLUFF_PUBLIC_URL (not secret).
source "$ROOT/infra/billing-settings.sh"
site_url="https://management.azure.com/subscriptions/$sub_id/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.Web/sites/$APP"

echo "== 1. Checks (read only)"
if ! state=$(az webapp show --name "$APP" --resource-group "$RESOURCE_GROUP" --query state -o tsv); then
  echo "STOP: the app $APP was not found. Run infra/provision.sh first. Nothing was changed."
  exit 1
fi
echo "   app $APP: $state"
if ! names=$(az keyvault secret list --vault-name "$VAULT" --query '[].name' -o tsv); then
  echo "STOP: could not list Key Vault $VAULT. Nothing was changed."
  exit 1
fi
for secret in $SECRETS; do
  if ! grep -qx "$secret" <<<"$names"; then
    echo "STOP: $secret is not in Key Vault. For the vendor keys, run infra/put-vendor-keys.sh; for the Stripe ones,"
    echo "infra/put-stripe-secret.sh (see infra/README.md step 7). Nothing was changed."
    exit 1
  fi
done
echo "   Key Vault has all seven secrets (names checked, values not read)"
if ! rule=$(az postgres flexible-server firewall-rule list --server-name "$server" --resource-group "$RESOURCE_GROUP" \
  --query "[?startIpAddress=='0.0.0.0' && endIpAddress=='0.0.0.0'] | length(@)" -o tsv) || [[ "$rule" -lt 1 ]]; then
  echo "STOP: the database firewall has no rule letting Azure services in, so the hosted API could not reach it. Nothing was changed."
  exit 1
fi
echo "   database firewall lets Azure services in"

echo "== 2. Settings"
ref() { printf '@Microsoft.KeyVault(SecretUri=https://%s.vault.azure.net/secrets/%s/)' "$VAULT" "$1"; }
az webapp config appsettings set --name "$APP" --resource-group "$RESOURCE_GROUP" --output none --settings \
  "ELEVENLABS_API_KEY=$(ref elevenlabs-api-key)" \
  "ANTHROPIC_API_KEY=$(ref anthropic-api-key)" \
  "BLUFF_APP_DB_PASSWORD=$(ref bluff-app-db-password)" \
  "BLUFF_TEST_PASS=$(ref bluff-test-pass)" \
  "BLUFF_BILLING_DB_PASSWORD=$(ref bluff-billing-db-password)" \
  "STRIPE_RESTRICTED_KEY=$(ref stripe-restricted-key)" \
  "STRIPE_WEBHOOK_SECRET=$(ref stripe-webhook-secret)" \
  "STRIPE_PRICE_ID=$STRIPE_PRICE_ID" \
  "BLUFF_PUBLIC_URL=$BLUFF_PUBLIC_URL" \
  "PGHOST=$host" \
  "PGDATABASE=bluff" \
  "BLUFF_HOST=0.0.0.0" \
  "NODE_ENV=production" \
  "BLUFF_TRUST_PROXY=1" \
  "USAGE_CAP_SECONDS=72000" \
  "MAX_SESSIONS=15" \
  "MAX_SESSION_SECONDS=10800" \
  "BLUFF_VERIFIER=$VERIFIER" \
  "BLUFF_PROPOSER_FLOOR=$PROPOSER_FLOOR" \
  "BLUFF_FAIR=$FAIR" \
  "BLUFF_SITE_ORIGIN=$SITE_ORIGIN" \
  "BLUFF_KINDS=$KINDS" \
  "BLUFF_PRACTISE_KINDS=$PRACTISE_KINDS" \
  "BLUFF_MAP=$MAP" \
  "BLUFF_WEBAPP=$WEBAPP" \
  "SCM_DO_BUILD_DURING_DEPLOYMENT=false"
echo "   app settings set ($REFERENCES Key Vault references, no secret values); verifier $VERIFIER, floor $PROPOSER_FLOOR, fair version $FAIR, practise mode $PRACTISE"
az webapp config set --name "$APP" --resource-group "$RESOURCE_GROUP" --startup-file "node proxy/server.js" --output none
echo "   startup command: node proxy/server.js"
az webapp log config --name "$APP" --resource-group "$RESOURCE_GROUP" --docker-container-logging filesystem --output none
echo "   logging to the app's file system (read with: az webapp log tail --name $APP --resource-group $RESOURCE_GROUP)"

echo "== 3. Package"
work="${TMPDIR:-/tmp}/bluff-api-deploy"
rm -rf "$work/package" "$work/bluff-api.zip"
mkdir -p "$work/package"
if ! files=$(cd "$ROOT/proxy" && node deploy-files.js); then
  echo "STOP: could not list the files to deploy. Nothing was deployed."
  exit 1
fi
while IFS= read -r file; do
  mkdir -p "$work/package/$(dirname "$file")"
  cp "$ROOT/$file" "$work/package/$file"
done <<<"$files"
echo "   $(wc -l <<<"$files" | tr -d ' ') run-time files copied"
# The build ID: the git commit, with -dirty if the working tree has uncommitted changes. Not a secret.
build=$(git -C "$ROOT" rev-parse --short HEAD)
[[ -z "$(git -C "$ROOT" status --porcelain)" ]] || build="$build-dirty"
if ! (cd "$work/package/proxy" && BLUFF_BUILD="$build" node -e '
  const fs = require("node:fs");
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  pkg.bluffBuild = process.env.BLUFF_BUILD;
  fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");'); then
  echo "STOP: could not stamp the build ID into the package. Nothing was deployed."
  exit 1
fi
echo "   build $build"
if ! (cd "$work/package/proxy" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error); then
  echo "STOP: npm ci failed (see above). Nothing was deployed."
  exit 1
fi
echo "   production dependencies installed from package-lock.json"
# Key scan of Bluff's own files in the package (counts only; node_modules is vendor code).
# grep exits 1 when it finds nothing, which is the good case, so that is not an error here.
hits=$({ grep -rlE 'sk-ant-|sk_[0-9a-f]{20,}|[0-9a-f]{64}' --exclude-dir=node_modules "$work/package" || true; } | wc -l | tr -d ' ')
if [[ "$hits" != 0 ]] || find "$work/package" -name '.env*' | grep -q .; then
  echo "STOP: the package holds $hits file(s) that look like they contain a key, or a .env file. Nothing was deployed."
  exit 1
fi
echo "   key scan: 0 hits, no .env"
(cd "$work/package" && zip -qr "$work/bluff-api.zip" .)
echo "   package: $work/bluff-api.zip ($(du -h "$work/bluff-api.zip" | cut -f1 | tr -d ' '))"

echo "== 4. Deploy"
az webapp deploy --name "$APP" --resource-group "$RESOURCE_GROUP" --src-path "$work/bluff-api.zip" --type zip \
  --clean true --restart true --async true --track-status false --output none
echo "   uploaded; App Service is unpacking and restarting it (step 5 waits for it)"

echo "== 5. Waiting for the API"
# Waits until /healthz answers "ok <this run's build>", or STOPs after 10 minutes.
wait_for_build() {
  local attempt body
  for attempt in $(seq 1 60); do
    body=$(curl -fsS --max-time 10 "https://$APP_HOST/healthz" 2>/dev/null || true)
    [[ "$body" == "ok $build" ]] && break
    if [[ $attempt == 60 ]]; then
      echo "STOP: https://$APP_HOST/healthz did not answer \"ok $build\" within 10 minutes (last answer: ${body:-none})."
      echo "To see why, run:"
      echo "   az webapp log tail --name $APP --resource-group $RESOURCE_GROUP"
      echo "Paste what it shows back to Claude Code."
      exit 1
    fi
    echo "   waiting for build $build to start (attempt $attempt of 60; now: ${body:-no answer})"
    sleep 10
  done
  echo "   https://$APP_HOST/healthz answers ok $build: the new code is running"
}
wait_for_build

for attempt in $(seq 1 12); do
  if ! unresolved=$(az rest --method get --url "$site_url/config/configreferences/appsettings?api-version=2022-03-01" \
    --query "value[?properties.status!='Resolved'].[name, properties.status, properties.details]" -o tsv); then
    echo "STOP: could not read the Key Vault reference status (see above). Paste this back to Claude Code."
    exit 1
  fi
  resolved=$(az rest --method get --url "$site_url/config/configreferences/appsettings?api-version=2022-03-01" \
    --query "length(value[?properties.status=='Resolved'])" -o tsv)
  [[ -z "$unresolved" && "$resolved" == "$REFERENCES" ]] && break
  if [[ $attempt == 12 ]]; then
    echo "STOP: not every Key Vault reference resolved after 3 minutes ($resolved of $REFERENCES). Status of the others:"
    echo "$unresolved"
    echo "Paste this back to Claude Code."
    exit 1
  fi
  echo "   Key Vault references: $resolved of $REFERENCES resolved, checking again (attempt $attempt of 12)"
  sleep 15
done
echo "   Key Vault references: $REFERENCES of $REFERENCES resolved"

# A websocket upgrade, without any pass: from the extension's origin it must be accepted (101; the API
# then closes it after 5 seconds without auth), and from any other origin refused (403).
upgrade() {
  curl -s --http1.1 --max-time 3 -o /dev/null -w '%{http_code}' \
    -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
    -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H "Origin: $1" "https://$APP_HOST/" || true
}
accepted=$(upgrade "$ORIGIN")
refused=$(upgrade "https://example.com")
if [[ "$accepted" != 101 || "$refused" != 403 ]]; then
  echo "STOP: websocket check: the extension's origin got $accepted (expected 101), another origin got $refused (expected 403)."
  echo "If 101 is missing, App Service WebSockets may be off or blocked. Paste this back to Claude Code."
  exit 1
fi
echo "   websockets: the extension's origin is accepted (101), another origin is refused (403)"

# Billing is on only if every Stripe setting resolved and the key is a restricted test key. An unsigned
# webhook must then be refused as unsigned (400); 503 means billing is off. If the app started before the
# Key Vault references resolved, it read their literal @Microsoft.KeyVault(...) text and billing is off
# until it restarts, so it is restarted once, now that every reference has resolved.
webhook_status() { curl -s --max-time 10 -o /dev/null -w '%{http_code}' -X POST "https://$APP_HOST/stripe/webhook" || true; }
webhook=$(webhook_status)
if [[ "$webhook" != 400 ]]; then
  echo "   billing: an unsigned webhook got $webhook, not 400; the app probably started before the references resolved."
  echo "   restarting the app once"
  az webapp restart --name "$APP" --resource-group "$RESOURCE_GROUP" --output none
  wait_for_build
  # The build ID is the same before and after a restart, so the old process may still answer for a moment.
  for attempt in $(seq 1 6); do
    webhook=$(webhook_status)
    [[ "$webhook" == 400 ]] && break
    [[ $attempt == 6 ]] || { echo "   billing: still $webhook after the restart, checking again (attempt $attempt of 6)"; sleep 10; }
  done
fi
if [[ "$webhook" != 400 ]]; then
  echo "STOP: after a restart, an unsigned webhook still got $webhook (expected 400). 503 means billing is off: the"
  echo "log's \"Billing off (...)\" line says why (az webapp log tail --name $APP --resource-group $RESOURCE_GROUP)."
  echo "Paste this back to Claude Code."
  exit 1
fi
echo "   billing: on (an unsigned webhook is refused with 400)"

# The verifier settings, read back from the app (plain values, not secrets).
if ! verifier_now=$(az webapp config appsettings list --name "$APP" --resource-group "$RESOURCE_GROUP" \
  --query "[?name=='BLUFF_VERIFIER' || name=='BLUFF_PROPOSER_FLOOR'].[name, value]" -o tsv); then
  echo "STOP: could not read the verifier settings back (see above). Paste this back to Claude Code."
  exit 1
fi
if ! grep -qx "BLUFF_VERIFIER	$VERIFIER" <<<"$verifier_now" || ! grep -qx "BLUFF_PROPOSER_FLOOR	$PROPOSER_FLOOR" <<<"$verifier_now"; then
  echo "STOP: the app's verifier settings are not $VERIFIER and $PROPOSER_FLOOR. They read:"
  echo "$verifier_now"
  echo "Paste this back to Claude Code."
  exit 1
fi
echo "   verifier: $VERIFIER, first-stage floor $PROPOSER_FLOOR (read back from the app settings; the log's start-up line says \"Verifier: ...\")"

# The fair-version setting, read back the same way.
if ! fair_now=$(az webapp config appsettings list --name "$APP" --resource-group "$RESOURCE_GROUP" \
  --query "[?name=='BLUFF_FAIR'].[name, value]" -o tsv); then
  echo "STOP: could not read the fair-version setting back (see above). Paste this back to Claude Code."
  exit 1
fi
if ! grep -qx "BLUFF_FAIR	$FAIR" <<<"$fair_now"; then
  echo "STOP: the app's fair-version setting is not $FAIR. It reads:"
  echo "$fair_now"
  echo "Paste this back to Claude Code."
  exit 1
fi
echo "   fair version and question: $FAIR (read back from the app settings)"

# The website's origin (practise mode), read back the same way: empty while practise mode is off.
if ! site_now=$(az webapp config appsettings list --name "$APP" --resource-group "$RESOURCE_GROUP" \
  --query "[?name=='BLUFF_SITE_ORIGIN'].[name, value]" -o tsv); then
  echo "STOP: could not read the website-origin setting back (see above). Paste this back to Claude Code."
  exit 1
fi
if [ "$(cut -f2 <<<"$site_now")" != "$SITE_ORIGIN" ]; then
  echo "STOP: the app's website-origin setting is not \"$SITE_ORIGIN\". It reads:"
  echo "$site_now"
  echo "Paste this back to Claude Code."
  exit 1
fi
echo "   practise mode: $PRACTISE (website origin ${SITE_ORIGIN:-not accepted}, read back from the app settings)"

# The other kinds of note, read back the same way: empty means none.
for pair in "BLUFF_KINDS:$KINDS" "BLUFF_PRACTISE_KINDS:$PRACTISE_KINDS" "BLUFF_MAP:$MAP" "BLUFF_WEBAPP:$WEBAPP"; do
  name=${pair%%:*}
  want=${pair#*:}
  if ! got=$(az webapp config appsettings list --name "$APP" --resource-group "$RESOURCE_GROUP" \
    --query "[?name=='$name'].value | [0]" -o tsv); then
    echo "STOP: could not read $name back (see above). Paste this back to Claude Code."
    exit 1
  fi
  [ "$got" = None ] && got=''
  if [ "$got" != "$want" ]; then
    echo "STOP: the app's $name is \"$got\", not \"$want\". Paste this back to Claude Code."
    exit 1
  fi
done
echo "   other kinds of note: listening ${KINDS:-none}, practise ${PRACTISE_KINDS:-none}; argument map $MAP (read back from the app settings)"

echo "Done: the API is live at wss://$APP_HOST"
echo "Logs: az webapp log tail --name $APP --resource-group $RESOURCE_GROUP"
