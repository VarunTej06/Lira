# Threat model (STRIDE) for the multi-user edition

**Status:** Proposed; part of it is now built (see "What is built, 21 November 2026" at the end). Review again before real users sign up. Scope: browser SPA, API, database, object storage, identity provider, AI providers, secrets. Assets: ticket content (may include confidential work), user identities, attachments, audit log, AI provider keys.

Actors: a legitimate user, a user of another organisation, an external guest, a malicious insider, an anonymous internet attacker, a malicious web page the user visits, a compromised dependency, a prompt-injecting author of a ticket.

## Findings table

| # | Threat | STRIDE | Where | Likelihood | Impact | Mitigation (rule IDs) | Status |
|---|---|---|---|---|---|---|---|
| T1 | User of org A reads or edits org B's ticket by guessing an id | Information disclosure, Tampering | Every object route | High if unchecked | Severe | Per-object authorisation, `org_id` scoping, RLS, negative tests per route (S-7..S-10, S-12) | Design |
| T2 | Stored XSS: a user saves hostile HTML in a comment or description; another user's session runs it | Elevation, Info disclosure | Rich-text fields | High (HTML stored today) | High | Sanitise on write and render, CSP, no inline scripts (S-16, S-29) | Design |
| T3 | Session theft or fixation | Spoofing | Cookies | Medium | High | HttpOnly/Secure cookies, rotation, idle timeout, no tokens in browser storage (S-3, S-4) | Design |
| T4 | CSRF: a hostile page makes the browser send a state-changing request | Tampering | Cookie-authenticated API | Medium | High | SameSite, CSRF token, Origin check (S-5) | Design |
| T5 | Forged or replayed login response | Spoofing | OIDC callback | Low | Severe | `state`, `nonce`, PKCE, token validation (S-1, S-2) | Design |
| T6 | Server-side request forgery through the AI provider base URL or link previews | Info disclosure, Elevation | AI settings, outbound calls | Medium (today the URL is user-typed) | High | Admin-only allow-list, block private ranges (S-19) | Design |
| T7 | Prompt injection: ticket text tells the assistant to leak data or change records | Tampering, Info disclosure | Viva | High | Medium | Text is data; model cannot write; preview + confirm; permission-filtered context (S-37..S-39) | Partly exists today |
| T8 | Mass assignment: client sets `org_id`, `reporter_id`, `role`, `version` | Tampering, Elevation | Create/update routes | Medium | High | Strict schemas, server-set ownership (S-10, S-13) | Design (partial today) |
| T9 | Privilege escalation: member makes themselves admin | Elevation | Membership routes | Medium | Severe | Role changes need admin permission, audited, cannot exceed own role (S-7, S-27) | Design |
| T10 | Leaver keeps access | Elevation | Sessions, IdP | Medium | High | Disable user revokes sessions; periodic access review (SOP 05) | Design |
| T11 | Malicious upload (malware, HTML/SVG with script, huge file) | Tampering, DoS | Attachments | Medium | High | MIME allow-list, scan, size limits, download-only for non-images, separate origin (S-18) | Design |
| T12 | Secrets leak (repo, logs, browser, backups) | Info disclosure | Config, AI keys | Medium | Severe | Key Vault, secret scanning, no secrets in logs (S-21, S-26) | Design |
| T13 | Dependency compromise or slop-squatted package | Tampering | npm supply chain | Medium | Severe | Verify packages, lockfile, audit, SBOM (S-33..S-36) | Process |
| T14 | Denial of service: huge bodies, expensive queries, AI abuse | DoS | API | Medium | Medium | Size and rate limits, pagination caps, query timeouts, AI budgets (S-32, S-40) | Design |
| T15 | Log or audit tampering; repudiation | Repudiation | Audit log | Low | High | Append-only table, restricted grants, central log shipping (S-27) | Design |
| T16 | Data loss: bad migration, deletion, region outage | Tampering, DoS | Database | Medium | Severe | PITR backups, tested restore, migration review (SOP 02, 01) | Process |
| T17 | Shared LAN token gives anonymous access (today's tablet mode) | Spoofing | Local edition only | Low (local network) | Medium | Not available in hosted edition; per-user sessions replace it (S-31) | Documented |
| T18 | Insecure defaults reach production (dev server, debug, no-login mode) | Elevation | Config | Medium | Severe | `LIRA_MODE=hosted` guards, startup checks (S-31) | Design |
| T19 | Cross-tenant leak through search, dashboards, exports or AI context | Information disclosure | Aggregations | High if forgotten | Severe | All aggregate queries share the same permission filter; tests on each (S-9, S-39) | Design |
| T20 | Clickjacking / UI redress | Tampering | SPA | Low | Medium | `frame-ancestors 'none'` (exists today as a meta/headers policy) | Exists |
| T21 | A member closes, changes or rewrites a sprint they do not manage, or forges carry-over history | Tampering, Elevation | Sprints | Medium | Medium | Server-side role and Manage checks, one-transaction close, `sprintHistory` server-owned, audit | Built |
| T22 | Personal text in stand-up notes is read by the wrong person, kept too long or edited for another day | Information disclosure, Tampering | Stand-up notes | Medium | Medium | Scope checks per read, own entry only, server-date edit window, 180-day purge, no text in logs or audit | Built |

## Trust boundaries
1. Internet ↔ Front Door/WAF. 2. Browser ↔ API (untrusted client). 3. API ↔ database/storage (private network, managed identity). 4. API ↔ identity provider. 5. API ↔ AI providers (data leaves the platform). 6. Importer ↔ production database (privileged, temporary).

## Residual risks to accept explicitly
- AI answers can still be wrong or misleading even though they cannot change data.
- A compromised identity-provider account is only as safe as the provider's MFA and policies.

## Review
Revisit when: a new route group is added, a new data type or external integration appears, or after any security incident. Owner: security lead (to be named).

## What is built, 21 November 2026 (version 4.0.0)

Checked against the code, not a pen test. "Built" means the control exists and has a test.

| Threat | State |
|---|---|
| T1, T19 Another organisation's data | Built for tickets, spaces, objects, kv, attachments, teams, grants, invitations and calls: every route is scoped by organisation and authorised per object; row-level security applies a second time on the 15 tables that carry `org_id` and on the two that belong to one through a parent (team members, call invitees) (built 28 Nov 2026: a request under `/api/orgs/<id>/` sees that organisation only, a query with no scope sees nothing; sign-in, invitations, Google's callback and the reminder and clean-up jobs work across organisations on purpose); tests use two organisations, and the database tests check the policies directly. Dashboards and search across data are only as safe as these routes, which they use |
| T2 Stored XSS | Comments are stored as escaped or sanitised HTML and rendered sanitised; the new quick comment on a call row escapes what is typed. Not independently tested Server side (8 Dec 2026): the API cleans a ticket's description and every comment with `sanitize-html` on write (`api/src/tickets/richText.ts`), with an allow-list of what the editor writes; script, iframe, event handlers, `javascript:` links, SVG pictures and unsafe styles are dropped, tests include hostile input and a database test of the stored value. CSP is not yet set |
| T3, T4 Sessions and CSRF | Built: `HttpOnly`, `Secure`, `SameSite` cookie; calls that change something need an allowed origin and the header `X-Requested-With` |
| T5 Forged login response | Built for Google: state, nonce and PKCE in a signed cookie; the ID token is checked for signature, issuer, audience, expiry, nonce and verified email |
| T8 Mass assignment | Built: zod schemas refuse unknown fields; ownership and `org_id` are set by the server |
| T9 Privilege escalation | Built: only the Owner changes roles and the Admin's right to manage access; the owner cannot be changed or removed |
| T11 Uploads | Built: private container, short-lived addresses, size checked after upload, first bytes checked against the declared type, always a download. **Malware (ADR-0016, 8 Dec 2026):** a file is `scanning` after the upload and cannot be downloaded or sent to a comment until Defender for Storage reports it `clean`; `blocked` and `scan_failed` files are never served, and a file with no answer in 25 minutes becomes `scan_failed`. The result reaches the API only through `POST /internal/attachments/scan-result`, which takes no session and accepts only an Entra access token whose signature, issuer (our tenant), audience, expiry and `oid` (the scan function's managed identity) all check out, refuses anything else with a bare 401, is rate limited per address, takes a body of fixed fields only, and answers 404 when not configured. The caller can only set `clean`, `blocked` or `scan_failed` on a row found by its stored path in `scanning`; a repeated event changes nothing, and each change is audited (ids and verdict, never the file name). Not covered: a file Defender cannot read, links to files held elsewhere, and pictures pasted into text as data URLs |
| T12 Secrets | Partly: Key Vault in the rehearsal, a separate key encrypts Google refresh tokens. No secret scanning in a pipeline yet |
| T14 Denial of service | Partly: body size limits, login attempt limits. No general rate limit |
| T15 Audit | Built: `audit_log` is insert-only for the application role |
| T6 Outbound calls | Built for Viva on the server: the three provider addresses are fixed in code, the allow-list is the administrator's `AI_PROVIDERS`, nothing from a request reaches an address, model names are restricted to plain characters |
| T7 Prompt injection | Built for Viva on the server: ticket text is flattened, marked as data and kept apart from the question; the model has no way to write; the context holds only what the caller may view; negative tests cover a hidden space and another organisation |
| T15 History | Built (7 Dec 2026): a ticket's reporter, activity, comment authors, status log and done and blocked times are written by the server from the session and its clock; an update that carries them is refused, so a client cannot forge who did what or when. Only the author may edit a comment |
| T10 | Not built: no sign-out of leavers beyond removing the membership |
| T21 Sprint close abuse | Built (11 Dec 2026): a sprint's details change only through `PATCH` for Owner and Admin; closing needs Owner, Admin or Manage on every space in scope, runs in one transaction and answers `409` a second time; `sprintHistory` and the closed time come from the server; every change is audited (`sprint.update`, `sprint.delete`, `sprint.close`) |
| T22 Personal text in stand-up notes | Built (11 Dec 2026): `calls.standup_entries` holds what people write (done, doing, blockers). Row-level security by organisation, reads checked per scope, a person edits only their own entry within a one-day window, moderation by Owner and Admin, purge after 180 days, and the audit log and metrics never carry the text. No "Download my data" yet |

Reminder emails go only to a person the system can identify without guessing: a call's invitees, or the assignee of a ticket (`assignee_id`, a member of the ticket's organisation) while that person may still see its space and has not switched reminders off (a ticket with no assignee gets no email). Emails carry a ticket key and title, never its description or comments.

