#!/usr/bin/env bash
# Store one Stripe test-mode secret in Key Vault straight from the clipboard (plan task 8). Lewis copies the
# value in the Stripe dashboard (bluff sandbox, test mode), then runs this at once. Claude Code never runs it.
#
#   bash infra/put-stripe-secret.sh stripe-restricted-key    a restricted test key, rk_test_...
#   bash infra/put-stripe-secret.sh stripe-webhook-secret    the webhook endpoint's signing secret, whsec_...
#
# It refuses a secret key (sk_...), anything live (_live_), and anything that is not the expected kind, and
# then stores nothing. Either way it clears the clipboard before it ends.
#
# Secrets: the value goes from pbpaste into a shell variable, and from there to Key Vault through a /dev/fd
# pipe (`--file <(printf ...)`; printf is a bash builtin). It is never on a command line, on disk or on
# screen; az output that could echo it goes to --output none. Only the name and "stored" are printed.
set -euo pipefail
trap 'printf "" | pbcopy; echo "STOP: the step on line $LINENO failed (see the error above). The clipboard was cleared. Paste this back to Claude Code." >&2' ERR

name=${1:-}
case "$name" in
  stripe-restricted-key) prefix="rk_test_"; kind="a restricted test key (rk_test_...)" ;;
  stripe-webhook-secret) prefix="whsec_"; kind="a webhook signing secret (whsec_...)" ;;
  *)
    echo "Usage: bash infra/put-stripe-secret.sh stripe-restricted-key | stripe-webhook-secret"
    exit 1 ;;
esac

# Checks the subscription and finds the vault.
source "$(dirname "$0")/vault.sh"

value=$(pbpaste)
printf '' | pbcopy
# Copying from the dashboard can bring a stray space or newline; nothing else is changed.
value=${value//[[:space:]]/}
refuse() { unset value; echo "STOP: $1 Nothing was stored, and the clipboard was cleared."; exit 1; }
[[ -n "$value" ]] || refuse "the clipboard was empty. Copy the value in the Stripe dashboard first."
[[ "$value" != sk_* ]] || refuse "that is a secret key (sk_...). Bluff uses only a restricted test key (rk_test_...). Do not use the secret key."
[[ "$value" != *_live_* ]] || refuse "that is a live-mode value. Bluff uses test mode only."
[[ "$value" == "$prefix"* ]] || refuse "that is not $kind."

if ! az keyvault secret set --vault-name "$VAULT" --name "$name" --file <(printf '%s' "$value") --output none; then
  unset value
  echo "STOP: could not store $name (see the error above). Nothing was stored. Paste this back to Claude Code."
  exit 1
fi
unset value
echo "   $name: stored in Key Vault $VAULT. Its value was not shown, and the clipboard was cleared."
