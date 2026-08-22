# Terraform architecture — Phase 0 audit

What the repository **actually implements**, established by reading the
collectors, normalizers and rule catalog — not by reading previous
documentation, and not by assuming a Terraform resource implies scanner
support.

The rule applied throughout: a capability counts as **supported** only
if ComplianceIQ code collects it, normalizes it, or consumes it. A
Terraform resource with no collector behind it is orphan infrastructure,
not coverage.

---

## 1. Capability matrix — AWS

Resource types confirmed by `grep 'resource_type="'` over
`infrastructure/cloud/aws/normalizers/` and the collectors.

| Provider | Capability | Collector | Normalizer | Graph support | Rule | Existing Terraform | Gap |
|---|---|---|---|---|---|---|---|
| AWS | VPC | `VpcCollector` | `normalize_vpc` | `CONTAINS` → subnet | — (topology input) | ✅ `vpc_test_resource` | — |
| AWS | Subnet | `SubnetCollector` | `normalize_subnet` | target of `CONTAINS`/`ATTACHED_TO`/`PROTECTS` | 1 | ✅ `vpc_test_resource` | — |
| AWS | Route Table | `RouteTableCollector` | `normalize_route_table` | `ATTACHED_TO` → subnet, `CONNECTS_TO` → IGW | 1 | ✅ `vpc_test_resource` | — |
| AWS | Internet Gateway | `InternetGatewayCollector` | `normalize_internet_gateway` | `ATTACHED_TO` → VPC | — (route target) | ✅ `vpc_test_resource` | — |
| AWS | Network ACL | `NetworkAclCollector` | `normalize_network_acl` | `PROTECTS` → subnet | 1 | ✅ `vpc_test_resource` | — |
| AWS | Security Group | `SecurityGroupCollector` | `normalize_security_group` | `ALLOWS` → SG | 8 | ⚠️ **split across two modules** | **A1** |
| AWS | EC2 | `Ec2Collector` | `normalize_ec2_instance` | `ATTACHED_TO` → SG, `ATTACHED_TO` → subnet, `ASSUMES` → role | 5 | ✅ `ec2_test_resource` | — |
| AWS | RDS | `RdsInstanceCollector` | `normalize_rds_instance` | `ATTACHED_TO` → SG | 4 | ✅ `rds_test_resource` | — |
| AWS | IAM user | `IamCollector` | inline | — | 10 (shared) | ✅ `iam_test_resource` | — |
| AWS | IAM role | `IamRoleCollector` | inline | `ASSUMES`, `PUBLICLY_EXPOSED` | shared | ⚠️ role exists, **no trust-policy scenario** | **A2** |
| AWS | IAM account summary | `IamAccountCollector` | inline | — | shared | ✅ account-wide singleton | — |
| AWS | S3 | `S3Collector` | `normalize_s3_bucket` | — | 8 | ✅ `s3_test_resource` | — |
| AWS | KMS | `KmsCollector` | `normalize_kms_key` | — | 4 | ✅ `kms_test_resource` | — |
| AWS | CloudTrail | `CloudTrailCollector` | `normalize_cloudtrail` | `ACCESSES` → bucket | 6 | ✅ `cloudtrail_test_resource` | — |

**13 AWS resource types emitted. 13 have Terraform.**

## 2. Capability matrix — Azure

| Provider | Capability | Collector | Normalizer | Graph support | Rule | Existing Terraform | Gap |
|---|---|---|---|---|---|---|---|
| Azure | Storage account | `StorageAccountCollector` | `normalize_storage_account` | — | 7 | ✅ `storage_test_resource` | — |
| Azure | Network security group | `NetworkSecurityGroupCollector` | `normalize_network_security_group` | — | 7 | ✅ `network_test_resource` | — |
| Azure | Virtual machine | `VirtualMachineCollector` | `normalize_virtual_machine` | `ATTACHED_TO` → NSG | 3 | ✅ `compute_test_resource` | — |
| Azure | Key Vault | `KeyVaultCollector` | `normalize_key_vault` | — | 5 | ✅ `keyvault_test_resource` | — |
| Azure | Activity log setting | `ActivityLogSettingCollector` | `normalize_activity_log_setting` | `ACCESSES` → storage | 5 | ✅ `monitor_test_resource` | — |
| Azure | Principal (Entra) | `RoleAssignmentCollector` | `normalize_principal` | target of `ATTACHED_TO` | — | ✅ `identity_test_resource` | — |
| Azure | Role assignment | `RoleAssignmentCollector` | `normalize_role_assignment` | `ATTACHED_TO` ×2, `ALLOWS` → scope | 1 | ✅ `identity_test_resource` | — |
| Azure | Role definition | `RoleDefinitionCollector` | `normalize_role_definition` | target of `ATTACHED_TO` | 1 | ✅ (data lookup) | — |
| Azure | Subscription | `RoleAssignmentCollector` | `normalize_subscription` | target of `ALLOWS` | — | ✅ (data lookup) | — |
| Azure | **Private Endpoint** | ❌ **none** | ❌ | ❌ | ❌ | ❌ | **not supported** |
| Azure | **Azure SQL** | ❌ **none** | ❌ | ❌ | ❌ | ❌ | **not supported** |
| Azure | VNet / Subnet / NIC / Public IP | ❌ **none** | ❌ | ❌ | ❌ | (created only as VM dependencies) | **not supported** |

