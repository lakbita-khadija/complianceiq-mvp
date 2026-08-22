# Every id a live scan needs to attribute a finding to this fixture.
#
# None is marked `sensitive`: an AWS resource id is not a secret, it
# appears in every console URL and in the scan output itself, and
# marking it sensitive would hide it from `terraform output` and break
# the integration harness that reads these values.

output "vpc_id" {
  description = "The dedicated non-default test VPC."
  value       = aws_vpc.test.id
}

output "vpc_cidr" {
  description = "CIDR of the test VPC."
  value       = aws_vpc.test.cidr_block
}

output "public_subnet_id" {
  description = "Public subnet — auto-assigns public IPs, routed to the internet gateway."
  value       = aws_subnet.public.id
}

output "private_subnet_id" {
  description = "First private subnet — holds the compliant EC2 instance."
  value       = aws_subnet.private_a.id
}

output "private_subnet_b_id" {
  description = "Second private subnet — exists only to satisfy the RDS multi-AZ subnet group requirement."
  value       = aws_subnet.private_b.id
}

output "private_subnet_ids" {
  description = "Both private subnets, for the RDS DB subnet group."
  value       = [aws_subnet.private_a.id, aws_subnet.private_b.id]
}

output "public_route_table_id" {
  description = "Route table with a default route to the internet gateway."
  value       = aws_route_table.public.id
}

output "private_route_table_id" {
  description = "Route table with a local route only — no internet route, no NAT gateway."
  value       = aws_route_table.private.id
}

output "internet_gateway_id" {
  description = "The internet gateway the public route table targets."
  value       = aws_internet_gateway.test.id
}

output "public_network_acl_id" {
  description = "The intentionally permissive NACL (ALLOW ingress from 0.0.0.0/0) guarding the public subnet."
  value       = aws_network_acl.public.id
}

output "private_network_acl_id" {
  description = "The restrictive NACL (ingress limited to the VPC CIDR) guarding both private subnets."
  value       = aws_network_acl.private.id
}

output "compliant_security_group_id" {
  description = "Restrictive security group in the test VPC — HTTPS from within the VPC only."
  value       = aws_security_group.compliant.id
}

output "noncompliant_security_group_id" {
  description = "Security group in the test VPC with SSH open to 0.0.0.0/0."
  value       = aws_security_group.noncompliant.id
}

output "database_security_group_id" {
  description = "Security group for RDS — PostgreSQL from within the VPC only."
  value       = aws_security_group.database.id
}

output "chained_to_open_security_group_id" {
  description = "Security group whose own rules are restrictive but that references (ALLOWS) the wide-open group — the only source of the SG->SG edge."
  value       = aws_security_group.chained_to_open.id
}
