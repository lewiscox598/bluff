# Azure read-only access for Claude Code

Plan task 1 and decision 6 in `docs/PHASE3_PLAN.md`. Lewis follows these steps himself. Claude Code never signs in to Azure, never sees a password or token, and does not run these commands.

## What this sets up, and why

- **What it is.** Claude Code gets a tool that can look at Bluff's Azure resources but cannot change them. That lets it check what you have created (task 3) without being able to break or delete anything.
- **Two locks.** The Microsoft tool (`@azure/mcp`, version 3.0.0) runs in its read-only mode. It also signs in as a separate account that you create, which can only view one resource group. If one lock failed, the other would still stop any change.
- **Your own login is not used.** The tool's sign-in is kept in its own folder, `~/.azure-bluff-reader`. Your normal Azure login on this Mac stays as it is.
- **No secret is shared.** The reader account's password is one you choose and type only into Microsoft's own sign-in page. No password or key is put in a file, in the repo or in anything Claude Code reads.

## Before you start

- **You need an Azure subscription.** Resource groups and role assignments can only be made inside one. Check at https://portal.azure.com under **Subscriptions**.
  - If one is listed, use it.
  - If none is listed, create a pay-as-you-go subscription there. Microsoft asks for a card when you create one.
- **What these steps cost.** As far as Claude Code could find, an empty resource group, a user account and a role assignment have no running cost; Microsoft's pages do not state a price for them. Charges start in task 3, when actual resources are created (about $31 a month, see the plan).
- **Time:** about 15 minutes. Have your phone ready for Microsoft Authenticator.

## Steps

1. **Create the resource group.**
   1. In https://portal.azure.com, search for **Resource groups** and choose **Create**.
   2. Fill in:
      - Subscription: yours.
      - Name: `rg-bluff`.
      - Region: **(Europe) UK South**.
   3. Choose **Review + create**, then **Create**.
2. **Create the reader account.**
   1. Open https://entra.microsoft.com and go to **Entra ID > Users > New user > Create new user**.
   2. Fill in:
      - User principal name: `bluff-reader`, keeping the domain it offers.
      - Display name: `Bluff reader (Claude Code)`.
   3. Untick **Auto-generate password** and type a strong password of your own. Keep it in your password manager. Do not paste it into Claude Code or any file in the project.
   4. Choose **Review + create**, then **Create**.
3. **Give it Reader on the resource group only.**
   1. Back in the Azure portal, open **Resource groups > rg-bluff > Access control (IAM) > Add > Add role assignment**.
   2. Choose the **Reader** role and **Next**.
   3. Choose **Select members**, pick **Bluff reader (Claude Code)**, then **Review + assign**.
   4. Do not give it any other role, and do not assign it at subscription level.
4. **Sign the reader account in to its own Azure CLI folder.** Run this in Terminal:

   ```
   AZURE_CONFIG_DIR="$HOME/.azure-bluff-reader" az login --tenant <your tenant ID>
   ```

   - Your tenant ID is the "Tenant ID" on the Entra admin centre's **Overview** page.
   - A browser window opens. Choose **Use another account** and sign in as `bluff-reader@...`, not as yourself.
   - Microsoft will ask you to change the password and set up Authenticator.
   - If the terminal asks you to pick a subscription, pick yours.
5. **Check it worked.** Run both commands:

   ```
   AZURE_CONFIG_DIR="$HOME/.azure-bluff-reader" az account show --query user.name -o tsv
   az account show --query user.name -o tsv
   ```

   - The first should print `bluff-reader@...`.
   - The second should still print your own account.
   - If the first prints your own account, stop and tell the orchestrator.
6. **Tell the orchestrator you're done.** Claude Code then adds the tool entry below to the project, and asks you to restart Claude Code, because tools only load when a session starts. You approve the new tool when Claude Code asks. After the restart, it checks that it can list `rg-bluff` and that a change is refused.

To undo all of this at any time:
- Delete the `bluff-reader` user in the Entra admin centre.
- Delete the `~/.azure-bluff-reader` folder.

## The tool entry Claude Code will add after step 6

This goes in the project's `.mcp.json`, next to `shadcn`. It is not added yet.

```json
"azure-readonly": {
  "command": "npx",
  "args": ["-y", "@azure/mcp@3.0.0", "server", "start", "--read-only"],
  "env": {
    "AZURE_CONFIG_DIR": "${HOME}/.azure-bluff-reader",
    "AZURE_TOKEN_CREDENTIALS": "AzureCliCredential",
    "AZURE_MCP_COLLECT_TELEMETRY": "false"
  }
}
```

What each setting does:
- **`@azure/mcp@3.0.0`:** pins the newest full release that is at least two weeks old (published 2026-10-12). `latest` is currently a beta.
- **`--read-only`:** the 3.0.0 help says: "Whether the MCP server should be read-only. If true, no write operations will be allowed."
- **`AZURE_TOKEN_CREDENTIALS`:** set to `AzureCliCredential`, so the server uses only the Azure CLI login. It does not fall back to VS Code or a browser sign-in as you. Microsoft's Azure MCP authentication page documents this setting.
- **`AZURE_CONFIG_DIR`:** points that CLI login at the reader's folder, not yours.
- **`AZURE_MCP_COLLECT_TELEMETRY`:** turns telemetry off.

Two things are confirmed only by the step 6 checks:
- that the CLI keeps the reader's login in that folder (Microsoft's page documents the folder setting, but not where logins are kept);
- that 3.0.0 honours `AZURE_TOKEN_CREDENTIALS`.

If either check fails, Claude Code stops and reports.

## Sources

Read on 2026-11-14.

- **`--read-only` flag:** `npx -y @azure/mcp@3.0.0 server start --help` (run on this Mac with no sign-in), "--read-only ... If true, no write operations will be allowed."
- **Credential chain:**
  - Azure MCP authentication, https://github.com/microsoft/mcp/blob/main/docs/Authentication.md: "You can skip the chain and pin a specific credential by setting the `AZURE_TOKEN_CREDENTIALS` environment variable."
  - Azure Identity credential chains, https://learn.microsoft.com/en-us/dotnet/azure/sdk/authentication/credential-chains: `AzureCliCredential` is a valid value.
- **CLI folder:** Azure CLI configuration, https://learn.microsoft.com/cli/azure/azure-cli-configuration: "The default value of `AZURE_CONFIG_DIR` is `$HOME/.azure` on Linux and macOS".
- **Reader role:** Azure built-in roles, https://learn.microsoft.com/en-us/azure/role-based-access-control/built-in-roles: Reader, "View all resources, but does not allow you to make any changes."
- **Portal steps:**
  - Create a user, https://learn.microsoft.com/en-us/entra/fundamentals/how-to-create-delete-users.
  - Assign a role in the portal, https://learn.microsoft.com/en-us/azure/role-based-access-control/role-assignments-portal.
- **Sign-in checks:** Security defaults, https://learn.microsoft.com/en-us/entra/fundamentals/security-defaults: new users register for MFA with Microsoft Authenticator.
