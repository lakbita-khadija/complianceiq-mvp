# The actual deployable root for the ComplianceIQ Azure test
# environment. `terraform/azure/` (one level up) is a reusable module
# composing the five test-resource modules; this file is what you
# actually `terraform init`/`apply` from.

terraform {
  required_version = ">= 1.5"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 3.100"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # No backend block: this test environment intentionally uses local
  # state (see ../../README.md, "State"). For anything longer-lived
  # than a demo, configure a remote backend here — never commit
  # terraform.tfstate either way (see the .gitignore at the repository
  # root).
}

module "compliance_test_environment" {
  source = "../../"

  environment          = var.environment
  location             = var.location
  tenant_id            = var.tenant_id
  name_prefix          = var.name_prefix
  storage_name_prefix  = var.storage_name_prefix
  admin_ssh_public_key = var.admin_ssh_public_key

  # STEP 9 (defect D1). These existed on the inner module but were
  # never declared or forwarded here — the root you actually apply — so
  # the STEP 8C RBAC fixture could not be created by the documented
  # procedure at all. Pure wiring; no behaviour of the fixture changed.
  enable_identity_rbac_fixture   = var.enable_identity_rbac_fixture
  enable_privileged_rbac_fixture = var.enable_privileged_rbac_fixture
}

output "subscription_id" {
  value = module.compliance_test_environment.subscription_id
}

output "resource_group_name" {
  value = module.compliance_test_environment.resource_group_name
}

output "compliant_storage_account_id" {
  value = module.compliance_test_environment.compliant_storage_account_id
}

output "noncompliant_storage_account_id" {
  value = module.compliance_test_environment.noncompliant_storage_account_id
}

output "audit_logs_storage_account_id" {
  value = module.compliance_test_environment.audit_logs_storage_account_id
}

output "compliant_nsg_id" {
  value = module.compliance_test_environment.compliant_nsg_id
}

output "noncompliant_nsg_id" {
  value = module.compliance_test_environment.noncompliant_nsg_id
}

output "compliant_vm_id" {
  value = module.compliance_test_environment.compliant_vm_id
}

output "noncompliant_vm_id" {
  value = module.compliance_test_environment.noncompliant_vm_id
}

output "compliant_key_vault_id" {
  value = module.compliance_test_environment.compliant_key_vault_id
}

output "noncompliant_key_vault_id" {
  value = module.compliance_test_environment.noncompliant_key_vault_id
}

output "activity_log_setting_id" {
  value = module.compliance_test_environment.activity_log_setting_id
}

# --- STEP 9: Azure identity / RBAC fixture outputs.
#
# All null unless the fixture is enabled, so a plan without it still
# applies cleanly and the absence is visible rather than an error.

output "identity_principal_id" {
  description = "Entra object id of the test managed identity — the principal identity the scanner records."
  value       = module.compliance_test_environment.identity_principal_id
}

output "identity_principal_resource_id" {
  description = "ARM resource id of the managed identity itself. Distinct from the Entra object id above."
  value       = module.compliance_test_environment.identity_principal_resource_id
}

output "identity_benign_role_assignment_id" {
  description = "COMPLIANT case: Reader at resource-group scope. The privileged-role rule must NOT fire on this."
  value       = module.compliance_test_environment.identity_benign_role_assignment_id
}

output "identity_benign_role_definition_id" {
  description = "Resource id of the Reader role definition."
  value       = module.compliance_test_environment.identity_benign_role_definition_id
}

output "identity_benign_scope" {
  description = "Scope of the compliant assignment — the test resource group."
  value       = module.compliance_test_environment.identity_benign_scope
}

output "identity_role_assignment_id" {
  description = "PRIVILEGED case: Owner at subscription scope. Null unless enable_privileged_rbac_fixture is true."
  value       = module.compliance_test_environment.identity_role_assignment_id
}

output "identity_role_definition_id" {
  description = "Resource id of the Owner role definition. Null unless the privileged fixture is enabled."
  value       = module.compliance_test_environment.identity_role_definition_id
}

output "identity_assignment_scope" {
  description = "Scope of the privileged assignment. Null unless the privileged fixture is enabled."
  value       = module.compliance_test_environment.identity_assignment_scope
}

output "identity_privileged_assignment_enabled" {
  description = "Whether the subscription-scope Owner assignment exists, stated directly rather than inferred from a null id."
  value       = module.compliance_test_environment.identity_privileged_assignment_enabled
}
