# ADR-0013: Written (asynchronous) stand-ups

- **Status:** Accepted; built 11 Dec 2026
- **Date proposed:** 2026-12-05
- **Date decided:** 5 Dec 2026 (the owner accepted every recommendation)
- **Decision owner:** product owner
- **Reviewers:** API and app maintainers; security review (personal data, new table)

Every choice the owner settled is marked **Decided:**; the owner took the recommendation each time, and the alternatives are kept for the record. Built on 11 Dec 2026; see "Built" below for what differs.

## Built (11 Dec 2026)

- **Table:** `calls.standup_entries`, migration [V26](../../database/migrations/V26__standup_entries.sql).
- **Routes** ([`api/src/standups/`](../../api/src/standups/), the `standup-entries.*` and `entry-*` files): `GET /api/orgs/:orgId/standup-entries`, `GET .../history`, `GET .../changes`, `PUT` and `DELETE .../mine`, and `DELETE .../:id` for moderation by Owner and Admin.
- **Edit window:** from two days before to one day after the server's UTC date, on save and on delete (so a writer's own today and yesterday, anywhere from UTC-12 to UTC+14, are always inside; one west of UTC can still edit yesterday after the UTC date rolls over).
- **Sprint scope:** `sprint:KEY:all` is readable by every member but a Guest; `sprint:KEY:N` (one space) needs View on space N, and is "not found" (404) when the space is missing or not viewable, for read, history, changes and write. "Changed since" for a past day lists only moves made up to the end of that day.
- **Who:** a Viewer may write; a Guest may only read, and only the notes of a space, project or one-space sprint they may view. The organisation notes and `sprint:KEY:all` are "not found" (404) for a Guest, for read, history, changes and write (owner, 12 Dec 2026), and the app shows a Guest no Notes tab there.
- **Retention:** entries older than 180 days are purged (`database/procedures/purge_expired.sql` and the CLEAN list of the maintenance job).
- **Around it:** audit records `standup.entry.save`, `standup.entry.delete` and `standup.entry.moderate` (never the text), metrics `standup_entry_writes_total` and `standup_entry_reads_total`, live note of kind `standup`.
- **App:** `components/standups/StandupNotes.tsx`, `StandupEntryForm.tsx`, `useStandupEntries.ts` and `utils/standupEntries.ts` in `lira-app/src`, a Notes tab in `components/standup/HostedCallsModal.tsx` and a "Stand-up notes" tab on the Calls page (Calls stays the first and the default tab; both places share `components/common/TabBar.tsx`). The "Not written yet" line shows only to Owner and Admin (it uses the existing audience list).
- **Not built:** "Download my data". No export exists in `api/` yet.

## Context

Today a stand-up in the hosted edition is only a **call**: a time, a link and who is invited.

- Tables: `calls.standup_calls` and `calls.standup_invitees` ([V10](../../database/migrations/V10__standup_calls.sql)), repeats and the Google connection ([V11](../../database/migrations/V11__standup_repeat_and_google.sql)), and the scope of a call: the whole organisation, a space, a project or a sprint (`scope_type`, `scope_id`, `scope_name`, [V12](../../database/migrations/V12__call_scope.sql)). V21 moved them to the `calls` schema ([V21](../../database/migrations/V21__schemas.sql)).
- Row-level security: every table with an `org_id` has the `tenant` policy using `identity.can_see_org(org_id)` ([policies/tenant_isolation.sql](../../database/policies/tenant_isolation.sql), [functions/can_see_org.sql](../../database/functions/can_see_org.sql)); `database.units.test.ts` fails when a new table with an `org_id` has no policy.
- API: [`api/src/standups/`](../../api/src/standups/) (`GET/POST/PATCH/DELETE /api/orgs/:orgId/standups`, `GET .../standups/audience`). Owner and Admin schedule calls; everyone else sees only the calls they are invited to, directly or through a team. Writes are audited (`standup.create|update|delete`) and counted (`standup_writes_total`).
- App: the Calls page in [`lira-app/src/components/standups/`](../../lira-app/src/components/standups/) (`StandupsPage.tsx`, `StandupForm.tsx`, `useStandupsLoad.ts`).
- Live updates: [`api/src/realtime/`](../../api/src/realtime/) sends a short "something changed" note (`Change.kind`: `ticket`, `space`, `object`; no text) over server-sent events; the page asks the API again.
- Ticket history: a ticket's `statusLog` (`{ from, to, at }[]`) is part of the ticket document. Since 6 Dec 2026 **the server writes it** when a ticket's status changes (`api/src/tickets/tickets.service.ts`, server time, last 500 entries) and an update that carries it is refused; only a create (an import, [`api/src/tickets/schemas.ts`](../../api/src/tickets/schemas.ts)) may bring history. Since 7 Dec 2026 the server also writes the ticket's `resolvedAt` (when it reached done) with the same clock. It still has no actor. A ticket's assignee is a user id (`assignee_id`, migration V22, merged 5 Dec 2026), checked by the server against the people who may be assigned in the space.

