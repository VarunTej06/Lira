# High-Level Design (HLD): multi-user Lira with SSO

**Status: partly built.** Version 4.0.0 (branch `v4.0.0`, 21 November 2026) runs the hosted edition in a rehearsal on a temporary Azure sandbox at `test.liraspaces.com`. Section 0 says what exists today and where the build differs from the design; sections 1 to 10 are the design and still the target. Choices that depend on a decision record are tagged `[ADR-00nn]`. Baseline of the local edition: [`current-state.md`](current-state.md).

## 0. As built (21 November 2026, version 4.0.0)

```mermaid
flowchart LR
  B[Browser] -->|HTTPS| DNS[Hostinger DNS<br/>CNAME test]
  DNS --> EDGE[Caddy, rehearsal only<br/>Container Instance<br/>Let's Encrypt certificate]
  EDGE --> WEB[Web app<br/>Container App, nginx]
  WEB -->|/api/*| API[API<br/>Container App, internal address<br/>NestJS]
  API --> PG[(PostgreSQL 16<br/>row-level security)]
  API --> BLOB[(Blob Storage<br/>attachments, private)]
  KV[Key Vault<br/>passwords and keys] -. given to the apps as secret settings .-> API
  API -->|sign-in, Meet links, email| G[Google]
```

Why the Container Instance: the sandbox refuses every certificate resource, so Container Apps cannot serve a custom domain over HTTPS there. Caddy, in a container instance, obtains its own certificate and forwards to the web app. This is the rehearsal setup only: Azure's own HTTPS service (Front Door or a managed certificate) is to replace it (decided 12 Dec 2026). The step-by-step rebuild is [`infra/azure-playground/README.md`](../../infra/azure-playground/README.md).

| Design in sections 1 to 10 | What is built |
|---|---|
| Fastify API | **NestJS 11** on Express 5, zod 4 schemas on every body, `pg` with parameterised SQL, argon2 passwords |
| External identity provider, OIDC, BFF cookie `[ADR-0001]` | The API keeps its own accounts (email and password) and signs people up and in with **Google** (OpenID Connect, code flow with PKCE, ID token checked). The session is an opaque token in an `HttpOnly` `__Host-lira_session` cookie (not a JWT) with an idle timeout, token rotation, a list of the person's devices and a re-check before risky actions `[ADR-0017]`. Microsoft sign-in, per-organisation SSO, SCIM and SAML are not planned now `[ADR-0009, ADR-0017]` |
| Roles and per-space grants `[ADR-0004]` | Owner, Admin, Member, Viewer, Guest on the organisation, and View, Edit or Manage on a space, project, roadmap or dashboard for a person or a team `[ADR-0010]`. Everyone who signs up owns an organisation of one |
| `DataStore` interface, `ApiStore` `[ADR-0005]` | The same React app; in hosted mode spaces and tickets are written through to the server (`services/hostedSync.ts`), projects, roadmaps and dashboards are rows (`services/hostedObjects.ts`), other settings go through `/kv` (`kvMirror.ts`). The browser database is a cache only |
| Attachments in object storage | Done: upload and download straight to Blob Storage through addresses valid for minutes, size checked after upload `[ADR-0011]`. Malware scan built 8 Dec 2026 (Defender for Storage, a storage queue, the Function in `functions/`; a file downloads only when clean) `[ADR-0016]`, not deployed yet; see [malware-scanning.md](malware-scanning.md). With no storage key set (Azure dev, shared keys off) the API signs the links with its managed identity (a user delegation key), 15 Dec 2026. The web container forwards only `POST /internal/attachments/scan-result` to the API, so the Function can report over the public address while the API itself stays internal |
| Invitations, calendar and e-mail (later phase) | Done: invitations by email (Gmail), calls with Google Meet links, repeating, shown in the calendar. No Microsoft Teams link creation yet |
| Realtime events (SSE) | Done: `GET /orgs/:orgId/events` tells open pages that tickets, spaces, projects and the other objects, stand-up calls, the shared settings or invitations changed (a note of `{ kind, spaceId }` only, fanned out between API copies with PostgreSQL LISTEN/NOTIFY), and each page asks the API again. A person's own preferences and reminder switches are not sent live; they load on the next visit. Details in LLD section 6 |
| Importer from `data/` `[ADR-0008]` | No CLI importer. In the hosted app, Settings, Import brings in a local workspace (files, a folder or a zip) through the API, and importing again skips what is already there |
| Viva on the server | Built (12 Dec 2026, ADR-0014). `POST /ai/ask` answers questions and `POST /ai/message` may propose changes (create a ticket, move one to a status, add subtasks), from the tickets the caller may see, with OpenAI, Anthropic or Gemini, on an administrator's allow-list. The model only proposes: the server checks the proposal, stores it as a preview for 10 minutes, and applies exactly that preview on `POST /ai/confirm`, as the person, with the same access checks and audit as a manual edit (the ticket rows say `via: viva`). `POST /ai/undo` takes it back for 24 hours. Viva is off per organisation until an Owner or Admin turns it on (and writes on) in Settings, and a monthly token budget limits cost. In the hosted app every message goes through this path except those the browser answers from exact numbers (counts, lists, sprint tools, risk radar, stand-up). Undo needs Viva on but not writes, so a person can always take back their own change. The local edition is unchanged. |
| Sprints as data (ADR-0015) | Built 11 Dec 2026: sprint details, planned, deleted and custom sprints are rows in `work.sprints` (V25); one route closes a sprint in one transaction; the server writes a ticket's `sprintHistory`. The local edition is unchanged |
| Written stand-ups (ADR-0013) | Built 11 Dec 2026: `calls.standup_entries` (V26) with routes under `/standup-entries`, a Notes tab in the call popups and a Stand-up notes tab on the Calls page, purged after 180 days. "Download my data" is not built |
| Front Door, WAF, private networking | Not in the rehearsal |
| Audit log, metrics, health | Done: append-only `audit_log` table, `/metrics` counters, structured logs, `/health` and `/ready` on both services |

