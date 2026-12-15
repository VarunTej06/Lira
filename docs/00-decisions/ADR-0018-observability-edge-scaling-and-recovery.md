# ADR-0018: Observability, edge protection, scaling and disaster recovery on Azure

- **Status:** Proposed (written 15 Dec 2026 to record the plan; nothing here is built)
- **Date proposed:** 2026-12-15
- **Date decided:** (blank until accepted)
- **Decision owner:** product owner
- **Reviewers:** (to be named)

## Context
Order of work, set by the owner on 15 Dec 2026: **first deploy Liraspaces into the dev environment** with the Terraform in [LiraSpaces-Infra](https://github.com/VarunTej06/LiraSpaces-Infra) (a real subscription, Central India, no longer the sandbox of `infra/azure-playground/`). Everything below comes after that, and none of it is started.

What is true today:
- The hosted edition is one web app (nginx) and one NestJS API (`api/`, about 120 routes in 20 controllers, all under `/api/*`, plus `/health`, `/ready`, `/metrics` and `/internal/*`). The Azure Function in `functions/` only handles malware-scan results (ADR-0016).
- The API writes structured logs and serves its own Prometheus-format counters and histograms (`api/src/observability/`). It has no Application Insights or OpenTelemetry SDK.
- The infra repo already has modules for `log-analytics`, `app-insights`, `monitor-diagnostics`, `alerts`, `front-door`, `waf-policy`, `azure-firewall`, `application-gateway`, `private-endpoint`, `private-dns-zone`, `container-apps`, `postgresql-flexible` and `storage-account`. Only the foundation (resource group, VNet, subnets, NSGs) is applied. Its STATUS.md lists the gaps: the Application Insights connection string is not wired, Front Door Standard cannot reach an internal Container App, and there are no private DNS zones or storage private endpoints yet.
- The Container Apps have no scale rules, and the rehearsal environment had logs switched off.

## Options considered
| Topic | Option | Pros | Cons |
|---|---|---|---|
| API gateway | **A. Azure API Management** | Per-product throttling, keys, versioning, developer portal | About 150 to 700 USD a month; one more hop; long-lived SSE needs buffering off (not on the Consumption tier); the app uses cookie sessions and has no third-party API consumers; Front Door WAF and the API's own rate limits already cover the need |
| API gateway | **B. No gateway** | Nothing to run | No per-consumer keys (not needed today) |
| Edge | **C. Front Door Premium with Private Link to an internal Container App** | The API stays private | About 330 USD a month |
| Edge | **D. Front Door Standard, API external, locked by the `X-Azure-FDID` header and Front Door's address range** | Cheaper | The origin has a public address |
| Recovery | **E. Zone-redundant, Postgres geo-redundant backup with point-in-time restore, storage on GRS** | Cheapest; restore in the same or the paired region | Recovery takes hours, not minutes |
| Recovery | **F. E plus a standby in South India (replica, second Container Apps environment, Front Door failover)** | Minutes of downtime | Roughly doubles the running cost |

## Decision
Taken by the owner on 15 Dec 2026: **A is not adopted** (no APIM). Everything else is open until the owner answers the questions at the end.

## Recommendation
Build in this order, one branch and pull request per step, after the dev deployment works:
1. **Observability.** In this repo: add the OpenTelemetry or Application Insights SDK to the API, switched on only when a connection string is set (the local edition and the tests are unchanged); send the existing counters and histograms as custom metrics (requests, errors, latency, sign-ins, imports, AI calls, scans); carry one request id from the web app to the database; make `/ready` check each dependency; never log ticket text or secrets; keep the audit log append-only and apart from the application logs. In the infra repo: Log Analytics, Application Insights and its connection-string output, diagnostic settings on Postgres, Key Vault, Storage and the Container Apps, then alerts and a dashboard on the existing action group.
2. **Edge and firewall.** Front Door with the WAF (C or D), private endpoints and private DNS zones for Postgres, Key Vault and Storage, the NSG rules. Settle the open `API_BASE_URL` and `/internal/*` question from STATUS.md at the same time. Azure Firewall is not needed until outbound traffic is to be controlled.
3. **Scaling.** Container Apps scale rules on concurrent requests and CPU, API minimum of 2 replicas in production. The realtime stream (`/orgs/:orgId/events`, server-sent events) keeps connections open, so scale on concurrent connections as well, and check that the proxies do not buffer it.
4. **Disaster recovery.** E first, F only if the owner asks for minutes of downtime. Write the recovery point and recovery time targets, and run and record a restore drill (SOP 02).
5. **Later:** revisit APIM only if outside developers or partners need keys and quotas.

## Consequences
- The API gets one new dependency (the telemetry SDK), to be confirmed on the registry, pinned and audited before it is added (CLAUDE.md, security rules).
- The proxy hop count (`trustProxyHops`) and the forwarded headers must be rechecked when Front Door is in front, because the `__Host-` session cookie and the per-address rate limits depend on them.
- When built, update HLD section 0, LLD, ADR-0006, the SOPs (monitoring, backup and restore) and `docs/04-quality/doc-freshness.md` in the same change.

## Security and operations impact
Adds telemetry that must stay free of personal and ticket data, and an alert path that needs a named responder. Private endpoints and the WAF remove the public database and storage addresses. Costs rise with each step; the owner approves each before it is applied.

## Revisit when
The dev deployment is working (then start step 1); a customer or partner asks for API keys or quotas (APIM); traffic or contract terms need a second region (option F).

## Questions for the product owner
1. Edge: Front Door Premium with Private Link (C) or Standard with a locked-down external API (D)?
2. Recovery targets: how much data may be lost (RPO) and how long may the service be down (RTO)? Is a standby region required, or are E's backups enough for now?
3. Who receives the alerts, and is the existing action group the one to use?
4. Are infra changes made from a Lira session in the infra repo (plan only, never apply), or in a separate session there?
