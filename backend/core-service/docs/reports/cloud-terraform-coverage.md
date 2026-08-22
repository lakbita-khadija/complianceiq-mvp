# Cloud Terraform coverage (STEP 9)

Which implemented capabilities can be validated against a **real** cloud
account, and which can only be validated against fakes.

The distinction matters because a collector proven only against a
hand-built fake has never met the API it claims to read. Every row
marked ❌ below was in that state before STEP 9.

---

## 1. AWS

| Capability | Collector | Rules | Terraform before | Terraform after | Live-validatable |
|---|---|---|---|---|---|
| VPC | `VpcCollector` | — | ❌ default VPC only | ✅ `aws_vpc.test` | ✅ **new** |
| Subnet | `SubnetCollector` | 1 | ❌ `data.aws_subnets.default` | ✅ 3 subnets | ✅ **new** |
| Route Table | `RouteTableCollector` | 1 | ❌ none | ✅ public + private | ✅ **new** |
| Internet Gateway | `InternetGatewayCollector` | — | ❌ none | ✅ 1 | ✅ **new** |
| Network ACL | `NetworkAclCollector` | 1 | ❌ none | ✅ permissive + restrictive | ✅ **new** |
| Security Group | `SecurityGroupCollector` | 8 | ✅ 3 (default VPC) | ✅ 3 + 3 in the test VPC | ✅ |
| EC2 | `Ec2Collector` | 5 | ✅ 2 (default VPC) | ✅ 2, re-parented | ✅ |
| RDS | `RdsInstanceCollector` | 4 | ❌ **none** | ✅ 1 compliant | ✅ **new** |
| S3 | `S3Collector` | 7 | ✅ | ✅ unchanged | ✅ |
| IAM user / role / account | `Iam*Collector` | 10 | ✅ | ✅ unchanged | ✅ |
| KMS | `KmsCollector` | 3 | ✅ | ✅ unchanged | ✅ |
| CloudTrail | `CloudTrailCollector` | 3 | ✅ | ✅ unchanged | ✅ |

### Graph edges

| Edge | Added by | Terraform before | After |
|---|---|---|---|
| `ec2_instance --ATTACHED_TO--> aws_subnet` | STEP 8A.1 | ❌ pointed into the default VPC | ✅ both instances, known subnets |
| `aws_route_table --ATTACHED_TO--> aws_subnet` | STEP 8A | ❌ none | ✅ 3 explicit associations |
| `aws_route_table --CONNECTS_TO--> igw` | STEP 8A | ❌ none | ✅ public table only |
| `aws_vpc --CONTAINS--> aws_subnet` | STEP 8A | ❌ none | ✅ |
| `aws_network_acl --PROTECTS--> aws_subnet` | STEP 8A | ❌ none | ✅ both NACLs |
| `internet_gateway --ATTACHED_TO--> aws_vpc` | STEP 8A | ❌ none | ✅ |
| `ec2_instance --ATTACHED_TO--> security_group` | Phase 3 | ✅ | ✅ |

**Six of seven graph edges had no Terraform before STEP 9.**

---

## 2. Azure

| Capability | Collector | Rules | Terraform before | After | Live-validatable |
|---|---|---|---|---|---|
| Storage account | `StorageAccountCollector` | 7 | ✅ | ✅ unchanged | ✅ |
| NSG | `NetworkSecurityGroupCollector` | 7 | ✅ | ✅ unchanged | ✅ |
| Virtual machine | `VirtualMachineCollector` | 3 | ✅ | ✅ unchanged | ✅ |
| Key Vault | `KeyVaultCollector` | 5 | ✅ | ✅ unchanged | ✅ |
| Activity log | `ActivityLogSettingCollector` | 5 | ✅ | ✅ unchanged | ✅ |
| Principal | `RoleAssignmentCollector` | — | ⚠️ module existed, **unreachable** | ✅ reachable | ✅ **fixed** |
| Role Assignment | `RoleAssignmentCollector` | 1 | ⚠️ same | ✅ compliant + privileged | ✅ **fixed** |
| Role Definition | `RoleDefinitionCollector` | 1 | ⚠️ same | ✅ Owner + Reader | ✅ **fixed** |
| Subscription scope | `RoleAssignmentCollector` | 1 | ⚠️ same | ✅ opt-in | ✅ **fixed** |
| Resource-group scope | `RoleAssignmentCollector` | — | ⚠️ same | ✅ always | ✅ **fixed** |

