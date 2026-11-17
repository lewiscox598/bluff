#!/usr/bin/env bash
# REHEARSE BEFORE USE: this script has only been tested offline, with a stand-in az. Run each stage with
# DRY_RUN=1 first, and rehearse the whole rotation once (with Claude Code reading the output) before relying
# on it near the certificate's expiry.
#
# Rotates the site's sign-in signing certificate, bluff-site-signin (docs/ROTATION.md section 7; task
# P3-12s), with no portal clicks and no secret anywhere: each private key is made inside Key Vault and cannot
# leave it. Run it in Azure Cloud Shell (Bash), or on the Mac, in three stages, with a real sign-in between
# the second and third:
#
#   bash rotate-site-certificate.sh <student subscription name or ID> <Bluff tenant ID> add
#   bash rotate-site-certificate.sh <student subscription name or ID> <Bluff tenant ID> switch
#       then sign in on the site, and check its log shows "auth: token exchange ok"
#   bash rotate-site-certificate.sh <student subscription name or ID> <Bluff tenant ID> remove
#   DRY_RUN=1 bash rotate-site-certificate.sh ... <stage>      prints every call, changes nothing
#
# add     1. In Key Vault, a new version of the certificate, with the same policy site-credential.sh uses (or
#            the new version already made by an earlier run). The site keeps using the old one meanwhile.
#         2. In the Bluff tenant, the new public certificate is added to the Bluff site registration beside
#            the old one. keyCredentials is replaced as a whole by PATCH, so the body carries the old entry as
#            Graph returns it ($select on the one application returns each key's bytes) plus the new one.
#            It stops if the registration holds any key that is not the old version's.
# switch  3. Checks the registration holds the new public certificate, then points SITE_KEY_ID and
#            SITE_CERT_X5T_S256 at the new version. App Service restarts the site. It prints the command that
#            points them back, in case sign-in fails.
# remove  4. Only after you confirm a sign-in worked on the new key: the registration keeps only the new
#            public certificate. The old Key Vault version stays (unused) until it expires.
#
# Pages: https://learn.microsoft.com/en-us/graph/applications-how-to-add-certificate ("include both the
# current and new certificate details" to keep one; send only the new one to replace it),
# https://learn.microsoft.com/en-us/graph/api/resources/keycredential?view=graph-rest-1.0 (key "Requires
# $select to retrieve; only available for single object requests"),
# https://learn.microsoft.com/en-us/graph/api/application-update?view=graph-rest-1.0,
# https://learn.microsoft.com/en-us/cli/azure/keyvault/certificate,
# https://learn.microsoft.com/en-us/cli/azure/webapp/config/appsettings.
# On any failure it prints the step, the service's own error and "STOP: paste this back to Claude Code".
set -euo pipefail

CERT=bluff-site-signin
SITE_CLIENT_ID=5baf5887-ae14-49c3-9b2b-9a47fb71ad1f
GRAPH=https://graph.microsoft.com/v1.0
RESOURCE_GROUP=rg-bluff
DRY_RUN=${DRY_RUN:-}
STEP='starting'

