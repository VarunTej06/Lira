# JWTs and session cookies in Liraspaces: from scratch, what we do, what enterprise needs

Written for the owner's discussion on 12 Dec 2026 (branch `feat/jwt-session-cookies`) and brought up to date the same day after the owner's decisions, which are recorded in [ADR-0017](../00-decisions/ADR-0017-session-cookies-and-hardening.md). Each item below is marked **Built** (on that branch, with tests) or **Not planned now** (it depends on a future customer).

## 1. The problem both of them solve

A web server forgets you between requests. Every click is a brand new request ("GET /api/tickets"), and nothing in it says who you are. After you type a password once, the server needs a way to recognise you on the next thousand requests without asking for the password again. The answer is always the same shape: **give the browser a small secret after sign-in, and make the browser send it back every time.** The two popular ways to build that secret are:

- a **session** (an opaque random string; the server keeps a record of it), and
- a **JWT** (a signed, self-describing string; the server keeps nothing and just checks the signature).

A **cookie** is not a third option. A cookie is only the *envelope*: the browser's built-in way of storing a small value and sending it automatically to the site that set it. You can put a session id in a cookie, or a JWT in a cookie. People mix these words up all the time, so keep them apart:

| Word | What it is | Where it lives |
|---|---|---|
| Cookie | A container the browser stores and sends back by itself | In the browser |
| Session | A server-side record of "this person is signed in" | In our database |
| Session ID / token | The random string that points to that record | In the cookie |
| JWT | A string that carries the person's facts inside it, signed so it cannot be forged | Anywhere (cookie, header, memory) |

## 2. Session cookie, explained step by step

1. You send your email and password to `POST /api/auth/login`.
2. The server checks the password (Argon2id hash).
3. The server makes 32 random bytes, for example `k3J...` (43 characters). This is the **token**. Nobody can guess it.
4. The server stores a row in the `sessions` table: your user id, **the SHA-256 hash of the token** (never the token itself), when it expires.
5. The server answers with `Set-Cookie: lira_session=<token>; HttpOnly; Secure; SameSite=Lax; Max-Age=...`.
6. From now on the browser sends `Cookie: lira_session=<token>` on every request to our site, with no code from us.
7. On each request the server hashes the cookie value, looks the hash up in `sessions`, finds your user, and knows who you are.
8. Log out = the server deletes the row. The cookie is now worthless, even if someone copied it earlier.

Why store only the hash? If someone steals a copy of the database, they get hashes. A hash cannot be turned back into the token, so they cannot sign in as anyone.

What the three cookie flags do:

- **HttpOnly**: JavaScript on the page cannot read the cookie. If an attacker injects a script (XSS), they still cannot steal the session token.
- **Secure**: the browser only sends it over HTTPS, never plain HTTP.
- **SameSite=Lax**: the browser does not send it on cross-site POST requests. This is the first layer of defence against CSRF (another website tricking your browser into acting as you).

**Strength:** the server is in control. Delete the row and the person is out, immediately. **Cost:** one database lookup per request.

## 3. JWT, explained step by step

A JWT (JSON Web Token) is three pieces joined by dots: `header.payload.signature`.

- **Header:** which algorithm signed it (for example `RS256`) and which key (`kid`).
- **Payload ("claims"):** facts such as `sub` (who), `iss` (who issued it), `aud` (who it is for), `exp` (when it expires), `iat` (when it was made), plus anything else we add (for example the role).
- **Signature:** the issuer signs header and payload with a **private key**. Anyone with the matching **public key** can check the signature. If one character of the payload is changed, the signature no longer matches.

It is only **encoded, not encrypted**. Anyone can read the payload (it is Base64). They just cannot change it. So a JWT must never carry secrets.

The server flow: sign-in succeeds, the server signs a JWT, the client sends it back (usually `Authorization: Bearer <jwt>`), the server verifies signature, `iss`, `aud` and `exp`, and trusts the claims **without a database lookup**.

