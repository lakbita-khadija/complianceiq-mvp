# STEP 9 — a dedicated, non-default AWS network for ComplianceIQ.
#
# WHY THIS EXISTS
#
# STEP 8A shipped five network collectors (VPC, subnet, route table,
# internet gateway, NACL) and STEP 8A.1 added the EC2 -> subnet edge.
# None of them had any Terraform: the older modules hang off
# `data.aws_vpc.default` and `data.aws_subnets.default`, so what a live
# scan saw was whatever the AWS account happened to contain. A rule that
# fires because of somebody else's default VPC is not a tested rule.
#
# Everything here is created explicitly and referenced by resource
# attribute, never by a `default = true` data source. That is what makes
# the fixture deterministic: two applies in two accounts produce the
# same topology, and a finding can be attributed to this file.
#
# TOPOLOGY
#
#   VPC 10.42.0.0/16  (non-default)
#   |
#   +-- public subnet 10.42.1.0/24
#   |     route table -> 0.0.0.0/0 -> IGW      <- public routing
#   |     map_public_ip_on_launch = true
#   |     NACL: permissive (deliberate finding)
#   |
#   +-- private subnet A 10.42.10.0/24
#   |     route table -> local only            <- no internet route
#   |     NACL: restrictive
#   |
#   +-- private subnet B 10.42.11.0/24         <- second AZ, RDS only
#         same private route table + NACL
#
# WHY TWO PRIVATE SUBNETS: an RDS DB subnet group requires subnets in at
# least two availability zones. Subnet B exists for that constraint
# alone and holds no instance. Without it there is no way to create the
# RDS fixture at all, and the four STEP 8B rules stay unexercisable.
#
# NO NAT GATEWAY. It is the one expensive piece of a normal
# public/private VPC (~$0.045/hour plus data processing, roughly $32 a
# month left running) and nothing under test needs egress from the
# private subnet. Its absence is why the private route table has a
# local route only — which is exactly the compliant shape the rules
# check for.
#
# COST: every resource in this module is free. VPC, subnets, route
# tables, internet gateway, NACLs and security groups carry no charge.
# The billable resources are the EC2 instances and the RDS instance in
# the sibling modules.

# ---------------------------------------------------------------------
# Availability zones
# ---------------------------------------------------------------------
#
# Read rather than hardcoded: `us-east-1a` does not exist in every
# region, and hardcoding it would tie the fixture to one region. The
# first two are taken deterministically, so a re-apply in the same
# region places subnets identically.
data "aws_availability_zones" "available" {
  state = "available"
}

# ---------------------------------------------------------------------
# VPC
# ---------------------------------------------------------------------

resource "aws_vpc" "test" {
  cidr_block = var.vpc_cidr

  # Both on: this is what a normal VPC looks like, and the collectors
  # record the values. RFC1918 space, deliberately unusual (10.42/16) so
  # it does not collide with a real network if someone applies this into
  # an account that already has one.
  enable_dns_support   = true
  enable_dns_hostnames = true

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-vpc"
    # Stated on the network itself, because the VPC is the first thing
    # anyone opens when they find these resources in a console.
    Warning = "complianceiq-test-only-contains-deliberate-misconfigurations"
  })
}

# ---------------------------------------------------------------------
# Internet gateway
# ---------------------------------------------------------------------
#
# `route-table-has-internet-route` fires only for a default route whose
# target id genuinely starts with `igw-` (normalizers/network.py
# deliberately rejects `nat-`, `vgw-` and `vpce-`). So a real internet
# gateway is required to exercise it; nothing else substitutes.
#
# An IGW has no hourly charge.

resource "aws_internet_gateway" "test" {
  vpc_id = aws_vpc.test.id

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-igw"
  })
}

# ---------------------------------------------------------------------
# Subnets
# ---------------------------------------------------------------------

