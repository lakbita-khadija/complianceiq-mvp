# STEP 9 Phase 0 — Terraform test infrastructure: current state

Audit of what `terraform/` **actually contains** before STEP 9 changed
anything. Checked against the source, not against earlier reports.

---

## 1. Capability coverage matrix

Collector column = registered in `AwsCollector` / `AzureCollector`.
Terraform column = a resource of that kind is **created** by Terraform.

### AWS

| Capability | Collector | Rule | Terraform Exists | Gap | Action |
|---|---|---|---|---|---|
| VPC | ✅ `VpcCollector` | — (topology input) | ❌ **`data.aws_vpc.default` only** | No VPC is created. Everything hangs off the account's default VPC. | **Create a dedicated non-default VPC** |
| Subnet | ✅ `SubnetCollector` | `subnet-auto-assigns-public-ip-with-internet-route` | ❌ **`data.aws_subnets.default` only** | No subnet is created; the rule can never be deterministically exercised. | **Create public + private subnets** |
| Route Table | ✅ `RouteTableCollector` | `route-table-has-internet-route` | ❌ none | Default-VPC route tables are whatever the account has. | **Create public + private route tables** |
| Internet Gateway | ✅ `InternetGatewayCollector` | — (route target) | ❌ none | `route-table-has-internet-route` requires an `igw-` target to fire. | **Create an IGW, attach to the new VPC** |
| Network ACL | ✅ `NetworkAclCollector` | `nacl-allows-unrestricted-ingress` | ❌ none | The default NACL allows all; the finding would be the account's, not the fixture's. | **Create an explicit NACL** |
| Security Group | ✅ `SecurityGroupCollector` | 8 rules | ✅ 3 groups | In the **default VPC**. | **Re-parent to the new VPC** |
| EC2 | ✅ `Ec2Collector` | 5 rules | ✅ 2 instances | Both in `data.aws_subnets.default.ids[0]` — the exact dependency the brief forbids. | **Re-parent: compliant→private, non-compliant→public** |
| RDS | ✅ `RdsInstanceCollector` | 4 rules | ❌ **no module at all** | STEP 8B shipped the collector and 4 rules with zero Terraform. All 4 rules are unexercisable live. | **Create an RDS module** |
| EC2 → Subnet edge | ✅ (STEP 8A.1) | consumed by `ec2-instance-in-internet-routed-subnet-with-public-ip` | ❌ | Needs a *known* subnet to be meaningful. | **Covered by the subnet work** |
| Subnet → RouteTable edge | ✅ (STEP 8A) | consumed by `subnet-auto-assigns-public-ip-with-internet-route` | ❌ | Needs an explicit route-table association. | **Covered by the route-table work** |

**The headline gap:** every STEP 8A / 8A.1 / 8B capability — 5 network
resource types, RDS, and both graph edges — has a collector and rules
but **no Terraform at all**. The network module is named
`network_test_resource` and contains only security groups.

### Azure

| Capability | Collector | Rule | Terraform Exists | Gap | Action |
|---|---|---|---|---|---|
| Resource Group | — (scope only) | — | ✅ `azurerm_resource_group.test` | — | Reuse |
| Principal (managed identity) | ✅ `RoleAssignmentCollector` | — | ✅ STEP 8C module | Module exists and is correct. | Reuse |
| Role Assignment | ✅ `RoleAssignmentCollector` | `azure-privileged-role-assigned-at-subscription-scope` | ✅ 2 assignments | Both created by **one** flag. | **Split the gating — see §3** |
| Role Definition | ✅ `RoleDefinitionCollector` | same | ✅ `data` lookups (Owner, Reader) | Read, not created — correct. | Reuse |
| Subscription scope | ✅ | same | ✅ `data.azurerm_subscription.current.id` | — | Reuse |
| Resource Group scope | ✅ | — | ✅ | — | Reuse |

Azure is in much better shape than AWS: STEP 8C shipped its fixture
alongside its collectors. Two defects remain, both wiring — §3.

---

## 2. Existing conventions (to be preserved, not replaced)

| Concern | Convention found |
|---|---|
| Layout | `terraform/{aws,azure}/` is a **reusable module**; `environments/test/` is the deployable root that calls it with `source = "../../"`. Per-service modules under `modules/`. |
| Safety guard | `variable "environment"` with `validation { condition = var.environment == "test" }` on **both** clouds. Refuses any other value. |
| Tagging | AWS: provider-level `default_tags` (`Project`, `Environment`, `Purpose`, `ManagedBy`, `TenantId`). Azure: per-resource `tags`. |
| Naming | `var.name_prefix`, default `complianceiq-test`. |
| State | Local, no backend block, deliberate and documented. |
| Tenant identity | `tenant_id` is a **tag only** — Terraform never determines scanner tenant identity. |
| Cost posture | "avoid expensive or unnecessary infrastructure"; no NAT gateway, no load balancer anywhere. |
| Integration harness | `tests/integration/{aws,azure}/`, gated on `COMPLIANCEIQ_*_INTEGRATION_TESTS`, fed by `terraform output`. Skipped, never failed, without the opt-in. |

