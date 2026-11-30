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

## Step 2: the sign-in tenant and its app registrations

**Status (2026-11-16).** Newcastle University blocked creating tenants on the student subscription, so you created the tenant yourself on your personal subscription (2b is done that way). 2a is done. Next: run the setup script, below, for 2c to 2i.

This step sets up the sign-in service that Bluff's customers will use, Microsoft Entra External ID.
- **A separate directory.** It is a new directory of Bluff's own, separate from the Newcastle University directory, and only linked to your student subscription for billing. Nothing is created inside the university directory.
- **Cost.** It is free for the first 50,000 monthly users.
- **Time.** Allow about an hour, most of it waiting for the tenant to be created.

You will copy back only IDs and addresses, which are not secrets. No step creates a password or secret for an app.

### 2a. Create the resource group (creates something, no running cost)

The tenant has to be linked to a resource group, so create Bluff's first.

1. Read `infra/provision.sh`, then run it:
   ```
   cd ~/Desktop/bluff
   bash infra/provision.sh
   ```
   It creates the empty resource group `rg-bluff` in Sweden Central and switches on Key Vault for the subscription. Neither costs anything on its own.
2. Run `bash infra/check.sh` again and paste the output back. It should list `rg-bluff  swedencentral` and `Microsoft.KeyVault: Registered`.

### 2b. Create the tenant

1. Open https://entra.microsoft.com, signed in as yourself.
2. Go to **Entra ID > Overview > Manage tenants**, choose **Create**, then **External**, then **Continue**.
3. If it offers a 30-day free trial, do **not** choose it: the trial expires. Choose the option that uses your Azure subscription.
4. On **Basics**, fill in:
   - **Tenant Name:** `Bluff customers`.
   - **Domain Name:** a short unique name such as `bluffcustomers`. It becomes part of the sign-in address, `<name>.ciamlogin.com`. If it is taken, try another and note which one you used.
   - **Country/Region:** **Sweden**. Microsoft stores the tenant's data in the region for that country. For Sweden that should be Microsoft's "Europe, Middle East, and Africa" region, though its docs don't name Sweden. This cannot be changed later.
5. On **Add a subscription**, fill in:
   - **Subscription:** Azure for Students.
   - **Resource group:** `rg-bluff`.
   - **Resource group location**, if asked: **Sweden Central**.
6. Choose **Review + create**, then **Create**. Creation can take up to 30 minutes. Progress shows under the bell icon at the top.

**If creation is refused**, for example a message saying you are not allowed to create tenants or need the Tenant Creator role, stop there:
- Copy the exact message and paste it back to Claude Code.
- Do not ask the university for permission, and do not try another directory or the trial.

### 2c to 2i. Run the setup script in Cloud Shell (no portal clicks)

The tenant exists: **Bluff**, on your personal subscription "Azure subscription 1" (`4c922946-95e3-47c2-ac71-2772b9e01669`), resource group `rg-bluff-auth`. You created it, so you are its Global Administrator.

`infra/entra-setup.sh` does 2c to 2i for you, through Microsoft Graph:
- It creates the three app registrations, the API's `audio.stream` scope, the extension's admin consent and the SignUpSignIn user flow.
- It finds anything that already exists by name and reuses it, so running it twice is safe.
- It creates no secret and no Azure resource, and costs nothing.

1. Open https://shell.azure.com and choose **Bash**.
2. Upload `infra/entra-setup.sh`: choose **Manage files > Upload**. Then run the line below, with the tenant's domain (for example `bluffcustomers.onmicrosoft.com`) or its tenant ID:
   ```
   bash entra-setup.sh <tenant domain or ID>
   ```
   Upload the file rather than pasting its text: the script asks you a question, and pasted lines would answer it.
3. It may show a device code: open the address it gives, enter the code, and sign in as the account that created the tenant.
4. It shows the tenant's name. If it says **Bluff**, type `yes`.
5. For the user flow it signs in a second time, through Microsoft Graph PowerShell, which Cloud Shell already has. Azure CLI cannot get the permission user flows need. You will see a second device code, then a Microsoft consent screen for **Microsoft Graph Command Line Tools** asking for EventListener.ReadWrite.All. Accept it. Ticking **Consent on behalf of your organization** is fine.
6. Paste back everything between `=== Paste everything` and `=== end ===`. None of it is secret.

