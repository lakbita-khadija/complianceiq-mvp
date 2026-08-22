# ComplianceIQ Terraform — the cloud laboratory

Terraform here is not "some test resources". It is a **controlled cloud
laboratory**: a small, disposable, deterministic estate whose only
purpose is to give ComplianceIQ's collectors, Resource Graph and rules
something real to run against.

Every resource is justified by a chain that must be answerable end to
end:

```
Terraform resource
   → which collector discovers it
   → which normalized resource represents it
   → which relationship connects it
   → which rule or test consumes it
```

A resource with no answer is orphan infrastructure and is removed. The
authoritative mapping is
[`docs/reports/terraform-consumption-matrix.md`](../docs/reports/terraform-consumption-matrix.md).

---

## Layout

```
terraform/
├── aws/
│   ├── modules/          capability modules
│   │   ├── network/      VPC, subnets, route tables, IGW, NACLs, security groups
│   │   ├── compute/      EC2 (compliant / non-compliant)
│   │   ├── database/     RDS
│   │   ├── identity/     IAM users + account password policy
│   │   ├── storage/      S3
│   │   ├── encryption/   KMS
│   │   └── audit/        CloudTrail + its log bucket
│   ├── environments/test/    the deployable root
│   ├── main.tf               composition only
│   └── README.md
│
└── azure/
    ├── modules/
    │   ├── identity/     Entra principal + RBAC
    │   ├── network/      network security groups
    │   ├── compute/      virtual machines
    │   ├── storage/      storage accounts
    │   ├── key_vault/    Key Vaults
    │   └── monitor/      Activity Log export
    ├── environments/test/
    ├── main.tf
    └── README.md
```

**Modules are capabilities, not resources.** There is no `modules/vpc`,
`modules/subnet`, `modules/route_table` — a network is not meaningful as
six independent pieces, and the relationships between them are most of
what the graph reasons about.

That boundary is load-bearing rather than aesthetic. Before this
restructure, `network_test_resource` (security groups, in the account's
**default** VPC) and `vpc_test_resource` (the actual network) both
existed. Nothing about the name signalled that the one called "network"
had stopped being the network. Naming modules after capabilities is what
makes that visible.

**Environment roots compose, they do not implement.** `main.tf` at each
provider root contains module calls and wiring, no `resource` blocks —
asserted by test. The one exception is Azure's resource group, which is
the container every module is placed into and so cannot live inside any
one of them.

---

## Which provider does what

| | AWS | Azure |
|---|---|---|
| Resource types collected | 13 | 9 |
| Graph relationships produced | 11 of 12 | 5 of 5 |
| Rules exercised | 45 | 28 |
| Billable resources | 2 × EC2, 1 × RDS, 3 × KMS keys | 2 × VM |

The two estates are designed **independently**. Azure is not an AWS
translation: it has no `database` module because no Azure SQL collector
exists, and its Key Vault module is called `key_vault` rather than
`encryption` because Key Vault is a distinct Azure service covering
secrets, keys and certificates.

### Not implemented, on purpose

Azure **Private Endpoint** and **Azure SQL** have no collector, no
normalizer and no rule — verified by grep, not assumed. Terraform for
them would create infrastructure ComplianceIQ cannot see, which is the
definition of orphan. They are future extension points (STEP 8D), not
gaps in this laboratory.

---

## Safety

Both estates contain **deliberate misconfigurations** — SSH open to the
internet, a public S3 bucket, a permissive network ACL, an IAM user
without MFA, and optionally a subscription-wide Owner assignment. Every
one exists to be *detected*.

| Guard | Mechanism |
|---|---|
| Cannot target production | `variable "environment"` validated to exactly `"test"`, **no default** |
| Identifiable | `Purpose = complianceiq-test`, `Environment = test`, `ManagedBy = terraform` |
| Visible in a console | `Warning` tags on the VPC and the RDS instance |
| Dangerous Azure grant | separately opt-in, defaults `false` |
| No committed state | local state, gitignored, asserted by test |
| No committed credential | RDS password generated; a test greps every `.tf` |

---

## Cost

**Free:** VPC, subnets, route tables, internet gateway, NACLs, security
groups, Azure managed identity, Azure role assignments, Azure NSGs.

**Billable:** EC2 × 2, RDS × 1, KMS keys × 3, Azure VMs × 2.

Order of magnitude — **not a quote**, and unverified against a live
account:

| Estate | Rough hourly | Rough daily |
|---|---|---|
| AWS | a few US cents | a small number of dollars |
| Azure | a few US cents | a small number of dollars |

KMS is the only thing that bills while nothing runs (~$1/key/month).
RDS is the largest single item and bills per hour it *exists*, running
or not.

**The real risk is forgetting, not the rate.** `terraform destroy` when
the scan is done.

---

## Validation levels

| Level | What | Runs where |
|---|---|---|
| **1 — Static** | `terraform fmt`, `validate`, `plan` | fmt runs here; validate/plan need provider downloads |
| **2 — Structural** | 64 checks in `tests/unit/infrastructure/test_terraform_test_environment.py` | always, no credentials |
| **3 — Integration** | apply → scan → collector/graph/rule assertions | needs real credentials |
| **4 — Cleanup** | `terraform destroy` | needs real credentials |

Level 2 exists **because** level 1 is partly unavailable: this
environment's proxy blocks `registry.terraform.io`, so providers cannot
be downloaded and `validate` cannot start. Those tests do the
reference-integrity subset `validate` would catch, plus fixture
properties it would never check.

Full procedures: [`docs/architecture/terraform-reference-infrastructure.md`](../docs/architecture/terraform-reference-infrastructure.md).

---

## Quick start

```bash
# AWS
cd terraform/aws/environments/test
terraform init && terraform apply -var="environment=test"
# ... scan ...
terraform destroy -var="environment=test"

# Azure — compliant fixture only
cd terraform/azure/environments/test
terraform init
terraform apply -var="environment=test" -var="enable_identity_rbac_fixture=true"
terraform destroy -var="environment=test" -var="enable_identity_rbac_fixture=true"
```

Pass the **same flags** to `destroy` as to `apply` — without them
Terraform plans zero instances of the gated modules and leaves them
running.

Per-provider detail: [`aws/README.md`](aws/README.md) ·
[`azure/README.md`](azure/README.md). Per-module detail: each module's
own `README.md`.
