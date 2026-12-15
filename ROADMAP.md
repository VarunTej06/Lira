# Lira: Roadmap

Build order for the versions of Lira. Pick a phase number to start and it will be broken into concrete tasks.

| # | Phase | Theme | Size | Status |
|---|---|---|---|---|
| 1 | Persistence cleanup and core tests | Foundation | Medium | **Done** |
| 2 | Routing and file splitting | Foundation | Medium | **Done** |
| 3 | Teams feature, real standup and invites | Collaboration | Large | **Mostly built in version 4.0.0 (hosted edition)**: teams, per-object permissions, invitations by email, calls with Google Meet links, repeating calls. Written (asynchronous) stand-up notes built 11 Dec 2026 (ADR-0013). Not built: Microsoft Teams links, reminders, Google Calendar events |
| 4 | Sprint planning, rollover, retros, reports | Agile | Large | **Done** |
| 5 | Command palette, bulk edit, saved filters | Productivity | Medium | **Mostly done (5 Dec 2026)**: Ctrl+K jumps to spaces, projects, sprints and tickets and runs "create bug in CERT"; keys c, g b and ?; bulk status, priority and assignee (tickets move between sprints in bulk on the sprint page); saved filters synced per account and pinned to the sidebar; ticket templates shared by the organisation. Not built: bulk labels, and recurring tickets (needs a server scheduler) |
| 6 | Viva AI: confirm-and-undo, sprint-aware prompts | AI | Medium | **Done** |
| 7 | Multi-user with SSO | Architecture | Very large | **In progress: version 4.0.0 has the hosted edition (Liraspaces) running in a rehearsal.** Accounts, Google sign-up and sign-in, roles, teams and permissions, server storage, attachments in Blob Storage. Email confirmation and password reset are built (24 Nov 2026). Built 5 Dec 2026: assignees are user ids the server checks, statuses move one step unless the person manages the space, live updates for tickets, spaces, objects, stand-up calls, shared settings and invitations, and the importer (files, a folder or a zip, skipping what was imported before). Decided, not built: written stand-ups ([ADR-0013](docs/00-decisions/ADR-0013-async-standups.md)) and Viva actions on the server ([ADR-0014](docs/00-decisions/ADR-0014-viva-actions-on-the-server.md)). Next: a real Azure subscription (Terraform in LiraSpaces-Infra), Microsoft sign-in, those two ADRs. Plan: [PUBLIC_EDITION_PLAN.md](PUBLIC_EDITION_PLAN.md); decisions in [docs/00-decisions](docs/00-decisions/README.md) |

Phases 1 and 2 make every later phase cheaper, so they came first.

### Also done, outside the phases

