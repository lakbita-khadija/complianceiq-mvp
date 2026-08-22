# Terraform reference infrastructure

The architecture of ComplianceIQ's cloud laboratory, and the reasoning
behind each boundary.

**The governing constraint:** Terraform is derived from the scanner, not
designed alongside it. Module boundaries come from what ComplianceIQ
actually collects — verified by reading the normalizers, not by reading
previous documentation.

---

## 1. The whole pipeline

```mermaid
flowchart TD
    TF["Terraform<br/><i>the cloud laboratory</i>"]

    subgraph clouds["Real cloud providers"]
        AWS["AWS account"]
        AZ["Azure subscription"]
    end

    TF -->|apply| AWS
    TF -->|apply| AZ

    AWS --> AWSR["VPC · Subnet · RouteTable · IGW · NACL<br/>SecurityGroup · EC2 · RDS<br/>IAM · S3 · KMS · CloudTrail"]
    AZ --> AZR["Principal · RoleAssignment · RoleDefinition<br/>NSG · VM · StorageAccount · KeyVault<br/>ActivityLog"]

    AWSR --> COL["Collectors<br/><small>AwsCollector · AzureCollector</small>"]
    AZR --> COL

    COL --> NORM["Normalizers<br/><small>→ NormalizedResource</small>"]
    NORM --> GRAPH["Resource Graph<br/><small>nodes + typed edges</small>"]
    GRAPH --> RULES["Rule engine<br/><small>three-valued Kleene logic</small>"]
    RULES --> FIND["Findings<br/><small>PASS · FAIL · INDETERMINATE</small>"]

    FIND -.->|"validates"| TF

    style TF fill:#e8f0fe,stroke:#1a73e8,stroke-width:2px
    style FIND fill:#e6f4ea,stroke:#137333,stroke-width:2px
    style GRAPH fill:#fef7e0,stroke:#ea8600,stroke-width:2px
```

The dashed arrow is the point of the whole exercise: findings produced
against this infrastructure are what validate that the collectors,
graph and rules work against **real** cloud APIs rather than only
against fakes.

---

## 2. AWS estate

```mermaid
flowchart TD
    subgraph acct["AWS Account"]
        subgraph vpc["Compliance VPC 10.42.0.0/16 · NON-DEFAULT"]
            IGW(["Internet Gateway"])

            subgraph pub["PUBLIC ZONE · 10.42.1.0/24"]
                PRT["Route Table<br/>0.0.0.0/0 → IGW"]
                PNACL["NACL<br/>ALLOW 0.0.0.0/0"]
                EC2N["EC2 non-compliant<br/>public IP · IMDSv1<br/>unencrypted root<br/>no instance profile"]
            end

            subgraph priv["PRIVATE ZONE · 10.42.10.0/24 + 10.42.11.0/24"]
                VRT["Route Table<br/>local only · NO NAT"]
                VNACL["NACL<br/>VPC CIDR only"]
                EC2C["EC2 compliant<br/>no public IP · IMDSv2<br/>encrypted root<br/>instance profile"]
                RDS[("RDS PostgreSQL<br/>encrypted · private<br/>backups on")]
            end

            SGO["SG: SSH 0.0.0.0/0"]
            SGC["SG: HTTPS from VPC"]
            SGCH["SG: chained to open"]
            SGDB["SG: PostgreSQL from VPC"]
        end

        subgraph global["Account-scoped"]
            IAM["IAM users<br/>+ password policy"]
            S3["S3 × 3<br/>ACL-public · policy-public · compliant"]
            KMS["KMS × 3"]
            CT["CloudTrail"]
            CTB[("Trail log bucket")]
        end
    end

    PRT -->|CONNECTS_TO| IGW
    PRT -.->|ATTACHED_TO| pub
    VRT -.->|ATTACHED_TO| priv
    PNACL -.->|PROTECTS| pub
    VNACL -.->|PROTECTS| priv
    EC2N -->|ATTACHED_TO| SGO
    EC2C -->|ATTACHED_TO| SGC
    SGCH -->|ALLOWS| SGO
    RDS -->|ATTACHED_TO| SGDB
    CT -->|ACCESSES| CTB

    style EC2N fill:#fce8e6,stroke:#c5221f
    style PNACL fill:#fce8e6,stroke:#c5221f
    style SGO fill:#fce8e6,stroke:#c5221f
    style EC2C fill:#e6f4ea,stroke:#137333
    style RDS fill:#e6f4ea,stroke:#137333
    style VNACL fill:#e6f4ea,stroke:#137333
```

