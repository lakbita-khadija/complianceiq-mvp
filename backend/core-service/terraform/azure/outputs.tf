output "subscription_id" {
  description = "The subscription this environment was deployed into — what the scanner reports as account_id."
  value       = data.azurerm_client_config.current.subscription_id
}

output "resource_group_name" {
  description = "The resource group holding every resource in this environment."
  value       = azurerm_resource_group.test.name
}

output "compliant_storage_account_id" {
  description = "The compliant storage account — HTTPS enforced, no anonymous access, TLS 1.2, default-deny firewall."
  value       = module.storage.compliant_storage_account_id
}

output "noncompliant_storage_account_id" {
  description = "The intentionally non-compliant storage account — anonymous blob access, plaintext HTTP, TLS 1.0."
  value       = module.storage.noncompliant_storage_account_id
}

output "audit_logs_storage_account_id" {
  description = "The private storage account the Activity Log is exported to."
  value       = module.storage.audit_logs_storage_account_id
}

output "compliant_nsg_id" {
  description = "The restrictive network security group."
  value       = module.network.compliant_nsg_id
}

output "noncompliant_nsg_id" {
  description = "The network security group with SSH and RDP open to the internet."
  value       = module.network.noncompliant_nsg_id
}

output "compliant_vm_id" {
  description = "The hardened VM — no public IP, managed identity, restrictive NSG."
  value       = module.compute.compliant_vm_id
}

output "noncompliant_vm_id" {
  description = "The soft VM — public IP, no managed identity, internet-open NSG."
  value       = module.compute.noncompliant_vm_id
}

output "compliant_key_vault_id" {
  description = "The compliant Key Vault — RBAC, private access, default-deny firewall."
  value       = module.key_vault.compliant_key_vault_id
}

output "noncompliant_key_vault_id" {
  description = "The intentionally non-compliant Key Vault — legacy access policies, public access, default-allow firewall."
  value       = module.key_vault.noncompliant_key_vault_id
}

output "activity_log_setting_id" {
  description = "The subscription Activity Log diagnostic setting."
  value       = module.monitor.activity_log_setting_id
}

# --- STEP 8C identity fixture.
#
# Null when `enable_identity_rbac_fixture` is false, so a plan without
# the fixture still applies cleanly and the absence is visible rather
# than an error.

output "identity_principal_id" {
  description = "Entra object id of the test managed identity, or null when the fixture is disabled."
  value       = try(module.identity[0].principal_id, null)
}

output "identity_role_assignment_id" {
  description = "Resource id of the privileged (Owner at subscription scope) role assignment, or null when the fixture is disabled."
  value       = try(module.identity[0].role_assignment_id, null)
}

output "identity_role_definition_id" {
  description = "Resource id of the Owner role definition, or null when the fixture is disabled."
  value       = try(module.identity[0].role_definition_id, null)
}

output "identity_assignment_scope" {
  description = "Scope of the privileged role assignment, or null when the fixture is disabled."
  value       = try(module.identity[0].scope, null)
}

output "identity_benign_role_assignment_id" {
  description = "The COMPLIANT assignment (Reader at resource-group scope) the privileged rule must NOT fire on, or null when the fixture is disabled."
  value       = try(module.identity[0].benign_role_assignment_id, null)
}

output "identity_principal_resource_id" {
  description = "ARM resource id of the managed identity. Distinct from identity_principal_id, which is the Entra object id the scanner records."
  value       = try(module.identity[0].principal_resource_id, null)
}

output "identity_benign_role_definition_id" {
  description = "Resource id of the Reader role definition, or null when the fixture is disabled."
  value       = try(module.identity[0].benign_role_definition_id, null)
}

output "identity_benign_scope" {
  description = "Scope of the compliant assignment — the test resource group — or null when the fixture is disabled."
  value       = try(module.identity[0].benign_scope, null)
}

output "identity_privileged_assignment_enabled" {
  description = "Whether the subscription-scope Owner assignment was created. False when the fixture is disabled entirely."
  value       = try(module.identity[0].privileged_assignment_enabled, false)
}
