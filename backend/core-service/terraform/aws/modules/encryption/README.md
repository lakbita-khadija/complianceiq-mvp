# AWS `encryption` module

KMS keys.

## Why this module exists

`KmsCollector` feeds the four rules in `rules/aws/kms.yaml`.

## Resources

Three `aws_kms_key` + aliases.

**Billable:** KMS charges per key per month (roughly $1/key/month) plus
per-request. Three keys is a small but non-zero standing cost — the only
module here that bills when nothing is running.

## Scenarios

| Key | State | Rule |
|---|---|---|
| compliant | rotation enabled | PASS |
| non-compliant | rotation disabled | `kms-key-rotation-disabled` FAIL |
| policy-public | key policy grants any principal | `kms-key-policy-allows-public-access` FAIL |