# PUBLIC. `map_public_ip_on_launch = true` is half of
# `subnet-auto-assigns-public-ip-with-internet-route`; the public route
# table below is the other half. Both are required for that rule to
# fire, which is the point — either alone is not a finding.
resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.test.id
  cidr_block              = var.public_subnet_cidr
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = true

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-public-subnet"
    Tier = "public"
  })
}

# PRIVATE A. The compliant shape: no auto-assigned public IP, and a
# route table with no internet route.
resource "aws_subnet" "private_a" {
  vpc_id                  = aws_vpc.test.id
  cidr_block              = var.private_subnet_a_cidr
  availability_zone       = data.aws_availability_zones.available.names[0]
  map_public_ip_on_launch = false

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-private-subnet-a"
    Tier = "private"
  })
}

# PRIVATE B. Exists solely to satisfy the RDS multi-AZ subnet group
# requirement. No instance is placed here.
resource "aws_subnet" "private_b" {
  vpc_id                  = aws_vpc.test.id
  cidr_block              = var.private_subnet_b_cidr
  availability_zone       = data.aws_availability_zones.available.names[1]
  map_public_ip_on_launch = false

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-private-subnet-b"
    Tier = "private"
    Role = "rds-subnet-group-second-az"
  })
}

# ---------------------------------------------------------------------
# Route tables
# ---------------------------------------------------------------------
#
# Explicit tables with explicit associations, never the VPC's main
# table. STEP 8A.1 recorded that the main-table fallback (a subnet with
# no explicit association implicitly using the main table) is NOT
# modelled by the collectors, so an unassociated subnet would be read as
# "no route" rather than "the main route". Associating every subnet
# explicitly keeps the fixture off that unmodelled path.

# PUBLIC: default route to the internet gateway. This is what
# `route-table-has-internet-route` detects.
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.test.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.test.id
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-public-rt"
    Tier = "public"
  })
}

# PRIVATE: no route block at all. AWS always adds the implicit local
# route for the VPC CIDR, and nothing else. No NAT gateway, so no
# egress — which is both the cheap option and the compliant one.
resource "aws_route_table" "private" {
  vpc_id = aws_vpc.test.id

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-private-rt"
    Tier = "private"
  })
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

resource "aws_route_table_association" "private_a" {
  subnet_id      = aws_subnet.private_a.id
  route_table_id = aws_route_table.private.id
}

resource "aws_route_table_association" "private_b" {
  subnet_id      = aws_subnet.private_b.id
  route_table_id = aws_route_table.private.id
}

# ---------------------------------------------------------------------
# Network ACLs
# ---------------------------------------------------------------------
#
# Explicit NACLs rather than the VPC's default. The default NACL allows
# everything, so `nacl-allows-unrestricted-ingress` would fire on it —
# but that finding would be about an AWS default, not about anything
# this fixture chose. An explicit pair makes both outcomes attributable.

# NON-COMPLIANT: an ALLOW ingress entry open to 0.0.0.0/0. Deliberate,
# and it is the subnet-level filter for the public subnet — so the
# public subnet has no NACL protection at all, which is precisely the
# scenario `nacl-allows-unrestricted-ingress` reports.
resource "aws_network_acl" "public" {
  vpc_id     = aws_vpc.test.id
  subnet_ids = [aws_subnet.public.id]

  ingress {
    rule_no    = 100
    protocol   = "-1"
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 0
    to_port    = 0
  }

  egress {
    rule_no    = 100
    protocol   = "-1"
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 0
    to_port    = 0
  }

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-public-nacl"
    Compliance = "intentionally-noncompliant"
  })
}

# COMPLIANT: ingress restricted to the VPC's own CIDR. Note the rule
# numbers — a NACL is evaluated lowest-first and stops at the first
# match, so order is load bearing and the collector preserves it.
resource "aws_network_acl" "private" {
  vpc_id     = aws_vpc.test.id
  subnet_ids = [aws_subnet.private_a.id, aws_subnet.private_b.id]

  ingress {
    rule_no    = 100
    protocol   = "-1"
    action     = "allow"
    cidr_block = var.vpc_cidr
    from_port  = 0
    to_port    = 0
  }

  egress {
    rule_no    = 100
    protocol   = "-1"
    action     = "allow"
    cidr_block = var.vpc_cidr
    from_port  = 0
    to_port    = 0
  }

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-private-nacl"
    Compliance = "intentionally-compliant"
  })
}