If it prints **STOP: paste this back to Claude Code**, paste back the lines above that, and do nothing else.

To see what it would do without changing anything, run `DRY_RUN=1 bash entra-setup.sh <tenant>` first.

### Fallback: the manual steps (only if Claude Code asks)

These are the same steps by hand in the Entra admin centre.

#### 2c. Switch into the new tenant

Choose the **Settings** cog at the top right, then **Directories + subscriptions**. Find **Bluff customers** in the list and choose **Switch**. Everything from here on happens inside Bluff customers. Check its name shows at the top right before you go on.

#### 2d. The sign-up and sign-in flow

1. Go to **Entra ID > External Identities > User flows**, and choose **New user flow**.
2. Fill in:
   - **Name:** `SignUpSignIn`.
   - **Identity providers:** tick **Email Accounts** and choose **Email with password**.
3. Choose **Create**.

#### 2e. Register the API

1. Go to **Entra ID > App registrations > New registration**.
2. Fill in:
   - **Name:** `Bluff API`.
   - **Supported account types:** the single-tenant option.
   - **Redirect URI:** leave empty.
3. Choose **Register**.
4. Open **Expose an API**. Next to **Application ID URI**, choose **Add**, keep the suggested `api://<a long ID>`, and choose **Save**.
5. Choose **Add a scope** and fill in:
   - **Scope name:** `audio.stream`.
   - **Who can consent:** Admins only.
   - **Admin consent display name:** `Stream tab audio to Bluff`.
   - **Admin consent description:** `Lets the Bluff extension send tab audio for analysis.`
   - **State:** Enabled.

   Then choose **Add scope**.
6. Open **Manifest**. Find `"requestedAccessTokenVersion"`, change its value to `2` (no quotes), and choose **Save**. This makes the sign-in tokens use the current format.
7. Open **Owners** and check your account is listed. If not, add yourself.

#### 2f. Register the extension

1. Go to **App registrations > New registration**.
2. Fill in:
   - **Name:** `Bluff extension`.
   - **Supported account types:** the single-tenant option.
   - **Redirect URI:** platform **Single-page application (SPA)**, address exactly:
     ```
     https://ijmnaofgeenpabmhgglmpcibjnepacgf.chromiumapp.org/
     ```
3. Choose **Register**.
4. Open **API permissions > Add a permission**, then the tab for your own APIs (**My APIs** or **APIs my organization uses**). Choose **Bluff API**, tick **audio.stream** under delegated permissions, and choose **Add permissions**.
5. Choose **Grant admin consent for Bluff customers**, then **Yes**. Choose **Refresh**: the status should say **Granted**.
6. Do not create anything under **Certificates & secrets**. The extension must not have a secret.

#### 2g. Register the site

1. Go to **App registrations > New registration**.
2. Fill in:
   - **Name:** `Bluff site`.
   - **Supported account types:** the single-tenant option.
   - **Redirect URI:** platform **Web**, address `http://localhost:3000/auth/callback`. It is for building the site on this Mac; the real address is added in a later task.
3. Choose **Register**.

Do not create a secret now. The site's secret is made in a later task and goes straight into Key Vault.

#### 2h. Connect the apps to the sign-in flow

1. Go to **Entra ID > External Identities > User flows**, and open **SignUpSignIn**.
2. Open **Applications**, choose **Add application**, tick **Bluff extension** and **Bluff site**, then choose **Select**.

#### 2i. Paste back

None of these are secrets. Copy them into Claude Code:
- **Tenant ID:** the **Tenant ID** on **Entra ID > Overview**.
- **Domain Name:** the one you chose in 2b.
- **Metadata address:** go to **App registrations** and choose **Endpoints** at the top, then copy the **OpenID Connect metadata document** address. If it is not shown, say so.
- **Client IDs:** the **Application (client) ID** of Bluff API, Bluff extension and Bluff site, labelled.
- **Scope:** the full scope, shown in Bluff API's **Expose an API**, which looks like `api://<ID>/audio.stream`.

### 2j. The sign-in test (ready: the tenant's values are filled in)

This proves the extension can sign you in through Bluff's tenant and get a token the API will accept. It does not change how Bluff listens yet.

