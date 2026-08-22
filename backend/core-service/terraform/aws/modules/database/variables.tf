variable "name_prefix" {
  description = "Prefix applied to every resource name/tag (see the root module's variable of the same name)."
  type        = string
}

variable "tags" {
  description = "Tags merged into every taggable resource, on top of the provider's default_tags."
  type        = map(string)
  default     = {}
}

variable "private_subnet_ids" {
  description = <<-EOT
    Private subnets for the DB subnet group. RDS requires at least two,
    in different availability zones. Both must be private: that is what
    makes the instance unreachable regardless of the
    `publicly_accessible` flag.
  EOT
  type        = list(string)

  validation {
    condition     = length(var.private_subnet_ids) >= 2
    error_message = "RDS requires a DB subnet group spanning at least two availability zones, so at least two private subnet ids must be supplied."
  }
}

variable "database_security_group_id" {
  description = "Security group for the instance — PostgreSQL from within the test VPC only."
  type        = string
}

variable "instance_class" {
  description = <<-EOT
    RDS instance class. `db.t4g.micro` is the cheapest class that still
    supports storage encryption, which the fixture needs in order to
    demonstrate rds-storage-not-encrypted passing.
  EOT
  type        = string
  default     = "db.t4g.micro"
}

variable "engine_version" {
  description = <<-EOT
    PostgreSQL major version. Pinned to a major rather than an exact
    patch so AWS selects the current patch level and the fixture does
    not break when a specific patch is retired.
  EOT
  type        = string
  default     = "16"
}
