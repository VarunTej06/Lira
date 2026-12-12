# ADR-0015: Sprints recorded by the server (close, carry-over, goal, capacity, retro)

- **Status:** Accepted; built 11 Dec 2026
- **Date proposed:** 2026-12-07
- **Date decided:** 11 Dec 2026 (the owner accepted every recommendation)
- **Decision owner:** product owner
- **Reviewers:** API maintainers; security review (who may close a sprint, audit)

## Built (11 Dec 2026)

- **Table:** `work.sprints`, migration [V25](../../database/migrations/V25__sprints.sql). It copies the old shared settings `lira_sprint_meta`, `lira_planned_sprints`, `lira_deleted_sprints` and `lira_sprint_defs` into rows and leaves the `kv_entries` rows where they are.
- **Routes** ([`api/src/sprints/`](../../api/src/sprints/)): `GET /api/orgs/:orgId/sprints` (a space sprint only for those who may view the space; a sprint for all spaces, with its goal, capacity and retro, for every member but a Guest: owner, 12 Dec 2026); `PATCH .../sprints/:scope/:key` and `DELETE .../sprints/:key` (Owner and Admin only); `POST .../sprints/:scope/:key/close` (Owner and Admin, or Manage on every space in the scope; one transaction; `409 already_closed` when it was closed before). The close body is `{ target, retro? }`: the retro is stored with the close, so a Member with Manage keeps it (`PATCH` stays Owner and Admin only). Deleting a sprint clears its closed state and always marks the all-spaces row deleted, so it can be planned and closed again. A new ticket that names no sprint is stamped with the UTC month of its creation; an older one with none is read as its UTC creation month (the app uses the same UTC rule in the hosted edition).
- **Carry-over:** `sprintHistory` is server-owned (`api/src/tickets/serverOwned.ts`): an update that carries it is refused, and the server appends to it when a ticket moves to a later sprint.
- **Around it:** live note of kind `sprint`, audit records `sprint.update`, `sprint.delete` and `sprint.close`, metric `sprint_writes_total`.
- **App:** in the hosted edition `lira-app/src/services/hostedSprints.ts`, `utils/sprintStore.ts` and `utils/sprintUtils.ts` use these routes; the local edition is unchanged.
- **Deleted space (12 Dec 2026):** deleting a space removes that space's own sprint rows (scope = the space id) in the same transaction (`spaces.service.ts` `remove`), because `scope` is text and no foreign key cascades. The all-spaces rows stay, but the space id is taken out of their `space_ids` list in the same transaction; a sprint that named only that space is deleted (an empty list would read as every space). The same transaction (`api/src/spaces/forgetSpace.ts`) removes the space's grants, its stand-up calls and written notes (and those of a sprint pinned to it), and takes it out of every person's `lira_hidden_spaces` and `lira_archived_spaces` and their remembered `lira_active_space_id`. Starred spaces are only kept in the open page, so nothing is stored for them. Projects, roadmaps, dashboards, story boxes and mind maps tied to a space are not handled here.
- **Sprint details (12 Dec 2026, owner's decision):** `PATCH` needs Owner or Admin, or Manage on every space the sprint covers (and on every space it is being given), the same rule as closing. Deleting a sprint stays Owner and Admin, since it ends the sprint for every space.
- **Future change (owner, 12 Dec 2026):** each space is to get its own sprints, so a sprint belongs to its space. Then a space's sprints go with the space, and a sprint of other spaces is never deleted by deleting one. Today the shared all-spaces sprint is deliberately kept when a space is deleted.
- **Still open:** nothing.

## Context

In the hosted edition the server now records who did what on a ticket: status history, the done time, the reporter, blocked time, subtask times, activity and comment authors (branch `fix/server-resolved-at`, 7 Dec 2026). Sprints are the last part still decided by the browser:

- **Sprint details** (goal, capacity, retro, closed time, spaces in the sprint) are one shared settings value, `lira_sprint_meta`, written whole by the browser through `PUT /kv` ([`lira-app/src/utils/sprintUtils.ts`](../../lira-app/src/utils/sprintUtils.ts) `setSprintMeta`). Anyone who may write shared settings can change any sprint's details, and `completedAt` is the browser's clock. The server records only who last wrote the value (`kv_entries.updated_by`) and an audit row.
- **Closing a sprint** (`completeSprint`) moves every unfinished ticket to the next sprint one ticket update at a time from the browser, then stamps `completedAt`. Half a close can happen if the browser stops part way.
- **Carry-over** (`sprintHistory` on a ticket) is appended by the browser when a ticket moves to a later sprint (`moveIssuesToSprint`), so it can be set or erased by any ticket update.
- Planned, deleted and custom sprints (`lira_planned_sprints`, `lira_deleted_sprints`, `lira_sprint_defs`) are also shared settings.

ADR-0014 already notes that sprints are not rows on the server, which keeps Viva's `plan_sprint` out of its first version.

## Decisions

The owner took the recommendation for all four on 11 Dec 2026; the alternatives are kept for the record.

- **Decided (1):** a `sprints` table (Option A), with the existing `lira_sprint_meta` values copied into rows by a migration.
- **Decided (2):** one server route closes a sprint in one transaction; closing needs Manage on every space in the scope (Owner and Admin always).
- **Decided (3):** `sprintHistory` is server-owned like `statusLog`: refused in ticket updates, appended by the server when a ticket moves to a later sprint; an import may still bring it on create.
- **Decided (4):** planned, deleted and custom sprints move into the same table.

## Options that were considered

### 1. Where sprint details live

- **Option A (recommended): a `sprints` table.** One row per organisation, scope (a space or all spaces) and sprint key: `goal`, `capacity`, `space_ids`, `retro` (jsonb), `completed_at`, `completed_by`, `version`, timestamps. Routes `GET/PATCH /api/orgs/:org/sprints/:key`. The server stamps `completed_at` and `completed_by`, checks access per space, audits every change, and takes a version like tickets do. A migration copies today's `lira_sprint_meta` values into rows.
- **Option B: keep the settings value, add server rules.** `PUT /kv` refuses changes to `completedAt` in `lira_sprint_meta`; only the close route below may set it. Smaller, but sprint details stay one blob any writer can change, and per-space access cannot be checked.
- **Option C: leave it.** Not recommended: it is the one place left where the browser decides a fact others rely on (velocity, reports, carry-over counts).

### 2. Closing a sprint

- **Recommended: one server route**, `POST /api/orgs/:org/sprints/:key/close` with the scope and the target sprint. In one transaction it moves every unfinished ticket of the scope to the target (one statement), appends the closed sprint to their `sprintHistory`, adds their activity entries, and stamps `completed_at` and `completed_by`. All or nothing; one audit row with the counts.
- Who may close: **recommended Manage on every space in the scope** (Owner and Admin always). Alternative: Edit, as today in the browser.

### 3. Carry-over on a ticket

- **Recommended:** `sprintHistory` becomes server-owned like `statusLog`: refused in ticket updates; when an update moves a ticket to a later sprint, the server appends the earlier one (the browser's rule today, `from < target`). An import may still bring it on create.

### 4. Planned, deleted and custom sprints

- **Recommended:** move into the same table (a row exists for a planned or custom sprint; `deleted_at` for a deleted one), so one place answers "which sprints exist". Alternative: leave them as shared settings for now; they are plans, not facts.

## Consequences

- With A, the app reads and writes sprint details through the new routes instead of `lira_sprint_meta`; the local edition keeps its files. Realtime gets a `sprint` change kind.
- Reports, velocity and Viva's future `plan_sprint` read server facts.
- Size: about one migration, one service with its routes and tests, and the app's sprint hooks switched over in the hosted edition. Larger than the ticket fields done on 7 Dec.

## Not decided here

Nothing. Sprint details follow the Manage rule (12 Dec 2026); see "Built".