- **Hosted edition, 12 Dec 2026:** Viva proposes, the server applies (ADR-0014, migrations V29 to V31). An Owner or Admin turns Viva on, and then writes, for the organisation in Settings, "Viva for this workspace" (provider, model, monthly token budget; only an Owner may set a budget above the default). A message that creates a ticket, moves one to a status or adds subtasks comes back as a preview the server stores for 10 minutes; Confirm applies exactly that preview as the person, all or nothing, with the same access checks and audit as a manual edit (the ticket rows say it came from Viva); Undo is stored on the server for 24 hours and refuses if a ticket changed since. A confirm fails with a plain message when the preview ran out of time, was used, or a ticket changed. The local edition is unchanged. Not built: sprint plans through the server, organisations' own model keys.
- **Hosted edition, 8 Dec 2026:** malware scanning of attachments (ADR-0016, LIRA-149): Defender for Storage scans each upload, an Azure Function in `functions/` quarantines a malicious file and tells the API, and a file can be downloaded only once it is clean. Uploads carry on in the background with progress bars and a popup with the result. A result normally arrives in about 5 to 20 seconds; after 60 seconds the file shows "could not be checked", and a late result still applies. The step-by-step explainer with seven diagrams is [docs/01-architecture/malware-scanning.md](docs/01-architecture/malware-scanning.md), and registering the API in Entra ID has its own [SOP](docs/03-sop/entra-scan-api-registration.md). The owner created the rehearsal registration on 8 Dec. **Next:** deploy the Function App and set up Defender, Event Grid and the quarantine container in [LiraSpaces-Infra](https://github.com/VarunTej06/LiraSpaces-Infra), and plan the deploy pipelines (owner, from 11 Dec 2026).

- **Hosted edition, 5 Dec 2026:** a ticket's assignee is a user id the server checks against the space's assignable people (migration V22; a security fix); status moves one step at a time unless the person has Manage on the space; a refused change is final instead of retried; live updates for stand-up calls, shared settings and invitations; the importer reads a zip (capped), sprints, and skips tickets imported before.
- **Hosted edition, 11 Dec 2026:** sprints are recorded by the server (ADR-0015, migration V25): sprint details, planned, deleted and custom sprints are rows; one route closes a sprint in one transaction (Owner and Admin, or Manage on every space in it); the server writes a ticket's carry-over history. Written stand-up notes (ADR-0013, migration V26): each person writes done, doing and blockers for the day on the Calls page or in the Notes tab of a call; Owner and Admin can delete a note; notes are kept 180 days. Not built: "Download my data". Sprint details follow Manage on the sprint's spaces (12 Dec 2026), and deleting a space cleans up its sprint rows, grants, stand-up calls and notes and its saved lists (`api/src/spaces/forgetSpace.ts`); what else a deleted space leaves behind is in "Deleting spaces, sprints, projects and the rest" under Cross-cutting.
- **Hosted edition, 7 Dec 2026:** the server records who did what on a ticket: when it was done, the reporter, watchers, history entries, blocked time and subtask times, with its own clock, and refuses them in an update; comments have their own routes, so the author and time come from the session and only the author may edit one. On 8 Dec: the server cleans comment and description text when it is saved (`sanitize-html`), comments can carry files (stored as the ticket's attachments), and the Edit button shows only on your own comments. Sprints followed on 11 Dec ([ADR-0015](docs/00-decisions/ADR-0015-sprints-on-the-server.md), built).
- **Hosted edition, 6 Dec 2026:** a delete the server refuses comes back on screen without a refresh; the server writes a ticket's status history with its own clock and refuses one sent in an update; the old typed assignee name column is dropped (migration V23, leftover names kept in the ticket's activity).
- **Hosted edition, version 4.0.0 (19 to 21 Nov 2026):** the `api/` server (NestJS, PostgreSQL with row-level security, migrations V1 to V13), sign-up and log-in with email or Google, an organisation of one for each new account, Owner, Admin, Member, Viewer and Guest roles with View, Edit or Manage on spaces, projects, roadmaps and dashboards for people and teams, a Teams page, invitations by email through Gmail, calls (stand-ups, sprint, project and space calls) with Google Meet links and repeats, a Calls page, attachments in Blob Storage, all data on the server with the browser as a cache, a landing page, and the script that rebuilds the Azure rehearsal. Details: [docs/01-architecture/HLD.md](docs/01-architecture/HLD.md) section 0.
- **Calls (21 Nov 2026):** the agenda lists every open ticket (no cut-off), and a comment icon on each ticket row, shown on hover, writes a comment without leaving the call.

- **Sprint length and sprint spaces:** monthly, weekly, bi-weekly or N-day sprints, and a choice of which spaces work in each sprint (Phase 4 follow-up).
- **Sprint page filter:** by status and by space.
- **Code-quality pass (9 Nov 2026):** lint warnings 128 to 0, `any` 10 to 0, import cycles 3 to 0, one-off pixel text sizes 371 to named type-scale classes, repeated hex colours moved to `theme/palette.ts`, browser storage behind `utils/appStorage.ts`, effects that only copied state replaced by `useResetWhen`, 409 new tests (1105 in total), and functions over the complexity limit from 81 to 59 (ten screens split into small tested parts: ticket popup, create ticket, rich text editor, roadmap item dialog and planner, sprints page, create sprint, Viva chat, filter dropdowns, results table) (dashboard numbers and widgets, the Markdown reader, Viva's previews, sprint risk, the disk store and the guard were split into small, tested pieces). Behaviour was not changed. Remaining debt is listed in `docs/04-quality/baseline-metrics.md`.
- **Security review:** all 20 points checked, 8 fixed (see [SECURITY_REPORT.md](SECURITY_REPORT.md)): local API guard, safe file names and links, security headers, audit log, React Router 7, local fonts.
- **Animations:** Framer Motion for dialogs, menus, tabs, the sidebar highlight, Viva, count-up numbers, line drawing and confetti (reduced-motion respected). A slide between pages and a click ring were tried and removed.
- **Tablet and phone:** `npm run dev:lan` with a private link and QR code, a menu drawer for phones and upright tablets, always-visible hover actions on touch screens.
- **Documentation:** README, SETUP and the AI module README brought up to date.

> The same plan now lives inside Lira as a real roadmap: open **Roadmaps** in the sidebar (timeline, Now/Next/Later, table). Every item is an epic in the LIRA space, and each roadmap is saved as its own file in `data/roadmaps/`. In the app it is the **November plan**: every item takes about two days and everything finishes in November (the phase descriptions below are unchanged). December gets its own roadmap. When you finish an item here, update it there too.

---

## Phase 1: Persistence cleanup and core tests (DONE)

> Completed. localStorage stays the runtime cache and every `lira_*` key is mirrored to JSON under `data/` (SETUP.md section 7). Dexie tables for projects, sprints, teams and standups are filled from it as a queryable read-only copy. Ticket saves only rewrite the space files that changed, and the load rule (disk wins unless the browser has unsaved changes) covers tickets too.

**Problem.** Tickets are saved to disk, but projects, sprint goals and closed state, planned sprints, team emails, standups and standup notes live only in browser localStorage. Clearing browser data loses them, and none of it reaches `data/` or git.

**Scope**
- Add Dexie tables: `projects`, `sprints` (goal, closed state, planned), `teams`, `standups`.
- Extend the disk-sync API and the `data/` layout to store them (for example `data/projects.json`, `data/sprints.json`, `data/teams.json`).
- One-time migration that reads the existing localStorage keys (`lira_sprint_meta`, `lira_planned_sprints`, `lira_scope_team:*`, project and standup keys) into the new tables, then marks them migrated.
- Make disk writes git-friendly: write only changed spaces, keep key order stable, and define a clear rule for which copy wins (disk or IndexedDB) on load.
- Include the new data in Export and Import backups.
- Add Vitest and unit tests for the pure logic: `sprintUtils` (month keys, rollover, stats, burndown), `standupUtils` (agenda rules, invite URLs, `.ics`), and AI intent parsing.

**Done when**
- Clearing browser storage loses nothing.
- A fresh clone shows projects, sprint goals and teams, not just tickets.
- `npm test` runs and passes in CI.

**Risks.** Migration bugs could lose data, so keep a backup export step and test with the current `data/` files.

---

## Phase 2: Routing and file splitting (DONE)

> Completed. React Router with the URL scheme in SETUP.md section 7b; one list of pages (`src/routes.ts`) instead of several copies; an error boundary around every page; the nested-button warning fixed. Every component is now at most about 500 lines (the sample-data file `src/db/seedData.ts` is the one exception). The large files were split into a small parent plus focused parts in a folder next to it, for example `components/projects/detail/`, `components/layout/sidebar/`, `services/ai/`, `utils/roadmap/`. Existing import paths still work.

**Problem.** Navigation is a set of `activeTab` strings in `App.tsx` with duplicated "global tabs" lists. There are no URLs, no back button and no deep links. Several files are very large (`ProjectDetailView`, `TopNavigation`, `aiAgentService`).

**Scope**
- Add a router with real paths, for example `/for-you`, `/sprints`, `/sprints/2026-11`, `/space/CERT/board`, `/projects/:id`, `/tickets`.
- Remove the duplicated tab lists; derive the sidebar highlight from the route.
- Split large components by tab or feature (one file per project tab, top bar menus as separate components, AI service into parser, executor and Gemini client).
- Fix the nested-`<button>` DOM warning.
- Add error boundaries per page.

**Done when**
- Refresh keeps you on the same page; back and forward work; links can be shared.
- No component file over about 500 lines.

---

## Phase 3: Teams feature, real standup and invites

**Scope**
- A real Team entity: name, members (name, email, role, capacity), assigned to spaces and projects.
- Replace the current "derived from assignees plus extras" list with the team assignment. Use it for standup invites, assignee pickers and the Capacity view.
- Standup history: store each session's notes and a "changed since yesterday" summary.
- Async standup: each member posts done, doing and blockers inside Lira.
- Real invites (needs a decision): connect Google Calendar and Microsoft Graph via OAuth so Lira creates the Meet or Teams event and sends it. This needs a small backend or hosted function, so it depends on the Phase 7 decision. Until then, keep the pre-filled invite links and `.ics` download.

**Done when**
- Creating a standup or sprint call invites exactly the assigned team's emails.
- Standup notes can be reviewed for past days.

---

## Phase 4: Sprint planning, rollover, retrospectives, reports (DONE)

> Completed. On the sprint page there are four views: Sprint, Planning, Reports and Epics.
> - **Sprint length.** Creating a sprint asks for the duration: Monthly, Weekly, Bi-weekly or a number of days (1 to 90). Weekly, bi-weekly and N-day sprints start on a date you pick and cannot overlap each other. Their key is the start date (`/sprints/2026-11-09`); their end date is kept in `lira_sprint_defs` in `data/sprints.json`. Monthly sprints work as before.
> - **Planning.** Backlog on the left, sprint on the right; drag across or use + and minus. Story points committed against a team capacity you type in (or the average of the last closed sprints), with an over-commit warning.
> - **Rollover.** A sprint that has ended with unfinished tickets shows "Carry them over?" on its page and on the sprints overview. Closing a sprint opens a dialog to pick the sprint to carry over to and to write the retrospective.
> - **Retrospective.** Went well, didn't, and actions (tick them off later). Saved with the sprint.
> - **Reports.** Burnup, cumulative flow, scope changes (added or removed after the first day), lead and cycle time. Export as Markdown, or PDF through the browser's print dialog.
> - **resolvedAt.** Set whenever a ticket moves to Done (from any screen) and cleared if it is reopened. Every status change is also logged on the ticket (`statusLog`), which is what the cumulative flow and cycle time use. Tickets changed before this release have no log, so their charts use the resolved date only.
> - **Epics.** A timeline of epics across the sprints with the ticket count in each.
>
> Not done: "Carry over" keeps all unfinished tickets together; choosing tickets one by one is done in Planning before closing.

**Scope**
- Planning view: backlog on the left, sprint on the right, drag and drop, running points total against team capacity, over-commit warning.
- Automatic month-end rollover prompt: "N unfinished tickets, carry them over?"
- Retrospective at sprint close (went well, didn't, actions), saved with the sprint.
- Reports: burnup, cumulative flow, scope-change log (added mid-sprint), cycle and lead time. Export as PDF or Markdown.
- Set `resolvedAt` whenever a ticket moves to Done, so burndown no longer falls back to "last updated".
- Epic roadmap: timeline of epics across the monthly sprints.

**Done when**
- A full cycle works end to end: plan, run, close, retro, report.

---

## Phase 5: Command palette, bulk edit, saved filters

> Partly done (5 Dec 2026, branch `feat/phase5-productivity`).
> - **Palette.** Ctrl+K jumps to pages, spaces, projects, sprints and tickets (by key or title; an exactly typed key comes first; at most 8 per group). "create bug in CERT" (also "new task cert", "add an epic") offers one action per space whose key starts with what is typed and opens the Create dialog in that space.
> - **Shortcuts.** `c` create, `/` search, `g` then `b` the current space's board, `?` the shortcuts list (also the Shortcuts item under a space's More menu). One table (`utils/shortcuts.ts`) feeds the key handler and the list. Keys are ignored while typing, inside a dialog, or with Ctrl, Cmd or Alt.
> - **Saved filters.** Pin a saved filter on the Filters page; it is listed under "Pinned filters" in the sidebar and opens `/filters?saved=<id>`. Saved filters are a per-person setting: `data/settings.json` locally, the person's own store in the hosted edition.
> - **Ticket templates.** Type, title prefix, description, labels and priority under a name, shared by the organisation (`lira_ticket_templates`, `data/board-config.json` locally, the shared store hosted). The picker (`components/templates/TicketTemplatePicker.tsx`) still has to be placed in the Create dialog, and the palette's ticket type still has to reach it (both live in `components/issue`, owned by another branch).
> - Bulk edit is on its own branch. Recurring tickets: not now.

**Scope**
- Ctrl+K palette: jump to any space, project, sprint or ticket; run actions such as "create bug in CERT".
- Keyboard shortcuts (`c` create, `/` search, `g b` board, `?` help).
- Bulk edit on board and list: status, assignee, sprint, labels.
- Saved filters, pinnable to the sidebar.
- Ticket templates and recurring tickets.

---

## Phase 6: Viva AI upgrades (DONE)

> Completed.
> - **Confirm and undo.** Viva explains a change first (move a ticket, add subtasks, create a ticket, plan a sprint) and waits for Confirm. After it runs, an Undo button puts every changed ticket back exactly as it was. Turn the confirmation off in Viva's settings if you prefer. In the local edition undo lasts until the page is reloaded; in the hosted edition the server keeps the preview and the undo (ADR-0014).
> - **Sprint-aware prompts.** "Plan next sprint from my backlog" (highest priority first, within the sprint's capacity, only spaces that work in that sprint), "Summarise this sprint", "Summarise next sprint".
> - **Standup digest.** "Write my standup": done and started since the last working day, what is in progress, blockers.
> - **Risk radar.** "Show the risk radar" or "which tickets are idle": sprints behind their time, over-committed sprints, tickets idle for 5 days or more, overdue tickets.
> - **Suggestions while creating a ticket.** Possible duplicates, labels, a priority from urgency words, and the likely epic. Nothing is applied until you click a chip. Viva's create preview shows the same duplicate warning.
> - **Model choice.** Built-in engine (default), Google Gemini, or any OpenAI-compatible server such as Ollama or LM Studio (base URL, model, key). Changes to tickets are always made by the built-in engine so they can be previewed and undone; the model answers questions.
>
> Not done: undo does not survive a reload; the suggestions are word-overlap based, not a language model.

**Scope**
- Preview and confirm before writes, with Undo for each action. Especially for bulk changes.
- Sprint-aware prompts: "plan next sprint from my backlog", "summarise this sprint".
- Standup digest: "write my standup" from what changed.
- Suggestions at creation: labels, priority, likely epic, duplicate detection.
- Risk radar: sprints likely to miss their goal, tickets idle too long.
- Provider setting so a local or other model can be used.

---

## Phase 7: Multi-user with SSO

Everything above works for a single user on one machine. A real team tool needs a backend: accounts, roles, live sync, notifications, and the OAuth work in Phase 3.

**Decision (9 November 2026):** Lira becomes a **multi-user application with single sign-on (SSO)**. Work starts within two to three days. The identity provider, database and hosting details are settled in the decision records under `docs/00-decisions/` before implementation starts.

Sequence agreed:
1. Decisions and design (HLD, LLD, security standard) written and reviewed first.
2. Multi-user and SSO implementation.
3. DevOps: CI/CD pipelines, environments, code and dependency scanning. These are deliberately **after** step 2.

Phase 3's real invites are designed on top of this foundation, not before it.

---

### Decided 13 November 2026, built 5 December 2026 (hosted edition)
- Status steps: whoever has Manage on a space (Owner, Admin, or a Manage grant, which is what "Space Admin" means) creates a ticket in any status and moves it anywhere. Members and Guests with Edit create in Backlog or To Do and move a ticket one step forward or back, so anyone can reopen a Done ticket. The server enforces it (`api/src/tickets/statusRules.ts`); the board, the ticket popup and bulk edit follow it. The local edition has no limit.

## Cross-cutting, any phase

- Accessibility: focus rings, aria labels on icon buttons, dark-mode contrast. (Reduced motion is respected by every animation.)
- Mobile and small-screen layout: phone and tablet layouts are in; the board, wide tables and a few older screens still scroll sideways and could be tuned.
- Performance: virtualise long lists, avoid loading all issues for every view.
- Undo toasts for moves, deletes and bulk actions.
- Consistent empty states, modals, tooltips and button sizes.
- Light-mode and browser smoke tests (Playwright) for the pages not yet verified in a browser.

### Production readiness on Azure (planned 15 Dec 2026, starts after the dev deployment)

First target: deploy Liraspaces into the dev environment with the Terraform in LiraSpaces-Infra. Then, in this order and one pull request each: observability (Application Insights, custom metrics, logs, alerts), edge and firewall (Front Door, WAF, private endpoints), autoscaling, disaster recovery. API Management is not adopted. The plan, options and open questions are in [ADR-0018](docs/00-decisions/ADR-0018-observability-edge-scaling-and-recovery.md).

### Deleting spaces, sprints, projects and the rest (to plan with the owner, not decided)

What deleting a space should do to everything that belongs to it, to be agreed before anything more is built. Done so far (12 Dec 2026, hosted edition only): a deleted space takes its own sprint rows, its grants, its stand-up calls and notes (also those of a sprint pinned to it), and its id leaves the spaces list of all-spaces sprints (a sprint that named only it is deleted) and each person's hidden and archived lists and remembered space. The shared all-spaces sprints are kept. Open: projects, roadmaps, dashboards, story boxes and mind maps tied to a space keep its id and are left as they are (delete them, keep them unassigned, or refuse the delete while they exist?); deleting a sprint, a project or a roadmap on its own; and the owner's plan that each space gets its own sprints, so a sprint then goes with its space. Details and the code that does it: ADR-0015 ("Built") and `forgetSpace.ts`. None of this touches `data/` or the local edition.

---

## Parking lot

Ideas not yet scheduled: GitHub integration (branch or PR linked to ticket, auto-move on merge), Slack and Teams notifications, CSV import from other trackers, time tracking and worklogs, notifications inbox with @mentions, dependency graph, automation rules, follow-system theme and accent colours, first-run onboarding tour.