if [ $# -ne 3 ] || ! [[ "$3" =~ ^(add|switch|remove)$ ]]; then
  echo 'Usage: bash rotate-site-certificate.sh <student subscription name or ID> <Bluff tenant ID> add|switch|remove'
  exit 1
fi
SUB=$1
TENANT=$2
STAGE=$3

stop() {
  {
    echo
    echo "FAILED at: $STEP"
    [ -n "${1:-}" ] && printf '%s\n' "$1"
    echo 'STOP: paste this back to Claude Code'
  } >&2
  exit 1
}

# As in site-credential.sh: az_do STEP az ..., printed in a dry run (answering a placeholder), run otherwise.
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

# The certificate policy: exactly the one site-credential.sh creates with (a test checks they match).
write_policy() {
  cat > "$1" <<'POLICY'
{
  "issuerParameters": { "name": "Self" },
  "keyProperties": { "exportable": false, "keyType": "RSA", "keySize": 2048, "reuseKey": false },
  "secretProperties": { "contentType": "application/x-pkcs12" },
  "x509CertificateProperties": { "subject": "CN=bluff-site-signin", "keyUsage": ["digitalSignature"], "validityInMonths": 12 },
  "lifetimeActions": [{ "trigger": { "daysBeforeExpiry": 30 }, "action": { "actionType": "EmailContacts" } }]
}
POLICY
}

student() {
  STEP='A. sign in to the student subscription'
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: az account set --subscription '$SUB'" >&2
    echo "DRY RUN: (only if that fails) az login --use-device-code --output none" >&2
  elif ! az account set --subscription "$SUB" 2>/dev/null; then
    echo 'Sign in with your student account. Follow the device-code instructions below.'
    az login --use-device-code --output none || stop 'az login did not complete.'
    az account set --subscription "$SUB" 2>/dev/null || stop "Your student account cannot see subscription $SUB."
  fi
}

tenant() {
  STEP='B. sign in to the Bluff tenant'
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: az login --tenant '$TENANT' --allow-no-subscriptions --use-device-code --output none" >&2
  else
    echo 'Sign in with the account that created the Bluff tenant. Follow the device-code instructions below.'
    az login --tenant "$TENANT" --allow-no-subscriptions --use-device-code --output none || stop 'az login did not complete.'
  fi
  local tenant_id
  tenant_id=$(az_do 'B. read the tenant ID' az rest --method GET --uri "$GRAPH/organization?\$select=id" --query 'value[0].id' --output tsv)
  [ -n "$DRY_RUN" ] || [ "$tenant_id" = "$TENANT" ] || stop "Signed in to another tenant ($tenant_id), not $TENANT. Nothing was changed there."
  APP=$(az_do 'B. find the Bluff site registration' az rest --method GET --uri "$GRAPH/applications?\$filter=appId%20eq%20'$SITE_CLIENT_ID'&\$select=id" --query 'value[0].id' --output tsv)
  [ -n "$DRY_RUN" ] || [ -n "$APP" ] || stop "No app registration with client ID $SITE_CLIENT_ID in this tenant."
}

# The registration's keyCredentials as JSON, with each key's bytes (needs $select on the one application).
registration_keys() {
  az_do 'B. read its certificates' az rest --method GET --uri "$GRAPH/applications/$APP?\$select=keyCredentials" --query keyCredentials --output json
}

# Compares the registration's keys with the old and new public certificates. Prints one word:
# old-only, both, new-only, unknown (any other key, or keys Graph did not return), or empty.
key_state() {
  python3 -c '
import json, sys
keys = json.loads(sys.stdin.read() or "[]") or []
old, new = sys.argv[1], sys.argv[2]
values = [k.get("key") for k in keys]
if not values: print("empty")
elif any(v is None or v not in (old, new) for v in values): print("unknown")
elif old in values and new in values: print("both")
elif old in values: print("old-only")
else: print("new-only")
' "$1" "$2"
}

echo "== Stage: $STAGE"
echo '== Part A: Azure for Students (your student account)'
student
[ -n "$DRY_RUN" ] || SUB=$(az account show --query id --output tsv)
quota=$(az_do 'A. check the subscription' az rest --method get --url "https://management.azure.com/subscriptions/$SUB?api-version=2022-12-01" --query subscriptionPolicies.quotaId --output tsv)
[ -n "$DRY_RUN" ] || case "$quota" in AzureForStudents*) ;; *) stop "Subscription $SUB is not Azure for Students ($quota). Nothing was changed." ;; esac
suffix=$(printf '%s' "$SUB" | { shasum 2>/dev/null || sha1sum; } | cut -c1-6)
VAULT="kv-bluff-$suffix"
SITE_APP="bluff-site-$suffix"
KID_PATTERN="^https://$VAULT\.vault\.azure\.net/keys/$CERT/[0-9a-f]{32}$"

# The key the site signs with now, and the certificate's newest version.
OLD_KID=$(az_do 'A. read the site s current signing key' az webapp config appsettings list --name "$SITE_APP" --resource-group "$RESOURCE_GROUP" --query "[?name=='SITE_KEY_ID'].value | [0]" --output tsv)
[ -n "$DRY_RUN" ] || [[ "$OLD_KID" =~ $KID_PATTERN ]] || stop "The site's SITE_KEY_ID is not a version of $CERT in $VAULT ($OLD_KID). Run site-credential.sh first. Nothing was changed."
LATEST_KID=$(az_do 'A. read the certificate s newest version' az keyvault certificate show --vault-name "$VAULT" --name "$CERT" --query kid --output tsv)

