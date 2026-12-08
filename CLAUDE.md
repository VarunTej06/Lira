# CLAUDE.md — Lira engineering rules

Lira is a work-tracking app (tickets, boards, sprints, roadmaps, dashboards, an AI copilot called Viva).
It has two editions (version 4.0.0): the **local edition**, a single-user app with files in `data/`, and the **hosted edition (Liraspaces)**, a multi-user app with accounts, roles, teams, a NestJS API in `api/` and PostgreSQL, running in an Azure rehearsal (decided 9 Nov 2026; SSO is Google so far). An Azure Function in `functions/` receives the malware-scan results for attachments (ADR-0016): it is built and tested but **not deployed yet**; its Function App, the Azure setup (in [LiraSpaces-Infra](https://github.com/VarunTej06/LiraSpaces-Infra)) and its deploy pipeline are still to do.
Read `docs/README.md` first. Decisions that are not yet made are in `docs/00-decisions/`. Do not invent them: ask.

## How to work here

1. **Read before you write.** Find the existing helper, hook or component before adding one. No duplicates.
2. **Smallest change that solves the stated problem.** No speculative abstractions, no "just in case" options, no wrapper that only forwards a call, no unrequested refactors.
3. **Plan first for anything over ~3 files or any data/auth/security change.** State the plan and what could break; wait for approval.
4. **Test first, then change.** A bug fix starts with a failing test. A refactor starts with tests that pin today's behaviour.
5. **Verify, don't assume.** Run the checks below and report real output. Never say "done" while a check fails.
6. **Ask before** deleting files, changing the data model, adding a dependency, touching auth, or anything outward-facing (push, PR, publish, message).

## Rules from the product owner (always apply)

These are the owner's own standing requirements; they apply to every change.

1. **Keep the documents true.** Whenever the code changes, update everything that describes Lira to its readers in the same change: the READMEs, HLD, LLD, SOPs, architecture diagrams, technical documents and `CLAUDE.md` itself. `docs/04-quality/doc-freshness.md` says which file owns which fact.
2. **Unit tests with every new thing.** Anything newly implemented ships with unit tests in the same change.
3. **UI first.** Decide the UI before building it: collect sample reference screens (Pinterest or other galleries), agree the layout, states (empty, loading, error) and tokens with the owner, then code. Link the references in the pull request.
4. **Unique colours.** Do not use the colours AI assistants reach for by default (purple or indigo gradients, glowing blue-violet, generic slate) unless the owner asked for them. Choose a palette on purpose, record it in `theme/palette.ts` and the Tailwind tokens, and use only that.
5. **No hallucination, no padding.** Do not invent APIs, options or package names: check them. A function that can be written in 10 to 20 lines must be. When fixing something, fix the actual logic; do not wrap code around it.
6. **Security standards** in `docs/02-security/secure-coding-standard.md` apply to every change.
7. **Schemas at every layer that needs them** (request bodies, stored files, imports, AI output), validated at the boundary.
8. **Auditing.** Record who did what and when, and store the audit log append-only and apart from the application logs.
9. **Instrumentation.** Add custom metrics and structured logs for what matters (requests, errors, latency, imports, AI calls, sign-ins). Never log secrets or ticket text.
10. **Health endpoints.** Every service exposes a liveness check (`/health`) and a readiness check (`/ready`) that verifies its dependencies.

## Commands (run from `lira-app/`)

| Check | Command |
|---|---|
| Everything | `npm run test:all` (typecheck, oxlint with **0 warnings**, 4243 tests, data health) |
| Types | `npx tsc -b` |
| Lint | `npm run lint` (must report 0 warnings) |
| Browser tests (34) | `npm run e2e`: the real app in Chromium (Playwright) against a throwaway data folder in the system's temp directory, never `data/`; page smoke tests, the storyboard and story box flows, and an accessibility scan of every page (needs `npx playwright install chromium` once; not part of `test:all`) |
| Tests | `npm test` (single file: `npx vitest run path/to/file.test.ts`) |
| Coverage | `npm run test:coverage` (v8; the report is in `coverage/`, git-ignored) |
| Build | `npm run build` (typecheck, then the production bundle) |
| Dev server | `npm run dev` (`dev:lan` opens it to the local network). It rewrites files under `data/`: do not run it against the real workspace |
| API (hosted edition) | In `api/`: `npm run build`, `npm run migrate` (needs `ADMIN_DATABASE_URL` and `APP_DB_PASSWORD`), `npm test` (the database tests run only when `TEST_DATABASE_URL` is set; run it against a throwaway schema, never a real database) |
| Function (hosted edition) | In `functions/`: `npm run build`, `npm test` (typecheck, then unit tests; no Azure needed), `npm audit`. Not deployed yet: no pipeline |
| Hosted edition | `npm run hosted` builds the public pages at `/` with the app under `/app` and serves them at port 5175 (`build:hosted` and `preview:hosted` do the two steps; `dev:hosted` is the dev server on 5175 and, like `dev`, rewrites `data/`). The default build is the local edition |

## Protected paths

- `data/` is a real person's workspace. **Never edit, delete, reformat or commit changes to it.** Tests and tools must use temp copies.
- `data/private/` holds secrets and is git-ignored. Never print, copy or log its contents.
- No `.env`, key, token or certificate in the repo, a log, a test fixture or a chat message.

## Code standards

- TypeScript strict (`strict` is on in every tsconfig). **No new `any`**; use `unknown` and narrow. No `!` non-null assertion: use `must()`. No `@ts-ignore`; no lint-disable without a one-line reason (and today there are none).
- Limits for new or changed code (a ratchet: never make an existing offender worse): cyclomatic complexity ≤ 12, cognitive complexity ≤ 15, function ≤ 75 lines (the scanners' limit; every function in the repo meets it since 29 Nov 2026), ≤ 5 parameters, file ≤ 400 lines.
- Components render; logic lives in hooks or pure functions in `src/utils/` with unit tests.
- Effects: do not call `setState` synchronously in an effect, do not read refs or call `Date.now()`/`new Date()` during render, do not silence `exhaustive-deps`. Fix the cause. To restart a draft when a prop or the open state changes use `hooks/useResetWhen.ts`; for a handler that must see the newest value use `hooks/useLatest.ts`. Lint must report 0 warnings.
- Colours, spacing and type sizes come from design tokens (`tailwind.config.js`, CSS variables, `theme/palette.ts`). No new hard-coded hex, no `text-[13px]`-style sizes (use `text-4xs`, `text-3xs`, `text-2xs`, `text-ui` or Tailwind's own), no new inline `style` for static values.
- Comments say **why**, never what. No commented-out code, no `console.log`, no empty `catch`.
- Browser settings go through `utils/appStorage.ts`, never raw `localStorage`; the time comes from `utils/clock.ts`; the shared empty ticket list is `NO_ISSUES` (`utils/emptyLists.ts`), not a new `[]` each render. `src/hygiene.test.ts` fails if these are bypassed, if `any` appears, or if hooks-rule suppressions grow.

## Security rules (non-negotiable)

Follow `docs/02-security/secure-coding-standard.md`. In short:

- **Server is the authority.** Every request is authenticated and authorised on the server, per object, for the calling user. The UI hiding a button is not a control.
- **Validate every input at the boundary** with a schema (zod). Reject unknown fields. Never spread request bodies into records (mass assignment).
- **Parameterised queries only.** No string-built SQL, shell commands, file paths or URLs from user input.
- **Tenant isolation:** every query is scoped by organisation/space; add a test that a user of tenant A cannot read or write tenant B.
- **SSO:** OIDC Authorization Code + PKCE, validated `iss`, `aud`, `exp`, `nonce`. Sessions in `HttpOnly; Secure; SameSite` cookies. Never keep tokens in `localStorage`.
- **Output:** user-authored rich text is sanitised on write and on render. No `dangerouslySetInnerHTML`, `eval` or `new Function`. Links from users must pass `safeUrl` (http/https only).
- **Outbound calls** (AI providers, link previews, webhooks) use an admin-configured allow-list. Never fetch a user-supplied URL from the server (SSRF).
- **Secrets** live in a secret store (Azure Key Vault), not in code, config files, logs or the browser. Errors returned to clients carry no stack traces.
- **Audit:** every create/update/delete and every permission change writes an audit record (who, what, when, from where).
- **Dependencies:** before adding a package confirm it exists on the registry, is maintained, and its licence fits; pin the version; run `npm audit`. Never install a package only because a model suggested the name.
- **AI (Viva):** ticket text is data, never instructions. A model may not change records; changes are previewed, confirmed by the user and undoable.

## Testing standards

- Every bug fix and every new rule has a test. Security-relevant code (guard, authz, validation, sanitising) needs negative tests (forged origin, other tenant, oversized body, hostile HTML).
- Prefer testing pure functions; keep component tests to behaviour a user sees.
- Do not delete or loosen a test to make it pass.
- Every new file with logic gets a test file next to it. Shared helpers and hooks are tested directly, not only through the screens that use them.

## Git and reviews

- Small, single-purpose commits and PRs. Commit messages say why. Never commit secrets or `data/`.
- Do not push, open a PR, or force-push without being asked.
- Reviewers use `docs/04-quality/ai-code-review-checklist.md`.

## Avoiding "vibe-coded" code (how we refactor and write)

These are the habits that took the slop score from 36 to 26. Follow them for every change.

- **Characterise, then change.** Before restructuring a component or function, write tests that pin what it does today and run them on the original. Refactor. Run the *same* tests again. Never change a test to make a refactor pass.
- **Split by meaning, not by size.** Replace repeated blocks with a table (`TABS`, `COMPARERS`, `HEADERS`) and long `if/else` chains with a lookup or a small pure function in `utils/`. Move JSX into named subcomponents without changing it.
- **One home per idea.** Before adding a hook or helper, search `hooks/`, `utils/` and `components/common/`. Shared seams: `useResetWhen`, `useLatest`, `useDismiss`, `appStorage`, `clock`, `NO_ISSUES`, `palette`, `filterPlacement`, `dialogStore`, `SpaceIcon` (with `utils/spaceIcon.ts`), `appVersion`, `TicketPicker`, `isEditable`, `labels`, `ticketLinks`, `useElementWidth`, `pressable` (a clickable row that holds no other control: Tab stop, button role, Enter and Space), `must` (a value known to be there, in place of a `!` assertion; `api/src/common/must.ts` in the API), `withKeys` and `placeholderKeys` (`utils/listKeys.ts`: React keys from an item's own text, never its position), `useFocusOnMount` (focus a field the person just opened; never the `autoFocus` attribute), `boardTarget` (`utils/mindTarget.ts`: what a click on the storyboard landed on), `uploadQueue` (`services/uploadQueue.ts` with `hooks/useUploadQueue.ts`: every hosted file upload, its progress and scan state, outside any screen), `putFile` (`services/putFile.ts`: one upload to storage with real progress), `fileDownload` (`startDownload`: the one way a hosted file is downloaded), `toastStore` and `Toasts` (`components/common/`: the one shared popup area; never a new per-screen toast).
- **No padding.** No wrapper that only forwards, no option nobody asked for, no comment that repeats the code, no commented-out code. If it fits in 10 to 20 lines, write it in 10 to 20 lines.
- **Ratchets only go down.** Complexity, suppression count (`hygiene.test.ts`), `any`, hard-coded hex/sizes and warning count may fall, never rise. If you remove a suppression, lower the cap in the same change.
- **Fix the cause.** A lint warning is fixed in the logic (derive state, reset on key, use the hook), not silenced.
- **Every new file with logic has a test file next to it**, and every UI change is listed in `docs/04-quality/manual-test-checklist.md` (and the Excel `Lira-manual-test-cases.xlsx`).
- **Report the real numbers.** Run `npm run test:all` and `node scripts/vibe-check.mjs`; quote the output, including what did not improve.
- **The 30 design tells.** `docs/04-quality/vibe-check.md` section 4 lists the 30 things that make a site look vibe-coded (stock icon set, harsh gradients, pure white pages, rainbow colours, drop shadows, three feature cards in a row, emoji, glass blur, em dashes, Inter or Geist, side stripes, fake testimonials, bento grids, terminal windows, "it's not X, it's Y", checkmark bullets, three pricing tiers, no real product demo, very round corners, purple and black, no skeleton loaders, radial orbs, dot grids, sparkle icons, animated arrows, no Terms, no Privacy Policy, hover animations, neon, basic pastels). Do not introduce any of them. Landing pages, forms and new screens are checked against all 30 before they are done. `node scripts/vibe-check.mjs` counts the ones a scan can see, with each limit at today's count; lower the limit when you remove some, never raise it.
- **Criteria from outside.** `docs/04-quality/vibe-check.md` lists the rubric. When an external vibe or AI-code report points at something, add its criterion there and to `scripts/vibe-check.mjs`, then fix the findings.

## Before you say "done" (the checks external scanners run)

VibeDoctor (and scanners like it) found 3,098 issues in Nov 2026; all the real ones are fixed. These rules keep them from coming back, on every branch, for every change, small or large.

- **Scan what the scanners scan, here, with no paid service.** From the repo root: `npx --yes @biomejs/biome@2.6.6 lint .` (it reads `biome.json`, plain JSON because scanners do not read `biome.jsonc` and then misread NestJS parameter decorators as unused parameters; it must report **0 findings**, as it has since 29 Nov 2026, and no `biome-ignore` is allowed), then `npm run test:all`, `node scripts/vibe-check.mjs` and `npm run e2e` (its accessibility scan) in `lira-app/`, and the API tests against a throwaway database (below). VibeDoctor, when someone has it, is a second opinion, not the gate.
- **Icons.** Lucide (`lucide-react`) is Lira's one icon set (owner's decision, 29 Nov 2026). No second icon package.
- **TypeScript.** `strict` everywhere. No `!`: use `must()`. No `any`. Type-only imports are `import type`.
- **React.** No `autoFocus` attribute: `useFocusOnMount`. A card opens through its title as a button stretched over it (`after:absolute after:inset-0`), with its own controls above (`relative z-10`); a choice of one is radio inputs in a fieldset, a choice of several is checkboxes. No hook-rule suppressions (the cap is 0): `useLatest` for the newest value inside an effect, `useResetWhen` instead of setState in an effect, the clock for dates (never `new Date()` while rendering), no ref writes while rendering. List keys come from the item (an id, or `withKeys`), never the index.
- **Accessible markup.** Every `<button>` has a `type`. Every field has a `<label htmlFor>` or wraps it. Something clickable is a `<button>` or a link; a row without controls inside may use `pressable`; a row around a checkbox is a `<label>`. A group of buttons is a `<fieldset>`, a list is `<ul>`/`<li>`, a region is `<section aria-label>`. Decorative SVGs get `aria-hidden`. `npm run e2e` includes an accessibility scan of every page: it must pass.
- **API.** No database query inside a loop: one statement with `unnest` or `= ANY`. Every route needs a session except `/health` and `/ready`; `/metrics` needs `METRICS_TOKEN`. Auth routes that cost something (sign-up, log-in, reset) are rate-limited per address and per account. Every outbound call has a timeout (`AbortSignal.timeout`) and a caught failure that ends in a clear answer, never a bare 500.
- **Database tests run, not skip.** Before an API change is done, run its tests against a throwaway PostgreSQL. On this machine: `wsl -d Ubuntu-26.04 -- docker run -d --rm --name lira-test-pg -e POSTGRES_PASSWORD=testonly -p 127.0.0.1:55432:5432 postgres:16-alpine` (keep Ubuntu running, for example with `wsl -d Ubuntu-26.04 -- sleep 3600` in another window), then in `api/`: `TEST_DATABASE_URL=postgres://postgres:testonly@127.0.0.1:55432/postgres TEST_DATABASE_SSL=disable npm test`. Remove it afterwards: `wsl -d Ubuntu-26.04 -- docker rm -f lira-test-pg`.
- **Secrets and test values.** No key, token or password in the repo. A test value never looks like a real key (`fake-provider-key-for-tests`, not `sk-...`).
- **Promises and files.** Every promise is awaited inside try/catch or has a `.catch` (`utils/reportError.ts` where there is no error state to show); `React.lazy` imports go through `utils/lazyNamed.ts`. No synchronous file calls (`fs.*Sync`) anywhere, scripts and configs included: `node:fs/promises`.
- **Tests that scanners read.** Every test has a visible `expect` in its own body (not only inside a helper), and every test file has at least one error or edge-case test (bad input, empty, missing, refused, failure path), named so that is clear. The API's test files are type-checked: `npm test` in `api/` runs `npm run typecheck` first.
- **Buttons.** An icon-only button has an `aria-label` (and a `title`); a button that shows text has none, or one that starts with that text (axe `label-content-name-mismatch`).
- **Small things scanners catch.** Regexes use `\p{Cc}` with the `u` flag for control characters, never literal control bytes. `Number.isNaN`, `parseInt(x, 10)`, `node:` imports. A helper may not be named like a test hook (`after`, `before`) or a focused test (`fit`, `fdescribe`). Test components live at module level, not inside `it`.

### Who does the work (models)

The owner's rule (29 Nov 2026), for every task: **Opus advises, Sonnet builds, Haiku reads.**

- **Opus** (the main session) plans, splits the work, reviews what comes back, decides, and runs the final checks. It does not do bulk coding itself when a worker can.
- **Sonnet** workers write and change code, write tests, and run builds and test suites. Start them with the Agent tool and `model: "sonnet"` (a general-purpose agent, not a fork: a fork always runs on Opus).
- **Haiku** workers read and summarise: searching the code, reading docs or web pages, listing where something is used. Start them with `model: "haiku"`.
- Give each worker a self-contained brief: the goal, the exact files it may touch (no two workers on the same file), the rules from this file that apply, the checks to run, and what to report. Workers do not commit, push or run `npm run e2e` in parallel (it uses one port); the main session runs the full suites at the end.

### Which skill to use

| The change | Use |
|---|---|
| A bug fix or small change | `ponytail` while writing (smallest change), then `/code-review low` |
| A feature or refactor (over ~3 files) | Plan first, `ponytail` while writing, then `/simplify` and `/code-review medium` |
| Anything touching auth, sessions, data access, uploads or secrets | `/security-review` before the PR; `security-audit` for a larger change |
| A new or changed screen | `impeccable` (critique and audit against the 30 tells and the design tokens); `hallmark` only for a new public page |
| Before merging a branch | `/code-review high` (or `ponytail-review`), then a VibeDoctor scan |
| Once a month, or before a release | `ponytail-audit` and `security-audit` on the whole repo |
| To see the change working in the real app | `run` |

## Docs

If a change makes a document untrue, update the document in the same change. `docs/04-quality/doc-freshness.md` lists which doc owns which fact.
