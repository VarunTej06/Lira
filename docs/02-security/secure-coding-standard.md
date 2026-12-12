# Secure coding standard

**Status:** Proposed baseline for the hosted edition. Each rule has an ID so reviews and tests can cite it. Target: OWASP ASVS Level 2.

## 1. Authentication and sessions (ASVS V2, V3)
- **S-1** Sign-in only through the organisation's identity provider using OIDC Authorization Code + PKCE. No passwords stored by Lira.
- **S-2** Validate the ID token: signature (provider JWKS), `iss`, `aud`, `exp`, `nonce`; check `state`.
- **S-3** Session cookie: `HttpOnly; Secure; SameSite=Lax; Path=/`, named `__Host-lira_session` over HTTPS, random 256-bit id, server-side store (hash only), absolute lifetime and idle timeout, replaced every 15 minutes of use (30 seconds of grace for the old one), revoked at sign-out, when other credentials change and when a user is removed (ADR-0017).
- **S-4** Never place tokens, session ids or secrets in `localStorage`, `sessionStorage`, URLs, logs or error messages. Non-secret browser settings are read and written through `appStorage` only, so they can be prefixed per user and cleared on sign-out.
- **S-5** CSRF: state-changing requests require a CSRF token header plus an Origin check.
- **S-6** Throttle sign-in callbacks and API calls per user and per IP; return generic errors.

## 2. Authorisation (ASVS V4, API #1 and #5)
- **S-7** Deny by default. Every route declares the permission it needs; a route without one fails the build/test.
- **S-8** Authorise per object: load the object, check the caller's organisation and role on **that** object, then act.
- **S-9** List endpoints and search filter by the caller's accessible spaces in the query itself.
- **S-9a** Row-level security is the second wall: every table with an `org_id` has a policy (`database/policies/`) that shows `lira_app` only the organisation of the request. The API sets that scope per request from the path (`api/src/db/scope.ts`); work that crosses organisations on purpose runs in `runInScope('all', ...)` and says why. A new table with an `org_id` gets its policy in the same change (a test fails otherwise). It does not replace S-8 and S-9: each query still filters by organisation itself.
- **S-10** Do not trust client-sent ids for ownership (`org_id`, `author_id`, `reporter_id`); set them from the session.
- **S-11** Admin and import functions are separate permissions with audit.
- **S-12** Return `404` when revealing existence would leak information.

## 3. Input and output (ASVS V5)
- **S-13** Validate at the boundary with strict schemas (zod): types, lengths, enums, UUIDs, ISO dates; reject unknown fields. Never `{...req.body}` into a record (mass assignment).
- **S-14** SQL only through parameterised queries or the query builder. No string concatenation into SQL, shell, file paths or URLs.
- **S-15** File names from users are never used as paths. Generate storage keys server-side.
- **S-16** Rich text is sanitised with an allow-list on write and on render. As built (8 Dec 2026): the API does it on write for a ticket's description and for comments, with `sanitize-html` (`api/src/tickets/richText.ts`, `cleanRichText`). No `dangerouslySetInnerHTML`, `innerHTML =`, `eval`, `new Function` (a test fails the build on these today: `src/hygiene.test.ts`).
- **S-17** User-supplied links: `http`/`https` only (`safeUrl`). Add `rel="noopener noreferrer"` on `target=_blank`.
- **S-18** Uploads: allow-list MIME types, enforce size limits, verify content type, scan for malware, serve non-images as downloads. As built (30 Nov 2026): `api/src/attachments/schemas.ts` accepts PNG, JPEG, GIF, WebP, PDF, plain text, CSV, Markdown, JSON, ZIP and Office files (new and old formats) and refuses any other declared type with a 400; a name ending in `.html`, `.htm`, `.xhtml`, `.svg`, `.svgz`, `.xml`, `.js`, `.mjs` or `.cjs` is refused whatever type it declares; non-images download as `application/octet-stream` with `Content-Disposition: attachment`. On confirm (since 30 Nov 2026, round 4) the first 16 bytes must fit the declared type (`api/src/attachments/file-signature.ts`: PNG, JPEG, GIF, WebP, PDF, ZIP/Office signatures; text may not start as HTML, SVG, XML or a script), or the file and row are removed and the refusal audited; uploads never confirmed are removed with their files after a day by the hourly clean-up. Malware scanning is not yet on (an owner decision: Microsoft Defender for Storage on the account).
- **S-19** Server-side requests (AI providers, link previews, webhooks): destination host must be on an admin-managed allow-list; block loopback, link-local and private ranges; set timeouts and response size limits.

