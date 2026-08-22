# Azure `network` module

Network security groups.

## Why this module exists

`NetworkSecurityGroupCollector` feeds the seven rules in
`rules/azure/network.yaml`.

## Scope note — deliberately narrow

This module is **only** NSGs. Azure VNets, subnets, NICs and public IPs
are created by the `compute` module as *dependencies of a VM* — Azure
cannot create a VM without them — and ComplianceIQ has **no collector**
for any of them. They are infrastructure the fixture needs, not
capability under test, and they are classified that way honestly rather
than counted as coverage.

An Azure network *topology* capability (VNet/subnet/route table, the
counterpart of the AWS `network` module) does not exist in the scanner
yet. If it is implemented, this module is where it belongs.

## Resources

Two `azurerm_network_security_group`. **Free** — NSGs carry no charge.

## Scenarios

| Fixture | Rules |
|---|---|
| compliant NSG | restrictive rules → PASS |
| non-compliant NSG | SSH/RDP open to the internet → FAIL |
