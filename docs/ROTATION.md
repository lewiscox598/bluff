# Rotating Bluff's secrets

Task P3-12s, gap F (plan security item 4). For each secret, this runbook says:
- where to revoke the old one;
- how to put the new one in Key Vault, with the script that already exists;
- what to restart;
- the check that proves it worked.

No step prints a secret, puts one on a command line, or writes one to disk. Each secret goes into Key Vault through a pipe, as the scripts already do. Run each command in the Mac's Terminal from the repo, signed in to az as your student account, unless a step says Cloud Shell.

**How the apps pick up a new secret:**
- The API and the site read their secrets as Key Vault references with no version, so they use the newest version after a restart. Without a restart, App Service picks it up within a day.
- `deploy.sh` and `deploy-site.sh` restart the app and check it. They also deploy the current code, so run them only from a clean tree at the commit that is already live (`git status` shows nothing).

**Rehearsal:** the orchestrator rehearses section 1 (the Stripe restricted key) once, in test mode, before launch.

## 1. Stripe restricted key (`stripe-restricted-key`)

Used by the API (dev billing routes) and the site (Checkout, portal, account deletion).

1. **New key.** In the Stripe dashboard (bluff sandbox, test mode): **Developers > API keys > Create restricted key**. Name it `bluff-api`, with exactly **Checkout Sessions: Write**, **Customer portal: Write** and **Subscriptions: Write**, and everything else **None**. Copy it.
2. **Into Key Vault** (Terminal, at once, while it is on the clipboard):
   ```
   bash infra/put-stripe-secret.sh stripe-restricted-key
   ```
   It prints `stripe-restricted-key: stored` and clears the clipboard.
3. **Restart and check the API:**
   ```
   bash infra/deploy.sh
   ```
   Its last checks include "billing: on (an unsigned webhook is refused with 400)".
4. **Restart and check the site:**
   ```
   bash infra/deploy-site.sh
   ```
5. **Prove the new key works:** on the site, signed in with a test account, press **Subscribe**. Stripe's Checkout page must open.
6. **Revoke the old key:** in the Stripe dashboard, **Developers > API keys**, the old `bluff-api` key, **Delete**. Then press **Subscribe** once more, to show nothing still used the old one.

## 2. Stripe webhook signing secret (`stripe-webhook-secret`)

Used by the API to check that each webhook really came from Stripe.

1. **New secret.** In the Stripe dashboard: **Developers > Webhooks**, the Bluff endpoint, **Roll secret**. Stripe lets the old one keep working for a period you choose, so choose at least 1 hour. Copy the new secret.
2. **Into Key Vault:**
   ```
   bash infra/put-stripe-secret.sh stripe-webhook-secret
   ```
3. **Restart and check:**
   ```
   bash infra/deploy.sh
   ```
4. **Prove it:** in the dashboard, on that endpoint, **Send test event** with a type Bluff does not handle, such as `invoice.created`. A handled type would make the API look up a subscription that does not exist, which answers 500. The endpoint must show 200, which needs a valid signature. The API log shows `stripe webhook <id> invoice.created: ignored: not a handled type`, and never `refused, bad signature`:
   ```
   az webapp log tail --name bluff-api-3e5ed6 --resource-group rg-bluff
   ```
5. **Revoke:** the old secret stops at the end of the period chosen in step 1.

## 3. Anthropic API key (`anthropic-api-key`)

1. **New key.** In the Anthropic Console, create a new API key. Put it in `.env` as `ANTHROPIC_API_KEY` yourself (Claude Code never opens `.env`).
2. **Into Key Vault:**
   ```
   bash infra/put-vendor-keys.sh
   ```
   It prints `anthropic-api-key: stored` (and `kept (unchanged)` for the other key).
3. **Restart and check:**
   ```
   bash infra/deploy.sh
   ```
4. **Prove it:** a short muted listening check (Lewis), or open a session's breakdown in the side panel. The API log shows `analyser:` lines with timings, not errors.
5. **Revoke:** in the Anthropic Console, disable or delete the old key.

## 4. ElevenLabs API key (`elevenlabs-api-key`)

As section 3, with the ElevenLabs dashboard and `ELEVENLABS_API_KEY` in `.env`:
- `put-vendor-keys.sh` prints `elevenlabs-api-key: stored`.
- The proof is a short muted listening check: the panel shows listening with no refusal, and the API log has no Scribe connection errors.
- Revoke the old key in the ElevenLabs dashboard.

## 5. Database role passwords (`bluff-app-db-password`, `bluff-billing-db-password`)

`infra/db.sh migrate` sets each role's password from Key Vault's newest version (`proxy/db/migrate.js`). The roles belong to the database server, so this changes them for `bluff` and `bluff_test` together.

