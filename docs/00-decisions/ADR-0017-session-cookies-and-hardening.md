# ADR-0017: Session cookies and their hardening (no JWT for browser users)

- **Status:** Accepted (12 Dec 2026) by the owner: opaque session cookies for browser users, the limits below, and no enterprise single sign-on for now
- **Date proposed:** 2026-12-12
- **Decision owner:** product owner
- **Reviewers:** API maintainers; security review (session lifetime, re-check, what is stored per session)

The beginner's explanation of cookies, sessions and JWTs, with what is built, is [jwt-and-session-cookies-explained.md](../02-security/jwt-and-session-cookies-explained.md).

## Context

ADR-0001 and ADR-0009 chose an opaque session token in an `HttpOnly` cookie, backed by one row per sign-in. The question came up again on 12 Dec 2026: should browser users get JWTs, and what does an enterprise customer expect of sessions? The session had a fixed lifetime (12 hours, or 30 days with "Remember me"), no idle timeout, a token that never changed, no list of devices and no re-check before risky actions. The threat model (T3, T10) already promised an idle timeout, rotation and a revoke on leaving.

## Decision

1. **Browser users keep an opaque server-side session token in an `HttpOnly` cookie. No JWT for them.** JWT stays where it already is: the ID token Google sends at sign-in (checked once, then thrown away) and the Entra access token the malware-scan Function sends to the API (ADR-0016).
2. **Cookie name `__Host-lira_session`** when `COOKIE_SECURE` is true, else `lira_session` (plain-http local runs cannot use the prefix). The `__Host-` prefix makes the browser refuse the cookie unless it is `Secure`, `Path=/` and has no `Domain`, so a sibling sub-domain cannot plant or overwrite it. Flags stay `HttpOnly; Secure; SameSite=Lax; Path=/`. Everyone signs in once more after the rename.
3. **Lifetimes** (OWASP session guidance: 15 to 30 minutes idle for a normal application, 8 to 12 hours absolute; a short idle limit, a bounded absolute limit, a week at most for "remember me"):

   | Setting | Default | Range | Meaning |
   |---|---|---|---|
   | `SESSION_IDLE_MINUTES` | 30 | 5 to 720 | A normal session unused this long is ended |
   | `SESSION_HOURS` | 12 | 1 to 168 | A normal session's absolute limit |
   | `REMEMBER_IDLE_DAYS` | 3 | 1 to 30 | "Remember me" session unused this long is ended |
   | `REMEMBER_DAYS` | 7 (was 30) | 1 to 30 | "Remember me" absolute limit |
   | `SESSION_ROTATE_MINUTES` | 15 | 1 to 120 | The token is replaced this often while the session is used |
   | `MAX_SESSIONS_PER_USER` | 10 | 1 to 50 | The oldest least recently used sessions past the limit are ended at sign-in |
   | `REAUTH_MINUTES` | 20 | 1 to 60 | How long a re-check counts (built with V28) |