Red = intentionally non-compliant. Green = intentionally compliant.

**No NAT gateway.** It is the one expensive component of a conventional
public/private VPC, nothing under test needs private egress, and a
local-only route table is exactly the compliant shape
`route-table-has-internet-route` checks for. Its absence is a feature.

---

## 3. Azure estate

```mermaid
flowchart TD
    subgraph sub["Azure Subscription"]
        PRIV["Role Assignment<br/><b>Owner @ subscription</b><br/><i>OPT-IN ONLY</i>"]

        subgraph rg["Resource Group"]
            MI["User-Assigned<br/>Managed Identity"]
            BEN["Role Assignment<br/>Reader @ resource group"]

            NSGC["NSG compliant"]
            NSGN["NSG non-compliant"]
            VMC["VM compliant"]
            VMN["VM non-compliant"]
            SAC["Storage compliant"]
            SAN["Storage non-compliant"]
            SAA["Storage audit-logs"]
            KVC["Key Vault compliant"]
            KVN["Key Vault non-compliant"]
            AL["Activity Log export"]
        end
    end

    OWNER["Role Definition<br/>Owner · actions = *"]
    READER["Role Definition<br/>Reader · no wildcard"]

    BEN -->|ATTACHED_TO| MI
    BEN -->|ATTACHED_TO| READER
    BEN -->|ALLOWS| rg
    PRIV -->|ATTACHED_TO| MI
    PRIV -->|ATTACHED_TO| OWNER
    PRIV -->|ALLOWS| sub
    VMC -->|ATTACHED_TO| NSGC
    VMN -->|ATTACHED_TO| NSGN
    AL -->|ACCESSES| SAA

    style PRIV fill:#fce8e6,stroke:#c5221f,stroke-width:2px
    style NSGN fill:#fce8e6,stroke:#c5221f
    style VMN fill:#fce8e6,stroke:#c5221f
    style SAN fill:#fce8e6,stroke:#c5221f
    style KVN fill:#fce8e6,stroke:#c5221f
    style BEN fill:#e6f4ea,stroke:#137333
    style VMC fill:#e6f4ea,stroke:#137333
```

Azure is designed **independently**, not as an AWS translation. It has
no `database` module because no Azure SQL collector exists, and its
Key Vault module is `key_vault` rather than `encryption` because Key
Vault is a distinct service covering secrets, keys and certificates.

---

## 4. Module boundaries and why they are where they are

### AWS

| Module | Capability | Collectors | Why it is one module |
|---|---|---|---|
| `network` | Network foundation | Vpc, Subnet, RouteTable, InternetGateway, NetworkAcl, SecurityGroup | A network is not meaningful as six independent pieces. The relationships *between* them are most of what the graph reasons about, and a security group belongs to exactly one VPC so it cannot live elsewhere |
| `compute` | EC2 | Ec2 | Workload placement + hardening |
| `database` | RDS | RdsInstance | Managed data store |
| `identity` | IAM users, password policy | Iam, IamAccount | Account-scoped identity |
| `storage` | S3 | S3 | Object storage |
| `encryption` | KMS | Kms | Key management |
| `audit` | CloudTrail + log bucket | CloudTrail | Audit trail, plus the bucket its `ACCESSES` edge points at |

### Azure

| Module | Capability | Collectors |
|---|---|---|
| `identity` | Entra principal + RBAC | RoleAssignment, RoleDefinition |
| `network` | Network security groups | NetworkSecurityGroup |
| `compute` | Virtual machines | VirtualMachine |
| `storage` | Storage accounts | StorageAccount |
| `key_vault` | Key Vaults | KeyVault |
| `monitor` | Activity Log export | ActivityLogSetting |

### The defect this structure fixes

Before the restructure there were two modules named for the network:

- `network_test_resource` — **security groups only**, in the account's
  **default VPC**
- `network` — the actual network foundation, *plus its own
  security groups*, because a default-VPC group cannot attach to an
  instance in another VPC

Six security groups across two modules, three of them in a VPC nothing
else under test used, under a module named for a capability it no longer
implemented. Naming modules after AWS services rather than capabilities
is what allowed it: nothing about `network_test_resource` signalled that
it had stopped being the network.