**9 Azure resource types emitted. 9 have Terraform.**

### Private Endpoint and Azure SQL — verified absent

`grep -rln "private_endpoint\|mssql\|azure_sql"` across
`infrastructure/` and `rules/` returns **nothing**. No collector, no
normalizer, no rule.

Per §9 of the brief, Terraform for them is **not** created. They are
recorded as future extension points (STEP 8D) in
`docs/architecture/terraform-reference-infrastructure.md`.

The Azure VNet/subnet/NIC/public-IP resources that *do* exist in
`compute_test_resource` are **dependencies of the VM**, not scanned
capabilities — Azure cannot create a VM without them. They are honestly
classified as unsupported-but-required, not as coverage.

---

## 3. Relationship inventory

Every relationship the code actually emits, and whether Terraform can
produce the conditions for it.

### AWS

| Source → Target | Type | Traversable | Emitted by | Terraform produces it |
|---|---|---|---|---|
| `aws_vpc` → `aws_subnet` | `CONTAINS` | No | `normalize_vpc` | ✅ |
| `aws_route_table` → `aws_subnet` | `ATTACHED_TO` | No | `normalize_route_table` | ✅ explicit associations |
| `aws_route_table` → `aws_internet_gateway` | `CONNECTS_TO` | **Yes** | `normalize_route_table` | ✅ public table only |
| `aws_network_acl` → `aws_subnet` | `PROTECTS` | No | `normalize_network_acl` | ✅ both NACLs |
| `aws_internet_gateway` → `aws_vpc` | `ATTACHED_TO` | No | `normalize_internet_gateway` | ✅ |
| `ec2_instance` → `security_group` | `ATTACHED_TO` | No | `normalize_ec2_instance` | ✅ |
| `ec2_instance` → `aws_subnet` | `ATTACHED_TO` | No | `normalize_ec2_instance` | ✅ both instances |
| `ec2_instance` → `iam_role` | `ASSUMES` | **Yes** | `normalize_ec2_instance` | ✅ compliant instance profile |
| `rds_db_instance` → `security_group` | `ATTACHED_TO` | No | `normalize_rds_instance` | ✅ |
| `security_group` → `security_group` | `ALLOWS` | No | `normalize_security_group` | ✅ chained group |
| `cloudtrail` → `s3_bucket` | `ACCESSES` | **Yes** | `normalize_cloudtrail` | ✅ |
| `iam_role` → external | `ASSUMES` / `PUBLICLY_EXPOSED` | **Yes** | `IamRoleCollector` | ⚠️ **gap A2** |

**11 of 12 AWS relationships are producible.**

### Azure

| Source → Target | Type | Traversable | Emitted by | Terraform produces it |
|---|---|---|---|---|
| `azure_virtual_machine` → NSG | `ATTACHED_TO` | No | `normalize_virtual_machine` | ✅ |
| `azure_activity_log_setting` → storage | `ACCESSES` | **Yes** | `normalize_activity_log_setting` | ✅ |
| `azure_role_assignment` → `azure_principal` | `ATTACHED_TO` | No | `normalize_role_assignment` | ✅ |
| `azure_role_assignment` → `azure_role_definition` | `ATTACHED_TO` | No | same | ✅ Owner + Reader |
| `azure_role_assignment` → scope | `ALLOWS` | No | same | ✅ RG + subscription |

**5 of 5 Azure relationships are producible.**

---

## 4. Architectural defects found

### A1 — Two modules both claim "network", and one is orphaned

`modules/network_test_resource/` contains **only security groups**, in
the account's **default VPC** (`data.aws_vpc.default`).
`modules/vpc_test_resource/` (STEP 9) contains the real network
foundation — VPC, subnets, route tables, IGW, NACLs — *and its own three
security groups*, because a security group belongs to exactly one VPC
and the default-VPC groups cannot attach to instances in the test VPC.

The result is six security groups across two modules, three of which sit
in a VPC nothing else under test uses, under a module named for a
capability it does not implement.

