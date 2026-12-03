# Liraspaces on Terraform: architecture and working agreement

**Status:** Accepted (1 Dec 2026). Items still marked **Decide** need the owner's answer before that part is built.

**Goal:** every Azure resource that Liraspaces uses is created by Terraform only, from one GitHub repository. Each service has a reusable module, and one Liraspaces root configuration puts them together. Each environment has its own `.tfvars` and its own state file. Everything runs in the owner's own Azure subscription, in Central India.

---

## 1. Azure services Liraspaces needs

Each service is one module in `infra-modules/` and one ticket in the Liraspaces TF space in Lira.

| # | Service | What Liraspaces uses it for | Module | Ticket |
|---|---|---|---|---|
| 1 | Resource group | One per environment, one for Terraform state | `resource-group` | LTF-8 |
| 2 | Virtual network and subnets | Private endpoints, the Container Apps environment, VMs and (later) the deployment agent | `virtual-network` | LTF-9 |
| 3 | Storage account (Blob) | Ticket attachments (private `attachments` container, CORS for the site address only); also the Terraform state account | `storage-account` | LTF-10 |
| 4 | Private DNS zones | Name resolution for private endpoints (`privatelink.*` zones linked to the VNet) | `private-dns-zone` | LTF-24 |
| 5 | Private endpoints | Storage, Key Vault, PostgreSQL and the registry reachable only from the VNet | `private-endpoint` | LTF-25 |
| 6 | Key Vault | Database passwords, the Google client secret, the token encryption key, the mail connection string | `key-vault` | LTF-11 |
| 7 | Container Registry | The web and API images | `container-registry` | LTF-12 |
| 8 | Managed identities and role assignments | The apps pull images and read blobs and secrets with their identity: no registry password or storage key | `identity` | LTF-13 |
| 9 | Virtual machine | The self-hosted deployment agent when resources go private | `virtual-machine` | LTF-14 |
| 10 | PostgreSQL Flexible Server | The Liraspaces database (PostgreSQL 16) | `postgresql-flexible` | LTF-15 |
| 11 | Container Apps environment and apps | `ca-lira-web` (the site, public ingress) and `ca-lira-api` (NestJS, internal ingress) | `container-apps` | LTF-16 |
| 12 | Log Analytics workspace | Logs from the apps and diagnostic settings | `log-analytics` | LTF-18 |
| 13 | Application Insights | Traces, requests and metrics from the API | `app-insights` | LTF-19 |
| 14 | Diagnostic settings | Resource logs and metrics sent to Log Analytics | `monitor-diagnostics` | LTF-20 |
| 15 | Alerts and action group | Paging on `/ready` failures, 5xx and error rates | `alerts` | LTF-21 |
| 16 | Communication Services (Email) | Confirm-your-email and password-reset mail | later | none yet |
| 17 | Front Door with WAF | TLS, WAF rules and one entry point for the site | later | none yet |

Outside Azure, and not managed by Terraform: DNS for the site domain, the Google OAuth client, and GitHub.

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