`tests/unit/infrastructure/test_terraform_test_environment.py::TestModuleArchitecture`
pins the new shape so it cannot drift back.

---

## 5. Composition, not implementation

Each provider's `main.tf` contains **module calls only** — no `resource`
blocks, asserted by test. The one exception is Azure's resource group,
which is the container every module is placed into and so cannot live
inside any one of them.

```
network ──> compute    (subnet ids + security group ids)
        └─> database   (subnet group + security group)
```

Those arrows are real Terraform references to real ids, never name-based
inference. That matters because the relationship the scanner observes is
only as real as the wiring that produced it: `ec2_instance
--ATTACHED_TO--> aws_subnet` is meaningful evidence exactly because
Terraform put the instance in that subnet by id.

`identity`, `storage`, `encryption` and `audit` have no inter-module
dependencies. `audit` creates its own log bucket rather than reusing one
from `storage` — a CloudTrail destination must be versioned, non-public
and carry a specific policy, whereas `storage`'s buckets exist to be
deliberately misconfigured. Coupling them would tangle the CloudTrail
rules with the S3 scenarios.

---

## 6. Relationship-first design

Every relationship the scanner can emit was checked against "can
Terraform actually create the conditions for this?" The full table is in
[`terraform-consumption-matrix.md`](../reports/terraform-consumption-matrix.md)
§7. Summary: **16 of 17 producible**.

The one gap: `iam_role --ASSUMES/PUBLICLY_EXPOSED--> external`. Both are
traversable, and producing them means creating a role assumable by
`"AWS": "*"`. That is a security decision about the host account, not a
Terraform one, so it is recorded rather than added silently.

---

## 7. Scenario design

Scenarios are **derived from existing rules**, never invented to justify
infrastructure. Each fixture below maps to a rule that already exists in
`rules/`.

| Fixture | Rule | Expected |
|---|---|---|
| public route table | `route-table-has-internet-route` | FAIL |
| private route table | same | PASS |
| public NACL | `nacl-allows-unrestricted-ingress` | FAIL |
| private NACL | same | PASS |
| public subnet | `subnet-auto-assigns-public-ip-with-internet-route` | FAIL |
| private subnets | same | PASS |
| non-compliant EC2 | `ec2-instance-in-internet-routed-subnet-with-public-ip` | FAIL |
| compliant EC2 | same | PASS |
| open SG | `security-group-ssh-open-to-world` | FAIL |
| chained SG | `security-group-allows-another-open-security-group` | FAIL |
| RDS | all four `rds-*` | PASS |
| Azure Reader @ RG | `azure-privileged-role-assigned-at-subscription-scope` | PASS |
| Azure Owner @ subscription | same | FAIL (opt-in) |

### Deliberate asymmetries

**RDS has no non-compliant twin.** `rds-reachable-from-internet` FAIL
requires a genuinely internet-reachable database with a password in
Terraform state. A real reachable database is a real breach surface;
"it was only a test" is what the incident report would say. Unit-tested
instead.

**Only one RDS instance.** A pair would double the most expensive line
item to prove what unit tests already prove for free.

**The Azure privileged grant is opt-in.** It is the only way to exercise
that rule's FAIL path, and it grants subscription-wide Owner. Available,
defaulted off, behind its own flag with a validation tying it to the
identity fixture.

---

## 8. Validation levels

### Level 1 — Static

```bash
terraform fmt -check -recursive terraform/
terraform init -backend=false
terraform validate
terraform plan -var="environment=test"
```

**Status here:** `fmt` ✅. `init` / `validate` / `plan` ❌ — this
environment's proxy returns `403` for `registry.terraform.io`, so
providers cannot be downloaded and `validate` cannot start. A network
policy, not a defect in the Terraform.

### Level 2 — Structural

```bash
python -m pytest tests/unit/infrastructure/test_terraform_test_environment.py
```

64 checks, no credentials needed. They exist **because** Level 1 is
partly unavailable, and cover:

- cross-module reference integrity (dangling `module.x.output`)
- required-variable wiring, and unknown variables passed
- environment-root output forwarding
- module set == supported capabilities; every module composed by a root
- composition roots declare no infrastructure of their own
- every module has `main.tf`, `variables.tf`, `outputs.tf`, `README.md`
- no default-VPC dependency anywhere
- every subnet explicitly route-associated
- EC2 security groups from the same VPC as the instances
- no NAT gateway, load balancer, EKS, ECS, VPN, transit gateway
- RDS destroyable in one command, single-AZ, no paid monitoring
- `environment == "test"` guard intact, with no default
- Azure privileged grant separately gated, defaulting false
- no Terraform for unsupported Azure capabilities
- no committed state file, no literal credential