STEP 9 follows all of these. The brief's suggested directory layout
already matches what exists.

---

## 3. Defects found (Terraform wiring only)

**D1 — The STEP 8C RBAC fixture is unreachable from the deployable
root.** `terraform/azure/main.tf` gates it on
`var.enable_identity_rbac_fixture`, but
`terraform/azure/environments/test/main.tf` — the root you actually
apply — neither declares nor forwards that variable, and exposes none
of its outputs. So the fixture cannot be created by the documented
procedure. This is a pure wiring defect and is fixed in STEP 9.

**D2 — One flag creates both the safe and the dangerous assignment.**
`enable_identity_rbac_fixture` creates the Reader-at-resource-group
assignment (harmless) *and* the Owner-at-subscription assignment (large
blast radius). Anyone wanting the low-privilege fixture must accept
subscription-wide Owner. Split in STEP 9 into
`enable_identity_rbac_fixture` (identity + Reader at RG scope) and
`enable_privileged_rbac_fixture` (adds Owner at subscription scope,
default `false`, requires the first).

**D3 — `terraform/aws/.terraform/modules/modules.json` is present on
disk** but untracked by git (`git ls-files` returns nothing). A stray
local artifact, not a repository problem. Excluded from the ZIP.

---

## 4. Pre-existing behaviour worth recording (not fixed here)

Per the brief's unrelated-defect discipline, these are documented and
left alone.

**L1 — `ec2-instance-root-volume-not-encrypted` can legitimately not
fire.** Already documented in `ec2_test_resource/main.tf`: if the
account has "EBS encryption by default" enabled, AWS encrypts the
non-compliant root volume regardless of `encrypted = false`. The
account's stronger default is working as intended.

**L2 — `rds-reachable-from-internet` needs both a public endpoint and
an open security group.** STEP 9 creates RDS with
`publicly_accessible = false` and a restrictive group, so this rule
correctly returns PASS rather than FAIL. Producing a live FAIL would
mean putting a genuinely internet-reachable database on the public
internet, which is not a trade this fixture should make. Its FAIL path
is covered by unit tests.

**L3 — Route-table main-table fallback is unmodelled** (recorded in
STEP 8A.1). STEP 9 gives every subnet an **explicit** route-table
association, so the fixture does not depend on the unmodelled path.

---

## 5. Baseline (recorded before any STEP 9 change)

| Gate | Result |
|---|---|
| `pytest` | **2075 passed, 60 skipped, 0 failed** |
| `ruff check .` | All checks passed |
| `mypy` | Success — no issues in **196 source files** |
| `terraform version` | **v1.9.8** on linux_amd64 |
| `terraform fmt -check -recursive terraform/` | Clean (no output) |
| `terraform init -backend=false` | ❌ **blocked** |
| `terraform validate` | ❌ **cannot run** (needs providers) |

### Environment limitations — not code failures

1. **Terraform registry is unreachable.** The agent proxy returns
   `403 CONNECT tunnel failed` for `registry.terraform.io`, so
   `terraform init` cannot download `hashicorp/aws`,
   `hashicorp/azurerm` or `hashicorp/random`. Without providers,
   `validate` and `plan` cannot run. This is a network policy, not a
   defect in the Terraform code.
2. **AWS credentials are present but invalid.**
   `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` are set, but
   `sts:GetCallerIdentity` returns `InvalidClientTokenId`. They are
   sandbox placeholders.
3. **No Azure credentials.** No `AZURE_*` variables, no `~/.azure`,
   no `az` CLI.
4. **Neither cloud CLI is installed** (`aws`, `az` both absent).

Consequence: `terraform fmt` is the **only** Terraform gate that can
run in this environment. `validate`, `plan` and `apply` are all
unavailable, and STEP 9 reports them as not performed rather than
inventing a result.

### mypy interpreter note

`mypy` on `PATH` is `/root/.local/bin/mypy`, resolving against an
interpreter that cannot see this project's site-packages; run bare it
reports ~281 spurious `import-not-found` errors. The project
interpreter is `/usr/local/bin/python` and the gate is run as
`mypy --python-executable /usr/local/bin/python <packages>`.

PostgreSQL must be running for the true skip count — with it stopped
the suite reports 156 skipped instead of 60, and the difference is
persistence tests skipping, not failing.
