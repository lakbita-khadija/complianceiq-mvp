# Azure `monitor` module

Activity Log export.

## Why this module exists

`ActivityLogSettingCollector` feeds the five rules in
`rules/azure/monitor.yaml`, and produces one of only two traversable
Azure relationships.

## Resources

One `azurerm_monitor_diagnostic_setting` on the subscription. **Free** —
the export itself carries no charge; the storage it writes to bills at
storage rates.

## Relationship produced

```
azure_activity_log_setting --ACCESSES--> azure_storage_account   (traversable)
```

The destination is the dedicated `audit-logs` account from the
`storage` module, not one of the deliberately misconfigured ones.

## Scenarios

All five monitor rules → **PASS**: the export exists, covers the
required log categories, and writes to a private account.

## Known limitation

A subscription with **no** Activity Log export produces no resource of
this type at all, so no rule fires — a per-resource rule engine cannot
report the absence of a resource. Pre-existing, documented in
`docs/architecture/phase-3-azure.md`.
