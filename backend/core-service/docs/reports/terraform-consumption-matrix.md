# Terraform consumption matrix

The authoritative mapping between the cloud laboratory and ComplianceIQ.

Every Terraform resource must answer:

```
WHY DOES THIS EXIST?
   → WHICH COLLECTOR DISCOVERS IT?
   → WHICH NORMALIZED RESOURCE REPRESENTS IT?
   → WHICH RELATIONSHIP CONNECTS IT?
   → WHICH RULE / TEST CONSUMES IT?
```

A resource with no answer is orphan infrastructure and does not belong
here. Two categories are called out explicitly rather than quietly
counted as coverage:

- **DEPENDENCY** — the cloud provider will not create the resource under
  test without it (an Azure VM needs a NIC, a VNet and a subnet). No
  collector reads it. It is infrastructure, not capability.
- **CONTAINER** — a scope or grouping construct that exists so other
  resources have somewhere to live.

---

## 1. AWS — `modules/network`

| Terraform Resource | ComplianceIQ Resource | Collector | Relationship | Rule / Test | Purpose |
|---|---|---|---|---|---|
| `aws_vpc.test` | `aws_vpc` | `VpcCollector` | `CONTAINS` → subnet | topology input; `test_a_non_default_vpc_is_created` | The non-default network everything attaches to |
| `aws_subnet.public` | `aws_subnet` | `SubnetCollector` | target of `CONTAINS`, `ATTACHED_TO`, `PROTECTS` | `subnet-auto-assigns-public-ip-with-internet-route` **FAIL** | Public zone |
| `aws_subnet.private_a` | `aws_subnet` | `SubnetCollector` | same | same rule **PASS** | Private zone; holds compliant EC2 + RDS |
| `aws_subnet.private_b` | `aws_subnet` | `SubnetCollector` | same | same rule **PASS** | Second AZ — RDS subnet groups require two |
| `aws_route_table.public` | `aws_route_table` | `RouteTableCollector` | `ATTACHED_TO` → subnet, `CONNECTS_TO` → IGW | `route-table-has-internet-route` **FAIL** | Public routing |
| `aws_route_table.private` | `aws_route_table` | `RouteTableCollector` | `ATTACHED_TO` → subnet | same rule **PASS** | Local-only routing |
| `aws_route_table_association` × 3 | *(edge only)* | `RouteTableCollector` | produces `ATTACHED_TO` → subnet | `test_every_subnet_is_explicitly_associated_with_a_route_table` | Explicit — the main-table fallback is unmodelled |
| `aws_internet_gateway.test` | `aws_internet_gateway` | `InternetGatewayCollector` | `ATTACHED_TO` → VPC | route target for `route-table-has-internet-route` | Only target the normalizer accepts as internet egress |
| `aws_network_acl.public` | `aws_network_acl` | `NetworkAclCollector` | `PROTECTS` → subnet | `nacl-allows-unrestricted-ingress` **FAIL** | Permissive subnet filter |
| `aws_network_acl.private` | `aws_network_acl` | `NetworkAclCollector` | `PROTECTS` → subnet | same rule **PASS** | Restrictive subnet filter |
| `aws_security_group.compliant` | `security_group` | `SecurityGroupCollector` | target of `ATTACHED_TO` | 8 SG rules **PASS** | Restrictive baseline |
| `aws_security_group.noncompliant` | `security_group` | `SecurityGroupCollector` | target of `ATTACHED_TO` | `security-group-ssh-open-to-world` **FAIL** | Open ingress |
| `aws_security_group.chained_to_open` | `security_group` | `SecurityGroupCollector` | **`ALLOWS` → security_group** | `security-group-allows-another-open-security-group` **FAIL** | Only source of the SG→SG edge |
| `aws_security_group.database` | `security_group` | `SecurityGroupCollector` | target of `ATTACHED_TO` from RDS | `rds-reachable-from-internet` **PASS** | DB firewall |
| `data.aws_availability_zones` | — | — | — | — | Avoids hardcoding an AZ that may not exist in a region |

