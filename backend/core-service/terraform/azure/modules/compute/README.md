# Azure `compute` module

Virtual machines.

## Why this module exists

`VirtualMachineCollector` feeds the three rules in
`rules/azure/compute.yaml`, and produces the
`azure_virtual_machine --ATTACHED_TO--> nsg` relationship.

## Resources

| Resource | Billable | Note |
|---|---|---|
| `azurerm_linux_virtual_machine` × 2 | **yes** — the largest cost in the Azure estate | smallest practical size |
| `azurerm_network_interface` × 2 | no | **VM dependency, not scanned** |
| `azurerm_virtual_network` / `azurerm_subnet` | no | **VM dependency, not scanned** |
| `azurerm_public_ip` | no when unattached; small charge when attached | **VM dependency, not scanned** |

The rows marked *VM dependency* exist because Azure cannot create a VM
without them. No ComplianceIQ collector reads them. They are not
coverage and are not counted as such.

## Relationship produced

```
azure_virtual_machine --ATTACHED_TO--> azure_network_security_group
```

## Scenarios

| | Compliant | Non-compliant |
|---|---|---|
| NSG | restrictive | open to the internet |
| Disk encryption | encryption set attached | none |

## Known limitation

`managed_disk_encryption_enabled` reports `None` rather than `False`
when no disk-encryption set is attached — Azure encrypts managed disks
by default with platform keys, so "no customer-managed encryption set"
is not "unencrypted". Pre-existing and documented in
`docs/architecture/phase-3-azure.md`.