if [ "$STAGE" = add ] && { [ -n "$DRY_RUN" ] || [ "$LATEST_KID" = "$OLD_KID" ]; }; then
  STEP='A1. create the new certificate version'
  policy=$(mktemp)
  write_policy "$policy"
  if [ -n "$DRY_RUN" ]; then
    echo "DRY RUN: az keyvault certificate create --vault-name $VAULT --name $CERT --policy @<the policy: exportable false, RSA 2048, signing, 12 months>" >&2
  else
    az keyvault certificate create --vault-name "$VAULT" --name "$CERT" --policy "@$policy" --output none 2>"$policy.err" \
      || { message=$(cat "$policy.err"); rm -f "$policy" "$policy.err"; stop "az said: $message (if it is ForbiddenByRbac, your Key Vault Certificates Officer role from site-credential.sh is missing)"; }
    rm -f "$policy.err"
  fi
  rm -f "$policy"
  LATEST_KID=$(az_do 'A1. read the new version' az keyvault certificate show --vault-name "$VAULT" --name "$CERT" --query kid --output tsv)
  echo '   made a new version of the signing certificate (its key cannot leave Key Vault)'
elif [ "$STAGE" = add ]; then
  echo '   a newer version than the site uses exists already (an earlier run): using it'
fi
if [ -z "$DRY_RUN" ]; then
  [[ "$LATEST_KID" =~ $KID_PATTERN ]] || stop "The certificate's newest key ID is unexpected ($LATEST_KID)."
  case "$STAGE" in
    add|switch) [ "$LATEST_KID" != "$OLD_KID" ] || stop 'There is no newer certificate version than the one the site uses: run the add stage first. Nothing was changed.' ;;
    remove) [ "$LATEST_KID" = "$OLD_KID" ] || stop 'The site does not use the newest version yet: run the switch stage, then sign in, first. Nothing was changed.' ;;
  esac