Nobody can write what they did, what they will do and what blocks them, so a team in several time zones cannot hold a stand-up without a call. The owner's rules that apply: schemas at every layer (rule 7), audit (8), instrumentation (9), unit tests with every new thing (2), UI decided first with reference screens (3), own palette (4), and the secure-coding standard (6).

## Options considered

| Option | Pros | Cons |
|---|---|---|
| 1. A `standup_entries` table: one row per person, scope and day (done, doing, blockers) | Simple to query, to scope by organisation and to protect with the existing policy; history is a date range; each person owns their row | A new table holding personal text, so retention and access must be decided |
| 2. Entries as a JSON list inside `standup_calls` | No new table | Many writers on one row (lost updates); a stand-up without a call has nowhere to live; history and per-person rules become hard |
| 3. Entries as ticket comments on a "stand-up" ticket | Reuses tickets, comments and audit | Clutters boards and search; ticket permissions are not stand-up permissions; no per-day structure |
| 4. Keep stand-ups as calls only | Nothing to build | The need stays unmet |

## Decision

(Blank while Proposed.)

## Recommendation

Option 1: a `calls.standup_entries` table scoped exactly as calls are scoped (organisation, space, project or sprint), where each member writes only their own entry for a day and readers are those who may see that scope. "Changed since yesterday" is shown beside each entry, first from the ticket documents' `statusLog` and labelled as such, later from a status history the server writes itself.

## Proposal in detail

### Table (migration, next free number at build time; V22 is the assignee change)

```sql
CREATE TABLE calls.standup_entries (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL REFERENCES identity.organisations(id) ON DELETE CASCADE,
  scope_type text NOT NULL CHECK (scope_type IN ('org','space','project','sprint')),
  scope_id   text NOT NULL DEFAULT '' CHECK (length(scope_id) <= 80),
  user_id    uuid NOT NULL REFERENCES identity.users(id) ON DELETE CASCADE,
  day        date NOT NULL,
  done       text NOT NULL DEFAULT '' CHECK (length(done) <= 2000),
  doing      text NOT NULL DEFAULT '' CHECK (length(doing) <= 2000),
  blockers   text NOT NULL DEFAULT '' CHECK (length(blockers) <= 2000),
  version    integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT standup_entry_scope_needs_id CHECK ((scope_type = 'org') = (scope_id = '')),
  CONSTRAINT standup_entry_not_empty CHECK (length(done) + length(doing) + length(blockers) > 0),
  UNIQUE (org_id, scope_type, scope_id, user_id, day)
);
CREATE INDEX standup_entries_scope_day ON calls.standup_entries (org_id, scope_type, scope_id, day);
GRANT SELECT, INSERT, UPDATE, DELETE ON calls.standup_entries TO lira_app;
```

