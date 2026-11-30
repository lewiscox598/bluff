#!/usr/bin/env bash
# Gives the site its sign-in credential and its hosted sign-in address (task P3-09b), with no portal clicks
# and no secret anywhere. Run it in Azure Cloud Shell (Bash), or on the Mac:
#
#   bash site-credential.sh <student subscription name or ID> <Bluff tenant ID>
#   DRY_RUN=1 bash site-credential.sh <student subscription name or ID> <Bluff tenant ID>     prints every call, changes nothing
#
# Part A, in the Azure for Students subscription (Lewis's student account), where the site and Key Vault are:
#   1. A certificate, bluff-site-signin, made inside Key Vault with a key that cannot be exported, so its
#      private key never leaves the vault. https://learn.microsoft.com/en-us/azure/key-vault/certificates/about-certificates
#   2. The site's managed identity gets "Key Vault Crypto User" on the vault, so it can ask Key Vault to sign
#      ("Perform cryptographic operations using keys"). https://learn.microsoft.com/en-us/azure/key-vault/general/rbac-guide
#   3. The site's settings SITE_KEY_ID (the key's ID and version) and SITE_CERT_X5T_S256 (the certificate's
#      SHA-256 thumbprint), neither secret. site/lib/credential.js uses them.
# Part B, in the Bluff External ID tenant (Lewis's own account), through Microsoft Graph v1.0:
#   4. The certificate's public part is added to the Bluff site registration's keyCredentials. The first
#      certificate is added with Update application, because addKey needs an existing one for its proof.
#      https://learn.microsoft.com/en-us/graph/api/application-update?view=graph-rest-1.0
#      https://learn.microsoft.com/en-us/graph/api/application-addkey?view=graph-rest-1.0
#   5. https://callbluff.app/auth/callback and https://bluff-site-3e5ed6.azurewebsites.net/auth/callback are
#      added to its web redirect addresses, keeping every address already there (http://localhost:3000/...).
#      The old one stays while the site still answers on it (task P4-07).
#
# Everything is found first and reused, so running it twice is safe. On any failure it prints the step, the
# service's own error and "STOP: paste this back to Claude Code".
set -euo pipefail

CERT=bluff-site-signin
SITE_CLIENT_ID=5baf5887-ae14-49c3-9b2b-9a47fb71ad1f
# The site's address first, then the old one while the site still answers on it (task P4-07).
HOSTED_REDIRECTS='https://callbluff.app/auth/callback https://bluff-site-3e5ed6.azurewebsites.net/auth/callback'
GRAPH=https://graph.microsoft.com/v1.0
RESOURCE_GROUP=rg-bluff
CRYPTO_USER=12338af0-0e69-4776-bea7-57ae8d297424   # Key Vault Crypto User (rbac-guide, above)
CERT_OFFICER='Key Vault Certificates Officer'
DRY_RUN=${DRY_RUN:-}
WAIT_SECONDS=${WAIT_SECONDS:-15}   # between tries while a new role applies (the tests set 0)
STEP='starting'

if [ $# -ne 2 ]; then
  echo 'Usage: bash site-credential.sh <student subscription name or ID> <Bluff tenant ID>'
  exit 1
fi
SUB=$1
TENANT=$2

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

# One az call, written out in full after its step name (az_do STEP az ...), so infra/check-az-args.py checks
# its arguments. A dry run prints it and gives back a placeholder; otherwise it runs, and stops with az's
# own error if it fails.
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

echo '== Part A: Azure for Students (your student account)'
# https://learn.microsoft.com/en-us/cli/azure/authenticate-azure-cli-interactively
STEP='A. sign in to the student subscription'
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
quota=$(az_do 'A. check the subscription' az rest --method get --url "https://management.azure.com/subscriptions/$SUB?api-version=2022-12-01" --query subscriptionPolicies.quotaId --output tsv)
[ -n "$DRY_RUN" ] || case "$quota" in AzureForStudents*) ;; *) stop "Subscription $SUB is not Azure for Students ($quota). Nothing was changed." ;; esac
suffix=$(printf '%s' "$SUB" | { shasum 2>/dev/null || sha1sum; } | cut -c1-6)
VAULT="kv-bluff-$suffix"
SITE_APP="bluff-site-$suffix"
vault_id=$(az_do 'A. find Key Vault' az keyvault show --name "$VAULT" --resource-group "$RESOURCE_GROUP" --query id --output tsv)
me=$(az_do 'A. find your account' az ad signed-in-user show --query id --output tsv)

