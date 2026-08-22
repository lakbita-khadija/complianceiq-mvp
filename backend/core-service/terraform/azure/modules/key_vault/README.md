# Azure `key_vault` module

Key Vaults.

## Why this module exists

`KeyVaultCollector` feeds the five rules in `rules/azure/keyvault.yaml`.

Named `key_vault` rather than `encryption` (the AWS KMS module's name)
deliberately: Key Vault is a distinct Azure service covering secrets,
keys and certificates, and forcing AWS vocabulary onto Azure would
misrepresent both.

## Resources

Two `azurerm_key_vault`. **Billable** per operation; effectively free at
test volumes with no keys or secrets stored.

## Scenarios

| Vault | State | Rules |
|---|---|---|
| compliant | soft delete + purge protection on, RBAC authorization, default-deny firewall | PASS |
| non-compliant | purge protection off, public network access, no firewall | FAIL |

## Destroy note

The provider is configured with `purge_soft_delete_on_destroy = true`
so `terraform destroy` actually removes these rather than leaving
soft-deleted shells that block re-applying with the same names.
Appropriate **only** because this is a disposable test environment.
