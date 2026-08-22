# STEP 9 — RDS test fixture.
#
# WHY THIS EXISTS
#
# STEP 8B shipped `RdsInstanceCollector` and four rules
# (rds-storage-not-encrypted, rds-public-endpoint-configured,
# rds-reachable-from-internet, rds-automated-backups-disabled) with no
# Terraform whatsoever. Every one of them was unexercisable against a
# real account.
#
# WHY THERE IS ONLY ONE INSTANCE
#
# Every other module here follows a compliant/non-compliant pair
# convention. This one deliberately does not, and the reason is cost:
# an RDS instance is the single most expensive resource in this
# environment, and a second one would double it to prove things the
# unit tests already prove deterministically. One compliant instance
# demonstrates the collector, the graph edges and the PASS path; the
# FAIL paths are covered by `tests/unit/rules/test_network_and_rds_rules.py`.
#
# WHY IT IS COMPLIANT RATHER THAN EXPOSED
#
# `rds-reachable-from-internet` needs `publicly_accessible = true` AND
# an attached security group with unrestricted ingress. Building that
# would put a genuinely internet-reachable database on the public
# internet with a password in Terraform state. That is not a trade a
# test fixture should make — a real, reachable database is a real
# breach surface, and "it was only a test" is exactly what the incident
# report would say. The rule's FAIL path is unit tested instead, and
# this file's absence of it is a deliberate decision, not an oversight.
#
# COST — the one thing to watch in this environment.
#
# `db.t4g.micro`, 20 GB gp3, single-AZ, no read replica, no performance
# insights, no enhanced monitoring. This is the cheapest configuration
# that still supports encryption at rest (t4g.micro does; some older
# micro classes do not). Order of a few US cents per hour; see
# terraform/aws/README.md for the arithmetic and its caveats.
#
# It is billed per hour it exists, running or not. `terraform destroy`
# when the scan is done — this is the resource that turns a forgotten
# environment into a monthly bill.

# ---------------------------------------------------------------------
# Subnet group
# ---------------------------------------------------------------------
#
# Both subnets are PRIVATE, which is what makes the instance
# unreachable regardless of any later change to `publicly_accessible`:
# a DB in a subnet group with no internet-routed subnet has nowhere for
# inbound traffic to arrive from. Defence that does not depend on one
# boolean staying false.

resource "aws_db_subnet_group" "test" {
  name       = "${var.name_prefix}-db-subnet-group"
  subnet_ids = var.private_subnet_ids

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-db-subnet-group"
    Compliance = "intentionally-compliant"
  })
}

# ---------------------------------------------------------------------
# Master password
# ---------------------------------------------------------------------
#
# Generated, never authored. There is no password in this repository and
# no default to forget to change.
#
# It DOES land in Terraform state, which is why the state file is
# local, gitignored, and documented as such — and why the instance is
# not reachable from anywhere the password would be useful. A managed
# secret (aws_secretsmanager_secret / manage_master_user_password) is
# the production answer; Secrets Manager bills per secret per month,
# which is real money for a fixture meant to live for one scan.
resource "random_password" "master" {
  length = 32
  # RDS rejects '/', '@', '"' and space in a master password. Excluding
  # them here rather than discovering it as an apply-time error.
  override_special = "!#$%&*()-_=+[]{}<>:?"
  special          = true
}

# ---------------------------------------------------------------------
# The instance
# ---------------------------------------------------------------------

resource "aws_db_instance" "compliant" {
  identifier = "${var.name_prefix}-postgres"

  engine         = "postgres"
  engine_version = var.engine_version
  instance_class = var.instance_class

  allocated_storage = 20
  storage_type      = "gp3"

  # rds-storage-not-encrypted -> PASS.
  # Cannot be changed in place: encryption is fixed at creation, which
  # is exactly why that rule matters and why it is set here.
  storage_encrypted = true

  db_name  = "complianceiq"
  username = "complianceiq_admin"
  password = random_password.master.result

  db_subnet_group_name   = aws_db_subnet_group.test.name
  vpc_security_group_ids = [var.database_security_group_id]

  # rds-public-endpoint-configured -> PASS, and the first half of
  # rds-reachable-from-internet -> PASS.
  publicly_accessible = false

  # rds-automated-backups-disabled -> PASS. Any value above 0 means
  # backups are running; 1 is the minimum and the cheapest.
  backup_retention_period = 1

  # Single-AZ: multi-AZ roughly doubles the cost and no rule checks it.
  # `multi_az` is collected by STEP 8B and deliberately has no rule —
  # flagging it would need a product policy nobody has defined.
  multi_az = false

  # Disposable-fixture settings. All three are wrong for production and
  # right here: this instance must be destroyable in one command with
  # nothing left behind to bill for.
  skip_final_snapshot = true
  deletion_protection = false
  apply_immediately   = true

  # Off: both bill separately and neither is read by any rule.
  performance_insights_enabled = false
  monitoring_interval          = 0

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-postgres"
    Compliance = "intentionally-compliant"
    Warning    = "complianceiq-test-only-destroy-after-use"
  })
}