This is the single genuine architecture problem in the tree. **Fix:
merge into one `network/` module** holding the whole network foundation.

### A2 — No IAM trust-policy scenario

`IamRoleCollector` emits `ASSUMES` and `PUBLICLY_EXPOSED` edges derived
from a role's trust policy, and both are **traversable** — the only
traversable AWS edges besides `CONNECTS_TO` and `ACCESSES`. The
Terraform creates exactly one role, whose trust policy names
`ec2.amazonaws.com`, so the publicly-assumable path is never produced.

Recorded, **not fixed here**: producing it means creating a role
assumable by `"AWS": "*"`, and whether that belongs in a shared test
account is a security decision, not a Terraform one. Documented as a
follow-up.

### A3 — Module names describe resources, not capabilities

`s3_test_resource`, `kms_test_resource`, `compute`… name the
AWS service rather than the capability under test. Cosmetic on its own,
but it is what let A1 happen: nothing about the name
`network_test_resource` signalled that it had stopped being the network.

---

## 5. Existing conventions (preserve)

| Concern | Convention |
|---|---|
| Layout | `terraform/{aws,azure}/` is a reusable module; `environments/test/` is the deployable root calling it with `source = "../../"` |
| Safety guard | `variable "environment"` validated to exactly `"test"`, **no default**, on both clouds |
| Tagging | AWS provider `default_tags`; Azure per-resource `tags` |
| State | Local, no backend block, deliberate and documented |
| Tenant identity | `tenant_id` is a tag only — never determines scanner tenancy |
| Cost | No NAT gateway, no load balancer, no managed cluster anywhere |
| Integration harness | `tests/integration/{aws,azure}/`, env-var gated, skipped by default |

---

## 6. Baseline (before any change)

| Gate | Result |
|---|---|
| `pytest` | **2125 passed, 78 skipped, 0 failed** |
| `ruff check .` | All checks passed |
| `mypy` | Success — **196 source files** |
| `terraform version` | **v1.9.8** |
| `terraform fmt -check -recursive` | Clean |
| `terraform init` / `validate` / `plan` | ❌ **blocked** — see below |

### Environment limitations (not code failures)

1. **Terraform registry unreachable.** The agent proxy returns
   `403 CONNECT tunnel failed` for `registry.terraform.io`, so
   `terraform init` cannot download `hashicorp/aws`,
   `hashicorp/azurerm` or `hashicorp/random`. Without providers,
   `validate` and `plan` cannot start.
2. **AWS credentials invalid.** Present in the environment, but
   `sts:GetCallerIdentity` returns `InvalidClientTokenId`.
3. **No Azure credentials**, and neither the `aws` nor `az` CLI is
   installed.

`terraform fmt` is therefore the only Terraform gate that can run here.
Everything else is reported as not performed rather than assumed.

### mypy interpreter

`mypy` on `PATH` is `/root/.local/bin/mypy`, which resolves against an
interpreter that cannot see this project's site-packages and reports
~281 spurious `import-not-found` errors. The gate is run as
`mypy --python-executable /usr/local/bin/python <packages>`.

---

## 7. Planned changes

| # | Change | Justification |
|---|---|---|
| 1 | Merge `network_test_resource` + `network` → `modules/network/` | Defect A1 |
| 2 | `compute` → `modules/compute/` | A3 — capability naming |
| 3 | `database` → `modules/database/` | A3 |
| 4 | `iam_test_resource` → `modules/identity/` | A3 |
| 5 | `s3_test_resource` → `modules/storage/` | A3 |
| 6 | `kms_test_resource` → `modules/encryption/` | A3 |
| 7 | `cloudtrail_test_resource` → `modules/audit/` | A3 |
| 8 | Azure modules renamed to capability names, Azure-native | A3, §9 |
| 9 | A `README.md` per module | §10 |
| 10 | `terraform/README.md` as the top-level entry point | §20 |

All ten were carried out. Verified by
`tests/unit/infrastructure/test_terraform_test_environment.py::TestModuleArchitecture`,
which pins the module set to the supported-capability set and fails if a
module is added, renamed back, or left uncomposed.

Names in the tables above are the **pre-change** names — this is an
audit of the state before the work, and rewriting them to the new names
would make the document describe a world that never existed.

**Not changed, deliberately:**

- `environments/test/` is **not** renamed to `compliance-test`. The
  `environment` variable is hard-validated to the literal `"test"`, and
  a directory named `compliance-test` whose only legal variable value is
  `test` is more confusing, not less. The brief's example names are
  examples; §3 says to derive from reality.
- No new cloud service. No Private Endpoint, no Azure SQL, no NAT
  gateway, no load balancer.
- No ComplianceIQ Python logic.