**Gap: no script makes the new version.** `provision.sh` creates these only when they are missing. Until a script exists, use this one command for each name. openssl's output goes straight into Key Vault through a pipe, never on screen:
```
az keyvault secret set --vault-name kv-bluff-3e5ed6 --name bluff-app-db-password --file <(openssl rand -hex 24 | tr -d '\n') --encoding utf-8 --output none
```
(and the same with `bluff-billing-db-password`).

Then:
1. **Set it on the roles:**
   ```
   bash infra/db.sh migrate bluff
   ```
   Between this step and the restarts, new database connections from the running apps fail, so do steps 1 to 3 together.
2. **Restart and check the API:**
   ```
   bash infra/deploy.sh
   ```
3. **Restart and check the site:**
   ```
   bash infra/deploy-site.sh
   ```
4. **Prove it:**
   ```
   bash infra/db.sh test bluff_test
   ```
   This logs in as both roles with the new passwords. Also sign in on the site and open the account page.
5. **Revoke:** done in step 1; the old password stops working as soon as the role changes.

## 6. The site's session key (`site-session-key`)

Rotating it signs everyone out of the website (their cookies no longer verify). It does not affect the extension.

**Gap: no script makes the new version.** `site-settings.sh` makes the key only when it is missing. Until a script exists:
```
az keyvault secret set --vault-name kv-bluff-3e5ed6 --name site-session-key --file <(openssl rand -base64 32 | tr -d '\n') --encoding utf-8 --output none
```

Then:
1. **Restart and check:**
   ```
   bash infra/deploy-site.sh
   ```
   Its last check, "/auth/log-in sends the browser to the tenant", shows the new key loaded.
2. **Prove it:** an old session is refused (the account page sends you to log in), and signing in again works.
3. **Revoke:** done; the old key is no longer used. Key Vault keeps old versions, disabled or not, for its soft-delete period.

## 7. The site's signing certificate (`bluff-site-signin`)

The certificate signs the site's sign-in requests through Key Vault. Its private key never leaves Key Vault. It is valid for 12 months, and Key Vault emails its contacts 30 days before it expires (`infra/site-credential.sh`, the policy).

**Use `infra/rotate-site-certificate.sh`, and rehearse it before use.** It has been tested only offline, with a stand-in az. Never create a new version by hand: `site-credential.sh` would then leave the old public key on the registration and sign-in would fail (`auth: token exchange failed (invalid_client AADSTS700027)`).

In Cloud Shell (upload the script first), dry run each stage first with `DRY_RUN=1` in front:

1. **New version, added beside the old.** It asks for yes before changing the registration, and stops if the registration holds any key that is not the old version's.
   ```
   bash rotate-site-certificate.sh "Azure for Students" 9d348d6b-409c-4c2c-9e03-4f63e0b8b830 add
   ```
2. **Switch the site to it.** It checks the registration holds the new public certificate first, and prints the command that points the site back.
   ```
   bash rotate-site-certificate.sh "Azure for Students" 9d348d6b-409c-4c2c-9e03-4f63e0b8b830 switch
   ```
3. **Prove it:** log in on the site, then look for `auth: token exchange ok`. If it says `failed`, run the "point back" command the switch printed.
   ```
   az webapp log tail --name bluff-site-3e5ed6 --resource-group rg-bluff
   ```
4. **Remove the old public key,** only after step 3 worked. It asks you to confirm that, and stops on any key it did not make.
   ```
   bash rotate-site-certificate.sh "Azure for Students" 9d348d6b-409c-4c2c-9e03-4f63e0b8b830 remove
   ```
5. **Log in once more.** The old Key Vault version stays, unused, until it expires.

Do it within the 30 days Key Vault's expiry email gives. The certificate was made on 17 November 2026 at the earliest.

**Note for Lewis:** Microsoft's "Add a certificate to an app" page advises against self-signed certificates. Bluff's is self-signed by Key Vault (issuer Self, as `site-credential.sh` creates it), which Entra accepts for client assertions. Whether to use a CA-issued certificate is a decision for later.

## Not covered here

- **The database admin password** (`pg-admin-password`): changing it needs `az postgres flexible-server update --admin-password`. It is used only by `db.sh` and `provision.sh`, so its rotation is a separate, rarer step to write when needed.
- **The test pass** (`bluff-test-pass`): it is removed at the launch gate rather than rotated. Until then, if it leaks, make a new version as in section 5 with `openssl rand -hex 32`. Restart with `deploy.sh`, and paste it into the options page again with `bash infra/copy-test-pass.sh`.
