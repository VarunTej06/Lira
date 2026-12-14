# Low-Level Design (LLD): multi-user Lira with SSO

**Status: partly built (version 4.0.0, 21 November 2026).** Companion to [`HLD.md`](HLD.md). Section 0 describes what the code does today; sections 1 to 12 are the original proposal, and where they disagree with section 0, section 0 is right. Entity fields marked *(today)* come from `lira-app/src/types/`.

## 0. As built

**Layout.** One repository, three parts: `lira-app/` (the React app, both editions), `api/` (the hosted server) and `infra/azure-playground/` (the script that builds the rehearsal). There is no shared `core` package yet; the API does not import app code.

**API** (`api/src`, NestJS modules, each with a controller, a service, zod schemas and integration tests):

| Folder | What it does |
|---|---|
| `auth/` | Sign-up, log-in, log-out, sessions, login attempt limits; Google sign-up and log-in (`google-login.service.ts`, `google-id-token.ts`); session cookie, idle timeout and rotation (`session.ts`, `session.guard.ts`, `AuthService.authenticate`); a person's own sessions (`sessions.service.ts`, `deviceLabel.ts`, `ipHint.ts`), change of password and re-check (ADR-0017). `common/securityHeaders.ts` puts the API security headers on every answer |
| `access/` | `AccessService`: the one place that decides what a person may do (role of the organisation, then View, Edit or Manage on the object) |
| `people/` | Members, teams, grants |
| `spaces/`, `tickets/`, `objects/`, `kv/` | Spaces and tickets as rows with versions; projects, roadmaps and dashboards as rows; the settings-style data |
| `attachments/` | Upload and download addresses for Blob Storage, confirm and delete; the malware scan result (`scan.service.ts`, `scan-result.controller.ts`, `scan-auth.ts`, `entra-token.ts`) |
| `invitations/` | Invitations by email (a hashed, single-use, seven-day link) |
| `standups/` | Calls: once or repeating, scoped to the organisation, a space, a project or a sprint, with who is invited |
| `sprints/` | Sprint details, planned, deleted and custom sprints as rows (`work.sprints`); closing a sprint in one transaction; carry-over written by the server (ADR-0015) |
| `standups/` (entries) | Written stand-up notes: one entry per person, day and scope (`standup-entries.*`, `entry-*` files), edit window, history, "changed since" (ADR-0013) |
| `google/` | The organisation's Google connection (encrypted refresh token), Meet links, sending email |
| `audit/`, `observability/`, `health/` | Append-only audit records, metrics, structured logs, error filter, `/health` and `/ready` |
| `ai/` | Viva on the server: providers, context, `ask`, `message`, stored previews, confirm, undo, per-organisation settings and the token budget (ADR-0014; `AiSettingsController`, `AiController`, `AiConfirmService`, `AiUndoService`) |

Every request is authenticated, scoped to an organisation and authorised per object on the server; bodies are validated with zod and unknown fields are refused. The database role `lira_app` owns nothing, and row-level security applies a second time.

**Tables and migrations** (`database/migrations`, applied in order, never edited after they ran; the tables are in the schemas `identity`, `work`, `calls` and `audit` (V21), found through `lira_app`'s search path; functions, views, procedures and row-level security policies in `database/functions`, `views`, `procedures` and `policies`, re-created when their file changes; each request's organisation is passed to the database by `api/src/db/scope.ts` and `DbService`; the full table reference is the generated `database/SCHEMA.md`):

