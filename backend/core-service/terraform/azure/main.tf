data "azurerm_client_config" "current" {}

resource "random_string" "suffix" {
  length  = 6
  lower   = true
  upper   = false
  numeric = true
  special = false
}

# One resource group holds the whole environment, so `terraform
# destroy` (or, in the worst case, deleting the group by hand) reliably
# removes every billable resource this module creates.
resource "azurerm_resource_group" "test" {
  name     = "${var.name_prefix}-rg"
  location = var.location
}

module "storage" {
  source              = "./modules/storage"
  storage_name_prefix = var.storage_name_prefix
  location            = var.location
  resource_group_name = azurerm_resource_group.test.name
  unique_suffix       = random_string.suffix.result
}

module "network" {
  source              = "./modules/network"
  name_prefix         = var.name_prefix
  location            = var.location
  resource_group_name = azurerm_resource_group.test.name
}

module "compute" {
  source                 = "./modules/compute"
  name_prefix            = var.name_prefix
  location               = var.location
  resource_group_name    = azurerm_resource_group.test.name
  compliant_subnet_id    = module.network.compliant_subnet_id
  noncompliant_subnet_id = module.network.noncompliant_subnet_id
  admin_ssh_public_key   = var.admin_ssh_public_key
}

module "key_vault" {
  source              = "./modules/key_vault"
  name_prefix         = var.name_prefix
  location            = var.location
  resource_group_name = azurerm_resource_group.test.name
  azure_tenant_id     = data.azurerm_client_config.current.tenant_id
  unique_suffix       = random_string.suffix.result
}

module "monitor" {
  source             = "./modules/monitor"
  name_prefix        = var.name_prefix
  subscription_id    = data.azurerm_client_config.current.subscription_id
  storage_account_id = module.storage.audit_logs_storage_account_id
}

# --- STEP 8C — Azure identity / RBAC fixture.
#
# OPT-IN, and that is a safety decision rather than a stylistic one.
# This module grants **Owner on the whole subscription** to a managed
# identity. Every other module here creates resources scoped to the
# test resource group; this one reaches outside it by design, because
# subscription scope is exactly what the rule under test detects.
#
# Defaulting it on would mean someone running `terraform apply` to
# refresh the storage fixtures silently acquires a permanent
# subscription-wide Owner assignment. So it is off unless asked for.
module "identity" {
  count               = var.enable_identity_rbac_fixture ? 1 : 0
  source              = "./modules/identity"
  name_prefix         = var.name_prefix
  location            = var.location
  resource_group_name = azurerm_resource_group.test.name
  resource_group_id   = azurerm_resource_group.test.id

  # Separately gated (STEP 9). Creating the fixture gives you the
  # identity plus a Reader assignment at resource-group scope; the
  # subscription-wide Owner assignment needs this second, explicit yes.
  enable_privileged_assignment = var.enable_privileged_rbac_fixture
}