**Strength:** no lookup, so it scales across many servers and works between different systems (this is why Google, Microsoft and Azure use them). **Cost:** you cannot take it back. Until `exp`, a stolen or stale JWT works. To revoke you need a deny list, which brings back the database lookup you were avoiding. So JWTs are given short lives (5 to 15 minutes) and paired with a **refresh token**, which is itself a stored, revocable, opaque token. At that point the design is a session in disguise.

### Side by side

| | Session cookie (opaque token) | JWT |
|---|---|---|
| Server stores state | Yes, a row per sign-in | No (unless refresh tokens or a deny list) |
| Revoke at once | Yes, delete the row | Hard, only by expiry or a deny list |
| Check cost | One DB lookup | Signature check only |
| Role change takes effect | Immediately (we read it live) | Only when the token is renewed |
| Size | 43 characters | 800 characters or more |
| Typical use | A browser app talking to its own server | Between services, and third parties (Google, Entra) |
| Main danger | CSRF (needs SameSite and an origin check) | Theft while valid; a badly checked signature or `alg` |

## 4. What Liraspaces does (hosted edition)

**The decision (ADR-0009, ADR-0001, ADR-0017): our own users do NOT use JWTs. They use an opaque session token in an HttpOnly cookie.** This is the "backend-for-frontend" pattern: the browser never holds an access token, only a cookie it cannot read.

### 4.1 The session

| Item | Value | Where |
|---|---|---|
| Cookie name | `__Host-lira_session` over HTTPS (`lira_session` when `COOKIE_SECURE=false`, because the prefix needs `Secure`) | `cookieName()` in `api/src/auth/session.ts` |
| Value | 32 random bytes, base64url, 43 characters | `newToken()` |
| Stored | SHA-256 hash only, in `identity.sessions` (`token_hash`, `user_id`, `remember`, `created_at`, `last_seen_at`, `expires_at`, and since V27 `previous_token_hash`, `rotated_at`, `user_agent`, `ip_hint`) | `session.ts`, V1 and V27 migrations |
| Flags | `HttpOnly; Secure; SameSite=Lax; Path=/` | `sessionFlags()` |
| Absolute lifetime | 12 hours (`SESSION_HOURS`, 1 to 168), or 7 days with "Remember me" (`REMEMBER_DAYS`, 1 to 30; it was 30) | `config.ts`, `sessionSeconds()` |
| Idle timeout | 30 minutes unused (`SESSION_IDLE_MINUTES`, 5 to 720); "Remember me" 3 days (`REMEMBER_IDLE_DAYS`, 1 to 30) | `AuthService.authenticate()` |
| Rotation | A new token every 15 minutes of use (`SESSION_ROTATE_MINUTES`); the old one works 30 more seconds; the absolute expiry never moves | `session.guard.ts`, `auth.service.ts` |
| Limit | 10 sessions per person (`MAX_SESSIONS_PER_USER`); the least recently used end first | `createSession()` |
| Where `Secure` is switched off | Only if `COOKIE_SECURE=false` (local testing) | `config.ts` |

### 4.2 How each request is checked

- `SessionGuard` (`session.guard.ts`) reads the cookie and calls `AuthService.authenticate()`, which joins `sessions` to `users` where the hash matches (the current token, or the previous one for 30 seconds after a rotation) and `expires_at > now()`. No match, or a session unused for longer than the idle limit: **401** (an idle one is deleted and audited as `session.idle_expired`). It updates `last_seen_at` at most once a minute, and when the token is older than the rotation time it replaces it and sends the new cookie. In the app, a 401 after being signed in lands on `/login?ended=1` with "You were signed out after being away for a while. Sign in again."
- `me()` then loads the person's organisations and roles **fresh from the database every request**. So changing a role or removing someone from an organisation takes effect on the very next call. A JWT would not give us this for free.
- Every data route is behind `ClientGuard` + `SessionGuard`. Only `/health`, `/ready` (and `/metrics` with its own token) skip it. Authorisation (role, per-space grant, tenant) is then checked per object on the server (ADR-0004).
- The live-updates stream (`events.controller.ts`) reads the same cookie and re-checks the session when it opens; streams end after a while so a new one re-checks.

### 4.3 CSRF defence (because we use cookies)

