variable "name_prefix" {
  description = "Prefix applied to every resource name/tag (see the root module's variable of the same name)."
  type        = string
}

variable "tags" {
  description = "Tags merged into every taggable resource, on top of the provider's default_tags."
  type        = map(string)
  default     = {}
}

variable "vpc_cidr" {
  description = <<-EOT
    CIDR for the dedicated test VPC. Deliberately unusual (10.42.0.0/16)
    so it is unlikely to collide with an existing network if this is
    applied into an account that already has one.
  EOT
  type        = string
  default     = "10.42.0.0/16"

  validation {
    condition     = can(cidrhost(var.vpc_cidr, 0))
    error_message = "vpc_cidr must be a valid IPv4 CIDR block."
  }
}

variable "public_subnet_cidr" {
  description = "CIDR for the public subnet. Must sit inside vpc_cidr."
  type        = string
  default     = "10.42.1.0/24"
}

variable "private_subnet_a_cidr" {
  description = "CIDR for the first private subnet — holds the compliant EC2 instance."
  type        = string
  default     = "10.42.10.0/24"
}

variable "private_subnet_b_cidr" {
  description = <<-EOT
    CIDR for the second private subnet. Exists only because an RDS DB
    subnet group requires subnets in at least two availability zones;
    no instance is placed here.
  EOT
  type        = string
  default     = "10.42.11.0/24"
}