1. **Reload the extension.** Open `chrome://extensions`. Remove the old unpacked Bluff, then choose **Load unpacked** and pick the `extension` folder again. Check its ID reads `ijmnaofgeenpabmhgglmpcibjnepacgf`.
2. **Open the test page.** Paste this into the address bar: `chrome-extension://ijmnaofgeenpabmhgglmpcibjnepacgf/signin-test.html`
3. **Sign in.** Choose **Sign in**. A Microsoft window opens at `bluffauth.ciamlogin.com`. The first time, choose **No account? Create one**, sign up with your own email address and the code it sends you, and set a password. This creates a customer account in Bluff's tenant, not in the university.
4. **Renew silently.** Back on the test page, choose **Renew silently**. It should say "Renewed silently" without opening a window.
5. **Paste back** the four lines the page shows. They hold no token or password.
6. **Check the token.** Choose **Copy access token**, then in Terminal run:
   ```
   cd ~/Desktop/bluff/proxy
   pbpaste | node check-token.js
   ```
   It prints PASS or FAIL and a few non-secret details, never the token. Paste that back.
7. **Clear the clipboard.** Copy any other text, so the token is no longer on it.

## Step 3: create Bluff's resources (creates things, costs about $32 a month)

This creates everything Bluff runs on, in `rg-bluff`:
- **Key Vault**, for the secrets, in Sweden Central.
- **The database**, PostgreSQL B1ms, with the databases `bluff` and `bluff_test`, in **Denmark East**. Sweden Central, Poland Central and Belgium Central all refused it for lack of capacity on this subscription.
- **The website plan**, App Service B1, with two apps: the site and the API, in **Denmark East**, next to the database. Sweden Central had no capacity for it. If Azure refuses it for capacity, the script stops with Azure's message and leaves nothing half-made, so you can simply run it again later.

From then on it uses the shared student credit, about $32 a month, so the credit lasts about 3 months alongside blade-viewer's spend.

It also makes two secrets: the database's admin password, and the test pass Bluff uses until real sign-in exists.
- **Nobody types or sees them.** The script makes them itself and stores them straight into Key Vault.
- **Never on screen, on disk or on a command line.**

1. Read `infra/provision.sh`, then run it:
   ```
   cd ~/Desktop/bluff
   bash infra/provision.sh
   ```
   It takes about 15 to 25 minutes, mostly creating the database. You may see "waiting for Key Vault access to apply" a few times near the start, which is normal.
2. Run `bash infra/check.sh` and paste its output back. It lists the resources and their settings, and the secret names but never their values.

It is safe to run again: anything that already exists is kept, and the secrets are never replaced. If Azure refuses the database, the script stops within a minute or so with Azure's reason. If it stops with a "STOP:" line or an error, paste the whole message back to Claude Code.

Spend shows as 0 while the student credit covers it, so check the remaining credit in the Azure portal: **Subscriptions > Azure for Students > Overview**, or the Azure Education Hub. No command-line check for it was found.

## Step 4: set up the database (changes the database only, no cost)

`infra/db.sh` creates Bluff's tables and access rules in the database, and tests them.
- **How it handles the passwords.** It reads them from Key Vault into one program's memory for the few seconds it runs. They never appear on screen, on disk or in a command.
- **The firewall.** If this Mac's internet address has changed since last time, it also updates the database firewall to let this Mac in, and says so.

Run these in order, from `~/Desktop/bluff`:
1. `bash infra/provision.sh`, once. It adds the two database role passwords to Key Vault and keeps everything else.
2. `bash infra/db.sh migrate bluff_test`, to set up the test database.
3. `bash infra/db.sh test bluff_test`, to run the security tests against the test database. They should all pass.
4. `bash infra/db.sh migrate bluff`, to set up the real database the same way.

Paste back what each prints. If any stops with "STOP:", paste the whole message.

## Step 5: use Bluff locally with the test pass (muted listening check)

The API runs on this Mac against the real database. The extension connects to it with the test pass, which you put into the extension once.