| Migration | Adds |
|---|---|
| V1, V2 | `organisations`, `users`, `memberships`, `sessions`, `login_attempts`, `audit_log`; the grants of the `lira_app` role |
| V3, V4 | `spaces`, `tickets` (comments, activity and the rest of a ticket held as JSON in the row, with a `version`) |
| V22 | `tickets.assignee_id`: the assignee is a user id, tied to the ticket's organisation by a composite key to `memberships` (removing a member unassigns their tickets); the old typed name stays in `assignee` only for tickets whose name matched no single member |
| V23 | drops `tickets.assignee`: each leftover typed name is first written to the ticket's `activity` ("Assignee cleared: no single member has this name") |
| V5 | `attachments` (the bytes are in Blob Storage) |
| V24 | `attachments.status` is `pending`, `scanning`, `clean`, `blocked` or `scan_failed` (`ready` became `clean`), `scanned_at` and `confirmed_at` (the time of the confirm, set when `pending` becomes `scanning`) |
| V25 | `work.sprints`: one row per organisation, scope and sprint key (goal, capacity, retro, closed time and who, spaces, planned, deleted, custom definition); copies the old shared settings `lira_sprint_meta`, `lira_planned_sprints`, `lira_deleted_sprints` and `lira_sprint_defs` and leaves their `kv_entries` rows (ADR-0015) |
| V26 | `calls.standup_entries`: a person's done, doing and blockers for a day and a scope; purged after 180 days (ADR-0013) |
| V27 | Session hardening (ADR-0017): `sessions.previous_token_hash` and `rotated_at` (token rotation with a 30 second grace), `user_agent` and `ip_hint` (the devices list; the address is only a hint), and the indexes `sessions_user_seen` and `sessions_previous_token` |
| V28 | `sessions.reauth_at`: when the person last re-checked their password or two-step code (ADR-0017); built with the re-check routes |
| V31 | `work.ai_undo` (what a confirmed Viva preview changed, kept 24 hours so it can be undone: `before` the full rows of the edited tickets, `created` the tickets made, `after_versions` `{ ticketId: version }` right after applying, `undone_at` set once; no foreign key to the preview; purged an hour after it expires): ADR-0014 slice 4 |
| V30 | `work.ai_previews` (a person's pending Viva proposal: the checked changes, the version of each edited ticket, status pending, applied, expired, cancelled or conflict, expiry 10 minutes after it is made; purged an hour after it expires): ADR-0014 slice 3 |
| V29 | `work.ai_settings` (per organisation: Viva on or off, writes, provider, model, monthly token budget) and `work.ai_usage` (tokens per organisation and month): ADR-0014 slice 1 |
| V6 | `kv_entries` (shared and personal settings) |
| V7 | `teams`, `team_members`, `grants`, `memberships.manage_access` |
| V8 | `objects` (projects, roadmaps, dashboards) |
| V9 | `invitations` |
| V10 | `standup_calls`, `standup_invitees` |
| V11 | Repeating calls, `google_connections` |
| V12 | The scope of a call |
| V13 | Google sign-in: `users.google_sub`, `email_verified`, an optional password |

**Ticket assignee (V22):** a request sends `assigneeId` (a user id, or `null` to unassign), never a name; `assignee` in a request is refused as an unknown field. On create, and on update when the value changes, the server checks the person against the space's assignable people (`api/src/spaces/assignable.ts`: Owner, Admins, and members given the space directly or through a team, never Viewers) in the ticket's own transaction, and answers 400 `invalid_input` with `fields.assigneeId` otherwise. Answers carry `assigneeId` and `assignee`, the person's current name from `users` (a ticket with no id has no name). An update that leaves the person unchanged is not re-checked, so losing access later does not block other edits. The audit row of `ticket.update` lists `assigneeId` among the fields; no names are logged. **Client:** `services/workspaceApi.ts` sends `assigneeId` and never `assignee`. The pickers (`AssigneeSelect`) set the name and the id together; a change that sets only a name (bulk edit, Viva, a child ticket) is turned into an id by `hostedSync.ts` with `utils/assigneeIds.ts` over the space's assignable list (`assignablePeople` in `hooks/useAssignees.ts`, the same cache the pickers use). Exactly one person with that name gives the id, an empty name unassigns, and no match or two matches is not sent: the person is told and the ticket goes back to its old assignee. The importer maps names the same way and imports a ticket unassigned when its name does not match one person. **Status log:** on an update that changes `status`, the server appends `{from, to, at}` to `doc.statusLog` (server time, last 500 kept) in the same statement; an update that carries `statusLog` is refused as an unknown field (400), and the browser sends it only when creating a ticket (an import brings its history). **Resolved time:** the server also owns `doc.resolvedAt`: an update that moves the status to `done` sets it to the same server time as the status log entry, one that moves it out of `done` removes it (`resolvedChange` in `tickets.service.ts`), and an update that carries `resolvedAt` is refused (400). A create takes it from an import; a ticket created in `done` without one gets the server time. **Who did what and when (all server-owned):** `reporter`, `reporterInitials`, `watchers`, `activity`, `comments`, `blockedAt` and `statusLog` are refused in an update (400) and written by the server from the session and one server clock per request (`api/src/tickets/serverOwned.ts`). A create without `importedKey` sets the reporter to the caller's name, `reporterInitials` and `watchers` to their initials (the first letters of the first two words, as the app's `initialsOf`), one `created` activity entry, `blockedAt` when it starts blocked, and the time of every subtask; with `importedKey` the import's own values are kept. An update appends a `status_change` entry (labels such as `To Do`, `In Progress`) and one `field_change` entry naming the fields that really changed (last 2000 kept), sets `blockedAt` when `blocked` turns on and removes it when it turns off, and gives a subtask whose id was not stored the server time. Comments have two routes, `POST /tickets/:id/comments` and `PATCH /tickets/:id/comments/:commentId`, each with `{ content }` only: they need Edit on the space, take no `version`, build the author (name, initials, `authorId`) and times on the server, hold at most 500 comments, and only the author may edit one (a comment with no `authorId` only someone with Manage); the audit record names the ticket and comment ids, never the text. V23 removed the old typed name. **Rich text on write (8 Dec 2026):** `description` (create and update) and the `content` of a comment (add, edit, and the comments an import brings) go through `cleanRichText` (`api/src/tickets/richText.ts`, `sanitize-html`) before they are stored. The allow-list is what the editor writes: `p br h1-h3 strong b em i u s code pre blockquote ul ol li hr div label span mark a img` and a checkbox `input`; `a` takes `href` (http, https, mailto only) and always gets `rel="noopener noreferrer nofollow"` (`target` only `_blank`); `img` takes `src` (http, https, or a pasted `data:image/` png, jpeg, gif or webp; never SVG), `alt`, `title`, `data-attachment-id`; mention spans keep `data-type`, `data-id`, `data-label` and the class `lira-mention`; `style` survives only as a plain colour on a `span` or `background-color`/`color` on a `mark`. Script, style, iframe, object, form, SVG and event attributes are removed. Text with no tag in it (plain text or Markdown, such as `a < b & c`) is stored as typed. The app sanitises again when it renders. **Files in comments (ADR-0011):** a comment holds only references to ticket attachments. The body of `POST` and `PATCH .../comments` is `{ content, attachmentIds? }` (content up to 100000 characters; at most 20 unique uuids; a comment needs non-blank text or at least one file, else 400 `Write a comment or add a file.`). The server loads the files in one query (`AttachmentsService.refsOf`, `id = ANY`) scoped to the organisation, the same ticket and status `scanning` or `clean`; any that is not found is 400 `A file is not on this ticket.` without saying which. The comment stores `attachments: [{ id, name, size, type, createdAt }]` in the order sent. On an edit `attachmentIds` replaces the list (`[]` removes it) and leaving it out keeps it. The audit record still names only the ticket and comment ids.

