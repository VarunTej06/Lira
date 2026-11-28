# ADR-0012: How the hosted database is structured

- **Status:** Accepted and built (28 Nov 2026): options 1 and 2 in full.
- **Date proposed:** 2026-11-27
- **Decision owner:** product owner

## Context
When proposed, the hosted database was 20 numbered migrations in `api/migrations/` (V1 to V20): 27 tables, 23 indexes, one schema (`public`) and one restricted application role (`lira_app`, V2). It has no views, functions, triggers or row-level security. Joins are written as parameterised queries in the API. Tenant isolation is a `WHERE org_id = $1` in every query, with an integration test per feature, and the audit log is append-only because the application role has only SELECT and INSERT on it.

This works and is tested, but it keeps every rule in application code. An enterprise reviewer will ask where the schemas, the database-side safeguards and the database documentation are.

## Options
1. **Keep as is, and add documentation.** A `database/` folder with a diagram, a description of every table and the rules, and the migrations stay where they are or move there. No behaviour changes.
2. **Add database-side safeguards.** On top of 1:
   - **Schemas** to group tables: `identity` (users, sessions, memberships, invitations, two-step), `work` (spaces, tickets, objects, story boxes), `calls` (stand-ups, reminders, calendar), `audit`. The application role gets USAGE only where it needs it.
   - **Row-level security** on every table that has `org_id`, with the API setting the organisation for the connection, so a missed `WHERE org_id` returns nothing instead of leaking.
   - **Views** for the reads that join several tables (a person's access across teams and grants; a space's tickets with assignees), used by the API.
   - **Functions** for rules that must never be skipped, for example one function that appends an audit row and one that checks a person's access to an object.
3. **Move the rules wholesale into stored procedures.** Rejected for now: it makes behaviour harder to test and review, and Azure Database for PostgreSQL gives no benefit for it.

## Recommendation
Do 1 now, then 2 in this order, one migration each, each with its tests: schemas, then row-level security, then views, then functions. Reject 3.

## What could break
- Moving tables between schemas changes every query that names a table, so every API test must pass again. It is done by a `search_path` for the application role first, then by renames.
- Row-level security needs the API to set the organisation on each connection; with a pooled connection a missed reset would show the wrong data, so each request runs in a transaction that sets it locally and the tenant-isolation tests are repeated against the policies.
- The Azure rehearsal database is rebuilt every session, so existing data is not at risk. A real database needs a backup first (SOP-02).

## Consequences if accepted
- A `database/` folder, `README.md` with a diagram, and one page per schema.
- New migrations V21 onwards. Old migrations are never edited.
- `docs/02-security/secure-coding-standard.md` and `docs/01-architecture/LLD.md` are updated with the new layout.

## Decision
Option 1 was approved on 28 Nov 2026 and built: `database/README.md`, `database/SCHEMA.md` (generated from the migrations by `npm run schema-doc` in `api/`, kept true by a test), and the `database/` folder as the home of the description. The migrations stay in `api/migrations/`.

Option 2 is open. Its changes (schemas, row-level security, views, functions) cannot be verified without a PostgreSQL to run the API tests against, which this development machine does not have (no Docker, no local PostgreSQL). Do it in a session that has one, one migration at a time.

### 28 Nov 2026: what was built of option 2, and what is still open
The owner approved the folder layout, the schemas, row-level security and PGlite (`@electric-sql/pglite` 0.5.16, Apache-2.0, a development dependency of `api/` only) to test the database on any machine.

Built and tested in PGlite:
- `database/migrations/` (moved from `api/migrations/`; the files are unchanged, so databases that already ran them are not affected), `database/views/`, `database/procedures/` and room for `database/functions/`. `npm run migrate` applies new migrations once, then creates or replaces each view, function and procedure whose file changed (tracked in `schema_objects`).
- `views/member_organisations.sql` (the sign-in list of workspaces, `security_invoker`), used by `api/src/auth/auth.service.ts` instead of its own join.
- `procedures/purge_expired.sql` (the hourly clean-up, one table per call), used by `api/src/maintenance/maintenance.service.ts`; only `lira_app` may call it.
- `api/src/db/database.units.test.ts`: every migration, view and procedure applied in PGlite; the procedure and view checked as `lira_app`; the tables and columns PostgreSQL builds compared with `SCHEMA.md`. That comparison found a bug in the schema page (a semicolon inside a comment hid the rest of `users`), now fixed.
- The API image copies `database/` with a second build context (`docker build --build-context database=database ... api`).

Still open, and why they were not done today:
- **Schemas (`identity`, `work`, `calls`, `audit`).** The API's database tests give every run a schema of its own (`api/src/testing/realDb.ts`), and fixed schema names would make test runs collide. Doing it needs that harness redesigned first, then the 189 database tests run against a real PostgreSQL, which PGlite cannot replace because the API connects through a connection pool.
- **Row-level security.** Some reads cross organisations on purpose: the list of a person's workspaces at sign-in, accepting an invitation, the reminder job and the clean-up. Strict policies need a design for those (a separate role for the jobs, and the API setting the organisation for each request inside a transaction) and the full database test suite to prove nothing is hidden or leaked. Policies that only apply when the API remembers to set the organisation would look like protection without being it, so none were added.
- **Functions.** None yet: a function is added when a rule is needed in more than one query, not to fill the folder.

### 28 Nov 2026, later: schemas and row-level security built
The two reasons above were solved the same day: a PostgreSQL 16 ran on this machine in WSL's Docker (the throwaway container `api/README.md` describes), so the 189 tests of the whole API against a database could run here, and the test setup was changed so each run gets a database of its own.
- **Schemas (V21):** `identity`, `work`, `calls`, `audit`. `lira_app` finds the tables through a search path set on the role; no API query changed. A PGlite test upgrades a database made before V21 and checks its rows stay.
- **Row-level security:** `functions/can_see_org.sql` and `policies/tenant_isolation.sql`, on all 15 tables with an `org_id`. Every query runs in a short transaction that sets the scope (`api/src/db/scope.ts`, `DbService`): `/api/orgs/<id>/` routes see that organisation, a query with no scope sees nothing, and sign-in, invitations, Google's callback and the two jobs use `'all'` on purpose. Running the whole API test suite with the policies on found one real path that needed a scope (live updates, checked when a note arrives), now fixed. The application role cannot switch the policies off (it does not own the tables).
- **Cost:** each query now takes three extra round trips (begin, set the scope, commit). Fine at this size; batching the work of a request into one transaction is the next step if it ever shows.
- **Child tables:** `team_members` and `standup_invitees` have no `org_id`; their policies show a row only when its team or call is visible, so the parent's policy decides (added the same day).
- **By design, not a gap:** the routes that work across organisations (sign-in, invitations, Google's callback, the two jobs) cannot be limited to one organisation, because their work spans several. They are protected by the API's own checks, as before.
