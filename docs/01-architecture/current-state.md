# Current state (single-user, local edition)

Verified on 9 November 2026 at commit `4eb938e`, branch `v3.4.1`. **Update 21 November 2026 (version 4.0.0):** this page still describes the **local edition**, which is unchanged (files in `data/`, no login). The test count below is the 9 November figure; today it is 2741 in 284 files. The hosted edition, which has accounts and a server, is described in section 0 of [`HLD.md`](HLD.md) and [`LLD.md`](LLD.md); the seven "what this means for multi-user" points at the end of this page are now answered by it (except Viva on the server and the data importer).

## Shape

```mermaid
flowchart LR
  subgraph Browser
    UI[React 18 SPA<br/>Tailwind, Framer Motion] --> RQ[Dexie live queries]
    RQ --> IDB[(IndexedDB<br/>spaces, issues, columns<br/>+ projections)]
    UI --> LS[(localStorage<br/>lira_* keys)]
  end
  subgraph "Dev server (Vite plugin)"
    G[guard.ts<br/>host/origin/JSON checks] --> API["/api/* routes"]
    API --> DS[diskStore.ts]
    API --> SN[snapshots.ts]
  end
  UI -- "fetch /api/save, /api/kv" --> G
  DS --> FILES[(data/*.json<br/>spaces/*.json, roadmaps/*.json)]
  DS --> PRIV[(data/private/<br/>secrets.json, lan-token)]
  UI -. optional .-> LLM[Gemini or OpenAI-compatible model]
```

## Facts

| Area | Today |
|---|---|
| Language / build | TypeScript 7, React 18.3.1, Vite 8, Tailwind 3.4, React Router 7 |
| Size | ~360 source files; about 33.4k lines of non-test code; 1772 automated tests in 156 files plus a 15-check data health run |
| Users | None. UI assumes one user ("VY"). No login. |
| Source of truth | JSON files under `data/`. Browser storage is a cache. |
| Tickets | Dexie tables `spaces`, `issues`, `columns` (3 schema versions); saved to `data/spaces/<KEY>.json` by `localDiskSync.ts` |
| Settings-style data | `localStorage` keys `lira_*` → `data/{projects,sprints,teams,standups,dashboards,board-config,settings}.json` through `kvMirror.ts`; roadmaps one file each; secrets in `data/private/secrets.json` |
| Server | Only the Vite dev-server plugin (`vite.config.ts`, `server/`). `npm run preview` or a built copy cannot save to disk. |
| API | `GET /api/health`, `/api/data`, `/api/spaces`, `/api/lan` (this computer only), `/api/snapshots`, `/api/snapshot`, `/api/kv`; `POST /api/save`, `/api/kv`, `/api/snapshot` |
| API protection | `guard.ts`: Host must be this computer (or a private network address in LAN mode), Origin must match, `Sec-Fetch-Site` must be same-origin, writes must be `application/json`, 50 MB body cap, reserved keys refused, safe file names, CSP and other security headers |
| Network access | `npm run dev:lan` allows private-network addresses; other devices need a link with a secret token and then hold an HttpOnly cookie |
| AI (Viva) | `src/services/ai/`: intent parser, read/write/sprint/dashboard handlers, preview → confirm → undo. Model providers: built-in engine (default), Gemini, OpenAI-compatible. Models never write tickets. (Hosted edition: the server stores the preview and applies it only on Confirm, ADR-0014; see [`HLD.md`](HLD.md).) |
| Code seams | Browser settings go through `utils/appStorage.ts` (one place to clear or prefix per user later); the clock through `utils/clock.ts`; fixed colours and the six palettes (dark: Pace, Blackridge; light: Sorrel, Fawn, Mossgrove, Tidewell) through `theme/palette.ts`, with each theme's shades as CSS variables in `index.css` and the saved choice in `utils/theme.ts`; screens that reset a draft use `hooks/useResetWhen.ts`. Rules enforced by `src/hygiene.test.ts` |
| Routes | `/for-you`, `/filters`, `/projects[/id]`, `/sprints[/YYYY-MM]`, `/tickets`, `/roadmaps[/id]`, `/dashboards[/id]`, `/space/<KEY>/<tab>`, `?issue=KEY-n` (`src/routes.ts`) |

## Domain model (from `src/types/`)

