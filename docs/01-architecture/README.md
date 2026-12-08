# Architecture

| Document | Purpose | Status |
|---|---|---|
| [`current-state.md`](current-state.md) | How Lira works **today**, verified against the code | Fact |
| [`HLD.md`](HLD.md) | High-Level Design of the multi-user, SSO edition: components, flows, quality targets | Proposed |
| [`LLD.md`](LLD.md) | Low-Level Design: data model, API, authorisation, validation, sync, migration, module layout | Proposed |
| [`malware-scanning.md`](malware-scanning.md) | Step by step: how an attachment is checked for malware (Defender for Storage, Event Grid, queue, Function, API), with diagrams | Fact (built, not deployed) |
| [`terraform/README.md`](terraform/README.md) | Infrastructure as code: Terraform modules per Azure service, the Liraspaces root, state, branch rules, secrets, checks, work split | Proposed |

Older design notes (UI design, frontend, database, workflows, features, AI) are in [`../../Prompts and Architectures/`](../../Prompts%20and%20Architectures/). They describe the single-user app and are kept up to date by an "Update" section at the end of each file. If they disagree with `current-state.md`, the code and `current-state.md` win.

Diagrams use Mermaid, which GitHub and most editors render.
