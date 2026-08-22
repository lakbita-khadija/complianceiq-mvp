# Azure `storage` module

Storage accounts.

## Why this module exists

`StorageAccountCollector` feeds the seven rules in
`rules/azure/storage.yaml`, and provides the destination for the
Activity Log export that `monitor` creates.

## Resources

Three `azurerm_storage_account`. **Billable** but negligible: Azure
storage bills per GB-month and per transaction, and these hold no data.

## Scenarios

| Account | State | Rules |
|---|---|---|
| compliant | HTTPS enforced, no anonymous blob access, TLS 1.2, default-deny firewall | PASS |
| non-compliant | anonymous blob access, plaintext HTTP allowed, TLS 1.0 | FAIL |
| audit-logs | private; the Activity Log export destination | PASS |

The third account is separate on purpose: the Activity Log's
`ACCESSES` edge points at it, and pointing it at a deliberately
misconfigured account would couple the monitor rules to the storage
scenarios.