Cookies are sent automatically, so another website could make your browser send a request. We stop this in three layers (`csrf.ts`, `client.guard.ts`):

1. `SameSite=Lax` on the cookie.
2. Any call that changes something (not GET/HEAD/OPTIONS) must have an `Origin` header that is on our fixed `ALLOWED_ORIGINS` list.
3. It must also carry `X-Requested-With: liraspaces`, which a plain HTML form cannot send.

The app (`lira-app/src/services/authApi.ts`) calls with `credentials: 'same-origin'` and the header.

### 4.4 Every way of signing in ends in the same session

- **Email + password:** Argon2id; wrong email and wrong password look identical and take the same time; 5 wrong tries per email and 20 per address in 15 minutes lock sign-in (429); password must not be in the leaked-password list (Have I Been Pwned, k-anonymity).
- **Two-step (authenticator app + 10 recovery codes):** after the password the server returns a short-lived **challenge**; the session only starts after the code is right (`two-step.service.ts`).
- **Google sign-in:** OpenID Connect, Authorization Code + PKCE, handled by the API (BFF). Google's reply **is** a JWT (the ID token). We verify its signature against Google's public keys, and check `iss`, `aud`, `exp` and the `nonce` (`google-id-token.ts`, `google-login.service.ts`). State, nonce and PKCE secret travel in a short-lived signed `HttpOnly` cookie limited to `/api/auth/google`. Once verified, we **throw the Google token away** and start our own normal session. So Google's JWT is used once, at the door.
- **Email confirmation and password reset:** one-time links (24 h and 1 h), a reset ends every session of that person; a Google sign-in that takes over an account also ends its sessions and removes its password.
- **Signed-in password change** (`POST /api/me/password`): needs the current password and ends the person's other sessions. Turning two-step on or off ends the other sessions too.

### 4.5 Where JWTs ARE used today

1. **Google ID token** (above): checked once at sign-in.
2. **Malware-scan Function to API** (ADR-0016): the Azure Function calls `POST /internal/attachments/scan-result` with `Authorization: Bearer <Entra access token>`. `api/src/attachments/scan-auth.ts` and `entra-token.ts` verify the signature against Microsoft's keys (JWKS, cached, with a limit on refetching), the tenant, the audience, and that it is the one managed identity. That is machine-to-machine, the right place for a JWT.

### 4.6 What is cleaned up automatically

An hourly job (`maintenance.service.ts`) deletes expired rows from `sessions`, `login_attempts`, `email_tokens` and others. Every sign-up, login (ok, wrong, locked) and logout writes an append-only audit row.

### 4.7 Devices, re-check and headers (built 12 Dec 2026)