Tests: 4473 in the app, 906 in the API and 47 in the Function (12 Dec 2026). Data model and routes as built: section 0 of [`LLD.md`](LLD.md) and [`api/README.md`](../../api/README.md).

## 1. Goals and non-goals

**Goals**
- Many people sign in with their organisation's SSO and work on shared spaces, boards, sprints, roadmaps and dashboards.
- Each user sees and changes only what their role allows; organisations are isolated from each other `[ADR-0004]`.
- Keep today's product behaviour (board, sprints, roadmaps, dashboards, Viva) and the local edition.
- Meet an enterprise bar for security, auditability, backup and operations.

**Non-goals (for this stage)**
- Offline editing (see `[ADR-0005]`), a mobile app, public marketplace apps, billing.

## 2. Context

```mermaid
flowchart LR
  U[Users<br/>browser] --> FD[Front Door + WAF]
  FD --> SPA[Static web app<br/>React SPA]
  FD --> API[Lira API<br/>Container Apps]
  U -. sign in .-> IDP[Identity provider<br/>OIDC] 
  API -- code exchange --> IDP
  API --> PG[(PostgreSQL<br/>row-level security)]
  API --> BLOB[(Blob storage<br/>attachments)]
  API --> KV[Key Vault<br/>secrets]
  API --> LLM[AI providers<br/>allow-listed]
  API --> OBS[Logs, metrics, traces]
  ADM[Org admins] --> API
```

External systems: the identity provider `[ADR-0001]`, AI model providers (admin-configured), calendar/e-mail for invites (later phase).

## 3. Components

| Component | Responsibility | Notes |
|---|---|---|
| **Web app (SPA)** | UI. Talks only to the API through a `DataStore` interface. | Same React code as today; `ApiStore` replaces local files `[ADR-0005]` |
| **API service** | Authentication session, authorisation, validation, business rules, audit, realtime events | Stateless container; Node/TypeScript `[ADR-0002]` |
| **Core package** | Types, zod schemas, sprint/roadmap/report logic, Viva's intent and sprint logic | Shared by web and API, no browser or file access `[ADR-0007]` |
| **Database** | System of record: orgs, users, memberships, spaces, tickets, comments, audit log | PostgreSQL + RLS `[ADR-0003]` |
| **Object storage** | Attachment bytes, referenced by id | Pre-signed, short-lived URLs; virus scan before release (built, not deployed: ADR-0016) |
| **Identity provider** | Sign-in, MFA, group claims | OIDC code + PKCE; BFF session cookie `[ADR-0001]` |
| **Secret store** | Database credentials, AI keys, signing keys | Key Vault, accessed through managed identity |
| **Observability** | Structured logs, metrics, traces, alerts | Request id on every log line; no tokens or ticket bodies in logs |
| **Local edition** | Today's dev-server + JSON files, behind a mode flag | Kept for single users; cannot be enabled in hosted deployments |

## 4. Key flows

