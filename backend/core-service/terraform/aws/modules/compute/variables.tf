variable "name_prefix" {
  description = "Prefix applied to every resource name created by this module."
  type        = string
}

variable "compliant_security_group_id" {
  description = "The restrictive security group (from the `network` module) to attach to the compliant instance."
  type        = string
}

variable "noncompliant_security_group_id" {
  description = "The security group with SSH open to 0.0.0.0/0 (from the `network` module) to attach to the non-compliant instance — also exercises the ec2-instance-attached-to-open-security-group relationship rule."
  type        = string
}

variable "compliant_subnet_id" {
  description = <<-EOT
    PRIVATE subnet (from the `network` module) for the compliant instance.
    Explicit rather than discovered: a `data.aws_subnets.default` lookup
    made every network finding a statement about the account rather
    than about this fixture.
  EOT
  type        = string
}

variable "noncompliant_subnet_id" {
  description = <<-EOT
    PUBLIC subnet (from the `network` module) for the non-compliant
    instance. Pairing a public IP with an internet-routed subnet is what
    makes `ec2-instance-in-internet-routed-subnet-with-public-ip` fire —
    the rule traverses instance -> subnet -> route table, so the subnet
    must be one this fixture controls.
  EOT
  type        = string
}