# You need to create certificates in the vault: Key Vault Certificates Officer, for you, on this vault only.
# https://learn.microsoft.com/en-us/azure/key-vault/general/rbac-guide
have=$(az_do 'A. check your certificate role' az role assignment list --assignee-object-id "$me" --role "$CERT_OFFICER" --scope "$vault_id" --query 'length(@)' --output tsv)
if [ -n "$DRY_RUN" ] || [ "$have" = 0 ]; then
  az_do 'A. give you Key Vault Certificates Officer on the vault' az role assignment create --assignee-object-id "$me" \
    --assignee-principal-type User --role "$CERT_OFFICER" --scope "$vault_id" --output none > /dev/null
fi

# 1. The certificate, with a key that cannot be exported. https://learn.microsoft.com/en-us/cli/azure/keyvault/certificate
STEP='A1. find the signing certificate'
exists=no
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: az keyvault certificate show --vault-name $VAULT --name $CERT --output none" >&2
else
  # Up to 12 tries, WAIT_SECONDS apart. CertificateNotFound means there is none yet. ForbiddenByRbac means the
  # role given above has not applied yet (its message can also say "not found", so it is checked first), so
  # it waits and tries again. Anything else stops: creating a new version would give a key that no longer
  # matches the one Entra has.
  err=$(mktemp)
  for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
    if az keyvault certificate show --vault-name "$VAULT" --name "$CERT" --output none 2>"$err"; then
      exists=yes
      break
    elif grep -q 'ForbiddenByRbac' "$err"; then
      if [ "$attempt" = 12 ]; then rm -f "$err"; stop "Your Key Vault role hasn't applied yet after 12 tries. Run the script again in a few minutes."; fi
      echo "   waiting for the new role to apply (attempt $attempt of 12)"
      sleep "$WAIT_SECONDS"
    elif grep -q 'CertificateNotFound' "$err"; then
      exists=no
      break
    else
      message=$(cat "$err"); rm -f "$err"; stop "az said: $message"
    fi
  done
  rm -f "$err"
fi
if [ "$exists" = no ]; then
  policy=$(mktemp)
  cat > "$policy" <<'POLICY'
{
  "issuerParameters": { "name": "Self" },
  "keyProperties": { "exportable": false, "keyType": "RSA", "keySize": 2048, "reuseKey": false },
  "secretProperties": { "contentType": "application/x-pkcs12" },
  "x509CertificateProperties": { "subject": "CN=bluff-site-signin", "keyUsage": ["digitalSignature"], "validityInMonths": 12 },
  "lifetimeActions": [{ "trigger": { "daysBeforeExpiry": 30 }, "action": { "actionType": "EmailContacts" } }]
}
POLICY
  last=$(mktemp)
  STEP='A1. create the signing certificate'
  for attempt in 1 2 3 4 5 6 7 8 9 10 11 12; do
    [ -n "$DRY_RUN" ] && { echo "DRY RUN: az keyvault certificate create --vault-name $VAULT --name $CERT --policy @<the policy above: exportable false, RSA 2048, signing>" >&2; break; }
    if az keyvault certificate create --vault-name "$VAULT" --name "$CERT" --policy "@$policy" --output none 2>"$last"; then break; fi
    if [ "$attempt" = 12 ]; then message=$(cat "$last"); rm -f "$last" "$policy"; stop "Key Vault would not create the certificate after 12 tries (a new role can take a few minutes; run the script again). The last error: $message"; fi
    echo "   waiting for the new role to apply (attempt $attempt of 12)"
    sleep "$WAIT_SECONDS"
  done
  rm -f "$last"
  rm -f "$policy"
  echo '   created the signing certificate (its key cannot leave Key Vault)'
else
  echo '   found the signing certificate: reusing it'