- The scope columns and their checks copy V12, so a stand-up note and a call for the same thing share one key (`scope_type`, `scope_id`). No `scope_name`: the name is read from the scope itself, so a renamed space is not left stale.
- Row-level security: the same three lines as every other table, added to `database/policies/tenant_isolation.sql` in the same change (`ENABLE ROW LEVEL SECURITY`, `DROP POLICY IF EXISTS tenant`, `CREATE POLICY tenant ... identity.can_see_org(org_id)`).
- `version` gives optimistic concurrency (two tabs of the same person): a stale save gets 409, as tickets do.
- Text is **plain text**, rendered as text (no rich text, so nothing to sanitise into HTML; links are shown as text, or through `safeUrl` if made clickable).

**Decided (as recommended):** what a "day" is: the writer's own calendar date, sent by the app and accepted only if it is today or yesterday in some time zone (server UTC date plus or minus one day). Alternatives: the call's time zone (`standup_calls.time_zone`), which needs a call to exist for the scope; or the organisation's time zone, which does not exist yet.

**Decided (as recommended):** how long an entry can be changed: the person may change or delete their entry until the end of the next day, then it is read-only history. Alternatives: always editable; editable only on its own day.

### Who writes and who reads

- **Writes:** each member writes, changes and deletes only their own entry. `user_id` always comes from the session, never from the body, and every write statement has `WHERE org_id = $1 AND user_id = $2`. Writing needs the person to be able to read the scope (below).
- **Reads:** see the decision below. A scope the caller cannot see is 404, never 403 (the LLD rule: do not reveal that it exists).

**Decided (as recommended):** who may read a scope's entries: anyone who may view the scope, using `AccessService` as everywhere else: the organisation scope is every member; a space or project needs View on it; a sprint is not an object the server knows (its scope id looks like `sprint:2026-11:all` and spans spaces, see `useCallScopeChoices.ts`), so a sprint scope is readable by every member of the organisation, while its "changed since" list still shows only tickets the reader may view. Alternative: only the people invited to a call with that scope, plus Owner and Admin (the rule `StandupsService.list` uses), which hides notes from people who can see the work but are not in the call and needs a call to exist first.

**Decided (owner, 12 Dec 2026, after the security review):** a Guest is invited to particular spaces, so the organisation scope and a sprint for all spaces are not theirs: both are 404 for a Guest.