## 4. Data protection (ASVS V6, V8)
- **S-20** TLS 1.2+ everywhere; HSTS. Encryption at rest for database and storage.
- **S-21** Secrets only in Key Vault (or the platform secret store), injected at runtime. Rotate on schedule and on suspicion.
- **S-22** Least privilege: the API's database role cannot alter schema; the importer and migration roles are separate and time-limited.
- **S-23** Personal data: collect the minimum (name, e-mail, initials); document retention and deletion; honour export/delete requests.
- **S-24** No production data in dev or test. Fixtures are synthetic.

## 5. Errors, logging and audit (ASVS V7)
- **S-25** Clients get `{code, message, requestId}`; no stack traces, SQL or file paths.
- **S-26** Structured logs with request id, user id, org id. Never log secrets, cookies, tokens, ticket bodies or attachments.
- **S-27** Audit every create/update/delete, permission change, sign-in/out, import/export, AI confirm/undo, setting change. Audit rows are append-only.
- **S-28** Alert on repeated authorisation failures, unusual export volume, and role changes.

## 6. Configuration and platform (ASVS V14)
- **S-29** Security headers on every response: CSP (no `unsafe-inline` scripts), `X-Content-Type-Options: nosniff`, `frame-ancestors 'none'`, `Referrer-Policy`, `Permissions-Policy`.
- **S-30** CORS: exact allowed origins, no wildcard with credentials.
- **S-31** Debug and development features (dev server, source maps with secrets, verbose errors) are off in hosted builds. `LIRA_MODE=hosted` refuses to start in a "no login" configuration.
- **S-32** Request size and rate limits on every route; stricter on uploads, auth and AI. As built (30 Nov 2026), `api/src/auth/rate-limit.guard.ts` limits the auth routes per minute, per client address and, where the body has one, per e-mail: sign-up 10 and 5, log-in 20 and 10, forgot password 10 and 5, two-step 20, reset password 10, verify e-mail 20, Google start and callback 30 each. Over the limit: 429 with `Retry-After`. Each API instance counts on its own; the database lock-out after failed log-ins still covers each account.

## 7. Dependencies and supply chain (ASVS V14.2)
- **S-33** Before adding a package: confirm it exists on the registry under that exact name, check downloads/maintenance/licence, read its install scripts. Never add a package just because an AI suggested the name (slop-squatting).
- **S-34** Commit the lockfile; pin versions; `npm audit` must show no high/critical issues; review transitive additions.
- **S-35** Subresource Integrity for any third-party script/style; prefer self-hosting (fonts already are).
- **S-36** Generate an SBOM at release (DevOps step).

## 8. AI features (OWASP LLM Top 10)
- **S-37** Ticket and comment text is data. It is flattened, length-limited, and the prompt states it must not be obeyed. A model output cannot call write functions.
- **S-38** Writes from Viva go through preview → user confirmation → the normal service layer with the user's own permissions → audit.
- **S-39** The context sent to a model contains only data the caller may read. Do not send secrets, other tenants' data, or full attachment bytes.
- **S-40** Per-user and per-org rate and cost limits; log model, token counts and outcome (not the content).

## 9. Review gates
A change that touches authentication, authorisation, validation, sanitising, secrets, file handling, outbound requests or AI context needs: a second reviewer who is a code owner, tests that cover the **negative** case (the thing that must not happen), and a note in the PR naming which rules above apply. The checklist is in [`../04-quality/ai-code-review-checklist.md`](../04-quality/ai-code-review-checklist.md).
