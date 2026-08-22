# Terraform test infrastructure (STEP 9)

A small, disposable, deterministic cloud estate that exists so the
collectors, the Resource Graph and the rules can be validated against
**real** AWS and Azure APIs rather than only against fakes.

The governing principle:

> **Realistic relationships beat resource count.**

There are fewer than twenty resources here. What makes them worth
applying is that they form the *shapes* the rules reason about — a
workload in an internet-routed subnet, a database behind a private
subnet group, a principal holding a role at a scope.

---

## 1. Why STEP 9 was needed

STEP 8A shipped five AWS network collectors. STEP 8A.1 added the
`ec2_instance --ATTACHED_TO--> aws_subnet` edge. STEP 8B shipped the RDS
collector and four rules.

**None of them had any Terraform.** The AWS environment's
`network_test_resource` module contains only security groups, in the
account's *default* VPC, and both EC2 instances launched into
`data.aws_subnets.default.ids[0]`.

The consequence was subtle and worse than a plain gap: a live scan
still produced network findings, but they described whatever the AWS
account happened to contain. A `route-table-has-internet-route` finding
against somebody's default VPC is not evidence that the rule works — it
is evidence that the account has a default VPC.

STEP 9 makes every resource under test a resource this repository
created.

---

## 2. AWS topology

```
AWS Account
│
└── VPC  10.42.0.0/16   (NON-DEFAULT, created here)
    │   enable_dns_support = true, enable_dns_hostnames = true
    │
    ├── Internet Gateway ──────────────────┐
    │                                      │
    ├── PUBLIC SUBNET  10.42.1.0/24        │  AZ[0]
    │   │   map_public_ip_on_launch = TRUE │
    │   │                                  │
    │   ├── Route Table (public) ──────────┘
    │   │      0.0.0.0/0 → IGW
    │   │
    │   ├── Network ACL (public)
    │   │      ALLOW ingress 0.0.0.0/0     ← intentionally non-compliant
    │   │
    │   └── EC2 "noncompliant"  t3.micro   ← intentionally non-compliant
    │          public IP, IMDSv1 allowed,
    │          unencrypted root, no instance profile,
    │          SG: SSH open to 0.0.0.0/0
    │
    ├── PRIVATE SUBNET A  10.42.10.0/24    AZ[0]
    │   │   map_public_ip_on_launch = false
    │   │
    │   ├── Route Table (private)          ← local route only, NO NAT
    │   ├── Network ACL (private)             ingress limited to VPC CIDR
    │   │
    │   ├── EC2 "compliant"  t3.micro      ← compliant
    │   │      no public IP, IMDSv2 required,
    │   │      encrypted root, instance profile attached,
    │   │      SG: HTTPS from VPC only
    │   │
    │   └── RDS PostgreSQL  db.t4g.micro   ← compliant
    │          storage_encrypted = true
    │          publicly_accessible = false
    │          backup_retention_period = 1
    │          SG: PostgreSQL from VPC only
    │
    └── PRIVATE SUBNET B  10.42.11.0/24    AZ[1]
            same route table + NACL
            EXISTS ONLY for the RDS subnet group's two-AZ requirement
```

Also present, unchanged from earlier phases and still in the **default**
VPC: three security groups (`network_test_resource`), S3 buckets, IAM
users, KMS keys, CloudTrail. They exercise their own rules and were
deliberately left alone — re-parenting them would change what a scan of
the existing environment reports, for no gain.

### Why no NAT gateway

A NAT gateway is the one expensive component of a conventional
public/private VPC — an hourly charge plus per-GB data processing,
roughly $32/month left running. Nothing under test needs egress from
the private subnet.

Its absence is not a compromise: a private route table with only the
implicit local route is *exactly* the compliant shape
`route-table-has-internet-route` checks for.

### Why every subnet has an explicit route-table association

STEP 8A.1 recorded that the **main-route-table fallback is not
modelled** by the collectors: a subnet with no explicit association
implicitly uses the VPC's main table, and the graph would read that as
"no route" rather than "the main route".

Associating all three subnets explicitly keeps the fixture off that
unmodelled path, so a PASS means "no internet route" rather than "we
could not tell".

---

## 3. Azure topology

STEP 8D is not implemented, so there is deliberately **no** Azure SQL,
private endpoint, VNet, subnet, NSG, NIC or public IP added here. Only
the STEP 8C identity/RBAC fixture.