- **Settings > Security** has "Change password" and "Where you're signed in": each session with its device ("Chrome on Windows", read from the browser's User-Agent), a shortened address (last part removed, never the full one), when it started and was last used; sign out one, or sign out of every other device (`GET /api/me/sessions`, `DELETE /api/me/sessions/:id`, `POST /api/me/sessions/revoke-others`).
- **Re-check before risky actions:** deleting a space, changing a role and removing a member need the password or a two-step code entered again within the last 20 minutes (`POST /api/me/reauth`, `REAUTH_MINUTES`). Without it the API answers 403 `reauth_required` and the app opens one shared dialog (`services/sessionGuard.ts`, `askReauth.ts`) and repeats the action.
- **A leaver:** removing a member who belongs to no other organisation ends their sessions.
- **Headers:** every API answer carries `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a `Permissions-Policy`, COOP `same-origin`, CORP `same-site`, and HSTS when the request came over HTTPS (`api/src/common/securityHeaders.ts`). The web app's own headers, including an enforcing CSP and HSTS, are sent by nginx (`lira-app/nginx.conf`).
- **Audit and metrics:** `session.revoke`, `session.revoke_others`, `session.idle_expired`, `auth.password_change`, `auth.reauth`; `auth_session_rotations_total`, `auth_session_idle_expired_total`, `auth_password_change_total`, `auth_reauth_total`.

### 4.8 The local edition

No login at all (a single user, files in `data/`). It must be impossible to turn that mode on in a hosted deployment (ADR-0001).

## 5. Honest assessment: why not just switch to JWT?

For a browser app that talks to its own API, an opaque server-side session in an HttpOnly cookie is what current guidance recommends (OWASP, and the "BFF" pattern from the OAuth browser-apps draft). It gives instant revocation and live roles, which JWTs make harder, and the one database lookup per request is cheap next to our other queries. **Replacing it with JWTs would not make Lira more enterprise. It would usually make it weaker.** "Enterprise" is not "uses JWT". It is: strong sign-in (SSO, MFA), tight session control, auditability, and no way for one stolen thing to cause lasting damage. JWT belongs where we already use it: tokens issued by a provider (Google, Entra) and service-to-service calls.

## 6. Enterprise checklist: built, and not planned now

"Built" means it is on the branch with tests. "Not planned now" means the owner decided on 12 Dec 2026 that it waits for a customer who needs it ([ADR-0017](../00-decisions/ADR-0017-session-cookies-and-hardening.md)).

### A. Session lifecycle

| # | Item | Status |
|---|---|---|
| A1 | **Idle timeout**: 30 minutes (3 days for "Remember me"), from `last_seen_at` | Built |
| A2 | **Absolute maximum**: 12 hours, "Remember me" 7 days (was 30). OWASP's guidance is 15 to 30 minutes idle and 8 to 12 hours absolute for a normal application. Per-organisation limits are not planned now | Built (global settings) |
| A3 | **Rotate the token** every 15 minutes of use, the old one valid 30 seconds, expiry never extended | Built |
| A4 | **"Your devices" page and sign out everywhere**: device, shortened address, last used; end one or all others | Built |
| A5 | **End other sessions when a credential changes**: password change, two-step on or off, reset, Google takeover. (A change of email does not exist yet.) | Built |
| A6 | **Leaver**: removing a member who belongs to no other organisation ends their sessions. A whole-company "suspend account" is not planned now | Built (removal); suspend not planned now |
| A7 | **Concurrent session limit**: 10 per person, the least recently used end first. A per-organisation limit is not planned now | Built (global) |

### B. Cookie hardening

| # | Item | Status |
|---|---|---|
| B1 | **`__Host-` prefix**: `__Host-lira_session`. The browser refuses it unless it is `Secure`, `Path=/` and has no `Domain`, so a sibling sub-domain cannot overwrite it. Everyone signs in once after the rename | Built |
| B2 | **SameSite**: stays `Lax` (a link from email must land you signed in) | Kept |
| B3 | **Re-authentication for sensitive actions**: delete a space, change a role, remove a member. Changing the email and exporting data do not exist yet; turning two-step off already needs a current code | Built for the three actions |
| B4 | **CSRF token as well**: Origin check plus the custom header plus `SameSite` is already acceptable (OWASP's "custom header" defence); a double-submit token is optional | Not needed now |

### C. Enterprise single sign-on

| # | Item | Status |
|---|---|---|
| C1 | **Microsoft Entra ID sign-in** | Not planned now (Google only) |
| C2 | **Per-organisation SSO**, and requiring it | Not planned now |
| C3 | **Domain verification and just-in-time join** | Not planned now |
| C4 | **SCIM provisioning** | Not planned now |
| C5 | **SAML** | Not planned now |
| C6 | **MFA policy** an organisation can require | Not planned now (two-step stays optional per person) |
| C7 | **Back-channel logout from an identity provider** | Not planned now |

### D. Where a JWT would actually help us

1. **Service-to-service** (Function to API) already uses an Entra JWT: keep, and use the same pattern for any future worker.
2. **Public API tokens or personal access tokens** for customers' scripts, as opaque, scoped, revocable, hashed tokens: not planned now.
3. **Short-lived signed links** (the attachment download addresses, an email invite): signed values with `exp`, as now.
4. A **short-lived internal JWT** minted from the session at a gateway, only if the API is ever split into services: not needed.

### E. Operations and evidence

| # | Item | Status |
|---|---|---|
| E1 | Account-wide lock after many different addresses fail (ADR-0009's not-yet-done list) | Not built yet |
| E2 | Alerts: spike in 401/429, many sessions from one address, impossible travel | Counters exist; alert rules not built |
| E3 | Audit of session events: `session.revoke`, `session.revoke_others`, `session.idle_expired`, `auth.password_change`, `auth.reauth` (rotation is counted as a metric, not audited, so it does not flood the log) | Built |
| E4 | The privacy notice must mention the device name and shortened address a session keeps | Not done yet |
| E5 | Negative tests: stolen-then-revoked token, idle expiry, rotated old token inside and outside the grace, `__Host-` flags, another person's session id, the cap, `reauth_required` | Built |
| E6 | Cookie signing key and OIDC client secrets in Key Vault, no secrets in logs | Key Vault as before; unchanged |

## 7. What came next

1. **Done on this branch:** B1, A1 to A5, A7, A6 (removal), B3, E3, E5, the devices page and the re-check dialog.
2. **Still open:** E1 (account-wide lock), E2 (alert rules), E4 (privacy notice text), and TLS from an Azure service in front of the web app instead of Caddy (ADR-0017 decision 12).
3. **Waits for a customer:** everything in section C, personal access tokens and per-organisation limits. Each would be its own ADR and branch (ADR-0001 stays as the starting point for SSO).

## 8. Decisions, and the owner's answers (12 Dec 2026)

1. **Keep opaque session cookies for browser users?** Yes. JWT only for providers (Google's ID token) and services (the scan Function's Entra token).
2. **Idle timeout and maximum?** 30 minutes idle and 12 hours absolute; "Remember me" 3 days idle and 7 days absolute. Set by environment settings for the whole deployment, not per organisation.
3. **Microsoft Entra, and an identity provider per organisation?** Not planned now.
4. **SCIM and SAML?** Not planned now; they depend on future customers.
5. **Re-authentication for which actions?** Delete a space, change a role, remove a member.
6. **Public API tokens?** Not planned now.
7. **Store device and IP for the devices page?** Yes: the User-Agent (at most 200 characters) and an address with its last part removed. Still to do: say so in the privacy notice.
8. **TLS?** From an Azure service in front of the web app; the Caddy container instance is the rehearsal setup only.

## 9. Files to know

| Area | File |
|---|---|
| Token, cookie string and flags | `api/src/auth/session.ts` |
| Who is calling | `api/src/auth/session.guard.ts`, `AuthService.me()` in `auth.service.ts` |
| Login, signup, logout, two-step | `api/src/auth/auth.controller.ts`, `auth.service.ts`, `two-step.service.ts` |
| Google (JWT verification) | `api/src/auth/google-login.service.ts`, `google-id-token.ts` |
| CSRF | `api/src/auth/csrf.ts`, `client.guard.ts` |
| Limits | `api/src/auth/rate-limit.ts`, `rate-limit.guard.ts` |
| Function to API JWT | `api/src/attachments/scan-auth.ts`, `entra-token.ts`, `functions/src/notifyApi.ts` |
| Clean-up | `api/src/maintenance/maintenance.service.ts` |
| Devices, password change, re-check | `api/src/auth/sessions.service.ts`, `deviceLabel.ts`, `ipHint.ts`; app: `lira-app/src/components/settings/SessionsSection.tsx`, `ChangePasswordSection.tsx`, `services/sessionGuard.ts`, `askReauth.ts` |
| API headers | `api/src/common/securityHeaders.ts` |
| Settings | `api/src/config.ts` (`COOKIE_SECURE`, `SESSION_HOURS`, `REMEMBER_DAYS`, `SESSION_IDLE_MINUTES`, `REMEMBER_IDLE_DAYS`, `SESSION_ROTATE_MINUTES`, `MAX_SESSIONS_PER_USER`, `ALLOWED_ORIGINS`, `TRUST_PROXY_HOPS`) |
| Table | `identity.sessions` in `database/SCHEMA.md` |
| Decisions | ADR-0001, ADR-0004, ADR-0009, ADR-0016, ADR-0017; threat model T3, T4, T10 |