Live updates (server-sent events) carry only a kind and a space number, never ticket text, a call's title, a setting or an address. A note reaches a person only when they may view that space; a note about the shared settings only Owners and Admins, and one about invitations only those who may manage access (the same rules as the lists they point at); and the session and membership are checked again for every note, so a person who is removed or logs out stops hearing at once. Streams are capped per person and last at most 55 minutes.

Two-step sign-in: a stolen password is not enough for an account that has it on; the code works once, five wrong codes end the challenge, recovery codes are stored as hashes and work once, the secret is stored encrypted, and turning it off needs a current code (so a stolen session cannot remove it). A password reset does not switch it off. Passwords known from data breaches are refused (k-anonymity: five characters of the hash leave the API, never the password).

The development server's red error page shows source code, so it must never be reachable on the hosted site. The hosted site is the built bundle behind nginx: built without source maps (`vite.config.ts`), in an image whose last stage holds only `dist` (no source, no packages, no dev server), with nginx answering 404 for any `.map` file and refusing hidden files; `src/hostedHardening.test.ts` fails if any of that changes. The development server (`npm run dev`) is for the developer's own computer only.

New risks that came with the hosted edition and are accepted for the rehearsal: a person who signs up with a password for someone else's address (the address stays unconfirmed until its owner opens the emailed link; joining an organisation needs a confirmed address where email works), until that person signs in with Google or resets the password, either of which takes the account over (ADR-0009). Password-reset links are single-use, expire in one hour, are stored only as hashes, are never confirmed to exist for an address, are rate limited, and end every session when used.