```
Azure Subscription
│
├── (privileged fixture only, opt-in)
│      Role Assignment: Owner @ /subscriptions/{guid}
│          ├── Role Definition: Owner   (actions = ["*"])
│          └── Scope: the SUBSCRIPTION
│
└── Resource Group  complianceiq-test-rg
    │
    └── User-Assigned Managed Identity
        │      principal_id = Entra object id  ← the scanner's identity
        │
        └── Role Assignment: Reader @ resource group   ← ALWAYS created
               ├── Role Definition: Reader  (no wildcard action)
               └── Scope: the RESOURCE GROUP
```

### Two flags, not one

STEP 8C gated the identity, the Reader assignment and the Owner
assignment behind a single variable. That forced anyone who wanted the
harmless low-privilege fixture to accept subscription-wide Owner as
well.

| Flag | Default | Creates | Blast radius |
|---|---|---|---|
| `enable_identity_rbac_fixture` | `false` | Managed identity + **Reader @ resource group** | Read-only, one resource group |
| `enable_privileged_rbac_fixture` | `false` | **Owner @ subscription** | Can modify or delete anything in the subscription |

The second has a `validation` block requiring the first — the
privileged assignment attaches to the identity the first flag creates,
so enabling it alone would fail at apply time with an unhelpful error.

**The privileged assignment is the only way to exercise
`azure-privileged-role-assigned-at-subscription-scope`.** That rule
needs an unrestricted role AND subscription scope; nothing narrower
reproduces it. So it stays available — but behind a deliberate, and
separate, yes.

---

## 4. Compliant / non-compliant matrix

| Fixture | Rule | Expected |
|---|---|---|
| Public route table | `route-table-has-internet-route` | **FAIL** |
| Private route table | `route-table-has-internet-route` | **PASS** |
| Public NACL | `nacl-allows-unrestricted-ingress` | **FAIL** |
| Private NACL | `nacl-allows-unrestricted-ingress` | **PASS** |
| Public subnet | `subnet-auto-assigns-public-ip-with-internet-route` | **FAIL** |
| Private subnet | same | **PASS** |
| Non-compliant EC2 | `ec2-instance-in-internet-routed-subnet-with-public-ip` | **FAIL** |
| Compliant EC2 | same | **PASS** |
| Non-compliant EC2 | `ec2-instance-attached-to-open-security-group` | **FAIL** |
| RDS | all four `rds-*` rules | **PASS** |
| Azure Reader @ RG | `azure-privileged-role-assigned-at-subscription-scope` | **PASS** |
| Azure Owner @ subscription | same | **FAIL** (opt-in only) |

### Two deliberate asymmetries

**RDS has no non-compliant twin.** Making `rds-reachable-from-internet`
FAIL live would mean putting a genuinely internet-reachable database on
the public internet, with a password in Terraform state. A real
reachable database is a real breach surface, and "it was only a test"
is exactly what the incident report would say. Its FAIL path is covered
in `tests/unit/rules/test_network_and_rds_rules.py`, deterministically
and for free.

**Only one RDS instance.** A compliant/non-compliant pair would double
the most expensive line item in the environment to prove what unit
tests already prove.

---

## 5. Outputs

### AWS — `terraform/aws/environments/test`

| Output | Purpose |
|---|---|
| `vpc_id`, `vpc_cidr` | The dedicated non-default VPC |
| `public_subnet_id` | Holds the non-compliant EC2 |
| `private_subnet_id` | Holds the compliant EC2 and RDS |
| `private_subnet_b_id` | RDS second-AZ requirement |
| `public_route_table_id` / `private_route_table_id` | Internet-routed vs local-only |
| `internet_gateway_id` | Required for the `igw-` route target |
| `public_network_acl_id` / `private_network_acl_id` | Permissive vs restrictive |
| `vpc_compliant_security_group_id` / `vpc_noncompliant_security_group_id` | In the test VPC |
| `database_security_group_id` | PostgreSQL from VPC only |
| `rds_instance_id`, `rds_instance_arn` | ARN is what the collector records |
| `rds_subnet_group_id` | The two private subnets |
| `rds_endpoint` 🔒 | `sensitive` |
| `rds_master_password` 🔒 | `sensitive` |

Resource ids are **not** marked sensitive: they are not secrets, they
appear in every console URL and in the scan output, and marking them
sensitive would hide them from `terraform output` and break the
integration harness that reads them.