## 2. AWS — `modules/compute`

| Terraform Resource | ComplianceIQ Resource | Collector | Relationship | Rule / Test | Purpose |
|---|---|---|---|---|---|
| `aws_instance.compliant` | `ec2_instance` | `Ec2Collector` | `ATTACHED_TO` → SG, `ATTACHED_TO` → subnet, `ASSUMES` → role | 5 EC2 rules **PASS**; `ec2-instance-in-internet-routed-subnet-with-public-ip` **PASS** | Hardened baseline |
| `aws_instance.noncompliant` | `ec2_instance` | `Ec2Collector` | `ATTACHED_TO` → SG, `ATTACHED_TO` → subnet | 4 EC2 rules **FAIL**; internet-routed-subnet rule **FAIL** | Soft on every axis the rules check |
| `aws_iam_role.compliant_instance_role` | `iam_role` | `IamRoleCollector` | target of `ASSUMES` | `ec2-instance-no-iam-instance-profile` **PASS** | Proves the profile-attached case; **zero policies attached** |
| `aws_iam_instance_profile.compliant` | *(edge only)* | `Ec2Collector` | produces `ASSUMES` | same | The instance→role link |
| `data.aws_ami.amazon_linux` | — | — | — | — | Current AL2023 image |
| `data.aws_iam_policy_document.instance_assume_role` | — | — | — | — | Trust policy for the role above |

## 3. AWS — `modules/database`

| Terraform Resource | ComplianceIQ Resource | Collector | Relationship | Rule / Test | Purpose |
|---|---|---|---|---|---|
| `aws_db_instance.compliant` | `rds_db_instance` | `RdsInstanceCollector` | `ATTACHED_TO` → SG | all 4 `rds-*` rules **PASS** | The only database fixture |
| `aws_db_subnet_group.test` | *(input only)* | — | — | `test_rds_uses_the_private_subnets_and_is_not_publicly_accessible` | Placement in two private AZs |
| `random_password.master` | — | — | — | `test_the_rds_master_password_is_generated_not_authored` | No authored credential anywhere |

## 4. AWS — `modules/identity`, `storage`, `encryption`, `audit`

| Terraform Resource | ComplianceIQ Resource | Collector | Relationship | Rule / Test | Purpose |
|---|---|---|---|---|---|
| `aws_iam_user.noncompliant` | `iam_user` | `IamCollector` | — | `iam-user-no-mfa` **FAIL** | MFA gap |
| `aws_iam_user.noncompliant_full_admin` | `iam_user` | `IamCollector` | — | `iam-user-full-admin-policy-attached` **FAIL** | Direct admin policy |
| `aws_iam_account_password_policy` | `iam_account_summary` | `IamAccountCollector` | — | `iam-account-password-policy-*` **PASS** | Account-wide singleton |
| `aws_s3_bucket.compliant` | `s3_bucket` | `S3Collector` | — | 8 S3 rules **PASS** | Private, encrypted, versioned, logged |
| `aws_s3_bucket.noncompliant` | `s3_bucket` | `S3Collector` | — | ACL-exposure rules **FAIL** | Public via **ACL** |
| `aws_s3_bucket.policy_public` | `s3_bucket` | `S3Collector` | — | `s3-bucket-policy-allows-public-access` **FAIL** | Public via **bucket policy** — a distinct mechanism |
| `aws_kms_key.compliant` | `kms_key` | `KmsCollector` | — | `kms-key-rotation-disabled` **PASS** | Rotation on |
| `aws_kms_key.noncompliant` | `kms_key` | `KmsCollector` | — | same **FAIL** | Rotation off |
| `aws_kms_key.policy_public` | `kms_key` | `KmsCollector` | — | `kms-key-policy-allows-public-access` **FAIL** | Public key policy |
| `aws_cloudtrail.compliant` | `cloudtrail` | `CloudTrailCollector` | **`ACCESSES` → s3_bucket** | 6 CloudTrail rules **PASS** | Multi-region trail with validation |
| `aws_s3_bucket.trail_logs` (+ 4 config resources) | `s3_bucket` | `S3Collector` | target of `ACCESSES` | `cloudtrail-logs-to-non-versioned-bucket` / `-public-bucket` **PASS** | Dedicated log destination |