4. **Rotation.** When a request arrives with a token older than `SESSION_ROTATE_MINUTES`, the server stores a new token hash, keeps the previous hash and the time (`previous_token_hash`, `rotated_at`), and sends the new cookie. The previous token still works for **30 seconds** so requests already in flight, and an event stream reconnecting, are not refused. Rotation never moves `expires_at`: it cannot extend a session. One `UPDATE` that only the first of several parallel requests wins makes the token change once.
5. **Idle expiry** is judged from `last_seen_at` (written at most once a minute). An idle session is deleted when it is next used, with the audit row `session.idle_expired`; the hourly clean-up deletes the rest.
6. **What is stored per session** (V27): `previous_token_hash`, `rotated_at`, `user_agent` (at most 200 characters, control characters removed) and `ip_hint` (an IPv4 address with its last number zeroed, an IPv6 address cut to its first three groups; never the full address). `reauth_at` comes with V28. The device name ("Chrome on Windows") is worked out from the user agent when the list is shown (`deviceLabel.ts`).
7. **A person sees and controls their own sessions** (all behind `SessionGuard` and `ClientGuard`, scoped to the caller; another person's session is "not found"):
   - `GET /api/me/sessions`: the list (device, address hint, created, last used, remember, which one is this);
   - `DELETE /api/me/sessions/:id`: end one;
   - `POST /api/me/sessions/revoke-others`: end every other session, answers `{ ended }`;
   - `POST /api/me/password` `{ currentPassword, newPassword }`: change the password (the breach list applies) and end every other session;
   - `POST /api/me/reauth` `{ password? | code? }`: a fresh check of the password or a two-step code, recorded on the session as `reauth_at`, good for `REAUTH_MINUTES` (20).
8. **Re-check before risky actions.** Deleting a space, changing a role and removing a member answer `403` with the code `reauth_required` when the session has no recent re-check; the app opens one shared dialog (`services/sessionGuard.ts`, `askReauth.ts`) and repeats the action.
9. **Other sessions end when the credentials change:** a password change, turning two-step on or off, a password reset and a Google takeover. Removing a member who belongs to no other organisation ends their sessions too.
10. **API security headers on every answer** (`api/src/common/securityHeaders.ts`): `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; base-uri 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, a `Permissions-Policy` that turns off camera, microphone, geolocation and payment, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-site`, and `Strict-Transport-Security` only when the request came over HTTPS. The web app's own headers (an enforcing CSP and HSTS) come from `lira-app/nginx.conf` and were already in place.
11. **Audit and metrics.** Audit actions `session.revoke`, `session.revoke_others`, `session.idle_expired`, `auth.password_change`, `auth.reauth`. Counters `auth_session_rotations_total`, `auth_session_idle_expired_total`, `auth_password_change_total`, `auth_reauth_total`. No token, hash, password or full address is logged.
12. **TLS comes from an Azure service in front of the web app**, not from Caddy in a container instance. The Caddy setup in `infra/azure-playground/` stays as the rehearsal and is to be replaced.

## Options considered

| Option | For | Against |
|---|---|---|
| **A. Opaque session cookie (chosen)** | Delete the row and the person is out at once; roles are read live, so a change takes effect on the next request; the browser never holds a readable token; current guidance for a browser app with its own API (OWASP, the backend-for-frontend pattern) | One database lookup per request (small next to our other queries); CSRF needs care (done: `SameSite`, allowed origin, a custom header) |
| B. Short-lived JWT in a cookie or header | No lookup per request; useful between services | Cannot be taken back before `exp` without a deny list (which brings the lookup back); a role change waits for the next renewal; a token in script-readable storage is stolen by any XSS |
| C. JWT plus a refresh token | Short access tokens, long sign-in | The refresh token is a stored, revocable opaque token: it is design A with more moving parts and a larger attack surface |

Replacing A with B or C would not make Lira more enterprise: "enterprise" is strong sign-in, tight session control and evidence, not the token format.

## Consequences

- Sessions end sooner than before (30 minutes idle, 7 days at most with "Remember me", down from 30). A person who is away is sent to `/login?ended=1` with "You were signed out after being away for a while. Sign in again."
- Every session row is written more often (rotation, `last_seen_at`) and a request with an old token costs one more comparison. Both are indexed (`sessions_user_seen`, `sessions_previous_token`).
- A stolen token is useful for at most the rotation window and idle limit, and only until its owner signs out elsewhere.
- Settings > Security gains "Change password" and "Where you're signed in".
- The privacy notice has to say that a session stores a device name and a shortened address (listed under ADR-0009's not-yet-done items).
- Tests: stolen-then-revoked token, idle expiry, a rotated old token inside and outside the grace, the `__Host-` flags, another person's session id, cap on sessions, `reauth_required` on each guarded action.

## Not planned now

Decided on 12 Dec 2026: these depend on future customers and are not on the roadmap.

- **Microsoft Entra ID sign-in** (ADR-0001 recommended it; Google is the only single sign-on today).
- **Per-organisation single sign-on** (each organisation bringing its own identity provider, or requiring it).
- **Domain verification and just-in-time join**, **SCIM** provisioning and **SAML**.
- **Personal access tokens** for customers' scripts.
- Per-organisation session limits and an organisation-wide "suspend account".

## Security and operations impact

- Threat model: T3 (session theft or fixation) and T10 (a leaver keeps access) move to built for the parts above.
- The migration V27 adds columns and two indexes to `sessions` (existing sessions start with `rotated_at = now()`); V28 adds `reauth_at`. Apply them with `-Step database` before deploying this API.
- Cookie rename: sessions under the old name are ignored, so everyone signs in again once. Run the deploy outside busy hours.
- Alerts worth adding later: a spike of `auth_session_idle_expired_total`, many `auth.reauth` failures, many sessions from one address.

## Revisit when

- A customer asks for Entra, their own identity provider, SCIM or SAML (then a new ADR, and ADR-0001 is settled).
- A customer needs a longer or shorter lifetime (then make the limits per organisation).
- The API is split into services behind a gateway (a short-lived internal JWT minted from the session could then be considered).
- Customers ask for scripted access (personal access tokens).