- **Space** `{id, name, key, icon, color, description}` (`icon` is an icon name such as `rocket`; an emoji saved by an older version is still read and shown as the matching icon, see `utils/spaceIcon.ts`) with **Columns** `{id, spaceId, name, order, wipLimit}`.
- **Issue** `{id, spaceId, key, type: epic|task|bug|subtask, status, priority, parentId, epicId, assignee, reporter, labels, inheritedLabels, dueDate, storyPoints, sprint, rank, blocked, blockedByIds, linkedIssues}` with embedded arrays `subtasks`, `comments` (HTML), `activity`, `attachments` (base64 or link), `linkedIssues`, `statusLog`, `watchers`.
- **Project** `{id, name, key, lead, spaceId, repoUrl, environments}`. **Sprint**, **Team**, **Standup**, **Roadmap**, **Dashboard** are held as JSON structures (see `structuredStore.ts` for the row shapes).
- **People and teams (local edition)** are in data/teams.json: lira_team_directory (people, keyed by a slug of the name made once when the person is added), lira_teams (`{id, name, memberKeys}`, at most 200), lira_scope_team:<scope> (people added to a space, project or sprint) and lira_scope_teams:<scope> (team ids). The schemas are in src/utils/peopleSchema.ts (zod); the browser reads through them (utils/peopleStore.ts, loadDirectory in standupUtils.ts) and drops what does not fit, and POST /api/kv refuses the write with a 400 when the teams file does not fit (server/teamsFile.ts). The page is Settings, People and teams. Nobody signs in and no email is sent. The local edition's space (after Capacity) and project (before Settings) screens each have a People tab (components/people/ScopePeoplePanel.tsx) that links people and teams to it: people go in the same lira_scope_team list the stand-ups use, teams in lira_scope_teams, and peopleOfScope gives everyone who can be assigned there; the hosted edition has no such tab. The assignee lists of the local edition (ticket, child tickets, bulk actions) come from the same links through hooks/useAssignees.ts: only the people linked to the space, directly or through a linked team, and the person using Lira (people and teams of one space are never offered in another; with nothing linked the list is Unassigned and you, with a hint to link people on the space's People tab); renaming a person in Settings rewrites the assignee of their tickets (utils/renameAssignee.ts), and structuredStore.ts also projects named teams and their links as 'team' and 'scope-team' rows. A stand-up can add a whole team (the Team tab of its call): the team is linked to the call's space, project or sprint through the same lira_scope_teams list (a sprint across all spaces reads every space's), its members join the call once each, and the sprint page names the linked teams under its title and lists them first in its Assignee filter; @mentions in the local edition offer the people directory and the person using Lira.

## What this means for multi-user

1. No identity, roles or ownership exist anywhere in the data. "Reporter/assignee" are display strings, not user ids.
2. The server is a dev plugin, not a deployable service.
3. Shared state lives in `localStorage`; conflict rule "disk wins unless the browser is dirty" does not work between people.
4. Rich text is stored as HTML in tickets and comments: harmless for one user, a stored-XSS channel between users.
5. Attachments are base64 inside ticket JSON (50 MB request cap).
6. Viva reads every space; with permissions it must read only what the caller may see.
7. The AI provider base URL and keys are configured in the browser; a server-side AI call with a user-supplied URL would be a request-forgery risk.

Each point maps to a decision record in [`../00-decisions/`](../00-decisions/README.md).

### Ticket relations (13 Nov 2026)
- **Parent and children:** `parentId` (and `epicId`). The type one level down is fixed by `utils/hierarchy.ts`: task under epic, subtask under task or bug.
- **Links:** `linkedIssues` holds `{issueId, linkType}` with `relates_to`, `blocks`, `blocked_by`, `duplicates`, `duplicated_by` (and the older `cloned_by`). Both tickets carry their end; `components/issue/detail/blockLinks.ts` writes the other end on save. `blocked_by` is the Blocked switch (`blocked`, `blockedByIds`).
- **Labels:** `labels` is everything shown on a ticket; `inheritedLabels` lists which of them came from its parent. `services/labelPropagation.ts` passes labels down the parent chain when a ticket is saved, created under a parent, or adopted as a child. Labels changed in other ways (bulk edit, Viva) are not passed down until the parent is next saved.
- **New tickets** start in Backlog or To Do (`utils/newIssue.ts`), whoever creates them.
- **Spaces** have no colour of their own on screen; the saved `color` is kept for backups and for the "by space" chart series.
