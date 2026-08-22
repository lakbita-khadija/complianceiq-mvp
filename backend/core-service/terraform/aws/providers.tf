provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "ComplianceIQ"
      Environment = var.environment
      # Deliberately the exact string the STEP 9 brief specifies, so a
      # console or Cost Explorer filter on Purpose=complianceiq-test
      # finds every resource this environment created — including the
      # billable EC2 and RDS instances. The longer prose that used to
      # sit here read better and filtered worse.
      Purpose   = "complianceiq-test"
      ManagedBy = "terraform"
      TenantId  = var.tenant_id
    }
  }
}