fi
NEW_VERSION=${LATEST_KID##*/}
OLD_VERSION=${OLD_KID##*/}

# The public certificates (DER), never a private key.
public_of() { # version -> sets PUBLIC, X5T, START, END
  local der
  der=$(mktemp); rm -f "$der"
  az_do "A. download version $1 s public certificate" az keyvault certificate download --vault-name "$VAULT" --name "$CERT" --version "$1" --encoding DER --file "$der" > /dev/null
  START=$(az_do "A. read when version $1 starts" az keyvault certificate show --vault-name "$VAULT" --name "$CERT" --version "$1" --query attributes.notBefore --output tsv)
  END=$(az_do "A. read when version $1 expires" az keyvault certificate show --vault-name "$VAULT" --name "$CERT" --version "$1" --query attributes.expires --output tsv)
  if [ -n "$DRY_RUN" ]; then
    PUBLIC="<version $1, base64>"; X5T="<version $1 thumbprint>"
  else
    PUBLIC=$(base64 < "$der" | tr -d '\n')
    X5T=$(openssl dgst -sha256 -binary "$der" | base64 | tr '+/' '-_' | tr -d '=\n')
    rm -f "$der"
  fi
}
public_of "$NEW_VERSION"; NEW_PUBLIC=$PUBLIC; NEW_X5T=$X5T; NEW_START=$START; NEW_END=$END
if [ "$STAGE" != remove ]; then public_of "$OLD_VERSION"; OLD_PUBLIC=$PUBLIC; OLD_X5T=$X5T; fi
NEW_NAME="$CERT ${NEW_START%%T*} (Key Vault $VAULT)"
NEW_ENTRY=$(printf '{"type":"AsymmetricX509Cert","usage":"Verify","key":"%s","displayName":"%s","startDateTime":"%s","endDateTime":"%s"}' "$NEW_PUBLIC" "$NEW_NAME" "$NEW_START" "$NEW_END")

patch_keys() { # step, body JSON
  local body
  body=$(mktemp)
  printf '%s' "$2" > "$body"
  [ -z "$DRY_RUN" ] || echo "DRY RUN: the body: $2" >&2
  az_do "$1" az rest --method PATCH --uri "$GRAPH/applications/$APP" --headers 'Content-Type=application/json' --body "@$body" --output none > /dev/null
  rm -f "$body"
}

echo
echo '== Part B: the Bluff tenant (your own account)'
tenant
keys=$(registration_keys)
if [ -n "$DRY_RUN" ]; then
  state=dry
else
  state=$(printf '%s' "$keys" | key_state "${OLD_PUBLIC:-none}" "$NEW_PUBLIC")
fi

case "$STAGE" in
  add)
    if [ "$state" = both ]; then
      echo '   Bluff site already has the new certificate beside the old one'
    elif [ "$state" = old-only ] || [ "$state" = dry ]; then
      if [ -z "$DRY_RUN" ]; then
        printf 'Add the new certificate beside the old one on Bluff site? Type yes to continue: '
        read -r answer < /dev/tty
        [ "$answer" = yes ] || { echo 'Stopped. The new Key Vault version exists; nothing in the tenant was changed.'; exit 1; }
      fi
      if [ -n "$DRY_RUN" ]; then
        body="{\"keyCredentials\":[<the old entry, exactly as Graph returns it>,$NEW_ENTRY]}"
      else
      body=$(printf '%s' "${keys:-[]}" | python3 -c '
import json, sys
existing = json.loads(sys.stdin.read() or "[]") or []
fields = ("type", "usage", "key", "displayName", "startDateTime", "endDateTime", "customKeyIdentifier")
kept = [{k: e[k] for k in fields if e.get(k) is not None} for e in existing]
print(json.dumps({"keyCredentials": kept + [json.loads(sys.argv[1])]}))
' "$NEW_ENTRY")
      fi
      patch_keys 'B. add the new certificate beside the old one' "$body"
      if [ -z "$DRY_RUN" ]; then
        [ "$(registration_keys | key_state "$OLD_PUBLIC" "$NEW_PUBLIC")" = both ] || stop 'After the update, Bluff site does not hold both certificates. Sign-in still uses the old one, which is unchanged.'
      fi
      echo '   added the new public certificate beside the old one (no secret, no private key)'
    else
      stop "Bluff site holds keys other than the old certificate ($state). Changing them could lock something out. Nothing was changed in the tenant."
    fi
    echo
    echo "Next: bash rotate-site-certificate.sh '$SUB' '$TENANT' switch"
    ;;
  switch)
    [ -n "$DRY_RUN" ] || [ "$state" = both ] || stop "Bluff site does not hold both certificates ($state): run the add stage first. The site was not changed."
    echo '   Bluff site holds the new certificate: switching the site to it'
    echo
    echo '== Part A again: the site'
    student
    az_do 'A. point the site at the new version' az webapp config appsettings set --name "$SITE_APP" --resource-group "$RESOURCE_GROUP" \
      --settings "SITE_KEY_ID=$LATEST_KID" "SITE_CERT_X5T_S256=$NEW_X5T" --output none > /dev/null
    echo '   SITE_KEY_ID and SITE_CERT_X5T_S256 now name the new version; App Service restarts the site'
    echo
    echo 'Now, in a normal browser tab: log in on the site. Then read the log for "auth: token exchange ok":'
    echo "   az webapp log tail --name $SITE_APP --resource-group $RESOURCE_GROUP"
    echo 'If it says "auth: token exchange failed", point the site back at the old version (it still works):'
    echo "   az webapp config appsettings set --name $SITE_APP --resource-group $RESOURCE_GROUP --settings SITE_KEY_ID=$OLD_KID SITE_CERT_X5T_S256=${OLD_X5T:-} --output none"
    echo "Only after a sign-in worked: bash rotate-site-certificate.sh '$SUB' '$TENANT' remove"
    ;;
  remove)
    # Every other key must be one of this certificate's own versions, named as this script and site-credential.sh name them.
    if [ -z "$DRY_RUN" ]; then
      others=$(printf '%s' "$keys" | python3 -c '
import json, sys
keys = json.loads(sys.stdin.read() or "[]") or []
new = sys.argv[1]
if new not in [k.get("key") for k in keys]: print("NO-NEW"); sys.exit(0)
bad = [k.get("displayName") or "?" for k in keys if k.get("key") != new and not str(k.get("displayName", "")).startswith("bluff-site-signin ")]
print("BAD:" + ", ".join(bad) if bad else str(len([k for k in keys if k.get("key") != new])))
' "$NEW_PUBLIC")
      [ "$others" != NO-NEW ] || stop 'Bluff site does not hold the new certificate. Nothing was removed; run add and switch first.'
      [[ "$others" != BAD:* ]] || stop "Bluff site holds keys this script did not make (${others#BAD:}). Nothing was removed."
      [ "$others" != 0 ] || { echo '   Bluff site holds only the new certificate already: nothing to remove.'; exit 0; }
      printf 'Did a sign-in on the site log "auth: token exchange ok" after the switch? Type yes to remove the old certificate: '
      read -r answer < /dev/tty
      [ "$answer" = yes ] || { echo 'Stopped. Nothing was removed.'; exit 1; }
    fi
    patch_keys 'B. keep only the new certificate' "{\"keyCredentials\":[$NEW_ENTRY]}"
    if [ -z "$DRY_RUN" ]; then
      [ "$(registration_keys | key_state none "$NEW_PUBLIC")" = new-only ] || stop 'After the update, Bluff site does not hold exactly the new certificate.'
    fi
    echo '   Bluff site now holds only the new certificate. Log in once more to confirm.'
    ;;
esac