## 5. Azure — `modules/identity`

| Terraform Resource | ComplianceIQ Resource | Collector | Relationship | Rule / Test | Purpose |
|---|---|---|---|---|---|
| `azurerm_user_assigned_identity.test` | `azure_principal` | `RoleAssignmentCollector` | target of `ATTACHED_TO` | `test_a_principal_is_derived_from_the_assignment` | Deterministic principal, no credential to leak |
| `azurerm_role_assignment.benign` | `azure_role_assignment` | `RoleAssignmentCollector` | `ATTACHED_TO` ×2, `ALLOWS` → RG | `azure-privileged-role-assigned-at-subscription-scope` **PASS** | Legitimate low-privilege case |
| `azurerm_role_assignment.privileged` | `azure_role_assignment` | `RoleAssignmentCollector` | `ATTACHED_TO` ×2, `ALLOWS` → subscription | same rule **FAIL** | **Opt-in.** Only way to exercise the FAIL path |
| `data.azurerm_role_definition.owner` | `azure_role_definition` | `RoleDefinitionCollector` | target of `ATTACHED_TO` | `grants_all_actions = true` | Read, never created |
| `data.azurerm_role_definition.reader` | `azure_role_definition` | `RoleDefinitionCollector` | target of `ATTACHED_TO` | `grants_all_actions = false` | The contrast that proves the rule reads permissions, not names |
| `data.azurerm_subscription.current` | `azure_subscription` | `RoleAssignmentCollector` | target of `ALLOWS` | scope classification | **CONTAINER** |

## 6. Azure — `modules/network`, `compute`, `storage`, `key_vault`, `monitor`

| Terraform Resource | ComplianceIQ Resource | Collector | Relationship | Rule / Test | Purpose |
|---|---|---|---|---|---|
| `azurerm_network_security_group.compliant` | `azure_network_security_group` | `NetworkSecurityGroupCollector` | target of `ATTACHED_TO` | 7 NSG rules **PASS** | Restrictive |
| `azurerm_network_security_group.noncompliant` | `azure_network_security_group` | `NetworkSecurityGroupCollector` | target of `ATTACHED_TO` | same **FAIL** | Open to the internet |
| `azurerm_linux_virtual_machine.compliant` | `azure_virtual_machine` | `VirtualMachineCollector` | `ATTACHED_TO` → NSG | 3 VM rules **PASS** | Hardened |
| `azurerm_linux_virtual_machine.noncompliant` | `azure_virtual_machine` | `VirtualMachineCollector` | `ATTACHED_TO` → NSG | same **FAIL** | Soft |
| `azurerm_virtual_network`, `azurerm_subnet`, `azurerm_network_interface`, `azurerm_public_ip` | ❌ **none** | ❌ **none** | — | — | **DEPENDENCY** — Azure cannot create a VM without them. Not coverage |
| `azurerm_storage_account.compliant` | `azure_storage_account` | `StorageAccountCollector` | — | 7 storage rules **PASS** | HTTPS, no anonymous access, TLS 1.2 |
| `azurerm_storage_account.noncompliant` | `azure_storage_account` | `StorageAccountCollector` | — | same **FAIL** | Anonymous blob access, HTTP, TLS 1.0 |
| `azurerm_storage_account.audit_logs` | `azure_storage_account` | `StorageAccountCollector` | target of `ACCESSES` | monitor rules **PASS** | Activity Log destination — kept separate from the misconfigured pair |
| `azurerm_key_vault.compliant` | `azure_key_vault` | `KeyVaultCollector` | — | 5 KV rules **PASS** | Soft delete, purge protection, RBAC |
| `azurerm_key_vault.noncompliant` | `azure_key_vault` | `KeyVaultCollector` | — | same **FAIL** | No purge protection, public access |
| `azurerm_monitor_diagnostic_setting` | `azure_activity_log_setting` | `ActivityLogSettingCollector` | **`ACCESSES` → storage** | 5 monitor rules **PASS** | Subscription-level audit export |
| `azurerm_resource_group.test` | — | — | — | — | **CONTAINER** — one group so destroy is reliable |
| `random_string.suffix` | — | — | — | — | Globally-unique storage account names |

