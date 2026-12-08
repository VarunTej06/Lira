# SOP: Register the Lira API in Entra ID (for malware scan results)

**Owner:** product owner. **When:** once per environment (rehearsal, then production), before the scan Function goes live. **Time:** about five minutes.

## Purpose

The malware-scan Function reports each result to the API's route `POST /internal/attachments/scan-result`. The API accepts a call only with an Entra access token that was made **for the Lira API** and is held by the Function's managed identity. For Entra to issue such a token, the Lira API needs a name in Entra: an **app registration** with an **Application ID URI**. Why this is needed, in depth: [malware-scanning.md, section 6](../01-architecture/malware-scanning.md#6-the-application-id-uri-what-it-is-and-why-we-need-it). Decision: [ADR-0016](../00-decisions/ADR-0016-attachment-malware-scanning.md).

## Scope

Hosted edition only. One registration per environment: `liraspaces-api-rehearsal` and, later, `liraspaces-api-production`. The registration is made by hand, not by Terraform. The infra repository has no Entra rights, and that is on purpose.

## Roles

- **Product owner:** creates the registration and sends the values.
- **Infra (LiraSpaces-Infra):** puts the values into the Function App and API settings.

## Prerequisites

- An account in the **same Entra tenant** as the Function App and the API.
- Permission to register applications. Members usually have it; otherwise the **Application Developer** role.

## Steps

1. In the Azure portal open **Microsoft Entra ID → App registrations → + New registration**.
2. Fill in:
   - **Name:** `liraspaces-api-<environment>`;
   - **Supported account types:** *Accounts in this organizational directory only (Single tenant)*;
   - **Redirect URI:** empty.

   Then click **Register**.
3. On **Overview**, copy the **Application (client) ID** and the **Directory (tenant) ID**.
4. Open **Expose an API**. Next to **Application ID URI**, click **Add**, keep the suggested `api://<client ID>`, and click **Save**. Prefer this default to a custom name: Entra can refuse custom names that do not use a verified domain.
5. Leave these as they are:
   - **Manifest:** leave the token version (`requestedAccessTokenVersion`) empty. With the default, the token's audience is the Application ID URI, which is what the API checks. Version 2 would put the client ID there instead, and every token would be refused.
   - **Certificates & secrets:** none. The Function uses its managed identity.
   - **API permissions:** none.
   - **App roles:** none, unless decided later.
   - **Enterprise applications → this app → Properties → Assignment required?:** **No**. The API checks the caller's identity itself (`SCAN_FUNCTION_PRINCIPAL_ID`).
6. Send the values to the infra repository. They are not secrets.

   | Value | Setting | Where |
   |---|---|---|
   | Application ID URI (`api://…`) | `SCAN_API_AUDIENCE` | Function App **and** API container (must match exactly) |
   | Directory (tenant) ID | `SCAN_ENTRA_TENANT_ID` | API container |
   | Function App's system-assigned identity, **Object (principal) ID** | `SCAN_FUNCTION_PRINCIPAL_ID` | API container (read from the Function App once it exists, by Terraform or from Function App → Identity) |

   Do **not** use the registration's own **Object ID** from its Overview page for `SCAN_FUNCTION_PRINCIPAL_ID`. That ID belongs to the registration, not to the Function.

The same steps with the Azure CLI, after `az login`:

```bash
appId=$(az ad app create --display-name liraspaces-api-rehearsal --sign-in-audience AzureADMyOrg --query appId -o tsv)
az ad app update --id $appId --identifier-uris "api://$appId"
az ad sp create --id $appId    # the portal does this by itself; the CLI does not
echo "SCAN_API_AUDIENCE=api://$appId"
az account show --query tenantId -o tsv
```

## Verification

- The registration's **Overview** shows the Application ID URI, not the "Add an Application ID URI" link.
- **Enterprise applications** lists the app (its service principal exists).
- After the infra setup, upload a file in Liraspaces. It moves from "Checking for malware" to clean within seconds, and the API logs `attachment scanned`. A 401 from the scan route means the audience, tenant or principal ID does not match. Check the three settings against this page.

## Records to keep

The environment, the registration name, the client ID, the Application ID URI and the date, in the infra repository's variables for that environment. Do not record these values in this repository.

## Rollback and escalation

- Wrong values: fix the settings in the infra repository and redeploy. The registration itself can stay.
- Wrong registration: delete it under **App registrations**. The scan route then refuses every token, files stay "Could not be checked", and nothing else in Lira is affected. Then make a new one with these steps.
- Tokens refused after Microsoft changes the token format: escalate to the API maintainers (`api/src/attachments/entra-token.ts`).