fi
KEY_ID=$(az_do 'A1. read the key ID' az keyvault certificate show --vault-name "$VAULT" --name "$CERT" --query kid --output tsv)
NOT_BEFORE=$(az_do 'A1. read when the certificate starts' az keyvault certificate show --vault-name "$VAULT" --name "$CERT" --query attributes.notBefore --output tsv)
EXPIRES=$(az_do 'A1. read when the certificate expires' az keyvault certificate show --vault-name "$VAULT" --name "$CERT" --query attributes.expires --output tsv)
der=$(mktemp)
rm -f "$der"
az_do 'A1. download the public certificate' az keyvault certificate download --vault-name "$VAULT" --name "$CERT" --encoding DER --file "$der" > /dev/null
if [ -n "$DRY_RUN" ]; then
  X5T='<the certificate s SHA-256 thumbprint>'
  PUBLIC='<the public certificate, base64>'
else
  X5T=$(openssl dgst -sha256 -binary "$der" | base64 | tr '+/' '-_' | tr -d '=\n')
  PUBLIC=$(base64 < "$der" | tr -d '\n')
  rm -f "$der"
fi

# 2. The site may ask Key Vault to sign with it.
principal=$(az_do 'A2. find the site s identity' az webapp identity show --name "$SITE_APP" --resource-group "$RESOURCE_GROUP" --query principalId --output tsv)
have=$(az_do 'A2. check the site s signing role' az role assignment list --assignee-object-id "$principal" --role "$CRYPTO_USER" --scope "$vault_id" --query 'length(@)' --output tsv)
if [ -n "$DRY_RUN" ] || [ "$have" = 0 ]; then
  az_do 'A2. give the site Key Vault Crypto User on the vault' az role assignment create --assignee-object-id "$principal" \
    --assignee-principal-type ServicePrincipal --role "$CRYPTO_USER" --scope "$vault_id" --output none > /dev/null
fi

# 3. The two settings, neither secret. https://learn.microsoft.com/en-us/cli/azure/webapp/config/appsettings
az_do 'A3. set the site s credential settings' az webapp config appsettings set --name "$SITE_APP" --resource-group "$RESOURCE_GROUP" \
  --settings "SITE_KEY_ID=$KEY_ID" "SITE_CERT_X5T_S256=$X5T" --output none > /dev/null
echo '   the site can now sign its sign-in requests through Key Vault'

echo
echo '== Part B: the Bluff tenant (your own account)'
STEP='B. sign in to the Bluff tenant'
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: az login --tenant '$TENANT' --allow-no-subscriptions --use-device-code --output none" >&2
  echo "DRY RUN: az account set --subscription '$TENANT'" >&2
else
  echo 'Sign in with the account that created the Bluff tenant. Follow the device-code instructions below.'
  az login --tenant "$TENANT" --allow-no-subscriptions --use-device-code --output none || stop 'az login did not complete.'
  az account set --subscription "$TENANT" 2>/dev/null || true
fi
# https://learn.microsoft.com/en-us/graph/api/organization-list?view=graph-rest-1.0
tenant_id=$(az_do 'B. read the tenant ID' az rest --method GET --uri "$GRAPH/organization?\$select=id" --query 'value[0].id' --output tsv)
tenant_name=$(az_do 'B. read the tenant name' az rest --method GET --uri "$GRAPH/organization?\$select=displayName" --query 'value[0].displayName' --output tsv)
if [ -z "$DRY_RUN" ]; then
  [ "$tenant_id" = "$TENANT" ] || stop "Signed in to another tenant ($tenant_id, $tenant_name)."
  echo "Signed in to: $tenant_name"
  printf 'Is this the Bluff tenant? Type yes to continue: '
  read -r answer < /dev/tty
  [ "$answer" = yes ] || { echo 'Stopped. Part A is done; nothing in the tenant was changed.'; exit 1; }
fi

# https://learn.microsoft.com/en-us/graph/api/application-list?view=graph-rest-1.0
app=$(az_do 'B4. find the Bluff site registration' az rest --method GET --uri "$GRAPH/applications?\$filter=appId%20eq%20'$SITE_CLIENT_ID'&\$select=id" --query 'value[0].id' --output tsv)
[ -n "$DRY_RUN" ] || [ -n "$app" ] || stop "No app registration with client ID $SITE_CLIENT_ID in this tenant."