**Decided (1 Dec 2026):** one subscription (the owner's). Module authors test in `rg-lira-dev-cin` with local state, then destroy. A budget alert guards the subscription.

**Access (decided 3 Dec 2026).** Friends work on every environment for the long term, so access goes through one group rather than per person:

- **Guests, not new users.** Each friend is invited with their own account (Entra ID → Invite external user) and signs in with `az login --tenant <tenant-id>`, then `az account set` and `ARM_SUBSCRIPTION_ID`. Removing someone from the group removes all their access.
- **Group `grp-lira-engineers`** (security group, assigned membership, owned by the owner) holds **Contributor at the subscription**.
- **No data roles at the subscription.** `Key Vault Secrets Officer` and `Storage Blob Data Contributor` are given per environment resource group, dev and QA only. Nothing on prod: prod data is reached by the apps' managed identities.
- **Role assignments:** the group has `Role Based Access Control Administrator` only with a condition: it may assign `AcrPull`, `Key Vault Secrets User` and `Storage Blob Data Reader`/`Contributor`, to service principals only. Without the condition the role lets a member make themselves Owner.
- **State account protected.** The group has no role on `saliratfstatesharedcin`. Contributor could re-enable shared keys and list them, so an activity log alert emails the owner on "List Storage Account Keys" and on any change to that account. The `CanNotDelete` lock cannot be removed by Contributor.
- **Later:** when the pipelines exist, people get Reader on prod and prod changes go through the pipeline only.

**Owner's one-time steps before inviting anyone:** security defaults on; a budget with alerts; register the resource providers (`Microsoft.App`, `DBforPostgreSQL`, `ContainerRegistry`, `KeyVault`, `OperationalInsights`, `Insights`, `Network`, `Storage`, `Compute`, `ManagedIdentity`), since Contributor cannot; check quotas in Central India; restrict guest access to the directory and allow only admins to invite.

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
| Tests | `terraform test` (mock providers for fast unit tests; a real apply in `rg-lira-dev-cin` for integration) | The module does what its README says |
| Docs | `terraform-docs markdown table --output-file README.md .` | README out of date with the inputs and outputs |
| Secrets | `gitleaks detect` | A key or password committed by mistake |
| Lock file | `terraform providers lock -platform=windows_amd64 -platform=linux_amd64 -platform=darwin_arm64` | Different provider builds on different machines |
| Plan review | `terraform plan -out=x.tfplan` and read it | Unexpected replace or destroy |
| Drift | `terraform plan -detailed-exitcode` on a schedule (pipeline phase) | Changes made in the portal |
| Cost (optional) | `infracost breakdown` | A SKU that costs more than expected |

All except plan and drift run in **pre-commit** (`pre-commit-terraform` hooks), so mistakes are caught before a push, and again in CI as required checks. Install the tools at exact versions listed in the repo README.

---

## 9. Documentation by each author

Each author writes plain notes in `docs/<service>.md` while they work. Enterprise polish is not needed at that stage. The notes cover: what was built and why each setting was chosen, inputs and outputs, anything Azure refused (quota, region, SKU) and the workaround, how to test, what it costs, and open questions. They then use the prompt below with an AI assistant to turn the notes into a low-level design, and review the result themselves before committing it as `docs/<service>-LLD.md`.

```text
You are a senior Azure cloud architect writing a low-level design (LLD) for one Terraform module.
Input: my working notes, the module's variables.tf, outputs.tf and main.tf, and its terraform-docs README (pasted below).
Write the LLD in Markdown with these sections:
1. Purpose and scope. 2. Azure resources created (type, name pattern, SKU, region) as a table.
3. Inputs and outputs (from the code; do not invent any). 4. Security: network exposure, identity and RBAC, encryption, secrets handling, which values are sensitive.
5. Dependencies on other modules and what this module expects of them. 6. Environment differences (dev, QA, prod).
7. Operations: how to deploy, test, upgrade, roll back and destroy; monitoring and alerts. 8. Cost drivers. 9. Risks and open questions.
Rules: use only facts from my input; where something is missing, write "TBD: <question>" instead of guessing.
No secrets, keys or real subscription ids in the output. Plain, short sentences.
```

---

## 10. Work split

The task list is the Liraspaces TF space in Lira (LTF tickets, each with its owner), mirrored in the team sheet. Section 1 maps each service to its module and ticket. Repository setup and policies are LTF-2 to LTF-6, LTF-22 and LTF-23.

Order: the owner's modules (resource group, VNet, storage account, private DNS zone, private endpoint), then `lira-state-bootstrap`, then `liraspaces-foundation` for dev. After that the other modules are written in parallel, each tested in `rg-lira-dev-cin`. Then `liraspaces-dev` wires them together, followed by QA, prod and the Azure DevOps pipelines. Database migrations run as a pipeline step after apply: Terraform does not run SQL.

---

## 11. Open decisions

1. PR checks in GitHub Actions now, or wait for Azure DevOps (section 5).
2. Separate prod by subscription or only by resource group (ADR-0006 leaves this open). Environments are dev, QA and prod (section 2).
Decided since: the repository is public on GitHub Free (section 2); Terraform v1.16.7 and azurerm 5.15.0, pinned exactly (confirmed on the registry before the first module). Who owns which task is in the Liraspaces TF space in Lira (LTF tickets).
