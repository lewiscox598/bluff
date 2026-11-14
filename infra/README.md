# Azure for Bluff

Lewis runs every step here. Claude Code writes the scripts but never runs them, and it runs no Azure commands of its own. This is decision 6 in `docs/PHASE3_PLAN.md`.

## How this works

- **Read first.** Each script starts with a few lines saying what it does. Read those, and the rest if you like, before you run it.
- **Your own account.** You run it in Terminal, signed in to Azure as yourself, on your Azure for Students subscription.
- **Two kinds of script.** Some create or change things in Azure, and the README says so before you run them. Others only look and list, and change nothing; for those, you copy what they print and paste it back to Claude Code so it can check the result.
- **Secrets stay with you.** If a script ever needs a secret, it asks you at a hidden prompt and sends it straight to Azure Key Vault. Never paste a secret, password or key into Claude Code.
- **Never in the university directory.** Nothing is ever created in the Newcastle University directory.

## Step 1: check the subscription (changes nothing)

This step only looks. It tells Claude Code three things:
- which subscription you are using;
- whether Azure lets Bluff use the UK South region;
- what already exists.

It creates, changes and deletes nothing, and costs nothing.

1. Open Terminal and go to the project:
   ```
   cd ~/Desktop/bluff
   ```
2. Make sure you are signed in to Azure. If you are not sure, run `az login` and sign in as yourself in the browser window that opens.
3. Read `infra/check.sh`, then run it:
   ```
   bash infra/check.sh
   ```
4. Copy everything it printed and paste it back to Claude Code.

It shows your account name, the subscription's name and ID, any region rule, your resource groups, and whether four Azure services are switched on for the subscription. None of that is secret. It never prints passwords, keys or tokens.

### If it stops early

- **"Not signed in to Azure":** run `az login`, then run the script again.
- **"STOP: the active subscription is not Azure for Students":** your Terminal is pointed at a different subscription.
  1. Run `az account list --output table` and find the student one.
  2. Choose it with `az account set --subscription <its ID>`. That changes only which subscription this Mac's Terminal uses, not anything in Azure.
  3. Run the script again.
- **"This needs 'jq'":** tell Claude Code. macOS normally includes `jq`.
- **Any other error:** paste the whole message back to Claude Code.

## Later steps

Creating Bluff's resources (`provision.sh`) and deploying (`deploy.sh`) come in later tasks. Each will be added here with its own instructions and what it costs.
