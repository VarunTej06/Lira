# Liraspaces Functions

One Azure Function (Node 22, Azure Functions v4 programming model, TypeScript) for the hosted edition. See ADR-0016 (`docs/00-decisions/ADR-0016-attachment-malware-scanning.md`).

## `scanResult` (storage queue trigger)

Receives Microsoft Defender for Storage malware scanning results (`Microsoft.Security.MalwareScanningResult`) for the attachments storage account. The Function App is private (no public inbound), and Event Grid cannot push to a private endpoint, so the path is: Defender for Storage, Event Grid topic, an Event Grid subscription whose destination is the storage queue `scan-results` (written with Event Grid's managed identity), and the Function, which reads the queue from inside the network (`app.storageQueue`, connection `ScanQueue`).

1. `src/queueMessage.ts` takes the queue message: Event Grid writes one event as JSON text, and the trigger hands the Function an object. A JSON string, base64 of JSON and an array of exactly one event are accepted too. Anything else (empty, not JSON, several events) is logged as a warning without its content and dropped, not retried. `host.json` sets `messageEncoding` to `none` because Event Grid writes plain text, not base64.

2. `src/event.ts` validates the event with zod and accepts only an https blob address on the configured account, in the `attachments` container, with no `..`, a decoded path of at most 1024 characters. Anything else is logged as a warning (no path) and dropped, not retried.
3. `src/verdict.ts` maps `data.scanResultType`: "No threats found" is `clean`, "Malicious" is `malicious`, anything else is `failed`.
4. A malicious blob is moved to the `quarantine` container at the same path (`src/quarantine.ts`: server-side copy, bounded wait, delete with snapshots; a blob already moved counts as done). Quarantined files are never deleted by Lira.
5. `src/notifyApi.ts` calls `POST {API_BASE_URL}/internal/attachments/scan-result` with `{ blobPath, verdict, eventId }` and a bearer token for `SCAN_API_AUDIENCE`, with a 10 second timeout. 204 is done; 404 (row gone), 400, 401 and 403 are logged and dropped; a 5xx, a network error, a timeout, missing settings or a failed quarantine throws, so the queue delivers the message again (after `visibilityTimeout`, 5 seconds). After `maxDequeueCount` (5) attempts the runtime moves the message to `scan-results-poison`. Foreign or invalid events and the dropped statuses are not thrown: they would only end in the poison queue.

`blobPath` is the path inside the container, `<orgId>/<ticketId>/<uuid>`, exactly what the API stores in `attachments.blob_path`.

Logs hold the event id, the verdict and a reason; never a file name or a blob path.

## Settings

| Setting | Meaning |
|---|---|
| `ATTACHMENTS_ACCOUNT_URL` | `https://<account>.blob.core.windows.net` (https only) |
| `API_BASE_URL` | The API's address (https only) |
| `SCAN_API_AUDIENCE` | The API's Application ID URI in Entra, for example `api://<client id>`: the name the Function asks Entra for a token for. It must equal the API's `SCAN_API_AUDIENCE`. Why it exists: [malware-scanning.md, section 6](../docs/01-architecture/malware-scanning.md#6-the-application-id-uri-what-it-is-and-why-we-need-it) |
| `ScanQueue__queueServiceUri` | `https://<account>.queue.core.windows.net`: the identity-based connection to the queue account, read by the runtime (not by `src/config.ts`). No connection string. Locally, set `ScanQueue` to `UseDevelopmentStorage=true` instead |

`host.json` `extensions.queues`: `messageEncoding` `none`, `maxDequeueCount` 5, `visibilityTimeout` 5 seconds (a retry well inside the one-minute target), `batchSize` 16.

A missing or invalid setting is logged and the invocation throws, so the message is retried and then moved to the poison queue. `local.settings.example.json` shows the shape; copy it to `local.settings.json` (git-ignored) and never put real values in the example.

## Azure roles it needs

- The Function's managed identity: **Storage Blob Data Contributor** on the `attachments` and `quarantine` containers (nothing wider).
- The Function's managed identity: **Storage Queue Data Reader** and **Storage Queue Data Message Processor** on the `scan-results` queue (what Microsoft lists for the queue trigger), and **Storage Queue Data Message Sender** on `scan-results-poison`, created beforehand, so the runtime can park failed messages.
- Event Grid's managed identity (system-assigned, on the subscription): **Storage Queue Data Message Sender** on the `scan-results` queue. With a storage firewall, "Allow Azure services on the trusted service list" must be on and only a system-assigned identity works.
- The Function's managed identity must be allowed to call the API: an app role on the API's app registration (the audience above). The API checks issuer, audience, expiry and the Function's object id.

## Commands (in `functions/`)

- `npm run build` compiles to `dist/`.
- `npm test` type-checks and runs the unit tests (no Azure needed; blob, token and fetch are injected).

How this Function fits into the whole scan flow: [docs/01-architecture/malware-scanning.md](../docs/01-architecture/malware-scanning.md). Not deployed yet. The deploy pipeline is planned with the owner (from 11 Dec 2026); the infrastructure (Function App, Event Grid topic and subscription with a storage queue destination, the `scan-results` and `scan-results-poison` queues, `quarantine` container, role assignments) is set up outside this folder.
