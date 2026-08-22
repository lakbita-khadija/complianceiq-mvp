output "rds_instance_id" {
  description = "RDS instance identifier."
  value       = aws_db_instance.compliant.identifier
}

output "rds_instance_arn" {
  description = "RDS instance ARN — this is the resource id the collector records (normalizers/rds.py uses DBInstanceArn, not the identifier)."
  value       = aws_db_instance.compliant.arn
}

output "rds_subnet_group_id" {
  description = "DB subnet group holding the two private subnets."
  value       = aws_db_subnet_group.test.id
}

output "rds_endpoint" {
  description = <<-EOT
    Connection endpoint. Marked sensitive not because a hostname is
    secret, but because it is the one output that pairs with the
    generated master password to form usable credentials, and it should
    not land in CI logs by accident.
  EOT
  value       = aws_db_instance.compliant.endpoint
  sensitive   = true
}

output "rds_master_password" {
  description = "Generated master password. Sensitive — it is a real credential and exists in Terraform state."
  value       = random_password.master.result
  sensitive   = true
}