**Decided (as recommended):** whether a Viewer or Guest may write an entry: Viewer yes (writing about one's own day changes no work item), Guest no. Alternative: Member and above only, following "Edit" in the access-control matrix.

**Decided (as recommended):** whether an Owner or Admin may delete someone else's entry (moderation): delete only, never edit, and audited with the actor. Alternative: no moderation; the writer alone controls the entry.

### API (new controller `orgs/:orgId/standup-entries`, beside `standups/` so it does not collide with `standups/:id`)

| Route | Body or query | Answer |
|---|---|---|
| `GET /api/orgs/:orgId/standup-entries?scopeType&scopeId&day` | query | Every visible entry of that scope and day: `{ entries: [{ id, userId, name, day, done, doing, blockers, version, updatedAt, mine }] }` |
| `GET /api/orgs/:orgId/standup-entries/history?scopeType&scopeId&from&to&userId?&cursor?` | query, `to - from` at most 31 days, `limit` at most 100 | Past entries, newest first, cursor-paginated |
| `PUT /api/orgs/:orgId/standup-entries/mine` | `{ scopeType, scopeId, day, done, doing, blockers, version? }` | The saved entry. Creates on first save (no `version`), updates when `version` matches, 409 otherwise |
| `DELETE /api/orgs/:orgId/standup-entries/mine` | `{ scopeType, scopeId, day, version }` | 204 |
| `GET /api/orgs/:orgId/standup-entries/changes?scopeType&scopeId&day` | query | Per person: tickets whose status changed since the previous working day (below) |

zod schemas (`api/src/standups/entry-schemas.ts`), all `z.strictObject` so unknown fields are refused, reusing `SCOPES` and the `scopeId` rule from `standups/schemas.ts`:

```ts
const note = z.string().trim().max(2000, 'Use at most 2000 characters.');
const scope = { scopeType: z.enum(SCOPES), scopeId: scopeId.optional() };   // checkScope as for calls
export const saveEntrySchema = z.strictObject({ ...scope, day: z.iso.date(), done: note, doing: note, blockers: note,
  version: z.number().int().positive().optional() })
  .refine(v => v.done || v.doing || v.blockers, { message: 'Write at least one of the three.' })
  .superRefine(checkScope).superRefine(checkDayWindow);
export const deleteEntrySchema = z.strictObject({ ...scope, day: z.iso.date(), version: z.number().int().positive() }).superRefine(checkScope);
export const listEntriesQuery = z.strictObject({ ...scope, day: z.iso.date() }).superRefine(checkScope);
export const historyQuery = z.strictObject({ ...scope, from: z.iso.date(), to: z.iso.date(), userId: z.uuid().optional(),
  cursor: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(100).optional() })
  .superRefine(checkScope).superRefine(checkRangeAtMost31Days);
```

The general body limit (16 KB) already covers three 2000-character fields.

### History

`history` reads a date range for one scope, optionally one person. The page shows a day picker and "previous day" and "next day" buttons; a person's own history is the same call with `userId` set to themselves. Reads are not audited one by one (they are counted in metrics), as with other reads.

### "Changed since yesterday"

For each person who wrote an entry, the page shows the tickets that changed status since the previous working day, so the written note can be checked against the board.

**Decided (as recommended):** where that list comes from, in two steps:

1. **First:** read the `statusLog` inside the ticket documents of the scope's tickets (only tickets the caller may view), for tickets assigned to that person, with `at` after the start of the previous working day. Shown with the label "as recorded on the tickets", because `statusLog` carries no actor (the server writes it, with its own clock, since 6 Dec 2026; imported history is the importer's). A person is matched to their tickets by `assignee_id` (migration V22).
2. **Later:** the server writes its own status history (a `work.ticket_status_changes` row with actor, from, to and server time, inside `TicketsService.update` when `status` changes), and the list reads from it. This is also what the LLD's `status_log` table proposed.

Alternatives: the audit log (`ticket.update` rows know the fields that changed, not from and to); or no "changed" list in the first version.

**Decided (as recommended):** what "previous working day" means: the previous Monday to Friday date; weekends and holidays are not known to the app. Alternative: simply the previous calendar day.

### Live updates

A save or delete publishes `{ kind: 'standup', spaceId: null }` through `ChangesService` (the `Change.kind` union gains `'standup'`). As today the note names no person and no text; an open stand-up page hears it and asks the API again, which checks access.

### Audit

Each write records `standup.entry.save` or `standup.entry.delete` (and `standup.entry.moderate` if moderation is accepted) with `actor`, `orgId`, `sourceIp` and `detail: { scopeType, scopeId, day, created: boolean }`, in the same transaction as the write. Never the text of the entry (the same rule as ticket text, product rule 9).

### Metrics and logs

- `standup_entry_writes_total{action="save|delete|moderate", outcome="ok|conflict|refused"}`.
- `standup_entry_reads_total{kind="day|history|changes"}`.
- Latency comes from the existing per-request metrics. Logs are the existing structured request lines: no entry text, no names.

### Retention

**Decided (as recommended):** how long entries are kept: 180 days, cleared by a new `standup_entries` branch in `database/procedures/purge_expired.sql` and the maintenance job (`api/src/maintenance/`), and named in the Privacy Policy draft. Alternatives: 90 days; one year; until the organisation is deleted. Entries of a person who leaves the organisation: recommended kept with the name shown as "former member" until the retention date (the `users` row still exists); removing the user erases them by `ON DELETE CASCADE`.