### Level 3 — ComplianceIQ integration

```bash
terraform apply → real cloud → ComplianceIQ scan
                → collector validation
                → graph validation
                → rule validation
```

`tests/integration/{aws,azure}/`, env-var gated, skipped by default.
The STEP 9 network/RDS outputs are **optional** so a pre-STEP-9
environment skips those individually rather than failing the suite.

### Level 4 — Cleanup

```bash
terraform destroy -var="environment=test"
```

Pass the **same flags** as to `apply` — without them Terraform plans
zero instances of gated modules and leaves them running.

---

## 9. Procedures

### AWS

```bash
cd terraform/aws/environments/test
terraform init
terraform plan  -var="environment=test"
terraform apply -var="environment=test"
# ... scan ...
terraform destroy -var="environment=test"
```

### Azure

```bash
cd terraform/azure/environments/test
terraform init

# Compliant fixture — read-only, one resource group
terraform apply -var="environment=test" -var="enable_identity_rbac_fixture=true"

# ⚠️  Adds Owner on the WHOLE SUBSCRIPTION. Disposable subscriptions only.
terraform apply -var="environment=test" \
                -var="enable_identity_rbac_fixture=true" \
                -var="enable_privileged_rbac_fixture=true"
```

Verify the privileged assignment is gone after destroy:

```bash
az role assignment list \
  --scope "/subscriptions/$(terraform output -raw subscription_id)" \
  --query "[?principalId=='$(terraform output -raw identity_principal_id)']"
```

Empty is what you want. Deleting a managed identity does not always
remove its role assignments — Azure can leave an orphan pointing at a
dead object id, which is a real-world instance of the
unenumerated-principal case STEP 8C reports as INDETERMINATE.

---

## 10. Credentials

### AWS

Applying needs write access to VPC, EC2, RDS, IAM, S3, KMS, CloudTrail —
a developer/admin role in a **disposable** account. Scanning needs
read-only; `SecurityAudit` or `ReadOnlyAccess` covers every call.
Authentication uses the normal AWS credential chain; no credential is
read from any `COMPLIANCEIQ_TEST_*` variable.

### Azure

| Operation | Permission |
|---|---|
| Managed identity | `Microsoft.ManagedIdentity/userAssignedIdentities/write` on the RG |
| Reader assignment | `Microsoft.Authorization/roleAssignments/write` on the **resource group** |
| Owner assignment | same, on the **subscription** — Owner or User Access Administrator |
| Scanning | `Microsoft.Authorization/*/read` — built-in **Reader** |

Contributor is *not* enough to create role assignments; it deliberately
excludes `roleAssignments/write`.

---

## 11. Cost

**Free:** VPC, subnets, route tables, IGW, NACLs, security groups, Azure
managed identity, role assignments, NSGs, Activity Log export.

**Billable, order of magnitude — not a quote, unverified against a live
account:**

| Resource | Size | Rough |
|---|---|---|
| EC2 × 2 | `t3.micro` | ~$0.01/hr each |
| RDS × 1 | `db.t4g.micro`, 20 GB gp3, single-AZ | ~$0.02/hr + storage |
| KMS × 3 | — | ~$1/key/month — **bills while nothing runs** |
| Azure VM × 2 | smallest practical | ~$0.01/hr each |

A few US cents per hour per estate; a small number of dollars per day.

**The real risk is forgetting, not the rate.** Tens of dollars a month
for an environment nobody is using.

---

## 12. Future extension points

Recorded so nobody mistakes them for oversights.

| Capability | State | Blocked on |
|---|---|---|
| Azure Private Endpoint | no collector, normalizer or rule | STEP 8D |
| Azure SQL | same | STEP 8D |
| Azure network topology (VNet/subnet/route table) | VNets exist only as VM dependencies; nothing reads them | an Azure network collector |
| IAM role trust-policy exposure | collector emits the edges; no fixture produces them | a decision about creating a `"AWS": "*"` role |
| Route-table main-table fallback | unmodelled by the collectors | STEP 8A.1 follow-up |

Terraform for the first three would create infrastructure ComplianceIQ
cannot see — orphan by definition, and excluded on that basis rather
than for lack of time.
