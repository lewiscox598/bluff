#!/usr/bin/env bash
# Put the test pass on this Mac's clipboard so Lewis can paste it into Bluff's options page, then clear
# the clipboard (plan task 5). It reads Key Vault only and never prints the pass. Lewis runs this himself.
set -euo pipefail

sub_id=$(az account show --query id -o tsv)
VAULT="kv-bluff-$(printf '%s' "$sub_id" | shasum | cut -c1-6)"

# From Key Vault straight into the clipboard through a pipe: never on screen, on disk or a command line.
az keyvault secret show --vault-name "$VAULT" --name bluff-test-pass --query value -o tsv | tr -d '\n' | pbcopy
echo "The test pass is on the clipboard."
echo "In Chrome, open Bluff's options page, paste it into the box and choose Save."
read -rp "Press Enter when you have saved it, and the clipboard will be cleared. "
printf '' | pbcopy
echo "Clipboard cleared."