"Download my data" includes the entries the person may read, in the local folder layout.

**Decided (as recommended):** the local edition: not offered (one person, no stand-up). Alternative: a personal daily log stored under `data/`.

### UI

Lives in `lira-app/src/components/standups/`: `StandupNotes.tsx` (the day view), `StandupNoteCard.tsx` (a person's note with their round initials, the Blockers marker and the status moves as chips), `StandupMyNote.tsx` (my compact note with Edit and Delete, and the "Write your note" prompt), `StandupEntryForm.tsx` (my entry while editing), `useStandupEntries.ts` (load, save, live refresh), the API calls in `services/standupsApi.ts`, and the pure logic (day window, previous working day, "changed since" from `statusLog`) in `lira-app/src/utils/standupEntries.ts`. It uses the existing `Skeleton`, `confirmDialog`, `useResetWhen` for restarting the draft when the day or scope changes, `clock` for today, and colours only from `theme/palette.ts` and the Tailwind tokens.

**Decided (as recommended):** where it is opened: a "Notes" tab on each call (stand-up, space, project or sprint popup) and a "Stand-up notes" section on the Calls page for the organisation scope. Alternatives: a page of its own in the sidebar; inside the sprint page only.

States:

| State | What the person sees |
|---|---|
| Loading | Skeleton rows in the shape of three entries (the existing `Skeleton`), never a spinner on an empty page |
| Empty (no entries yet today) | One line: "No notes for this day yet." and the form for "my entry" open |
| Error | "Stand-up notes could not be loaded." with a Retry button; the form keeps the draft |
| Saving / saved | The Save button reads "Saving" then the entry shows "Saved at 09:42" |
| Conflict (409) | "This note was changed in another window." with "Load the newer one" |
| Read-only (past the edit window, or a reader who may not write) | The entries without the form |

Reference screens to collect before building (product rule 3; look on Pinterest, Dribbble or Mobbin, link them in the pull request, and agree with the owner):

1. An asynchronous stand-up feed for a team: per person three short blocks (done, doing, blocked); look for how a blocker stands out without a red banner.
2. A daily journal or work-log entry form with three fields: look for field sizes, placeholder text and how saving is shown.
3. A day switcher on a feed (previous day, date, next day, "today"): look for compact date navigation that also works at phone width.
4. A "related activity" list beside a written update (commits or ticket moves next to a person's note): look for how secondary facts are set apart from what the person wrote.
5. Empty and error states of a team feed: look for wording and one clear action, no illustrations.
6. A dense list of many people's updates on mobile: look for collapse and expand per person.

Wireframe (desktop; on a phone the right column moves under each entry):

```
+----------------------------------------------------------------------+
| Stand-up notes: Payments space            [<]  Thu 4 Dec  [>] [Today] |
+----------------------------------------------------------------------+
| My entry                                              Saved at 09:42  |
|  Done      [ Finished the refund webhook tests                     ]  |
|  Doing     [ Pairing on PAY-41 retries                             ]  |
|  Blockers  [ Waiting on the sandbox key                            ]  |
|                                                 [Delete]  [Save]      |
+----------------------------------------------------------------------+
| Asha R.                         | Changed since Wed (as recorded on   |
|  Done: PAY-38 review            | the tickets)                        |
|  Doing: PAY-44 schema           |  PAY-38  In review -> Done          |
|  Blockers: none                 |  PAY-44  To do -> In progress       |
+---------------------------------+-------------------------------------+
| Dev K.                          | Changed since Wed                   |
|  Doing: onboarding              |  No status changes                  |
|  Blockers: VPN access           |                                     |
+----------------------------------------------------------------------+
| Not written yet: Mei L., Tom W.                                       |
+----------------------------------------------------------------------+
```

Layout as built (12 Dec 2026, after the first look at the screens): my own note is a compact card like everyone else's (round initials, "You", Edit and Delete); Edit turns it into the form shown above, with Cancel and Save, and Save returns to the card. With no note yet, one line "Write your note for <day>" with a Write button, or the open form when nobody has written. "Changed since ... (as recorded on the tickets)" is said once under the day switcher, not on every card; each card's right column lists the moves as `KEY title` and the two statuses as chips with an arrow between. Blockers use the warning colour and a small triangle, only when there is text. The wireframe is checked against the 30 design tells in `docs/04-quality/vibe-check.md` before coding (no cards in a row of three, no checkmark bullets, no shadows or gradients, real names only in demo data).

## Tests to write

- **Database (`api/src/db/database.units.test.ts`, PGlite):** the new table has its `tenant` policy; with `lira.scope = 'org'` for organisation A, rows of B are invisible and cannot be inserted; the unique key refuses a second entry for the same person, scope and day; the empty-entry and scope checks refuse bad rows.
- **Schemas (`entry-schemas.units.test.ts`):** unknown field refused; a `userId` in the save body refused; each field over 2000 characters refused; all three empty refused; a day outside the window refused; a history range over 31 days refused; a scope id with forbidden characters refused; an organisation scope with an id refused.
- **API (`standup-entries.int.test.ts`, real PostgreSQL):** a member saves and changes their own entry; a stale `version` gets 409; nobody can change or delete another person's entry (the route has no way to name one, and a forged body is refused); a person of organisation A cannot read or write organisation B (404); a space the caller cannot view is 404 for read and write; Viewer and Guest follow the accepted rule (a Guest gets 404 for the organisation and `sprint:KEY:all`); history paginates and respects the range; the audit row exists in the same transaction and contains no entry text; a change note is published with no text; the purge removes rows past retention and keeps newer ones.
- **App:** `utils/standupEntries.test.ts` (previous working day across a weekend, the day window, "changed since" from `statusLog` including an empty log, a log with times out of order and tickets assigned to someone else); `useStandupEntries.test.tsx` (load, save, 409, live refresh, error then retry); `StandupNotes.test.tsx` (loading, empty, error, read-only and conflict states as a user sees them); the e2e accessibility scan covers the new view.

## Consequences

- One more table of personal text: covered by retention, "Download my data", the Privacy Policy and the threat model.
- `Change.kind` gains `'standup'`, so the event stream's consumers must ignore kinds they do not know (check `hostedSync.ts`).
- The "changed since" list is only as good as `statusLog`, which has no actor and, for imported tickets, carries the importer's history; the label says so.
- Docs to update in the same change: `docs/01-architecture/LLD.md` (section 0: migration row and folder table), `docs/01-architecture/HLD.md` section 0, `api/README.md` (routes), `database/SCHEMA.md` (regenerated with `npm run schema-doc`), `docs/02-security/access-control-matrix.md` (rows for writing and reading stand-up notes), `docs/02-security/threat-model.md`, `docs/06-legal/` Privacy Policy draft (what is kept and for how long), `docs/04-quality/manual-test-checklist.md` and `Lira-manual-test-cases.xlsx`, `docs/04-quality/doc-freshness.md` (log entry), this ADR's status and `docs/00-decisions/README.md`.

## Security and operations impact

- New personal data at rest; protected by the tenant policy, per-scope access checks on the server and 404 for scopes the caller cannot see.
- Mass assignment: the body never carries `user_id`, `org_id` or timestamps.
- Stored text is rendered as text, never as HTML (no XSS path).
- Monitor `standup_entry_writes_total{outcome="refused"}` for probing, and the purge count in the maintenance job's log.

## Revisit when

The server owns ticket status history (switch "changed since" to it), Viva is asked to summarise stand-up notes (the browser already has a `standup_digest` intent; a server version would fall under [ADR-0014](ADR-0014-viva-actions-on-the-server.md) and read notes as data), or organisations ask for reminders to write the note (a `standup` kind in `calls.reminder_prefs`).
