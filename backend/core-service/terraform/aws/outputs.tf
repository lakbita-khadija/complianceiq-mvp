# Outputs are the contract between the cloud laboratory and the
# ComplianceIQ integration harness. Every one below is consumed by
# `tests/integration/aws/` — an output nothing reads is removed rather
# than kept "just in case".
#
# AWS resource ids are deliberately NOT marked sensitive: they are not
# secrets, they appear in every console URL and in the scan output
# itself, and marking them sensitive would hide them from
# `terraform output` and break the harness that reads them. The two
# genuine credentials — the RDS endpoint and master password — are
# marked sensitive.

# ---------------------------------------------------------------------
# NETWORK
# ---------------------------------------------------------------------

output "vpc_id" {
  description = "The dedicated NON-DEFAULT test VPC. Every network resource under test lives inside it."
  value       = module.network.vpc_id
}

output "vpc_cidr" {
  description = "CIDR of the test VPC."
  value       = module.network.vpc_cidr
}

output "public_subnet_id" {
  description = "Public subnet — map_public_ip_on_launch = true, routed to the internet gateway. Holds the non-compliant EC2 instance."
  value       = module.network.public_subnet_id
}

output "private_subnet_id" {
  description = "Private subnet A — no auto-assigned public IP, no internet route. Holds the compliant EC2 instance."
  value       = module.network.private_subnet_id
}

output "private_subnet_b_id" {
  description = "Private subnet B, second AZ. Exists only to satisfy the RDS subnet group's two-AZ requirement."
  value       = module.network.private_subnet_b_id
}

output "private_subnet_ids" {
  description = "Both private subnets."
  value       = module.network.private_subnet_ids
}

output "public_route_table_id" {
  description = "Route table with 0.0.0.0/0 -> internet gateway. What route-table-has-internet-route detects."
  value       = module.network.public_route_table_id
}

output "private_route_table_id" {
  description = "Route table with a local route only — no internet route, no NAT gateway."
  value       = module.network.private_route_table_id
}

output "internet_gateway_id" {
  description = "The internet gateway. Required for route-table-has-internet-route to fire — the normalizer rejects nat-/vgw-/vpce- targets."
  value       = module.network.internet_gateway_id
}

output "public_network_acl_id" {
  description = "The intentionally permissive NACL (ALLOW ingress 0.0.0.0/0) on the public subnet."
  value       = module.network.public_network_acl_id
}

output "private_network_acl_id" {
  description = "The restrictive NACL (ingress limited to the VPC CIDR) on both private subnets."
  value       = module.network.private_network_acl_id
}

output "compliant_security_group_id" {
  description = "Restrictive security group — HTTPS from within the VPC only."
  value       = module.network.compliant_security_group_id
}

output "noncompliant_security_group_id" {
  description = "Security group with SSH open to 0.0.0.0/0, attached to the non-compliant instance."
  value       = module.network.noncompliant_security_group_id
}

output "chained_to_open_security_group_id" {
  description = "Security group whose own rules are restrictive but that references (ALLOWS) the wide-open group — the only source of the SG->SG edge."
  value       = module.network.chained_to_open_security_group_id
}

output "database_security_group_id" {
  description = "Security group for RDS — PostgreSQL from within the VPC only."
  value       = module.network.database_security_group_id
}

# ---------------------------------------------------------------------
# COMPUTE
# ---------------------------------------------------------------------

output "compliant_ec2_instance_id" {
  description = "Hardened EC2 instance — private subnet, no public IP, IMDSv2 required, encrypted root volume, instance profile attached."
  value       = module.compute.compliant_instance_id
}

output "noncompliant_ec2_instance_id" {
  description = "Soft EC2 instance — public subnet, public IP, IMDSv1 allowed, unencrypted root volume, no instance profile."
  value       = module.compute.noncompliant_instance_id
}

# ---------------------------------------------------------------------
# DATABASE
# ---------------------------------------------------------------------

output "rds_instance_id" {
  description = "RDS instance identifier."
  value       = module.database.rds_instance_id
}

output "rds_instance_arn" {
  description = "RDS instance ARN — the resource id the collector actually records (normalizers/rds.py uses DBInstanceArn, not the identifier)."
  value       = module.database.rds_instance_arn
}

output "rds_subnet_group_id" {
  description = "DB subnet group spanning the two private subnets."
  value       = module.database.rds_subnet_group_id
}

output "rds_endpoint" {
  description = "RDS connection endpoint. Sensitive: paired with the master password it forms usable credentials."
  value       = module.database.rds_endpoint
  sensitive   = true
}

output "rds_master_password" {
  description = "Generated RDS master password. Sensitive — a real credential, present in Terraform state."
  value       = module.database.rds_master_password
  sensitive   = true
}

# ---------------------------------------------------------------------
# IDENTITY
# ---------------------------------------------------------------------

output "noncompliant_iam_user_name" {
  description = "IAM user with no MFA device."
  value       = module.identity.noncompliant_user_name
}

output "noncompliant_full_admin_iam_user_name" {
  description = "IAM user with AdministratorAccess attached directly."
  value       = module.identity.noncompliant_full_admin_user_name
}

# ---------------------------------------------------------------------
# STORAGE
# ---------------------------------------------------------------------

output "compliant_bucket_name" {
  description = "The compliant S3 bucket — private, encrypted, versioned, logged."
  value       = module.storage.compliant_bucket_name
}

output "noncompliant_bucket_name" {
  description = "The intentionally non-compliant S3 bucket — public via ACL, unencrypted."
  value       = module.storage.noncompliant_bucket_name
}

output "policy_public_bucket_name" {
  description = "The S3 bucket exposed through its bucket POLICY rather than its ACL — a distinct rule."
  value       = module.storage.policy_public_bucket_name
}

# ---------------------------------------------------------------------
# ENCRYPTION
# ---------------------------------------------------------------------

output "compliant_kms_key_arn" {
  description = "KMS key with rotation enabled."
  value       = module.encryption.compliant_key_arn
}

output "noncompliant_kms_key_arn" {
  description = "KMS key with rotation disabled."
  value       = module.encryption.noncompliant_key_arn
}

output "policy_public_kms_key_arn" {
  description = "KMS key whose key policy grants access to any principal."
  value       = module.encryption.policy_public_key_arn
}

# ---------------------------------------------------------------------
# AUDIT
# ---------------------------------------------------------------------

output "cloudtrail_trail_arn" {
  description = "Multi-region CloudTrail trail with log validation, writing to a versioned non-public bucket. Source of the cloudtrail --ACCESSES--> s3_bucket edge."
  value       = module.audit.trail_arn
}