1. **Make the test user active.** Run `bash infra/db.sh entitle-test-user bluff`. This changes one row: the test user's subscription status, which becomes active.
2. **Start the API.** Run `bash infra/api-local.sh`. Leave it running; it prints "Listening on 127.0.0.1:8787; build dev" and, a few lines later, "Access: test pass configured; ...".
3. **Reload the extension.** In `chrome://extensions`, remove the old unpacked Bluff if its ID is not `ijmnaofgeenpabmhgglmpcibjnepacgf`, then choose **Load unpacked** and pick the `extension` folder. Its ID must read `ijmnaofgeenpabmhgglmpcibjnepacgf`, or the API refuses it.
4. **Put the test pass in.**
   1. Right-click the Bluff button and choose **Options**.
   2. In Terminal, run `bash infra/copy-test-pass.sh`. It puts the pass on the clipboard without showing it.
   3. Paste it into the options page's box and choose **Save**. The page should say "A test pass is saved."
   4. Back in Terminal, press Enter to clear the clipboard.
5. **Use the API on this Mac.** On the same options page, under **Development**, tick **Use the API on this Mac**. (Since task 7 the extension uses the hosted API unless this is ticked. The switch exists only in your development copy.)
6. **Mute the Mac.**
7. **Listen.** Open a YouTube video with speech, click Bluff (the badge shows ON), listen for about 2 minutes, then click Bluff again to stop.
8. **Stop the API** with Ctrl-C in its Terminal window, and paste back what it printed.

If the badge shows OFF instead, hover over the Bluff button: the tooltip says why, for example that the pass was not accepted.

## Step 6: deploy the API, then a muted listening check against it (no new cost)

The API runs on the App Service app `bluff-api-<suffix>`, which already runs on the B1 plan, so deploying adds no cost. Every secret reaches it as a Key Vault reference; no secret value is ever an app setting.

