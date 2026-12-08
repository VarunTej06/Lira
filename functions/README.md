# Liraspaces Functions

One Azure Function (Node 22, Azure Functions v4 programming model, TypeScript) for the hosted edition. See ADR-0016 (`docs/00-decisions/ADR-0016-attachment-malware-scanning.md`).

## `scanResult` (Event Grid trigger)

Receives Microsoft Defender for Storage malware scanning results (`Microsoft.Security.MalwareScanningResult`) for the attachments storage account.

1. `src/event.ts` validates the event with zod and accepts only an https blob address on the configured account, in the `attachments` container, with no `..`, a decoded path of at most 1024 characters. Anything else is logged as a warning (no path) and dropped, not retried.
2. `src/verdict.ts` maps `data.scanResultType`: "No threats found" is `clean`, "Malicious" is `malicious`, anything else is `failed`.
3. A malicious blob is moved to the `quarantine` container at the same path (`src/quarantine.ts`: server-side copy, bounded wait, delete with snapshots; a blob already moved counts as done). Quarantined files are never deleted by Lira.
4. `src/notifyApi.ts` calls `POST {API_BASE_URL}/internal/attachments/scan-result` with `{ blobPath, verdict, eventId }` and a bearer token for `SCAN_API_AUDIENCE`, with a 10 second timeout. 204 is done; 404 (row gone), 400, 401 and 403 are logged and dropped; a 5xx, a network error or a timeout throws so Event Grid delivers the event again.

`blobPath` is the path inside the container, `<orgId>/<ticketId>/<uuid>`, exactly what the API stores in `attachments.blob_path`.

Logs hold the event id, the verdict and a reason; never a file name or a blob path.

## Settings

| Setting | Meaning |
|---|---|
| `ATTACHMENTS_ACCOUNT_URL` | `https://<account>.blob.core.windows.net` (https only) |
| `API_BASE_URL` | The API's address (https only) |
| `SCAN_API_AUDIENCE` | The API's Entra audience, for example `api://<client id>` |

A missing or invalid setting is logged and the invocation throws, so the event is retried and then dead-lettered. `local.settings.example.json` shows the shape; copy it to `local.settings.json` (git-ignored) and never put real values in the example.

## Azure roles it needs

- The Function's managed identity: **Storage Blob Data Contributor** on the `attachments` and `quarantine` containers (nothing wider).
- The Function's managed identity must be allowed to call the API: an app role on the API's app registration (the audience above). The API checks issuer, audience, expiry and the Function's object id.

## Commands (in `functions/`)

- `npm run build` compiles to `dist/`.
- `npm test` type-checks and runs the unit tests (no Azure needed; blob, token and fetch are injected).

Deployment pipelines come later; the infrastructure (Function App, Event Grid topic and subscription, `quarantine` container, role assignments) is set up outside this folder.
