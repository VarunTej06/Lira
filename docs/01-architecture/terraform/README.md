# Liraspaces on Terraform: architecture and working agreement

**Status:** Proposed, for discussion (30 Nov 2026). Nothing here is built yet. Items marked **Decide** need the owner's answer before work starts.

**Goal:** every Azure resource that Liraspaces uses is created by Terraform only, from one GitHub repository. Each service has a reusable module, and one Liraspaces root configuration puts them together. Each environment has its own `.tfvars` and its own state file. Today `infra/azure-playground/Setup-Playground.ps1` creates these resources with the Azure CLI. When the Terraform version can rebuild the rehearsal, that script is retired.

---

## 1. Azure services we use

### 1.1 In the rehearsal today (KodeKloud sandbox, built 19 Nov 2026)

| # | Service | How it is set up today | Region |
|---|---|---|---|
| 1 | Resource group | Given by the sandbox (we may not create one) | eastus |
| 2 | Azure Container Registry | Basic, admin user on (pulls use the admin password) | eastus |
| 3 | Azure Key Vault | Standard, 7-day soft delete, purge protection on, access policies (not RBAC). Holds the database passwords, `storage-key`, `google-client-secret`, `token-encryption-key` and `mail-connection-string` | eastus |
| 4 | Azure Database for PostgreSQL Flexible Server | PostgreSQL 16, Burstable B1ms, 32 GB, 7-day backup, no HA. Public endpoint with firewall rules (Azure services and the owner's IP) | **centralus** (refused in eastus) |
| 5 | Storage account (Blob) | Standard LRS, StorageV2, Hot, TLS 1.2, HTTPS only, public access off. Private `attachments` container, CORS for the site address only | eastus |
| 6 | Container Apps environment | Must be named `container-app-env`, logs destination none (Log Analytics is refused) | eastus |
| 7 | Container App `liraspaces-web` | nginx serving the SPA, public ingress, replicas 0 to 2 | eastus |
| 8 | Container App `liraspaces-api` | NestJS, **internal ingress only**, replicas 1 to 2, secrets from Key Vault values | eastus |
| 9 | Azure Container Instances | Caddy edge proxy for the Let's Encrypt certificate, Standard, 0.5 CPU, 0.5 GB, public IP and DNS label | eastus |

Outside Azure, and not managed by Terraform: DNS at Hostinger (`test.liraspaces.com` CNAME), the Google OAuth client, and GitHub.

### 1.2 Target services (ADR-0006, real subscription), not in the sandbox

| # | Service | Why | Sandbox |
|---|---|---|---|
| 10 | User-assigned managed identities and role assignments | No registry password or storage key: the apps pull images and read blobs and secrets with their identity | Try it |
| 11 | Log Analytics workspace and Application Insights | Logs, traces and metrics for the Container Apps | Refused |
| 12 | Azure Communication Services (Email) | Confirm-your-email and password-reset mail | Refused (`RequestDisallowedByPolicy`) |
| 13 | Virtual network, subnets, private endpoints, private DNS zones | PostgreSQL, Storage and Key Vault reachable only privately | Try it |
| 14 | Azure Front Door with WAF | Replaces Caddy: TLS, WAF rules, one entry point | Certificates are refused |
| 15 | Azure Monitor alerts and action group | Paging on `/ready` failures, 5xx and error rates | Try it |
| 16 | Storage account for Terraform state | Remote backend (section 4) | Yes |

---

## 2. Repository

A GitHub repository, `LiraSpaces-Infra`, under the owner's account. Friends are invited as **collaborators**: personal repositories have only that one role, which can push branches and open pull requests. Branch rules (section 6) stop anyone, including collaborators, from pushing to `main`.

**Decided (30 Nov 2026):** GitHub Free, so the repository is **public**: on Free, branch protection and rulesets work only on public repositories.

**Decided (1 Dec 2026):** each `env/*.tfvars` is **committed**. It holds names, regions, SKUs, address ranges and resource ids, none of them secret (a subscription id is an identifier, not a credential). The subscription for the provider comes from `ARM_SUBSCRIPTION_ID`, set after `az login`, never from a file. Passwords, keys, connection strings, SAS tokens, state and plan files are never committed; a password comes from `random_password` stored in Key Vault, or a `sensitive` variable set through `TF_VAR_...`.

**Decided (1 Dec 2026), the owner's layout:**

```
LiraSpaces-Infra/
├── README.md  CONTRIBUTING.md  CLAUDE.md  .gitignore
├── infra-modules/                       # one folder per service; NO data blocks; each can run on its own
│   ├── resource-group/
│   │   ├── main.tf  providers.tf  variables.tf  outputs.tf  locals.tf  README.md
│   │   └── env/terraform.tfvars         # committed test values: names and ids of the dev resource group, VNet, subnets
│   ├── virtual-network/                 # VNet + subnets
│   ├── storage-account/  private-dns-zone/  private-endpoint/  virtual-machine/
│   └── key-vault/  container-registry/  postgresql-flexible/  container-apps/  ...   (each author's module)
├── lira-state-bootstrap/                # run once: rg-lira-tfstate-shared-cin, the state account, containers bootstrap/dev/qa/prod
│   ├── main.tf  providers.tf  variables.tf  outputs.tf  locals.tf  README.md
│   └── env/terraform.tfvars
├── liraspaces-foundation/               # ONE set of code, one state per environment
│   ├── main.tf  providers.tf  backend.tf  variables.tf  outputs.tf  locals.tf  README.md
│   └── env/dev.tfvars  qa.tfvars  prod.tfvars
│                                        # per environment: rg-lira-<env>-cin, VNet, subnets; later the agent VM and DNS zones
├── liraspaces-dev/                      # its own code; data.tf reads the dev foundation; calls the service modules
│   ├── main.tf  providers.tf  backend.tf  data.tf  variables.tf  outputs.tf  locals.tf  README.md
│   └── env/terraform.tfvars
├── liraspaces-qa/                       # same files, its own code
└── liraspaces-prod/                     # same files, its own code
```

**Three separate environment folders, not one root with per-environment tfvars.** The owner chose this so that environments can differ on purpose as they grow (prod gets a feature before or after dev) without `count` switches in shared code. The cost is that a change is copied to each folder; the modules keep that small. The one shared root is `liraspaces-foundation`, which holds only the network, so its code rarely changes.

**Running a module on its own:** each module's `providers.tf` holds the `terraform` block and a `provider "azurerm" { features {} }` block, so an author runs `terraform apply -var-file=env/terraform.tfvars` inside the module folder with local state. The cost of a provider block inside a module: a caller may not use `count`, `for_each` or `depends_on` on that module call (loops go inside the module, over maps), and a module call is removed by destroying its resources first (`terraform destroy -target=module.<name>`), then deleting the block. `depends_on` is not needed anyway: passing `data.azurerm_resource_group.this.name` or another module's output already orders the work.

We do not use Terraform CLI workspaces for environments. They share one backend and one set of credentials, so a mistyped `workspace select` can change prod.

---

## 3. Module standard (every module, every author)

- **Data blocks live only in the environment folders** (`liraspaces-dev`, `-qa`, `-prod`, in `data.tf`): `azurerm_client_config` (the tenant id for Key Vault and the caller's object id), and the environment's resource group, VNet and subnets made by `liraspaces-foundation`. Their `.name` and `.id` are passed into each module call. **A module never has a data block.** It takes names and ids as variables, so the same module works in dev, QA, prod, in an author's standalone test, and in a root that creates the resource group in the same apply (a data block there is read at plan, before the group exists, and fails). During development the owner has already made the dev resource group and VNet, so authors put those names and ids straight into their module's `env/terraform.tfvars`.
- **Inputs:** typed variables with a `description` and a `validation` block (condition and error message) wherever a value has rules (names, SKUs, CIDRs). Use `optional()` object attributes in place of long lists of flags. A variable has no default when getting it wrong would be costly.
- **Conditions:** `precondition` or `postcondition` in `lifecycle` blocks where they protect something real (subnet CIDRs inside the VNet's address space, a private endpoint with at least one DNS zone id).
- **No `backend` block in a module; a `provider` block is allowed** so the module can be run on its own (section 2). `providers.tf` pins Terraform v1.16.7 and azurerm 5.15.0 exactly.
- **Names follow the naming convention below.** They are built in `locals` from the type, `lira`, an optional role, the environment and the region; a module never holds a literal name.
- **Tags on everything** (the required keys are under "Tags" below): `tags = merge(var.tags, local.module_tags, { CreatedDate = formatdate("YYYY-MM-DD", timestamp()) })`, with `lifecycle { ignore_changes = [tags["CreatedDate"]] }` so plans stay clean. Callers build `var.tags` with `merge(common tags, call-specific tags)` in the module block.
- **Reusable code:** `for_each` over maps (subnets, containers, DNS zones, rules) and built-in functions (`merge`, `lookup`, `try`, `coalesce`, `cidrsubnet`, `toset`) in place of repeated blocks.
- **Comments wherever they help:** every resource, data block, module call, variable group and non-obvious expression has a short comment saying what it is for and why it is set that way, so a reader new to Terraform can follow the file.
- **Secure defaults:** public network access off where the service allows it (a variable turns it on while testing), TLS 1.2 minimum, HTTPS only, shared key access off where supported, diagnostic settings sent to Log Analytics when a workspace id is given, `prevent_destroy` on data stores (PostgreSQL, Storage, Key Vault) in prod.
- **Outputs:** only what callers need (ids, names, FQDNs). A secret is never an output. If one has to be, it is `sensitive = true`.
- **Every module ships with** a `README.md` (terraform-docs plus the author's notes) and its committed `env/terraform.tfvars`.
- **Authors follow `CONTRIBUTING.md`** in the infra repository: the step-by-step guide for anyone writing a module.

### Naming convention (decided 1 Dec 2026)

```
<type>-lira-[<role>]-<env>-<region>
```

- `type` first: the abbreviation below. `lira` always. `role` only when there are several of one type (`web`/`api`, subnet purposes). `env` is `dev`, `qa`, `prod`, or `shared` for the state resources. `region` is last: `cin` (Central India, `centralindia`); the region is confirmed in the portal before the first apply.
- Hyphens wherever Azure allows them; where it does not (storage account, container registry) the same parts are joined with nothing between.
- No author name in names (it goes in a tag). If a name that must be unique across Azure is taken, add `01` before the region.
- Key Vault keeps a deleted vault's name reserved during soft delete, so a test vault is purged after `destroy` (the provider does this when purge protection is off, which it is outside prod).

| Resource | Type | Dev example |
|---|---|---|
| Resource group | `rg` | `rg-lira-dev-cin`; state: `rg-lira-tfstate-shared-cin` |
| Virtual network | `vnet` | `vnet-lira-dev-cin` |
| Subnet | `snet` | `snet-lira-pe-dev-cin`, `snet-lira-cae-dev-cin`, `snet-lira-vm-dev-cin`, `snet-lira-agents-dev-cin` |
| Network security group | `nsg` | `nsg-lira-vm-dev-cin` |
| Storage account | `sa` | `saliraattachdevcin`; state: `saliratfstatesharedcin` |
| Blob container | (plain) | `attachments`; state: `bootstrap`, `dev`, `qa`, `prod` |
| Container registry | `acr` | `acrliradevcin` |
| Key Vault | `kv` | `kv-lira-dev-cin` |
| PostgreSQL Flexible Server | `psql` | `psql-lira-dev-cin` (database `lira`) |
| Container Apps environment | `cae` | `cae-lira-dev-cin` |
| Container app | `ca` | `ca-lira-web-dev-cin`, `ca-lira-api-dev-cin` |
| Managed identity | `id` | `id-lira-api-dev-cin` |
| Log Analytics workspace | `log` | `log-lira-dev-cin` |
| Application Insights | `appi` | `appi-lira-dev-cin` |
| Diagnostic setting | `diag` | `diag-lira-kv-dev-cin` |
| Action group | `ag` | `ag-lira-dev-cin` |
| Alert | `alert` | `alert-lira-psqlcpu-dev-cin` |
| Private endpoint | `pep` | `pep-lira-kv-dev-cin` |
| Private endpoint NIC | `nic` | `nic-lira-pepkv-dev-cin` |
| DNS zone VNet link | `vnetlink` | `vnetlink-lira-vault-dev-cin` |
| Private DNS zone | (fixed by Azure) | `privatelink.vaultcore.azure.net` |
| Virtual machine | `vm` | `vm-lira-agent-dev-cin` |
| VM NIC, OS disk, public IP | `nic`, `osdisk`, `pip` | `nic-lira-vmagent-dev-cin`, `osdisk-lira-vmagent-dev-cin`, `pip-lira-vmagent-dev-cin` |

### Tags (decided 1 Dec 2026)

Every resource carries these. A module rejects a call whose `var.tags` misses a required caller key (a `validation` block).

| Key | Value | Set by |
|---|---|---|
| `Application` | `Lira` | Caller (root or module tfvars) |
| `Environment` | `dev`, `qa`, `prod`, `shared` | Caller |
| `Owner` | the person accountable for the environment (first name) | Caller |
| `CostCenter` | `Lira` | Caller |
| `ManagedBy` | `Terraform` | Caller |
| `Repository` | `LiraSpaces-Infra` | Caller |
| `TerraformRoot` | the folder that deployed it: `liraspaces-dev`, `lira-state-bootstrap`, or the module folder while testing | Caller |
| `Module` | the module folder name, e.g. `key-vault` | The module itself (`locals`) |
| `ModuleAuthor` | the author's first name or GitHub username (never an email) | The module itself (`locals`) |
| `CreatedDate` | `YYYY-MM-DD`, from `timestamp()`, then ignored on later changes | The module itself |
| `DataClassification` (optional) | `Confidential` on Storage, Key Vault, PostgreSQL; `Internal` elsewhere | Caller, where it applies |

Inside a module: `tags = merge(var.tags, local.module_tags, { CreatedDate = formatdate("YYYY-MM-DD", timestamp()) })`, where `local.module_tags = { Module = "key-vault", ModuleAuthor = "<name>" }`. The repository is public, so tag values hold first names or usernames only.

---

## 4. Remote state

**Decided (1 Dec 2026):** one subscription (the owner's). Friends are guests with Contributor on `rg-lira-dev-cin` only. They test their module in that resource group with local state, then destroy. A budget alert guards the subscription.

**The principle:** modules have no state; root configurations do. A state file belongs to **one root configuration in one environment**.

| Root | Who | Backend | Container / key |
|---|---|---|---|
| A module run on its own | Each author | **Local** (git-ignored) | none |
| `lira-state-bootstrap` | Owner, once | Local first, then `terraform init -migrate-state` into the account it created | `bootstrap` / `bootstrap.tfstate` |
| `liraspaces-foundation` | Owner, then the pipeline | Remote | `<env>` / `foundation.tfstate` |
| `liraspaces-dev`, `-qa`, `-prod` | Owner, then the pipeline | Remote | `<env>` / `liraspaces.tfstate` |

```
saliratfstatesharedcin  (rg-lira-tfstate-shared-cin)
├── bootstrap/   bootstrap.tfstate
├── dev/         foundation.tfstate   liraspaces.tfstate
├── qa/          foundation.tfstate   liraspaces.tfstate
└── prod/        foundation.tfstate   liraspaces.tfstate
```

**A container per environment** so access is granted per environment: the dev pipeline identity gets `Storage Blob Data Contributor` on `dev` only and can never touch prod state.

**Backend settings:** each environment folder's `backend.tf` holds every value, its own container included, so `terraform init` needs no arguments there. `liraspaces-foundation/backend.tf` leaves out `container_name`, which is given at init: `terraform init -reconfigure -backend-config="container_name=qa"`, then `plan -var-file=env/qa.tfvars`. A `check` block compares `var.environment` with the resource group it manages, so a mix-up fails at plan. Only `init` takes backend settings; `plan`, `apply` and `destroy` use what `init` saved. In Azure DevOps each job starts clean and runs its own `init` (section 5).

**State storage account** (made by `lira-state-bootstrap`):

- Standard LRS for now (a variable), containers `bootstrap`, `dev`, `qa`, `prod`, private access.
- Blob versioning on, soft delete 30 days, container soft delete on: a damaged state can be restored.
- **Entra ID authentication, not access keys:** `use_azuread_auth = true` in the backend and shared key access switched off on the account.
- **Public endpoint, restricted:** laptops and pipeline agents must reach it, so it is not made private. The firewall defaults to Deny and allows the owner's IP, and later the agent subnet through a `Microsoft.Storage` service endpoint (no private DNS needed).
- Locking: the azurerm backend locks state with a blob lease. Nothing else is needed.
- A `CanNotDelete` lock on `rg-lira-tfstate-shared-cin`, never on an environment's resource group (it would block `destroy`).
- The state can hold secrets (section 7), so access to this account is access to secrets. Keep the list of people short.

**Going private later:** the agent VM for each environment goes in that environment's VNet (`snet-agents`), made by `liraspaces-foundation`, so it exists before any private resource. One agent per environment, because one VNet cannot link two private DNS zones of the same name (dev's and QA's `privatelink.vaultcore.azure.net`). Address ranges never overlap, so peering stays possible: hub 10.0.0.0/16, dev 10.10.0.0/16, QA 10.20.0.0/16, prod 10.30.0.0/16.

---

## 5. Workflow, in four phases

1. **Local module work.** The author creates a branch, writes the module, and runs `terraform init` (local state) inside the module folder. They run the checks (section 8), then `plan` and `apply` with `env/terraform.tfvars` in `rg-lira-dev-cin`, check the result, then `destroy`.
2. **Pull request.** The author raises the PR with the module, its README and its tfvars; the checks run on it.
3. **Before merging to `main`.** The owner (or a reviewer) checks out the PR and runs the **Liraspaces root** against the integration environment's remote backend, with all merged modules plus this one. The PR merges only when that plan is clean and the apply succeeds.
4. **Azure DevOps pipelines** (after the modules are stable). Details below.

### Where code, pipelines and secrets live

**Decided (30 Nov 2026):** the Terraform code stays in **GitHub**. Pipelines run in **Azure DevOps**. We do not need Azure Repos. Azure DevOps runs YAML pipelines straight from a GitHub repository, so the pipeline YAML (`pipelines/`) stays in GitHub next to the code it deploys.

| Thing | Where | How |
|---|---|---|
| Terraform code and pipeline YAML | GitHub `liraspaces-infra` | PR review and branch rules (section 6) |
| Link from Azure DevOps to GitHub | Azure DevOps **GitHub service connection** (the Azure Pipelines GitHub app) | Triggers a pipeline on PRs and on merges to `main` |
| Azure sign-in for the pipeline | Azure DevOps **Azure Resource Manager service connection** with **workload identity federation** | No client secret exists to store or rotate. One connection per environment, each limited to its own resource group or subscription |
| Values that must stay secret (Google client secret, mail connection string, and the like) | **Azure Key Vault**, shown to the pipeline through an Azure DevOps **variable group linked to that Key Vault** (Pipelines, Library) | The pipeline maps a secret to `TF_VAR_<name>` in the step's `env`. The variable is `sensitive = true`. Azure DevOps masks it in logs |
| Values that are not secret (names, SKUs, regions) | The environment's `.tfvars` in GitHub | Reviewed like code |
| Approvals | Azure DevOps **Environments** (`dev`, `prod`) with approvals and checks | Nobody applies to prod without a second person |

Prefer secrets that never pass through the pipeline at all. If Terraform creates a password in Key Vault and the app reads it with its identity (section 7), the pipeline never handles the value. The variable group is only for values that come from outside Azure, such as the Google OAuth secret.

> **Decide:** the PR checks in section 8 need no Azure access. You can run them with GitHub Actions now (free, shows on the PR) and keep Azure DevOps for plan and apply, or wait and run everything in Azure DevOps.

---

## 6. Branches, reviews and branch rules

**Branches:** `main` is always deployable. Short-lived branches: `feat/<service>-<what>`, `fix/<service>-<what>`, `docs/<what>`. **One module per PR.** Squash merge only, so each PR is one commit on `main` with a message in Conventional Commits form (`feat(key-vault): RBAC access and private endpoint`).

**Ruleset on `main`** (Settings, Rules, Rulesets, target the default branch):

| Rule | Setting |
|---|---|
| Restrict deletions | On |
| Block force pushes | On |
| Require linear history | On (squash only, set under Settings, General) |
| Require a pull request before merging | On: 1 approval; dismiss stale approvals on new commits; require approval of the most recent push; require review from Code Owners; require conversation resolution |
| Require status checks to pass | `fmt`, `validate`, `tflint`, `trivy`, `checkov`, `terraform-docs`, `terraform test`; require branches to be up to date |
| Require signed commits | Recommended (SSH signing is the easiest) |
| Bypass list | Owner only, for emergencies. Every bypass is visible in the ruleset insights |

**CODEOWNERS:** the owner owns `*`. Each friend is listed as a co-owner of the module folder they are building (`/infra-modules/key-vault/ @<github-user>`), so they are asked to review later changes to it. The owner must approve root, pipeline and `.github/` changes.

**When the owner authors a PR:** GitHub does not let you approve your own PR. One friend must review it, or the owner uses the bypass. Bypass should be rare.

Also switch on: Dependabot alerts and version updates for the `terraform` ecosystem, secret scanning with push protection, and auto-delete of head branches.

---

## 7. Secrets: never in code, logs or plan output

1. **No secret in any `.tf` or `.tfvars` file in git.** `.gitignore` holds `*.tfstate*`, `.terraform/`, `*.tfplan`, `crash.log` and `*.auto.tfvars`. `.terraform.lock.hcl` **is** committed.
2. **Generate secrets inside Azure, not on a laptop.** Terraform creates a random value and stores it in Key Vault. Apps read it with their managed identity: a Container App secret with `key_vault_secret_id` and `identity`. Nobody types a password.
3. **Prefer values that never reach state.** Use ephemeral resources and write-only arguments (Terraform 1.11 and later) wherever the azurerm and random providers support them for that resource, for example a Key Vault secret's write-only value and the PostgreSQL admin password. **Check each one in the provider documentation before relying on it.** Where they are not supported, the value is in state, which is why section 4 protects the state account.
4. **Better still, no secret at all:** managed identity for registry pulls (`AcrPull`), Blob access (`Storage Blob Data Contributor`) and Key Vault (`Key Vault Secrets User`). Microsoft Entra authentication on PostgreSQL where the app supports it. That removes today's registry admin password and storage key.
5. **`sensitive = true`** on every variable and output that carries a secret. Plans and applies then print `(sensitive value)`.
6. **Logs:** never set `TF_LOG` in a pipeline. Debug locally only, and delete the log afterwards. The pipeline masks every secret variable.
7. **Plan files contain secrets in plain text.** A `.tfplan` artifact is kept only inside the pipeline run, never attached to a PR or a chat, and deleted after apply.
8. **Scanners:** `gitleaks` or `trufflehog` in pre-commit and in CI, plus GitHub secret scanning with push protection.

---

## 8. Checks every change passes

The check you couldn't remember, the one that tidies spacing and layout, is **`terraform fmt`**.

| Check | Command | Catches |
|---|---|---|
| Format | `terraform fmt -check -recursive` (`fmt -recursive` to fix) | Spacing, alignment, layout |
| Validate | `terraform init -backend=false && terraform validate` | Syntax, wrong types, missing arguments |
| Lint | `tflint --recursive` with the `azurerm` ruleset | Invalid SKUs and regions, unused variables, naming, deprecated syntax |
| Security | `trivy config .` (tfsec is now part of Trivy) and `checkov -d .` | Public access, missing TLS or encryption, open firewall rules |
| Tests | `terraform test` (mock providers for fast unit tests; real apply in the sandbox for integration) | The module does what its README says |
| Docs | `terraform-docs markdown table --output-file README.md .` | README out of date with the inputs and outputs |
| Secrets | `gitleaks detect` | A key or password committed by mistake |
| Lock file | `terraform providers lock -platform=windows_amd64 -platform=linux_amd64 -platform=darwin_arm64` | Different provider builds on different machines |
| Plan review | `terraform plan -out=x.tfplan` and read it | Unexpected replace or destroy |
| Drift | `terraform plan -detailed-exitcode` on a schedule (pipeline phase) | Changes made in the portal |
| Cost (optional) | `infracost breakdown` | A SKU that costs more than expected |

All except plan and drift run in **pre-commit** (`pre-commit-terraform` hooks), so mistakes are caught before a push, and again in CI as required checks. Install the tools at exact versions listed in the repo README.

---

## 9. Documentation by each author

Each author writes plain notes in `docs/<service>.md` while they work. Enterprise polish is not needed at that stage. The notes cover: what was built and why each setting was chosen, inputs and outputs, what the sandbox refused and the workaround, how to test, what it costs, and open questions. They then use the prompt below with an AI assistant to turn the notes into a low-level design, and review the result themselves before committing it as `docs/<service>-LLD.md`.

```text
You are a senior Azure cloud architect writing a low-level design (LLD) for one Terraform module.
Input: my working notes, the module's variables.tf, outputs.tf and main.tf, and its terraform-docs README (pasted below).
Write the LLD in Markdown with these sections:
1. Purpose and scope. 2. Azure resources created (type, name pattern, SKU, region) as a table.
3. Inputs and outputs (from the code; do not invent any). 4. Security: network exposure, identity and RBAC, encryption, secrets handling, which values are sensitive.
5. Dependencies on other modules and what this module expects of them. 6. Environment differences (sandbox, dev, prod) and sandbox limitations.
7. Operations: how to deploy, test, upgrade, roll back and destroy; monitoring and alerts. 8. Cost drivers. 9. Risks and open questions.
Rules: use only facts from my input; where something is missing, write "TBD: <question>" instead of guessing.
No secrets, keys or real subscription ids in the output. Plain, short sentences.
```

---

## 10. Work split (one epic, one task per item)

**Superseded (1 Dec 2026):** the live task list is the Liraspaces TF space in Lira (LTF tickets, with owners), mirrored in the team sheet. The table below is the first draft, kept for its sizes and dependencies; where it says "sandbox" or `liraspaces/`, read `rg-lira-dev-cin` and the folders in section 2.

| # | Task | Depends on | Size |
|---|---|---|---|
| 1 | Repo setup: structure, `.gitignore`, pre-commit, tflint, CODEOWNERS, PR template, ruleset, CI checks workflow | none | S |
| 2 | `bootstrap/`: state storage account, container, RBAC, versioning | 1 | S |
| 3 | Naming, tags and resource group handling (root locals; data source in the sandbox) | 1 | S |
| 4 | Module `key-vault` (RBAC mode, soft delete, generated secrets) | 3 | M |
| 5 | Module `container-registry` | 3 | S |
| 6 | Module `postgresql-flexible` (server, database, firewall or private access, parameters, backup) | 3, 4 | L |
| 7 | Module `storage-account` (attachments container, CORS, versioning, soft delete) | 3 | M |
| 8 | Module `identity` (user-assigned identities and role assignments: AcrPull, Blob, Key Vault) | 4, 5, 7 | M |
| 9 | Module `container-apps-environment` | 3 | S |
| 10 | Module `container-app` (one generic module, used for web and API; ingress, scale, Key Vault secrets, identity) | 8, 9 | L |
| 11 | Module `container-instance-edge` (Caddy; sandbox only, replaced by Front Door later) | 5 | S |
| 12 | Module `monitoring` (Log Analytics, Application Insights, alerts; off in the sandbox) | 3 | M |
| 13 | Module `communication-email` (real subscription only) | 3 | S |
| 14 | Module `network` (VNet, subnets, private endpoints, private DNS) | 3 | L |
| 15 | Module `front-door` (WAF policy, origins, custom domain) | 10 | L |
| 16 | `liraspaces/` root: wire the modules, `sandbox.tfvars`, `dev.tfvars`, rebuild the rehearsal end to end | 2 to 11 | L |
| 17 | Database migrations and the `lira_app` role after apply (pipeline step or script; Terraform does not run SQL) | 16 | M |
| 18 | Azure DevOps pipelines: OIDC service connection, PR plan, approved apply, drift check | 16 | L |
| 19 | Retire `infra/azure-playground/Setup-Playground.ps1` and update the rehearsal SOP, HLD and READMEs | 16 | S |

Tasks 4 to 15 can run in parallel once 1 to 3 are merged. Rows 12 to 15 cannot be applied in the sandbox. They are written and tested with `terraform test` mocks until a real subscription exists.

---

## 11. Open decisions

1. PR checks in GitHub Actions now, or wait for Azure DevOps (section 5).
2. Separate prod by subscription or only by resource group (ADR-0006 leaves this open). Environments are dev, QA and prod (section 2).
3. Terraform and azurerm versions to pin (confirmed on the registry on the first day).

Decided since: the repository is public on GitHub Free (section 2). Who owns which task is in the Liraspaces TF space in Lira (LTF tickets).