1. **Vendor keys into Key Vault.** Read `infra/put-vendor-keys.sh`, then run `bash infra/put-vendor-keys.sh`. It copies the two keys from `.env` without showing them, and prints `stored` or `kept (unchanged)` for each.
2. **Deploy.** Read `infra/deploy.sh`, then run `bash infra/deploy.sh`. It takes a few minutes and ends with `Done: the API is live at wss://bluff-api-<suffix>.azurewebsites.net`. If it prints `STOP`, paste everything back.
3. **Make the test user active**, if it is not already: `bash infra/db.sh entitle-test-user bluff`.
4. **Reload the extension** in `chrome://extensions` (the reload arrow on Bluff's card).
5. **Use the hosted API.** Open Bluff's options. Under **Development**, make sure **Use the API on this Mac** is **not** ticked. The test pass stays saved from step 5.
6. **Watch the logs.** In a second Terminal window, run `az webapp log tail --name bluff-api-<suffix> --resource-group rg-bluff`, using the name deploy.sh printed.
7. **Mute the Mac.**
8. **Listen.** Open a YouTube video with speech, click Bluff (the badge shows ON), listen for about 2 minutes, then click Bluff again to stop.
9. **Paste back** what the log window showed (Ctrl-C stops it). It should show the test user authenticated, about 32,000 bytes a second, and transcript text only as character counts.

## Step 7: Stripe test mode (no cost; test mode only)

Everything here is in the **bluff sandbox**, in test mode. Never use a live key or the secret key (`sk_...`); `put-stripe-secret.sh` refuses both. The Stripe dashboard shows each secret once: that is fine, because it goes straight from the clipboard into Key Vault.

Steps marked **(Terminal)** need the Mac's Terminal; when you are on Remote Control, the orchestrator runs them right after you copy, and only the script reads the clipboard. The other steps are in the Mac's browser (the copy must be on the Mac's clipboard, so do the copying in the Mac's browser, not on your phone).

1. **Create the restricted key.** In the Stripe dashboard (bluff sandbox, test mode): **Developers > API keys > Create restricted key**. Name it `bluff-api`, and set exactly these, leaving everything else as **None**:
   - **Checkout Sessions: Write**
   - **Customer portal: Write**
   - **Subscriptions: Write** (account deletion cancels a subscription at once)

   Create it, then choose **Copy** on the new key (it starts `rk_test_`).
2. **(Terminal)** `bash infra/put-stripe-secret.sh stripe-restricted-key`. It prints `stripe-restricted-key: stored` and clears the clipboard.
3. **Create the webhook endpoint.** **Developers > Webhooks > Add endpoint**. Endpoint URL: `https://bluff-api-3e5ed6.azurewebsites.net/stripe/webhook`. Events, exactly these four:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`

   Add it, then open it, choose **Reveal** under **Signing secret**, and copy it (it starts `whsec_`).
4. **(Terminal)** `bash infra/put-stripe-secret.sh stripe-webhook-secret`.
5. **(Terminal)** `bash infra/db.sh migrate bluff_test`, `bash infra/db.sh test bluff_test`, `bash infra/db.sh migrate bluff`, then `bash infra/deploy.sh`. It ends with `billing: on`.
6. **(Terminal)** `bash infra/db.sh reset-test-user bluff`, so the test user is not entitled until the webhook says so.
7. **Reload the extension** in `chrome://extensions`. In Bluff's options, under **Development**, leave **Use the API on this Mac** unticked.
8. **Subscribe.** Choose **Subscribe (test)**. A Stripe Checkout tab opens. Pay with card `4242 4242 4242 4242`, any future expiry date, any 3-digit CVC and any postcode. It returns to a page saying you can close the tab.
9. **Listen** (Mac muted) for about a minute: the badge shows ON.
10. **Cancel.** In options, choose **Manage subscription (test)**, then **Cancel subscription** in the Stripe page. Within a minute, the badge shows OFF with "the test user has no active subscription".

## Step 8: the site's sign-in (Cloud Shell, no cost, no secret)

These two scripts give the website what it needs to sign people in:
- `site-credential.sh` makes a signing certificate inside Key Vault. Its private key can never be copied out. It lets the site use that key, and gives the Bluff site registration the certificate's public part and the site's real sign-in address. There is no password or secret anywhere.
- `site-settings.sh` makes the site's session key inside Key Vault, where it is never shown, and points the site's settings at Key Vault.

Neither script deploys the site.

1. Open https://shell.azure.com **signed in as your student account**, so Part A needs no extra sign-in, and choose **Bash**.
2. Upload both files: choose **Manage files > Upload**, then pick `infra/site-credential.sh`, and again for `infra/site-settings.sh`.
3. Optional: see every step first, with nothing changed:
   ```
   DRY_RUN=1 bash site-credential.sh "Azure for Students" 9d348d6b-409c-4c2c-9e03-4f63e0b8b830
   ```
4. Run the credential script:
   ```
   bash site-credential.sh "Azure for Students" 9d348d6b-409c-4c2c-9e03-4f63e0b8b830
   ```
   - If it shows a device code first, sign in with your **student** account.
   - Part B shows a device code: sign in with the account that created the Bluff tenant.
   - If az then shows a subscription picker, press **Enter**.
   - When it shows the tenant's name **Bluff**, type `yes`.
5. Run the settings script:
   ```
   bash site-settings.sh "Azure for Students"
   ```
6. Paste back what each script prints between `=== Paste everything` and `=== end ===`. None of it is secret.

If either prints **STOP: paste this back to Claude Code**, paste back the lines above that and do nothing else. If your subscription has another name, use its ID instead: `az account list --output table` shows it.

## Step 9: deploy the site (run by the orchestrator, no new cost)

After both Step 8 scripts have run, the orchestrator runs this from the repo on the Mac, signed in to az:

```
bash infra/deploy-site.sh
```

It checks first and changes nothing if a Step 8 script has not run; its STOP line says which one. It builds the site on the Mac, uploads it, and checks the live pages. A dry run (`DRY_RUN=1 bash infra/deploy-site.sh <subscription ID>`) prints every call and changes nothing. After your first real sign-in, the site's log shows `auth: token exchange ok`, or `auth: token exchange failed (<code>)` with the reason.

## Step 10: the site on callbluff.app (run by the orchestrator, no cost; task P4-06)

1. Print the DNS records (read-only):

```
bash infra/domain-records.sh
```

2. Lewis adds the 4 records it prints in Cloudflare (callbluff.app > DNS > Records), each with **Proxy status: DNS only (grey cloud)**. Proxied records stop the free certificate being issued and renewed. They don't touch Email Routing's MX, SPF or DKIM records.

3. Once the records show in public DNS (usually minutes), add the domain and its certificates:

```
bash infra/site-domain.sh
```

It checks the 4 records first and changes nothing if one is missing or proxied; its STOP line says which. Then it adds callbluff.app and www.callbluff.app to the site app, creates a free managed certificate for each, binds them by SNI, and checks both answer /healthz. Safe to re-run. A dry run (`DRY_RUN=1 bash infra/site-domain.sh <subscription ID>`) prints every call and changes nothing. The site's own links switch to the domain in P4-07; the API stays where it is.

## Step 11: switch the site's links to callbluff.app (run by the orchestrator, no cost; task P4-07)

In this order. Each script checks first and is safe to re-run. The old azurewebsites.net address keeps working throughout.

1. The API, so it accepts the website from both addresses (its code now reads a list):

```
bash infra/deploy.sh
```

2. In Cloud Shell, the site's sign-in address. It adds `https://callbluff.app/auth/callback` and keeps every address already there:

```
bash site-credential.sh <student subscription name or ID> <Bluff tenant ID>
```

3. In Cloud Shell, with `entra-setup.sh` beside it, the token address for practise mode and the web app:

```
bash site-practise-scope.sh bluffauth.onmicrosoft.com https://callbluff.app
```

4. The site's address setting, `BLUFF_SITE_URL=https://callbluff.app` (the site restarts):

```
bash infra/site-settings.sh <student subscription name or ID>
```

5. The site, with the www redirect. Its checks now run on callbluff.app, and it stops first if step 4 has not run:

```
bash infra/deploy-site.sh
```

6. Only when the sign-in page's branding is applied: `infra/signin-branding.sh` now links to callbluff.app's privacy and terms pages.

## When someone deletes their account (by hand, within a month)

The site deletes everything Bluff holds at once. The sign-in account (the email address and password, kept by Microsoft) is removed by you:

1. On the Mac, list who is waiting:
   ```
   bash infra/db.sh deletion-requests bluff
   ```
2. For each object ID it shows, in Azure Cloud Shell (upload `infra/delete-signin-account.sh` first):
   ```
   bash delete-signin-account.sh <object ID>
   ```
   Sign in with the account that created the Bluff tenant, then type `yes`.
3. On the Mac, clear it (the script prints this line for you):
   ```
   bash infra/db.sh deletion-done bluff <object ID>
   ```

## Later steps

Stripe test mode, the site and the consent screen come in later tasks. Each will be added here with its own instructions.

## The site's token for practise mode and the web app (tasks P4-21, P4-09)

`infra/site-practise-scope.sh` lets the website ask for the API's token. It needs `infra/entra-setup.sh` beside it, so upload **both** files in Cloud Shell (**Manage files > Upload**, once for each file), then run, with the tenant's domain and the site's address:

```
bash site-practise-scope.sh bluffauth.onmicrosoft.com https://callbluff.app
```

If `entra-setup.sh` is missing it stops first with "Upload entra-setup.sh as well", and nothing is changed. To see what it would do without changing anything:

```
DRY_RUN=1 bash site-practise-scope.sh bluffauth.onmicrosoft.com https://callbluff.app
```

## The phone app's sign-in (task P4-14)

`infra/mobile-redirect.sh` adds the phone app's address, `bluff://auth`, to the "Bluff extension" app registration as a mobile redirect. It keeps every address already there and doesn't touch the extension's own redirect. It needs `infra/entra-setup.sh` beside it, so upload **both** files in Cloud Shell (**Manage files > Upload**, once for each file), then run, with the tenant's domain:

```
bash mobile-redirect.sh bluffauth.onmicrosoft.com
```

To see what it would do without changing anything:

```
DRY_RUN=1 bash mobile-redirect.sh bluffauth.onmicrosoft.com
```

The API lets the phone in only once `BLUFF_PHONE=on` is set in the app settings. It is off until then.

## The sign-in page's branding (task P4-03; for review before it is run)

`infra/signin-branding.sh` sets the tenant's sign-in page in Bluff's brand through Microsoft Graph: the background colour, a line of text, the username hint, the privacy and terms links, and two logos. It needs the `branding` folder beside it, so in Cloud Shell upload `infra/signin-branding.sh`, `infra/branding/banner-logo.png` and `infra/branding/square-logo.png` (**Manage files > Upload**), make the folder and move the logos into it:

```
mkdir -p branding && mv banner-logo.png square-logo.png branding/
```

Then run it with the tenant's domain or ID:

```
bash signin-branding.sh <tenant domain or ID>
```

To see what it would do without changing anything:

```
DRY_RUN=1 bash signin-branding.sh <tenant domain or ID>
```

It asks you to type yes before changing anything. It needs the Organizational Branding Administrator role (or higher). Microsoft says custom branding needs Entra ID P1 or P2 licensing; whether an External ID tenant includes it is not yet confirmed.