# ---------------------------------------------------------------------
# Security groups
# ---------------------------------------------------------------------
#
# Scoped to this VPC, unlike the former `network_test_resource`
# groups which live in the default VPC. Those are left untouched — they
# exercise the security-group rules on their own and re-parenting them
# would change what a scan of the existing environment reports.

# COMPLIANT: HTTPS from inside the VPC only. Never 0.0.0.0/0.
resource "aws_security_group" "compliant" {
  name        = "${var.name_prefix}-vpc-compliant-sg"
  description = "ComplianceIQ STEP 9: restrictive, HTTPS from within the test VPC only"
  vpc_id      = aws_vpc.test.id

  ingress {
    description = "HTTPS from within the VPC only"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-vpc-compliant-sg"
    Compliance = "intentionally-compliant"
  })
}

# NON-COMPLIANT: SSH open to the internet. Attached to the public
# instance, which makes `ec2-instance-attached-to-open-security-group`
# fire in addition to the network-topology rules.
#
# This grants no real access to anything of value: the instance is a
# bare AL2023 image with no data, no key pair and no role.
resource "aws_security_group" "noncompliant" {
  name        = "${var.name_prefix}-vpc-noncompliant-sg"
  description = "ComplianceIQ STEP 9: INTENTIONALLY insecure - SSH open to 0.0.0.0/0"
  vpc_id      = aws_vpc.test.id

  ingress {
    description = "INTENTIONALLY insecure: SSH from anywhere"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-vpc-noncompliant-sg"
    Compliance = "intentionally-noncompliant"
  })
}

# DATABASE: PostgreSQL from within the VPC only. Deliberately NOT open
# to the internet — see the module README and the STEP 9 audit §4/L2 for
# why the RDS fixture is compliant rather than reachable.
resource "aws_security_group" "database" {
  name        = "${var.name_prefix}-vpc-database-sg"
  description = "ComplianceIQ STEP 9: PostgreSQL from within the test VPC only"
  vpc_id      = aws_vpc.test.id

  ingress {
    description = "PostgreSQL from within the VPC only"
    from_port   = 5432
    to_port     = 5432
    protocol    = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-vpc-database-sg"
    Compliance = "intentionally-compliant"
  })
}

# CHAINED EXPOSURE: its own rules look fine — HTTPS only, from one named
# source group — but it grants that access *to* the wide-open
# `noncompliant` group above, through a security-group reference rather
# than a CIDR.
#
# This is the only fixture that produces the `security_group --ALLOWS-->
# security_group` edge, which is what
# `security-group-allows-another-open-security-group` traverses. A
# CIDR-based rule cannot express transitive exposure, so without this
# group that rule has nothing real to fire on.
#
# Migrated here from the former `network_test_resource` module, which
# created it in the account's DEFAULT VPC. A security group belongs to
# exactly one VPC, so the old placement meant the chained-exposure
# scenario lived in a different network from every instance under test.
resource "aws_security_group" "chained_to_open" {
  name        = "${var.name_prefix}-chained-to-open-sg"
  description = "ComplianceIQ test: own rules are restrictive, but references the wide-open noncompliant group"
  vpc_id      = aws_vpc.test.id

  ingress {
    description     = "References the intentionally open security group — transitive exposure test"
    from_port       = 443
    to_port         = 443
    protocol        = "tcp"
    security_groups = [aws_security_group.noncompliant.id]
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(var.tags, {
    Name       = "${var.name_prefix}-chained-to-open-sg"
    Compliance = "intentionally-noncompliant"
  })
}