# 4. The public certificate. A PATCH replaces keyCredentials as a whole, so this adds the certificate only
# when the registration has none, or finds exactly this one already (by name), and never replaces others.
# (Graph returns each key's bytes only with $select on one application; rotate-site-certificate.sh uses that
# to keep the old key during a rotation. Here the name is enough.)
keys=$(az_do 'B4. read its certificates' az rest --method GET --uri "$GRAPH/applications/$app?\$select=keyCredentials" --query 'keyCredentials[].displayName' --output tsv)
if [ -n "$DRY_RUN" ] || [ -z "$keys" ]; then
  body=$(mktemp)
  printf '{"keyCredentials":[{"type":"AsymmetricX509Cert","usage":"Verify","key":"%s","displayName":"%s (Key Vault %s)","startDateTime":"%s","endDateTime":"%s"}]}' \
    "$PUBLIC" "$CERT" "$VAULT" "$NOT_BEFORE" "$EXPIRES" > "$body"
  [ -z "$DRY_RUN" ] || echo "DRY RUN: the body: $(cat "$body")" >&2
  az_do 'B4. add the public certificate to Bluff site' az rest --method PATCH --uri "$GRAPH/applications/$app" --headers 'Content-Type=application/json' --body "@$body" --output none > /dev/null
  rm -f "$body"
  echo '   added the public certificate to Bluff site (no secret, no private key)'
elif [ "$keys" = "$CERT (Key Vault $VAULT)" ]; then
  echo '   Bluff site already has this certificate'
else
  stop "Bluff site already has other certificates ($keys). Replacing them could lock something out; tell Claude Code."
fi

# 5. The hosted sign-in address. Only web.redirectUris is sent: sending the whole web object fails when it
# holds redirectUriSettings, and a narrow PATCH replaces just the list (azure-cli issue 20875).
uris=$(az_do 'B5. read its web sign-in addresses' az rest --method GET --uri "$GRAPH/applications/$app?\$select=web" --query web.redirectUris --output json)
if [ -n "$DRY_RUN" ]; then
  echo "DRY RUN: the body: {\"web\":{\"redirectUris\":[...the existing ones, + any of $HOSTED_REDIRECTS not there yet]}}" >&2
  az_do 'B5. add the hosted sign-in address' az rest --method PATCH --uri "$GRAPH/applications/$app" --headers 'Content-Type=application/json' --body '@<the body above>' --output none > /dev/null
else
  # An empty or missing list (no output, or null) is read as no addresses, never as an error.
  patch=$(printf '%s' "$uris" | python3 -c '
import json, sys
text = sys.stdin.read().strip()
try:
    uris = json.loads(text) if text else []
except ValueError:
    print("UNREADABLE"); sys.exit(0)
uris = uris if isinstance(uris, list) else []
add = [u for u in sys.argv[1].split() if u not in uris]
print(json.dumps({"web": {"redirectUris": uris + add}}) if add else "")
' "$HOSTED_REDIRECTS") || stop 'Could not read the Bluff site sign-in addresses.'
  [ "$patch" != UNREADABLE ] || stop "Graph gave sign-in addresses that are not a JSON list: $uris"
  if [ -z "$patch" ]; then
    echo '   Bluff site already has the hosted sign-in addresses'
  else
    body=$(mktemp)
    printf '%s' "$patch" > "$body"
    az_do 'B5. add the hosted sign-in address' az rest --method PATCH --uri "$GRAPH/applications/$app" --headers 'Content-Type=application/json' --body "@$body" --output none > /dev/null
    rm -f "$body"
    echo "   sign-in addresses now include $HOSTED_REDIRECTS"
  fi
fi

echo
echo '=== Paste everything from here back to Claude Code (none of it is secret) ==='
echo "Key Vault:              $VAULT"
echo "Signing key ID:         $KEY_ID"
echo "Certificate thumbprint: $X5T (SHA-256, base64url)"
echo "Site app:               $SITE_APP (settings SITE_KEY_ID and SITE_CERT_X5T_S256 set)"
echo "Bluff site:             certificate and $HOSTED_REDIRECTS in place"
echo '=== end ==='
