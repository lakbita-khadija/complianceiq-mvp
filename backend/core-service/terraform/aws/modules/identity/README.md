# AWS `identity` module

IAM users and the account-wide password policy.

## Why this module exists

`IamCollector` and `IamAccountCollector` feed the ten rules in
`rules/aws/iam.yaml`.

## Resources

| Resource | Purpose | Billable |
|---|---|---|
| `aws_iam_user` × 2 | no-MFA user; full-admin user | no |
| `aws_iam_user_policy_attachment` | attaches `AdministratorAccess` directly | no |
| `aws_iam_account_password_policy` | account-wide singleton, compliant settings | no |

Neither user has an access key or console password — they exist to have
their *configuration* read, never to authenticate.

## Scenarios

| Fixture | Rule | Expected |
|---|---|---|
| user without MFA | `iam-user-no-mfa` | FAIL |
| user with `AdministratorAccess` | `iam-user-full-admin-policy-attached` | FAIL |
| account password policy | the `iam-account-password-policy-*` family | PASS |

## Known gap

`IamRoleCollector` emits `ASSUMES` and `PUBLICLY_EXPOSED` edges from a
role's **trust policy**, and both are traversable. No fixture here
produces a publicly-assumable role, because doing so means creating a
role trusted by `"AWS": "*"` — a security decision about the host
account, not a Terraform one. Recorded in the architecture doc as a
follow-up rather than added silently.
