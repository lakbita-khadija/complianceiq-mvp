# ComplianceIQ AWS Test Environment

**This provisions REAL AWS resources that cost REAL money and includes
INTENTIONALLY INSECURE configuration.** Read this entire file before
running anything.

## Module map

Capability modules, each with its own README:

| Module | Capability | Collectors |
|---|---|---|
| [`network`](modules/network/README.md) | VPC, subnets, route tables, IGW, NACLs, security groups | Vpc, Subnet, RouteTable, InternetGateway, NetworkAcl, SecurityGroup |
| [`compute`](modules/compute/README.md) | EC2 | Ec2 |
| [`database`](modules/database/README.md) | RDS | RdsInstance |
| [`identity`](modules/identity/README.md) | IAM users + password policy | Iam, IamAccount |
| [`storage`](modules/storage/README.md) | S3 | S3 |
| [`encryption`](modules/encryption/README.md) | KMS | Kms |
| [`audit`](modules/audit/README.md) | CloudTrail + log bucket | CloudTrail |

`main.tf` composes these and declares no infrastructure of its own.

Modules are named for **capabilities**, not AWS services. That is not
cosmetic: before the restructure, `network_test_resource` (security
groups, default VPC) and `vpc_test_resource` (the real network) both
existed, and nothing about the names revealed that the one called
"network" had stopped being the network.

Architecture: [`docs/architecture/terraform-reference-infrastructure.md`](../../docs/architecture/terraform-reference-infrastructure.md).
Resource-by-resource justification: [`docs/reports/terraform-consumption-matrix.md`](../../docs/reports/terraform-consumption-matrix.md).

## What this is

A small, real AWS environment that exists for one purpose: giving
ComplianceIQ's `AwsCollector` and rule catalog something real to scan
and produce genuine findings against. It deliberately provisions both a
compliant and a non-compliant version of each resource type blueprint
§15 defines compliant/non-compliant pairs for, so a scan demonstrably
produces both `PASS` and `FAIL` findings — not just "always finds
something."

**This is a `ComplianceIQ TEST ENVIRONMENT`.** Every module is under
`modules/*_test_resource/`, every resource is tagged
`Purpose = complianceiq-test`, and the `environment`
variable is hard-validated to the literal value `"test"` — Terraform
refuses to apply with any other value. This is a deliberate,
enforced guard against ever pointing this configuration at a
production AWS account.

## Network topology (STEP 9)

Everything network-related lives in a **dedicated, non-default VPC**
created by `modules/vpc_test_resource/`. Before STEP 9 the security
groups and both EC2 instances hung off the account's *default* VPC via
`data.aws_vpc.default` / `data.aws_subnets.default`, which meant every
network finding described whatever the account happened to contain
rather than anything this repository controls.

```
VPC 10.42.0.0/16  (non-default)
├── Internet Gateway
├── PUBLIC subnet 10.42.1.0/24        map_public_ip_on_launch = TRUE
│   ├── route table  0.0.0.0/0 -> IGW      <- non-compliant
│   ├── network ACL  ALLOW 0.0.0.0/0       <- non-compliant
│   └── EC2 "noncompliant"                 <- non-compliant
├── PRIVATE subnet A 10.42.10.0/24
│   ├── route table  local only            <- compliant, no NAT gateway
│   ├── network ACL  VPC CIDR only         <- compliant
│   ├── EC2 "compliant"
│   └── RDS PostgreSQL                     <- compliant
└── PRIVATE subnet B 10.42.11.0/24         RDS two-AZ requirement only
```

**No NAT gateway.** It is the one expensive component of a normal
public/private VPC (~$32/month left running) and nothing under test
needs egress from the private subnet. Its absence is also exactly the
compliant shape `route-table-has-internet-route` checks for.

Every subnet has an **explicit** route-table association. STEP 8A.1
recorded that the main-route-table fallback is not modelled by the
collectors, so an unassociated subnet would read as "no route" rather
than "the main route".

The three older security groups in `modules/network_test_resource/`
remain in the default VPC and are untouched — they exercise the eight
security-group rules on their own.

Full detail: `docs/architecture/terraform-test-infrastructure.md`.

## What gets created

| Resource | Compliant | Non-compliant |
|---|---|---|
| S3 bucket | private, encrypted, versioned, logged | **public (ACL), unencrypted**; a third bucket is **public via bucket policy** instead of ACL |
| Security group | HTTPS only, from within the VPC | **SSH (22) open to 0.0.0.0/0**; a third group is restrictive itself but **references (ALLOWS) the open group** |
| EC2 instance | no public IP, IMDSv2 required, encrypted root volume, IAM instance profile attached, attached to the compliant security group | **public IP, IMDSv2 optional, unencrypted root volume, no instance profile**, attached to the open security group |
| IAM user | *(no-MFA counterpart not provisioned — see below)* | **no MFA device**; a second user has **AdministratorAccess attached directly** |
| IAM account password policy | one account-wide policy, set to the compliant configuration (14-char minimum, symbols/numbers required, 90-day max age, 24-generation reuse prevention) | *(account-wide singleton — see below)* |
| KMS key | rotation enabled | **rotation disabled**; a third key has a **key policy granting access to any principal** |
| CloudTrail trail | multi-region, log validation enabled, logs to a versioned, non-public bucket | *(not provisioned — see below)* |
| **VPC / subnets / route tables / IGW / NACLs** (STEP 9) | private subnet, local-only route table, restrictive NACL | **public subnet with auto-assigned public IPs, route table to an internet gateway, ALLOW-all NACL** |
| **RDS PostgreSQL** (STEP 9) | encrypted storage, private subnet group, `publicly_accessible = false`, backups on | *(deliberately not provisioned — see below)* |