---

## 7. Relationship coverage

| Relationship | Traversable | Terraform produces it |
|---|---|---|
| `aws_vpc --CONTAINS--> aws_subnet` | No | ✅ |
| `aws_route_table --ATTACHED_TO--> aws_subnet` | No | ✅ 3 explicit associations |
| `aws_route_table --CONNECTS_TO--> igw` | **Yes** | ✅ public table only |
| `aws_network_acl --PROTECTS--> aws_subnet` | No | ✅ both |
| `internet_gateway --ATTACHED_TO--> aws_vpc` | No | ✅ |
| `ec2_instance --ATTACHED_TO--> security_group` | No | ✅ |
| `ec2_instance --ATTACHED_TO--> aws_subnet` | No | ✅ both instances |
| `ec2_instance --ASSUMES--> iam_role` | **Yes** | ✅ compliant only |
| `rds_db_instance --ATTACHED_TO--> security_group` | No | ✅ |
| `security_group --ALLOWS--> security_group` | No | ✅ chained group |
| `cloudtrail --ACCESSES--> s3_bucket` | **Yes** | ✅ |
| `iam_role --ASSUMES/PUBLICLY_EXPOSED--> external` | **Yes** | ❌ **gap — see §8** |
| `azure_vm --ATTACHED_TO--> nsg` | No | ✅ |
| `azure_activity_log --ACCESSES--> storage` | **Yes** | ✅ |
| `azure_role_assignment --ATTACHED_TO--> principal` | No | ✅ |
| `azure_role_assignment --ATTACHED_TO--> role_definition` | No | ✅ |
| `azure_role_assignment --ALLOWS--> scope` | No | ✅ RG + subscription |

**16 of 17 relationships are producible.**

---

## 8. Known gaps

**IAM role trust-policy edges.** `IamRoleCollector` emits `ASSUMES` and
`PUBLICLY_EXPOSED` from a role's trust policy, and both are traversable.
The only role in the estate trusts `ec2.amazonaws.com`, so the
publicly-assumable path is never produced.

Not fixed here. Producing it means creating a role assumable by
`"AWS": "*"` — a security decision about the host account, not a
Terraform one. Recorded rather than added silently.

**Azure Private Endpoint / Azure SQL.** No collector, no normalizer, no
rule — verified by grep across `infrastructure/` and `rules/`. Terraform
for them would be orphan by definition. Future extension points (STEP
8D).

**Azure network topology.** VNets, subnets, NICs and public IPs are
created as VM dependencies and read by nothing. If an Azure network
topology collector is implemented, `modules/network` is where it belongs.

---

## 9. Summary

| | AWS | Azure |
|---|---|---|
| Modules | 7 | 6 |
| Terraform resources with a consumer | 38 | 21 |
| Resources classified DEPENDENCY / CONTAINER | 2 | 6 |
| **Orphan resources** | **0** | **0** |
| Collectors exercised | 10 | 6 |
| Normalized resource types produced | 13 | 9 |
| Relationships produced | 11 / 12 | 5 / 5 |
| Rules exercised | 45 | 28 |
