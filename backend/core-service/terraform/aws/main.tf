# ComplianceIQ AWS test estate — composition root.
#
# This file composes CAPABILITY modules. It contains no low-level
# infrastructure of its own; each module owns one coherent capability
# that ComplianceIQ actually collects, and the wiring between them is
# what makes the graph relationships real.
#
# Module boundaries are derived from the scanner, not from AWS's service
# catalogue — see docs/audits/terraform-architecture-current-state.md
# for the collector → normalizer → relationship → rule mapping each one
# is justified by.
#
#   network    VPC, subnets, route tables, IGW, NACLs, security groups
#   compute    EC2 (compliant / non-compliant pair)
#   database   RDS
#   identity   IAM users, roles, account password policy
#   storage    S3
#   encryption KMS
#   audit      CloudTrail
#
# DEPENDENCY ORDER — network is the foundation everything else attaches
# to, and the arrows below are real Terraform references (ids), never
# name-based inference:
#
#   network ──> compute   (subnets + security groups)
#           └─> database  (subnet group + security group)
#
# `identity`, `storage`, `encryption` and `audit` have no inter-module
# dependencies. `audit` creates its own dedicated log bucket rather than
# reusing one from `storage`, and deliberately so: a CloudTrail
# destination bucket must be versioned, non-public and carry a specific
# bucket policy, whereas `storage`'s buckets exist to be deliberately
# misconfigured. Pointing a trail at one of those would couple the
# CloudTrail rules to the S3 scenarios and make both harder to reason
# about.

# ---------------------------------------------------------------------
# NETWORK — the foundation
# ---------------------------------------------------------------------
#
# One dedicated, non-default VPC holding the whole network capability:
# public and private subnets, explicit route tables and associations, an
# internet gateway, both NACLs, and every security group.
#
# This module absorbed the former `network_test_resource`, which held
# only security groups in the account's DEFAULT VPC. Two modules both
# claiming "network", one of them orphaned in a VPC nothing else used,
# was the single genuine architecture defect in this tree (audit §4/A1).
#
# Free: VPC, subnets, route tables, IGW, NACLs and security groups carry
# no charge. No NAT gateway — nothing under test needs private egress,
# and a local-only route table is exactly the compliant shape the rules
# check for.
module "network" {
  source      = "./modules/network"
  name_prefix = var.name_prefix
  tags = {
    Purpose = "complianceiq-test"
  }
}

# ---------------------------------------------------------------------
# COMPUTE
# ---------------------------------------------------------------------
#
# Compliant instance in the PRIVATE subnet, non-compliant in the PUBLIC
# one. That placement is not cosmetic: it is what makes
# `ec2-instance-in-internet-routed-subnet-with-public-ip` fire, since
# the rule traverses instance -> subnet -> route table and every hop has
# to be a resource this estate created.
#
# Security groups come from `network` because a security group belongs
# to exactly one VPC — attaching one from another VPC fails at apply
# time. That is an AWS constraint, not a style choice.
module "compute" {
  source      = "./modules/compute"
  name_prefix = var.name_prefix

  compliant_subnet_id    = module.network.private_subnet_id
  noncompliant_subnet_id = module.network.public_subnet_id

  compliant_security_group_id    = module.network.compliant_security_group_id
  noncompliant_security_group_id = module.network.noncompliant_security_group_id
}

# ---------------------------------------------------------------------
# DATABASE — the only billable resource beyond the two instances
# ---------------------------------------------------------------------
#
# One compliant instance rather than the compliant/non-compliant pair
# every other module uses. Making `rds-reachable-from-internet` FAIL
# live would mean putting a genuinely internet-reachable database on the
# public internet with a password in Terraform state; that rule's FAIL
# path is unit-tested instead. See the module README.
module "database" {
  source      = "./modules/database"
  name_prefix = var.name_prefix
  tags = {
    Purpose = "complianceiq-test"
  }

  private_subnet_ids         = module.network.private_subnet_ids
  database_security_group_id = module.network.database_security_group_id
}

# ---------------------------------------------------------------------
# IDENTITY, STORAGE, ENCRYPTION, AUDIT
# ---------------------------------------------------------------------
#
# Account-scoped or region-scoped capabilities with no VPC placement.
# They were correct before this restructure and are renamed, not
# rewritten.

module "identity" {
  source      = "./modules/identity"
  name_prefix = var.name_prefix
}

module "storage" {
  source      = "./modules/storage"
  name_prefix = var.name_prefix
}

module "encryption" {
  source      = "./modules/encryption"
  name_prefix = var.name_prefix
}

# CloudTrail's `ACCESSES` edge to its log bucket is one of only three
# traversable AWS relationships, and it is the reason `audit` depends on
# `storage` rather than creating a bucket of its own.
module "audit" {
  source      = "./modules/audit"
  name_prefix = var.name_prefix
}