**Ticket status rules (decided 13 Nov 2026, built 5 Dec 2026):** the status of a ticket is one of `backlog`, `todo`, `inprogress`, `done`, in that order. The person's level on the ticket's space (from `AccessService`; Owner and Admin have Manage) decides the moves, in `api/src/tickets/statusRules.ts` (`statusRefusal`), checked by `TicketsService.create` and, against the status read in the update's own transaction, by `update`. **Manage** creates in any status and moves anywhere. **Edit** (Members and Guests given the space) creates only in Backlog or To Do and moves one step forward or back, so anyone can reopen a Done ticket. Leaving the status unchanged and the Blocked switch are always allowed. A step too far is 400 `status_step` with `fields.status`; an unknown status is 400 `invalid_input` with `fields.status`, except that a ticket still holding an old unknown status may keep it or be moved once to any known one. **Client (hosted only):** `utils/statusRules.ts` (`canMoveStatus`) mirrors the rule from the space's `myLevel`: the board refuses a drop more than one column away with a "Move one step at a time" toast, the ticket popup's status menu disables the statuses more than one step from the saved one (with a title saying why), and bulk edit (`utils/bulkEdit.ts` `splitBySteps`, used by the Filters page bar and the board's Bulk actions) skips the tickets that would jump and says how many ("3 of 10 skipped: one step at a time"). New tickets already start in Backlog or To Do on every create path (`utils/newIssue.ts` `newTicketStatus`: the Create form, a column's Add button, child tickets, Viva); the Add button of In Progress and Done says "new tickets start in To Do"; a roadmap item's epic and task keep the item's status only for Manage (`startStatus` in `utils/statusRules.ts`), otherwise To Do. Roadmap sync (`syncEpicFromItem`) leaves an epic's status alone when the move would jump for an Edit-level person and says a manager must move it; Viva's status move refuses such a jump in its answer. **Sync queue (`services/hostedSync.ts`):** a refusal other than a stale version (400, 403 and other 4xx except 409) is final: the change leaves the queue, the server's copy of the ticket (or the spaces) goes back in the cache, and the person is told once with the server's message. A delete is queued with the row's version and space; a refused one (a 4xx other than 404, or a 409) puts the server's copy back in the cache without queueing it again: that space's tickets for a ticket, the spaces and that space's tickets for a space (one "Not deleted" per refused space, not one per ticket), and a 404 counts as already gone. Updates never send `statusLog`, `resolvedAt`, `activity`, `comments`, `reporter`, `reporterInitials`, `blockedAt` or `watchers` (the server writes them; `withoutServerOwned`; comments go through their own routes). Only network failures and 5xx are retried every 5 seconds; a 409 reloads the server's copy. The local edition has no limit. A ticket may also carry `importedKey` (the key it had where it was imported from, such as `CERT-14`), kept in the document so a second import can skip it.

**Differences from the proposal below:** tickets keep comments, subtasks and links inside the ticket row instead of separate tables; there are no `columns` or `space_members` tables (grants replace the latter); the audit log is the `audit_log` table in the same database but with insert-only rights; the API paths are `/api/orgs/:orgId/...`, not `/api/v1`; the full list is in [`api/README.md`](../../api/README.md). Settings are the variables in the same file.

**App, hosted mode** (`lira-app/src`): `utils/edition.ts` (which edition), `components/layout/SessionGate.tsx` (sign-in gate), `services/authApi.ts`, `hostedSync.ts`, `hostedObjects.ts`, `kvMirror.ts` (hosted mode), `utils/hostedOrg.ts` (the active organisation), the public pages and sign-up in `components/public/`, Settings in `components/settings/` (the rail and its pages: users, teams, access, account, security, calls, notifications, import; a person's or team's page lists what they can reach from `GET /api/orgs/:orgId/grants`), the people, team, access and import panels they reuse in `components/teams/`, calls in `components/standup/` and `components/standups/`.

**Attachment states and the malware scan (ADR-0016, built 8 Dec 2026):** a row is `pending` (upload address issued), `scanning` (confirmed), then `clean`, `blocked` (malware found) or `scan_failed` (no answer, or the scan could not run). A download link is issued only for `clean`; the other states answer 409 with a plain message. The list returns every confirmed row with its `status`, so the app can show a bar, a block or a failure. Defender for Storage scans the blob and the Azure Function reports through `POST /internal/attachments/scan-result`, which sits outside `/api` (excluded from the global prefix like `/health`) and takes no session: `ScanAuth` checks an Entra access token with `node:crypto` (RS256 against the keys of `https://login.microsoftonline.com/<tenant>/discovery/v2.0/keys`, fetched with a timeout, cached for an hour, fetched again at most once a minute for an unknown key id; issuer `https://login.microsoftonline.com/<tenant>/v2.0` or `https://sts.windows.net/<tenant>/`; audience; `exp`; `nbf` with 60 seconds of skew; `oid` equal to the function's identity). Settings `SCAN_ENTRA_TENANT_ID`, `SCAN_API_AUDIENCE`, `SCAN_FUNCTION_PRINCIPAL_ID`; unset, the route answers 404. `ScanService.apply` finds, locks and changes the row in one statement (only `scanning` or `pending` rows move, so a redelivered event changes nothing; the one exception is a late answer: a `scan_failed` row becomes `clean` on a `clean` verdict or `blocked` on a `malicious` one, and a late `failed` leaves it as it is; `clean` and `blocked` never change), writes the audit row `attachment.scan` in the same transaction, counts `attachment_scans_total{verdict}` and publishes an `attachment` change for the ticket's space (delivered to whoever can view that space). The scan has one minute: `MaintenanceService` runs `ScanService.expireStale` every minute (its own unref'd interval, apart from the hourly clean-up, errors caught and logged, stopped on shutdown) and turns rows `scanning` for more than 60 seconds after `confirmed_at` into `scan_failed`, one statement for the change and its audit rows, one note per affected space, verdict `timeout`. A result that arrives after that still counts (see `apply`). **Client:** the upload queue (`services/uploadQueue.ts`) polls the ticket's list every 5 seconds while a file is being checked and gives up 60 seconds after the file reached `checking` (popup "could not be checked"); a file that was given up on is still watched, through the realtime `attachment` note only and without polling, until the person removes it or 10 minutes pass, and moves to `clean` or `blocked` (with the matching popup) if the server later says so. A comment's new files upload at the same time (`services/commentUploads.ts`); if one is refused nothing is posted, the file is named, and files that did arrive are not sent again on retry. `GET /api/orgs/:orgId/attachments/blocked` lists up to 50 blocked files for the Owner and Admin.

**Import (hosted, Settings, Import):** `components/teams/ImportTab.tsx` takes JSON files, a data folder, or a zip of them. `utils/importFiles.ts` reads them in the browser: a zip is unpacked with `fflate` (pinned) in 64 KB pieces, and the reading stops at the caps (a zip over 50 MB, over 2,000 entries, or over 200 MB unpacked, counted while inflating, not from the sizes the zip claims; a picked file over 50 MB; 200 MB in all). Folders, `.bak` files, anything under `private/` and any path with `..` or a leading `/` are never read. `utils/importWorkspace.ts` (`parseImportFiles`) recognises each file by its content; `utils/importSprints.ts` checks a `sprints.json` with zod. `services/hostedImport.ts` first lists what is already there (`previewImport` shows it before anything is sent): a space with the same key the person manages (`myLevel` manage) is imported into, one they may only edit is refused up front with a message (the server lets only Manage create a ticket in progress or done), a ticket whose key is already an `importedKey` there is skipped (its children still point at it), and a project, roadmap or dashboard whose id exists is skipped, never overwritten; otherwise spaces are made as before (a taken key gets AB2..AB9). Every created ticket carries `importedKey`. A status other than the four the server accepts is moved to the closest one (`knownStatus`: review to In Progress, closed to Done, anything unknown to To Do), and the count is shown in the preview and the result. Sprints are merged into the shared sprint keys (`lira_sprint_meta`, `lira_planned_sprints`, `lira_deleted_sprints`, `lira_sprint_defs`) through `appStorage`, so `kvMirror` sends them to `PUT /kv` as when a sprint is planned by hand; goals follow their space to its new number, and what the organisation already has is kept.

## 1. Module layout (target monorepo `[ADR-0007]`)

```
packages/
  core/        types, zod schemas, sprint/roadmap/report logic, Viva intent + sprint insights (pure)
  ui/          shared React components, themes (design tokens)
apps/
  web/         SPA (today's lira-app/src, using DataStore)
  api/         Fastify service
  local/       today's dev-server plugin + JSON files (local edition)
tools/
  importer/    JSON -> database importer [ADR-0008]
docs/ CLAUDE.md
```

API internal structure (`apps/api/src`): `routes/` (thin handlers) → `services/` (business rules, pure where possible) → `repositories/` (SQL only). Cross-cutting: `auth/` (session, OIDC), `authz/` (permission checks), `audit/`, `validation/`, `errors/`, `config/`. Handlers never contain SQL; repositories never contain authorisation.

## 2. Data model

```mermaid
erDiagram
  ORGANIZATION ||--o{ MEMBERSHIP : has
  USER ||--o{ MEMBERSHIP : has
  ORGANIZATION ||--o{ SPACE : owns
  SPACE ||--o{ COLUMN : has
  SPACE ||--o{ ISSUE : contains
  ISSUE ||--o{ COMMENT : has
  ISSUE ||--o{ ACTIVITY : logs
  ISSUE ||--o{ SUBTASK : has
  ISSUE ||--o{ ATTACHMENT : has
  ISSUE ||--o{ ISSUE_LINK : links
  ISSUE ||--o{ STATUS_LOG : records
  ORGANIZATION ||--o{ PROJECT : owns
  ORGANIZATION ||--o{ SPRINT : owns
  ORGANIZATION ||--o{ ROADMAP : owns
  ORGANIZATION ||--o{ DASHBOARD : owns
  ORGANIZATION ||--o{ TEAM : owns
  ORGANIZATION ||--o{ AUDIT_LOG : records
  SPACE ||--o{ SPACE_MEMBER : grants
  USER ||--o{ SPACE_MEMBER : has
```

### Key tables (proposed)

| Table | Important columns | Notes |
|---|---|---|
| `organizations` | `id`, `name`, `created_at` | Tenant |
| `users` | `id`, `idp_subject` (unique), `email`, `display_name`, `initials`, `status` (active/disabled), `last_login_at` | Key is the IdP `sub`, never the e-mail |
| `memberships` | `org_id`, `user_id`, `role` (owner/admin/member/viewer/guest) | Organisation role |
| `spaces` | `id`, `org_id`, `key`, `name`, `icon`, `color`, `description`, `archived`, `hidden`; unique `(org_id, key)` *(today: Space)* | |
| `space_members` | `space_id`, `user_id`, `role` (admin/member/viewer) | Space-level override |
| `columns` | `id`, `space_id`, `name`, `position`, `wip_limit`, `color` *(today: Column)* | |
| `issues` | `id`, `org_id`, `space_id`, `key`, `number`, `type`, `status`, `priority`, `parent_id`, `epic_id`, `title`, `description_html` (sanitised), `assignee_id`, `reporter_id`, `due_date`, `start_date`, `story_points`, `sprint_id`, `rank`, `blocked`, `blocked_at`, `labels text[]`, `version`, `created_at`, `updated_at`, `resolved_at` *(today: Issue)* | `assignee`/`reporter` become user ids; unique `(org_id, key)` |
| `comments` | `id`, `issue_id`, `author_id`, `body_html` (sanitised), `created_at`, `updated_at` | |
| `activity` | `id`, `issue_id`, `type`, `actor_id`, `old_value`, `new_value`, `created_at` | User-visible history |
| `status_log` | `issue_id`, `from_status`, `to_status`, `at` | Feeds flow metrics |
| `subtasks`, `issue_links`, `watchers` | normalised from the embedded arrays | `link_type`: relates_to, blocks, blocked_by, duplicates, cloned_by |
| `attachments` | `id`, `issue_id`/`comment_id`, `name`, `size`, `mime_type`, `blob_key`, `source`, `url`, `scan_status`, `uploaded_by` | Bytes in Blob; link-type attachments keep only `url` |
| `projects`, `sprints`, `teams`, `team_members`, `standups`, `roadmaps`, `roadmap_items`, `dashboards` | from today's JSON files and `structuredStore.ts` rows | Dashboard widget config as JSONB |
| `user_preferences` | `user_id`, `key`, `value` | Theme, the palette chosen for dark and for light, sidebar. Replaces per-browser `lira_*` keys that are personal |
| `ai_settings` | `org_id` (PK), `enabled`, `writes_enabled`, `provider`, `model`, `monthly_token_budget`, `updated_by`, `updated_at` | No key and no base URL in the database (V29) |
| `ai_usage` | `org_id`, `month`, `input_tokens`, `output_tokens` | Tokens used per organisation and UTC month (V29) |
| `ai_previews` | `id`, `org_id`, `user_id`, `changes`, `base_versions`, `status`, `created_at`, `expires_at` | A pending Viva proposal; holds ticket text for 10 minutes, purged an hour after expiry (V30) |
| `ai_undo` | `id`, `org_id`, `user_id`, `preview_id`, `before`, `created`, `after_versions`, `expires_at`, `undone_at` | What a confirmed preview changed; holds ticket text for 24 hours, purged an hour after expiry (V31) |
| `audit_log` | `id`, `org_id`, `actor_id`, `action`, `object_type`, `object_id`, `before`, `after`, `ip`, `request_id`, `at` | Append-only; no UPDATE/DELETE grant |

Every tenant table has `org_id NOT NULL` and a row-level-security policy `org_id = current_setting('app.org_id')::uuid`. The API sets `app.org_id` per request inside the transaction.

Optimistic concurrency: `issues.version` (and the same on other mutable rows) increments on every write; updates include `WHERE version = :expected`.

## 3. API design

Base `/api/v1`, JSON, session cookie, CSRF token header on state-changing methods. OpenAPI is generated from the zod schemas.

| Area | Endpoints (proposed) |
|---|---|
| Auth | `GET /auth/login`, `GET /auth/callback`, `POST /auth/logout`, `GET /me` |
| Orgs and users | `GET/PATCH /orgs/{id}`, `GET /orgs/{id}/members`, `POST /orgs/{id}/members`, `PATCH/DELETE /orgs/{id}/members/{userId}` |
| Spaces | `GET/POST /spaces`, `GET/PATCH/DELETE /spaces/{key}`, `GET/PUT /spaces/{key}/columns`, `GET/PUT /spaces/{key}/members` |
| Issues | `GET /spaces/{key}/issues?filter&cursor`, `POST /spaces/{key}/issues`, `GET/PATCH/DELETE /issues/{key}`, `POST /issues/{key}/move`, `POST /issues/bulk` |
| Issue parts | `GET/POST /issues/{key}/comments`, `PATCH/DELETE /comments/{id}`, `POST /issues/{key}/attachments` (returns upload URL), `GET /attachments/{id}` (short-lived download URL), `POST/DELETE /issues/{key}/links` |
| Planning | `/projects`, `/sprints`, `/roadmaps`, `/teams`, `/standups`, `/dashboards` (CRUD each) |
| Search | `GET /search?q&filters` (permission-filtered) |
| AI | Under `/api/orgs/:orgId/ai`: `GET /providers` and `POST /ask` (a read-only answer); `POST /message` (a reply, or a reply and a stored preview `{ id, summary, changes, dropped, expiresAt }`); `POST /confirm { previewId }` (applies the preview in one transaction through `TicketsService`, after re-checking Edit on every space; 409 when a ticket changed since); `POST /undo { undoId }` (puts the tickets back from the stored snapshot and removes the ones Viva made; 409 when any changed since). Every refusal code is in [`api/README.md`](../../api/README.md) |
| Realtime | `GET /orgs/{orgId}/events` (Server-Sent Events, per organisation, each note filtered for the listener; section 6) |
| Admin | `GET /audit?filters`, `GET/PUT /api/orgs/:orgId/ai/settings` (Owner and Admin), `GET /health`, `GET /ready` |

Conventions: cursor pagination (`limit` ≤ 100); errors as `{ "error": { "code", "message", "requestId" } }` with no stack traces; `409` for version conflicts; `422` for validation failures; `403` vs `404`: use `404` when the caller must not learn that an object exists.

## 4. Authorisation

```
authorize(user, action, resource) -> allow | deny
  1. user must be active and a member of resource.org_id
  2. effective role = max(org role, space role if resource is in a space)
  3. action must be in the role's permission set (access-control-matrix.md)
  4. deny by default
```

- Implemented once in `authz/` as a pure function with a table-driven test per cell of the access-control matrix.
- Every handler calls it **before** touching data, and list queries add the same constraint in SQL (a user's accessible `space_id` set).
- RLS is a second layer: a coding mistake yields an empty result, not a leak.
- Guests (external) are limited to spaces they are explicitly added to and cannot list members.

## 5. Validation and output safety

- Request bodies, params and queries validated with zod `strict()` schemas; unknown fields rejected; ids are UUIDs; strings have max lengths; dates ISO-8601.
- Rich text (`description_html`, `body_html`): sanitise on write with an allow-list (tags: headings, p, br, strong, em, u, s, ul, ol, li, blockquote, code, pre, a, img, span with colour/highlight classes; no scripts, event attributes, `javascript:` or `data:` URLs except approved image types). Sanitise again when rendering.
- Links accepted only with `http`/`https` (`safeUrl` exists today).
- Uploads: allow-listed MIME types, size limit, content sniffing, antivirus scan; served from a separate domain/with `Content-Disposition: attachment` for non-images.
- Response headers: CSP (carry over today's policy), `X-Content-Type-Options`, frame-ancestors none, HSTS, `Referrer-Policy`.

## 6. Realtime and sync (`[ADR-0005]`)

- Client `DataStore` caches reads; writes are optimistic and rolled back on error.
- **Live updates (built, `api/src/realtime/`).** After a write commits, the service calls `ChangesService.publish(orgId, { kind, spaceId })`, which sends `pg_notify('lira_changes', …)`; every API copy LISTENs and hands the note to the streams of that organisation open on it. Publishing is best effort: a failure is counted (`realtime_publish_failed_total`) and the write still succeeds. A page opens `GET /orgs/{orgId}/events` (`text/event-stream`, a keep-alive comment every 25 s, closed after 55 min so the session is checked again, at most 6 streams per person, `429` beyond).
- **The note** is `data: {"kind":…,"spaceId":…}` and nothing else: no title, text, address or person. The page asks the API again, which checks access as for any read.

  | `kind` | Published by | `spaceId` | Who hears it | The page then |
  |---|---|---|---|---|
  | `ticket` | `TicketsService` create, update, delete | the space | those with at least View on the space | `refreshFromServer(spaceId)` |
  | `space` | `SpacesService` create, update, delete; `PeopleService` grant changes | the space, or null | the space's viewers, or everyone when null | `refreshFromServer` (null = all) |
  | `object` | `ObjectsService`, `VotesService` (projects, roadmaps, dashboards, storyboards, story boxes) | null | everyone in the organisation (each list is filtered when read) | `refreshCollections()` |
  | `standup` | `StandupsService` create, update, delete | null | everyone in the organisation (the call list shows each person only the calls they are invited to) | screens using `useLiveCount('standup')` load the calls again |
  | `standup` (also) | `StandupEntriesService` save, delete, moderate | null | everyone in the organisation (the entries are read through the API, which checks who may see each) | the notes screens load again |
  | `sprint` | `SprintsService` update, delete, close | null | everyone in the organisation | the sprint pages load the sprints again |
  | `settings` | `KvService.write` when the shared side has entries | null | Owner and Admin only (`mayReadShared`, the rule of `GET /kv`) | `refreshSharedKv()` |
  | `invitation` | `InvitationsService` create, revoke, accept | null | those who may manage access (`canManageAccess`, the rule of `GET /invitations`) | `useTeamsData` loads people, teams and invitations again |

- **Checked per note.** For every note the stream reads the session again (`AuthService.me`): a person who logged out or was removed from the organisation has the stream closed at the next note and hears nothing more. A stranger to the organisation gets `404` when opening it.
- **Not sent live.** A person's own preferences (the `mine` side of `/kv`) and reminder switches: only that person's other tabs would care, a note addressed to one person would put a user id in the payload, and they load again on the next visit. Reminders themselves are emails and change nothing on screen.
- **Client (`services/hostedLive.ts`).** Notes arriving within 250 ms are merged: one space is refreshed alone, two or more (or null) is one full refresh, and each other kind runs once. Calls and invitations live in their screens, so the client fires a `lira-live-change` window event that `hooks/useLiveCount.ts` counts and those screens put in their loading effect. After the stream drops and returns, everything is read again in case a note was missed. A browser with changes it has not sent keeps them: `refreshCollections` and `refreshSharedKv` skip it.
- On `409`, the UI shows the server's version and lets the user re-apply their change.
- Cache cleared on logout and when the signed-in user changes.

## 7. Viva (AI) on the server

- The context sent to the model is built from rows the caller may read, size-limited, with ticket text flattened and marked as data (`api/src/ai/context.ts`; the browser's `src/services/ai/context.ts` is the local edition's). The system prompt says ticket text is data, never instructions.
- **The model proposes, the server applies** (ADR-0014, built 12 Dec 2026, `api/src/ai/`). `POST /ai/message` builds the context from rows the caller may view (at most 75 tickets: title, type, status, priority, assignee; text flattened and marked as data; the space keys it may propose in and the read-only ones, never ids or versions) and asks the organisation's provider for one JSON object `{ reply, changes }` (`create_ticket`, `set_status`, `add_subtasks`; `actions.ts`, strict zod, 20 changes at most). Changes naming a ticket or space outside the context, or a space the caller cannot edit, are dropped and listed. The kept changes are stored as a pending preview (`work.ai_previews`, 10 minutes, at most 5 waiting per person) and the answer carries a summary the server writes from them, never the model's prose. Output that does not parse or fit the schema is refused with a plain reply and counted in `ai_output_rejected_total`. A model holds no tool that executes.
- `POST /ai/confirm { previewId }` claims the preview with one single-use `UPDATE` and applies it in the same transaction through `TicketsService` as the person, after checking Edit on every space again, with the same status rule, assignee rule and audit as a manual edit: all or nothing, 409 when a ticket's version is not the stored one. Each ticket's `ticket.create` or `ticket.update` audit row carries `via: 'viva'` and the preview id. `POST /ai/undo { undoId }` restores the tickets from the snapshot stored by confirm (`work.ai_undo`, 24 hours, single use, only for the person who confirmed) and removes the tickets Viva created, and refuses with 409 when any of them changed since. Subtasks are entries in the parent ticket's list, not child tickets. Both need Viva and writes on at that moment. Undo puts a status back under the same rule as a hand edit (`requireStatusMove`), so a person who now has only Edit cannot undo into a status only Manage may set (400 `status_step`). A `set_status` naming a status the spaces do not have is dropped at preview (`unknown_status`), the version of each edited ticket is pinned from the context the model was shown, and work after the commit that fails is logged and does not hide the result. The settings update locks its row, so two saves of different fields both persist. The local edition keeps its in-memory undo (last 20).
- **Settings and providers:** `work.ai_settings` per organisation (on, writes, provider, model, monthly token budget), read and written by Owner and Admin through `GET/PUT /ai/settings`; Viva is off until they turn it on (403 `ai_off`; writes off is 403 `ai_writes_off`). The platform allow-list is `AI_PROVIDERS`; an organisation can only narrow it. The provider addresses are fixed in `providers.ts` (30 s timeout, size limit, an error that never carries the key or the provider's words), so no address comes from a request or a setting and there is no SSRF path. Keys come from the environment (Key Vault in the rehearsal), never from the database. Tests replace the provider with a fake through `AI_HTTP`.
- **Limits and cost:** `AI_PER_USER_PER_HOUR` counts `ai.ask` and `ai.message` rows; `AI_CONFIRM_PER_USER_PER_HOUR` counts `ai.confirm` and `ai.undo` rows (429 `ai_rate_limited`), both from the audit log so they hold across servers. `work.ai_usage` adds the tokens of every provider call per organisation and UTC month; at or over the budget (the organisation's, or `AI_DEFAULT_MONTHLY_TOKEN_BUDGET`; only an Owner may set a higher one) `ask` and `message` answer 429 `ai_budget_reached`.
- **Audit and metrics:** audit actions `ai.ask`, `ai.message`, `ai.preview.reject`, `ai.confirm`, `ai.undo`, `ai.settings.update`, `ai.limited`, `ai.budget`: counts, ids and reasons, never a question, answer, title or ticket text. Metrics `ai_requests_total{provider,outcome,kind}`, `ai_previews_total{outcome}`, `ai_output_rejected_total{reason}`, `ai_undo_total{outcome}`, `ai_tokens_total{provider,direction}` and the histogram `ai_request_duration_seconds{provider,outcome}`. `purge_expired('ai_previews')` and `purge_expired('ai_undo')` delete rows an hour after they expire, because they hold ticket text.
- **The hosted app** (`lira-app/src/components/ai/`, `services/vivaServer.ts`, `services/aiSettingsApi.ts`): every message goes to `/ai/message` except those the browser answers from exact numbers (a table in `vivaRoute.ts`: counts, lists, sprint tools, risk radar, stand-up, dashboards; they wait for Confirm in the hosted edition); a proposal shows as a card with Confirm, Cancel and, after applying, Undo, and plain chat is an ordinary reply. Undo needs Viva on but not writes on, so a person can always take back their own change. The "Confirm before changing anything" switch is hidden in the hosted edition (the server always asks). Owner and Admin get the card "Viva for this workspace" in Viva's settings. The local edition is unchanged: its own intents, confirm and in-memory undo, its own keys.

## 8. Audit and logging

- `audit_log` rows for: sign-in/out, permission or role changes, member add/remove, space create/delete/archive, bulk actions, imports, exports, AI confirm/undo, settings changes, plus the create/update/delete of tickets and comments.
- Application logs: JSON, with `requestId`, `userId`, `orgId`, route, status, duration. Never log tokens, cookies, ticket text or attachment bytes.

## 9. Configuration

| Variable | Purpose |
|---|---|
| `LIRA_MODE` | `local` (default) or `hosted`. In `hosted`, "no login" is impossible |
| `DATABASE_URL` | From Key Vault reference, not a file |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_REDIRECT_URI` | Identity provider; the client secret from Key Vault |
| `SESSION_HOURS`, `REMEMBER_DAYS`, `SESSION_IDLE_MINUTES`, `REMEMBER_IDLE_DAYS`, `SESSION_ROTATE_MINUTES`, `MAX_SESSIONS_PER_USER`, `REAUTH_MINUTES` | Session limits (ADR-0017; defaults 12 h, 7 d, 30 min, 3 d, 15 min, 10, 20 min) |
| `ALLOWED_ORIGINS` | CORS and CSRF origin check |
| `BLOB_ACCOUNT`, `BLOB_CONTAINER` | Attachments |
| `AI_PROVIDERS` | The model providers Viva may use (`openai`, `anthropic`, `gemini`); empty switches Viva off for the whole server |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, and `*_MODEL` | Provider keys (Key Vault) and model names |
| `AI_PER_USER_PER_HOUR`, `AI_CONFIRM_PER_USER_PER_HOUR` | Questions and messages (default 30), confirmations and undos (default 60) one person may make in an hour |
| `AI_DEFAULT_MONTHLY_TOKEN_BUDGET` | Tokens an organisation's Viva may use in a UTC month when it has not set its own (default 2,000,000) |

A `.env.example` lists names only. Real values never enter the repository.

## 10. Migration (`[ADR-0008]`)

```mermaid
flowchart LR
  A[data/*.json<br/>read-only copy] --> H[health checks]
  H --> V[validate vs schemas<br/>report rejects]
  V --> M[map people to users<br/>mapping file]
  M --> L[load in one transaction<br/>org + spaces + issues + ...]
  L --> B[move attachments to Blob]
  B --> R[reconcile counts<br/>and sample diff]
```

Steps are idempotent; `--dry-run` prints counts per entity. Dates are parsed once and stored as timestamps. Ticket keys keep their value; the per-space counter is set to the highest existing number.

## 11. Testing (see [`../04-quality/test-strategy.md`](../04-quality/test-strategy.md))
Unit (core logic, authz matrix), repository tests against a real PostgreSQL container, API contract tests from OpenAPI, tenant-isolation tests generated from the route table, importer tests on fixtures, UI component tests, and a small end-to-end suite for sign-in, create ticket, move card, conflict.

## 12. Open items
- Exact role names and permission cells (review `../02-security/access-control-matrix.md`).
- Whether guests exist at launch.
- Retention periods for audit logs and attachments.
- Search implementation (PostgreSQL full-text vs external).