### 4.1 Sign-in (BFF pattern)

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Lira API
  participant I as Identity provider
  B->>A: GET /auth/login
  A-->>B: 302 to IdP (state, nonce, PKCE challenge)
  B->>I: authenticate (MFA at IdP)
  I-->>B: 302 to /auth/callback?code&state
  B->>A: GET /auth/callback
  A->>I: exchange code + PKCE verifier
  I-->>A: id_token (+ access token)
  A->>A: validate iss, aud, exp, nonce; find/create user by sub
  A-->>B: Set-Cookie __Host-lira_session (HttpOnly, Secure, SameSite=Lax)
  B->>A: GET /api/v1/me (cookie)
  A-->>B: user, memberships, roles
```

### 4.2 Change a ticket

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as PostgreSQL
  B->>A: PATCH /api/v1/issues/{id} (version, fields) + CSRF token
  A->>A: session -> user; authorise(user, space, "issue:update")
  A->>A: validate body (zod, unknown fields rejected)
  A->>D: UPDATE ... WHERE id AND org_id AND version = n
  alt version matches
    D-->>A: 1 row
    A->>D: INSERT audit_log, status_log
    A-->>B: 200 new version
    A-->>B: (other clients) event issue.updated
  else stale
    D-->>A: 0 rows
    A-->>B: 409 conflict
  end
```

### 4.3 Viva AI request
User message → API → the model is given only the caller's permitted data (tickets as data, never instructions) and answers with a reply and, when the organisation allows writes and the caller may edit, a **proposal** in a fixed JSON shape. The server checks the proposal (strict schema, only tickets and spaces in the context, only spaces the caller may edit), stores it as a **preview** for 10 minutes and returns a summary it wrote itself. The user confirms; the API applies exactly that preview as the user (same authorisation, access re-check and audit path as a manual edit, `via: viva`), in one transaction, and returns an undo id valid for 24 hours. Model providers receive only sanitised, size-limited text, have a fixed address, and never get write access `[existing rule, kept]`. The local edition keeps the app's own intent engine, preview and in-memory undo.

## 5. Data and tenancy (summary)
Organisation → Space → Ticket. Projects, Sprints, Roadmaps, Dashboards, Teams belong to an organisation. Every row carries `org_id`; Postgres RLS enforces it a second time. Details in [`LLD.md`](LLD.md).

## 6. Quality attributes (targets to be agreed)

| Attribute | Proposed target | How we verify |
|---|---|---|
| Security | OWASP ASVS L2 for the API and SPA; no critical/high findings open | Threat-model review, SAST/DAST, pen test before launch |
| Isolation | Zero cross-tenant reads/writes | Automated negative tests on every route |
| Availability | 99.9% monthly for the API (to be confirmed) | Health probes, alerts, status page |
| Performance | p95 board load < 1.5 s for 2,000 tickets in a space; p95 write < 303 ms | Load test in staging |
| Durability | Point-in-time restore; RPO ≤ 15 min, RTO ≤ 4 h (to be confirmed) | Quarterly restore drill (SOP 02) |
| Auditability | Every write and permission change recorded, retained per policy | Audit tests and sampling |
| Maintainability | Complexity/size limits in `CLAUDE.md`; ≥ today's 3950 app tests and 456 API tests, growing; zero lint warnings; no import cycles | Quality gates (DevOps step) |
| Accessibility | WCAG 2.1 AA for core flows | Axe checks, manual review |

## 7. Deployment view (target, built in the DevOps step)
Environments dev → staging → prod. Container image per release; database migrations run as a gated step; blue/green or revision-based rollout with a one-command rollback (SOP 01). Infrastructure as code. Private networking to the database and storage.

## 8. Migration approach
1. Extract the shared `core` package without behaviour change.
2. Introduce the `DataStore` interface; keep `LocalFilesStore` as the default.
3. Build the API and database; implement `ApiStore` feature by feature behind a flag.
4. Import existing data with the importer `[ADR-0008]`.
5. Turn on SSO and roles; remove the hosted deployment's ability to run in "no login" mode.

## 9. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Cross-tenant data leak | Severe | Two enforcement layers; negative test per route; code owners on data access |
| Stored XSS via rich text between users | High | Sanitise on write and render; strict CSP (exists today) |
| Big-bang rewrite stalls delivery | High | Strangler approach; one feature at a time behind `DataStore` |
| Embedded ticket arrays and base64 attachments slow the database | Medium | Normalise tables; move bytes to object storage |
| AI-generated code adds complexity and unreviewed security gaps | Medium | `CLAUDE.md` rules, review checklist, ratchet on complexity |
| Scope grows while decisions are open | High | Readiness gate in `00-decisions/README.md` |

## 10. Open questions
See "Open questions for the product owner" in [`../00-decisions/README.md`](../00-decisions/README.md).
