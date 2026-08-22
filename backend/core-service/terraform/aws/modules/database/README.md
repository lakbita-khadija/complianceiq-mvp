# AWS `database` module

One RDS PostgreSQL instance, deliberately compliant.

## Why this module exists

`RdsInstanceCollector` and four rules shipped in STEP 8B with no
Terraform at all — every one of them was unexercisable against a real
account.

## Resources

| Resource | Billable |
|---|---|
| `aws_db_instance` (`db.t4g.micro`, 20 GB gp3, single-AZ) | **yes — the largest single cost here** |
| `aws_db_subnet_group` | no |
| `random_password` | no |

`db.t4g.micro` is the cheapest class that still supports storage
encryption, which the fixture needs to demonstrate
`rds-storage-not-encrypted` passing.

Billed per hour it **exists**, running or not. This is the resource that
turns a forgotten environment into a monthly bill.

## Why there is no non-compliant twin

Two reasons, both deliberate.

**`rds-reachable-from-internet` FAIL would mean a real breach surface.**
It requires `publicly_accessible = true` AND a security group with
unrestricted ingress — a genuinely internet-reachable database, with a
password in Terraform state. "It was only a test" is exactly what the
incident report would say. Unit-tested instead, in
`tests/unit/rules/test_network_and_rds_rules.py`.

**A second instance would double the most expensive line item** to prove
what unit tests already prove deterministically and for free.

## Security

The master password is **generated**, never authored. Both subnets in
the group are private, so the instance is unreachable regardless of any
later change to `publicly_accessible` — defence that does not depend on
one boolean staying false.

`skip_final_snapshot = true` and `deletion_protection = false` are wrong
for production and right here: the fixture must be destroyable in one
command with nothing left billing.

## Scenarios

All four `rds-*` rules → **PASS**: encrypted storage, private endpoint,
private subnet group, backups retained.