Three deliberate omissions, not oversights:
* **No compliant no-MFA-counterpart IAM user is created.** Registering
  a virtual MFA device requires an interactive TOTP/QR-code enrollment
  step no Terraform provider can automate.
* **The account password policy is a single, account-wide resource.**
  AWS only allows one password policy per account, so it is set to the
  compliant configuration; the non-compliant branches of
  `rules/aws/iam.yaml`'s password-policy rules are proven at the
  unit-test level (`tests/unit/infrastructure/test_aws_iam_collector.py`).
  Root-user MFA (`iam-root-account-mfa-disabled`) is likewise not
  something Terraform can provision either way — it reports the real
  account's actual root MFA state, whatever that is.
* **No non-compliant CloudTrail trail is created.** Running two trails
  in one account for the sake of a second example was judged not worth
  the extra cost/complexity; the trail-disabled/single-region cases are
  already proven at the unit-test level
  (`tests/unit/infrastructure/test_aws_cloudtrail_collector.py`).

No real data is ever stored in any bucket. No security group here
grants access to anything a human depends on — the EC2 instances exist
purely to be scanned, not to run any workload.

## Why RDS has no non-compliant twin

Every other row above is a compliant/non-compliant pair. RDS is not,
for two reasons:

**Making `rds-reachable-from-internet` FAIL live means putting a
genuinely internet-reachable database on the public internet**, with a
password sitting in Terraform state. That is a real breach surface, and
"it was only a test" is exactly what the incident report would say.

**A second instance would double the most expensive line item here** to
prove what `tests/unit/rules/test_network_and_rds_rules.py` already
proves deterministically and for free.

So the RDS fixture demonstrates the collector, both graph edges and the
PASS path of all four rules. The FAIL paths are unit-tested.

## AWS costs

Everything here is chosen to be cheap, but **not free**:

* 4 S3 buckets: negligible (empty buckets, no storage costs beyond
  pennies for request/list activity).
* 3 security groups: free.
* 2 EC2 instances (`t3.micro`): **~$0.02/hour combined** while
  running — this is the main new ongoing cost added in Phase 3B. Stop
  or destroy them when not actively scanning.
* 2 IAM users + 1 account password policy: free.
* 3 KMS keys: **~$1/month per key** while they exist (AWS bills KMS
  customer-managed keys per month, prorated) — the largest ongoing
  fixed cost if you leave the environment up.
* 1 CloudTrail trail + its S3 bucket: the trail itself is free for one
  copy of management events; S3 storage for the (small) log files is
  pennies.

Running `terraform destroy` (see below) as soon as you're done testing
keeps this to at most a few dollars even if left up for a while. Do not
leave it running indefinitely, and do not leave the EC2 instances
running longer than an active scan/demo session.

## STEP 9 cost note: RDS

The RDS instance is now the **largest single cost** in this
environment: `db.t4g.micro`, 20 GB gp3, single-AZ, no performance
insights, no enhanced monitoring — the cheapest configuration that
still supports storage encryption. Order of a couple of US cents per
hour plus storage; check the AWS calculator for your region rather than
trusting that number.

It is billed per hour it **exists**, running or not. This is the
resource that turns a forgotten environment into a monthly bill.

The rest of STEP 9 is free: VPC, subnets, route tables, internet
gateway, NACLs and security groups carry no charge.

## KNOWN LIMITATION: EBS encryption-by-default

If the target account/region has "EBS encryption by default" enabled,
AWS silently encrypts the non-compliant EC2 instance's root volume
regardless of this module's `encrypted = false` setting — in that case
the `ec2-instance-root-volume-not-encrypted` finding for it will
legitimately not fire. This is the account's own stronger default
working as intended, not a defect in this module or the rule.

## Credentials

No credentials are ever read from or written to any file in this
directory tree. Authentication is entirely external to Terraform,
via the AWS provider's own default credential chain — the same chain
`infrastructure/cloud/aws/session.py` uses for the actual scan:
environment variables, a named profile (`AWS_PROFILE`), or an assumed
role. Configure exactly one of those before running `terraform apply`
here; see the AWS CLI/provider docs for `aws configure` or
`~/.aws/credentials` if you don't already have one set up.

## Deploying

```sh
cd terraform/aws/environments/test
cp terraform.tfvars.example terraform.tfvars   # then edit if needed — never commit this file

terraform init
terraform validate
terraform plan      # READ this output before continuing
terraform apply
```

`terraform apply` will prompt for confirmation and show you the exact
non-compliant resources it's about to create (an open security group,
a public bucket, etc.) — read the plan, don't rubber-stamp it.

## Destroying

```sh
cd terraform/aws/environments/test
terraform destroy
```

Do this as soon as you're done scanning — see "AWS costs" above.

## State

`terraform.tfstate`/`terraform.tfstate.*`, `*.tfvars` (except
`terraform.tfvars.example`), and `.terraform/` are all `.gitignore`'d
at the repository root — never commit them. State can contain resource
attribute values; treat it as sensitive. This configuration uses local
state by design (it's a short-lived demo environment) — if you need
this to persist across machines or CI runs, add a remote backend block
to `environments/test/main.tf` yourself; none is provided here.

## After deploying: running an actual scan

See `docs/architecture/phase-3-infrastructure.md` §11 ("How to deploy
the test environment") for the full, exact command sequence — Terraform
apply, the dev scan runner, unit tests, integration tests, and
Terraform destroy, in order.