### Azure — `terraform/azure/environments/test`

| Output | Notes |
|---|---|
| `subscription_id`, `resource_group_name` | Always present |
| `identity_principal_id` | **Entra object id** — the scanner's principal identity |
| `identity_principal_resource_id` | ARM resource id of the identity. Distinct from the above; conflating the two is a common mistake |
| `identity_benign_role_assignment_id` | Reader @ RG — the compliant case |
| `identity_benign_role_definition_id`, `identity_benign_scope` | |
| `identity_role_assignment_id` | Owner @ subscription — `null` unless the privileged flag is on |
| `identity_role_definition_id`, `identity_assignment_scope` | `null` likewise |
| `identity_privileged_assignment_enabled` | Stated directly rather than inferred from a null id |

---

## 6. Credentials required

### AWS

Applying needs write access to VPC, EC2, RDS, IAM, S3, KMS and
CloudTrail. In practice a developer/admin role in a **disposable**
account.

Scanning needs read-only — `SecurityAudit` or `ReadOnlyAccess` covers
every API the collectors call. Authentication uses the normal AWS
credential chain (`infrastructure/cloud/aws/session.py`); no credential
is read from any `COMPLIANCEIQ_TEST_*` variable.

### Azure

| Operation | Permission |
|---|---|
| Create the managed identity | `Microsoft.ManagedIdentity/userAssignedIdentities/write` on the RG |
| Reader assignment @ RG | `Microsoft.Authorization/roleAssignments/write` on the **resource group** |
| Owner assignment @ subscription | the same, on the **subscription** — Owner or User Access Administrator |
| Scanning | `Microsoft.Authorization/*/read` — the built-in **Reader** role |

Contributor is *not* enough to create role assignments; it deliberately
excludes `roleAssignments/write`.

---

## 7. Estimated cost

**Unverified.** These are order-of-magnitude figures from public
on-demand pricing, not a quote. Prices vary by region and change; check
the AWS and Azure calculators for your own account.

### Free (no charge)

VPC · subnets · route tables · internet gateway · NACLs · security
groups · Azure managed identity · Azure role assignments · Azure role
definitions.

### Billable

| Resource | Size | Rough order |
|---|---|---|
| EC2 × 2 | `t3.micro` | ~$0.01/hour each |
| RDS | `db.t4g.micro`, 20 GB gp3, single-AZ | ~$0.02/hour + storage |
| EBS root volumes | 8 GB gp3 × 2 | cents/day |

**Order of magnitude: a few US cents per hour, a small number of
dollars per day.** The RDS instance is the largest single item and is
billed per hour it *exists* — running or not.

Nothing here approaches the cost of a NAT gateway, which is why there
isn't one.

**The real risk is not the hourly rate — it is forgetting.** A few
cents an hour is tens of dollars a month. `terraform destroy` when the
scan is done.

---

## 8. Procedures

### Apply — AWS

```bash
cd terraform/aws/environments/test
terraform init
terraform validate
terraform plan   -var="environment=test"
terraform apply  -var="environment=test"
```

`environment` has no default and is validated to be exactly `"test"`.
The module refuses every other value, so it cannot be pointed at
production by a typo.

### Apply — Azure

```bash
cd terraform/azure/environments/test
terraform init

# Compliant fixture only — read-only, one resource group.
terraform apply -var="environment=test" \
                -var="enable_identity_rbac_fixture=true"

# ⚠️  Adds Owner on the WHOLE SUBSCRIPTION. Disposable subscriptions only.
terraform apply -var="environment=test" \
                -var="enable_identity_rbac_fixture=true" \
                -var="enable_privileged_rbac_fixture=true"
```

### Scan

