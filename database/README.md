# Database (hosted edition)

The hosted edition keeps everything in one PostgreSQL 16 database. The local edition has no database; it uses files under `data/`.

```
database/
  README.md         this page: the rules
  SCHEMA.md         every table, column, key, index and grant, a diagram, and the list of views and procedures (generated)
  migrations/       the tables: one numbered file per change, V1__identity.sql ... applied once, in order, never edited
  functions/        one function per file, re-created whenever its file changes (can_see_org: the rule of every policy)
  views/            one view per file, the same way (member_organisations)
  procedures/       one procedure per file, the same way (purge_expired)
  policies/         row-level security, the same way (tenant_isolation: one organisation never sees another)
```

The tables are in four schemas (V21): `identity` (people, sign-in, organisations, teams, access), `work` (spaces, tickets, files, boards, story boxes), `calls` (stand-ups, Google, reminders) and `audit` (the audit log). `lira_app` finds them through its search path, so queries name tables only.

The queries that read and write the tables are in `api/src/**/*.service.ts`, as parameterised queries. Why it is built this way is in [ADR-0012](../docs/00-decisions/ADR-0012-database-structure.md).

## Why tables are migrations and the rest are plain files

A table holds data, so it can never be dropped and created again: every change to it is a new numbered step (`ALTER TABLE ...`), and the steps are the only true history of how the database got to where it is. A view, a function or a procedure holds no data, so its file is simply the current definition, and changing the file changes the object. This is the Flyway convention, and the files follow its names, so Flyway could take them over unchanged.

## Rules

- **Migrations are append-only.** A change to a table is a new file, `V<next number>__<what>.sql`. The runner stores a checksum of each and refuses a file that changed after it ran.
- **Objects are one per file.** `CREATE OR REPLACE ...`, then the `GRANT` it needs, in the same file. A view may gain a column at the end; renaming or removing a column, or deleting an object, is a migration (`DROP VIEW ...`), because something may still use it.
- **Order:** functions, then views, then procedures, then policies, so each may use what came before it.
- **One person, one role.** The server's admin applies everything. The API connects as `lira_app`, which may only do what the `GRANT` lines allow: no changing tables, and on `audit_log` only reading and adding rows, so the audit trail cannot be edited or deleted by the application. Views read with the caller's rights (`security_invoker`), and procedures are callable by `lira_app` only.
- **Every query is scoped by organisation, twice.** Tables of an organisation carry `org_id`, each API query filters on it, and an integration test per feature checks that a person of one organisation cannot read or write another's rows. Then row-level security (`policies/`) shows `lira_app` only the rows of the organisation of the request: the API sets it for each request from the path (`api/src/db/scope.ts`), and a query with no scope sees nothing, so a forgotten filter fails closed. Work that crosses organisations on purpose (sign-in, invitations, Google's callback, the reminder and clean-up jobs) runs with the scope `'all'`. A new table with an `org_id` gets its policy in the same change; a test fails otherwise.
- **Parameters only.** No SQL is built from request text.
- **Keep the description true.** After any change run `npm run build` and `npm run schema-doc` in `api/`. A test fails when `SCHEMA.md` does not match the files, and another builds the database in PGlite and fails when its tables and columns differ from `SCHEMA.md`.

## Run it

```
cd api
npm run build
ADMIN_DATABASE_URL=... APP_DB_PASSWORD=... npm run migrate   # the lira_app role, new migrations, then changed views and procedures
npm run schema-doc                                           # rewrites database/SCHEMA.md
npm test                                                     # includes src/db/database.units.test.ts: everything above in PGlite
```

`database.units.test.ts` runs the real files in PGlite (PostgreSQL compiled to run inside Node, a development dependency only), so the database, its policies included, is tested on any machine without a server. The tests that run the whole API against a database need a real PostgreSQL; each test file makes a database of its own and drops it. On this machine:

```
wsl -e docker run -d --rm --name lira-test-pg -e POSTGRES_PASSWORD=testonly -p 127.0.0.1:55432:5432 postgres:16-alpine
cd api
TEST_DATABASE_URL=postgres://postgres:testonly@127.0.0.1:55432/postgres TEST_DATABASE_SSL=disable npm test   # all 355
```

The API image copies this folder to `/database`: build it from the repository root with `docker build --build-context database=database -t liraspaces-api:<tag> api`.