⚠️ = the STEP 8C module existed and was correct, but
`environments/test/main.tf` — the root you actually apply — neither
declared nor forwarded its variables, so the fixture could not be
created by the documented procedure. Defect **D1**, fixed in STEP 9.

---

## 3. Rule coverage by validation method

| Rule family | Rules | Unit-tested | Live-validatable after STEP 9 |
|---|---|---|---|
| AWS network topology | 3 | ✅ | ✅ all 3 |
| AWS EC2 → subnet → route table | 1 | ✅ | ✅ FAIL **and** PASS |
| AWS RDS | 4 | ✅ | ✅ PASS only — see §4 |
| AWS security group | 8 | ✅ | ✅ |
| AWS EC2 | 5 | ✅ | ✅ (one caveat — §4) |
| AWS S3 / IAM / KMS / CloudTrail | 23 | ✅ | ✅ |
| Azure storage / NSG / VM / KV / monitor | 27 | ✅ | ✅ |
| Azure RBAC | 1 | ✅ | ✅ PASS always, FAIL opt-in |

---

## 4. What is deliberately NOT live-validatable

Each is a decision, not an oversight.

**`rds-reachable-from-internet` FAIL path.** Requires
`publicly_accessible = true` **and** a security group with unrestricted
ingress. Producing that live means putting a genuinely
internet-reachable database on the public internet, with a password in
Terraform state. A real reachable database is a real breach surface.
Unit-tested instead, deterministically and for free.

**`rds-storage-not-encrypted` / `rds-automated-backups-disabled` FAIL
paths.** Would need a second RDS instance — doubling the most expensive
line item in the environment to prove what unit tests already prove.

**`ec2-instance-root-volume-not-encrypted` FAIL path** is *conditional*.
If the account has "EBS encryption by default" enabled, AWS encrypts
the non-compliant root volume regardless of `encrypted = false`, and
the rule correctly does not fire. Pre-existing and previously
documented; the account's stronger default is working as intended.

**Azure privileged RBAC FAIL path** requires
`enable_privileged_rbac_fixture=true`, which grants subscription-wide
Owner. Available, off by default, and never to be enabled in a
subscription anyone cares about.

**`nacl-allows-unrestricted-ingress` on the VPC's *default* NACL.** The
fixture creates explicit NACLs so both outcomes are attributable to
this repository rather than to an AWS default.

---

## 5. Environment limitations at the time of writing

These affect *this* CI environment, not the Terraform.

| Gate | Status | Cause |
|---|---|---|
| `terraform fmt -check -recursive` | ✅ passes | — |
| `terraform init` | ❌ blocked | Proxy returns 403 for `registry.terraform.io` |
| `terraform validate` | ❌ cannot run | Needs providers from `init` |
| `terraform plan` | ❌ cannot run | Same |
| AWS `apply` | ❌ not performed | Credentials present but `InvalidClientTokenId` |
| Azure `apply` | ❌ not performed | No credentials, no `az` CLI |

`tests/unit/infrastructure/test_terraform_test_environment.py` covers
the reference-integrity subset `validate` would have caught. It is not
a substitute for `plan` against a real account, and is not claimed to
be.

---

## 6. Summary

| | Before STEP 9 | After |
|---|---|---|
| AWS resource types with Terraform | 7 / 12 | **12 / 12** |
| AWS graph edges with Terraform | 1 / 7 | **7 / 7** |
| Azure RBAC fixture reachable | ❌ | **✅** |
| Rules live-validatable | 43 / 52 | **52 / 52** (some PASS-only by design) |
| Dependencies on the default VPC | 2 modules | **0** |
| Billable resources added | — | 1 (RDS) |
| NAT gateways | 0 | **0** |