```bash
cd terraform/aws/environments/test
export COMPLIANCEIQ_AWS_INTEGRATION_TESTS=1
export COMPLIANCEIQ_TEST_TENANT_ID=complianceiq-test-tenant
export COMPLIANCEIQ_TEST_REGION=us-east-1

# STEP 9 network + RDS
export COMPLIANCEIQ_TEST_VPC_ID=$(terraform output -raw vpc_id)
export COMPLIANCEIQ_TEST_PUBLIC_SUBNET_ID=$(terraform output -raw public_subnet_id)
export COMPLIANCEIQ_TEST_PRIVATE_SUBNET_ID=$(terraform output -raw private_subnet_id)
export COMPLIANCEIQ_TEST_PUBLIC_ROUTE_TABLE_ID=$(terraform output -raw public_route_table_id)
export COMPLIANCEIQ_TEST_PRIVATE_ROUTE_TABLE_ID=$(terraform output -raw private_route_table_id)
export COMPLIANCEIQ_TEST_INTERNET_GATEWAY_ID=$(terraform output -raw internet_gateway_id)
export COMPLIANCEIQ_TEST_PUBLIC_NETWORK_ACL_ID=$(terraform output -raw public_network_acl_id)
export COMPLIANCEIQ_TEST_PRIVATE_NETWORK_ACL_ID=$(terraform output -raw private_network_acl_id)
export COMPLIANCEIQ_TEST_RDS_INSTANCE_ARN=$(terraform output -raw rds_instance_arn)

# ... plus the pre-existing variables listed in tests/integration/aws/conftest.py

python -m pytest tests/integration/aws -q
```

The STEP 9 variables are **optional**: an environment applied before
STEP 9 has none of them, and those tests skip individually rather than
failing the whole suite.

### Destroy

```bash
cd terraform/aws/environments/test
terraform destroy -var="environment=test"

cd ../../../azure/environments/test
terraform destroy -var="environment=test" \
                  -var="enable_identity_rbac_fixture=true" \
                  -var="enable_privileged_rbac_fixture=true"
```

Pass the **same flags** to `destroy` as to `apply`. Without them
Terraform plans zero instances of the gated modules and will not remove
what a previous apply created.

RDS is configured with `skip_final_snapshot = true` and
`deletion_protection = false` precisely so `destroy` works in one
command with nothing left billing.

Verify the Azure subscription-scope assignment is really gone:

```bash
az role assignment list \
  --scope "/subscriptions/$(terraform output -raw subscription_id)" \
  --query "[?principalId=='$(terraform output -raw identity_principal_id)']"
```

An empty result is what you want. Deleting a managed identity does not
always remove its role assignments — Azure can leave an orphan pointing
at a dead object id, which then appears in a scan as an assignment whose
principal cannot be resolved. (That orphan is, incidentally, a
real-world instance of the unenumerated-principal case STEP 8C reports
as INDETERMINATE.)

---

## 9. Safety

**This environment contains deliberate misconfigurations.** An SSH port
open to the entire internet, a public S3 bucket, a permissive network
ACL, an IAM user with no MFA, and optionally a subscription-wide Owner
assignment. Every one exists to be *detected*.

Guards in place:

1. **`environment` must be exactly `"test"`.** Validated on both clouds,
   with no default, so it must be supplied deliberately.
2. **Consistent tagging** — `Purpose = complianceiq-test`,
   `Environment = test`, `ManagedBy = terraform`, applied through the
   AWS provider's `default_tags` so nothing is missed, and per-resource
   on Azure.
3. **Warning tags** on the VPC and the RDS instance, so someone finding
   these in a console knows what they are without reading Terraform.
4. **The dangerous Azure grant is separately opt-in** and defaults off.
5. **No committed state.** Local state, gitignored, asserted by test.
6. **No committed credential.** The RDS master password is generated;
   a test scans every `.tf` file for literal ones.

Never apply either environment to a production account or subscription.

---

## 10. What validates this

`tests/unit/infrastructure/test_terraform_test_environment.py` — 50
static checks, and they exist for a specific reason: **`terraform
validate` cannot run in this repository's CI environment.** The agent
proxy blocks `registry.terraform.io`, so providers cannot be
downloaded, and without providers `validate` refuses to start.

So these tests do the subset of `validate`'s job that can be done by
reading files — cross-module reference integrity, required-variable
wiring, output forwarding — plus the fixture properties `validate`
would never check anyway:

- no dependency on the default VPC in any STEP 9 module
- every subnet explicitly associated with a route table
- EC2 security groups from the same VPC as the instances (an AWS
  constraint: a cross-VPC attachment fails at apply time)
- no NAT gateway, load balancer, EKS, ECS, VPN or transit gateway
- RDS destroyable in one command, single-AZ, no paid monitoring
- the `environment == "test"` guard intact, with no default
- the Azure privileged grant still separately gated and defaulting off
- no STEP 8D resource types present
- no committed state file, no literal credential

They are regex checks over a small, hand-written tree — the right tool
here, and the wrong tool for arbitrary HCL.
