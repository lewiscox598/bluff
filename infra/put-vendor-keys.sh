#!/usr/bin/env bash
# Copy the two vendor API keys from ../.env into Key Vault (plan task 7), as elevenlabs-api-key and
# anthropic-api-key, so the hosted API reads them through Key Vault references. Run by the orchestrator with
# Lewis's az sign-in, or by Lewis. Claude Code never runs it.
#
#   bash infra/put-vendor-keys.sh
#
# Safe to re-run: a key already in Key Vault with the same value is kept, so no new secret version is made.
# Prints only "stored" or "kept (unchanged)" for each name.
#
# Secrets:
# - .env is read with bash's own `read`, line by line, so no key is ever on a command line. The script does
#   not source .env (that would run it) and changes nothing in it.
# - Each key goes to Key Vault through a /dev/fd pipe (`--file <(printf ...)`; printf is a bash builtin), so
#   it is never on a command line, on disk or on screen. az output that could echo it goes to --output none.
# - To compare, the current Key Vault value is read into a shell variable, never printed.
# - Exposure, honestly: while this runs, the values sit in this script's memory, and az holds them while it
#   sends them to Key Vault over TLS.
set -euo pipefail
trap 'echo "STOP: the step on line $LINENO failed (see the error above). Paste this back to Claude Code." >&2' ERR

# Checks the subscription and finds the vault; defines read_secret.
source "$(dirname "$0")/vault.sh"
ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  echo "STOP: there is no .env in the project folder. Nothing was changed."
  exit 1
fi

# Prints the value of NAME from .env to the caller's command substitution only. Accepts NAME=value and
# NAME="value" or NAME='value'. Never call it bare.
env_value() {
  local name=$1 line value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line=${line%$'\r'}
    [[ "$line" == "$name="* ]] || continue
    value=${line#*=}
    if [[ ${#value} -ge 2 && ( ( "$value" == \"*\" ) || ( "$value" == \'*\' ) ) ]]; then
      value=${value:1:${#value}-2}
    fi
    printf '%s' "$value"
    return 0
  done < "$ENV_FILE"
  return 1
}

secret_exists() {
  local count
  if ! count=$(az keyvault secret list --vault-name "$VAULT" --query "length([?name=='$1'])" -o tsv); then
    echo "STOP: could not list Key Vault $VAULT (see the error above). Paste this back to Claude Code."
    exit 1
  fi
  [[ "$count" == 1 ]]
}

echo "== Vendor keys from .env into Key Vault $VAULT"
for pair in "ELEVENLABS_API_KEY elevenlabs-api-key" "ANTHROPIC_API_KEY anthropic-api-key"; do
  read -r variable secret <<<"$pair"
  if ! value=$(env_value "$variable") || [[ -z "$value" ]]; then
    echo "STOP: $variable is not set in .env. Nothing more was changed. Paste this back to Claude Code."
    exit 1
  fi
  current=""
  if secret_exists "$secret"; then
    if ! current=$(read_secret "$secret"); then
      echo "STOP: could not read $secret to compare (see the error above). Paste this back to Claude Code."
      exit 1
    fi
  fi
  if [[ -n "$current" && "$current" == "$value" ]]; then
    echo "   $secret: kept (unchanged)"
  else
    if ! az keyvault secret set --vault-name "$VAULT" --name "$secret" --file <(printf '%s' "$value") --output none; then
      echo "STOP: could not store $secret (see the error above). Paste this back to Claude Code."
      exit 1
    fi
    echo "   $secret: stored"
  fi
  unset value current
done
echo "Done: both vendor keys are in Key Vault. Their values were not shown."
