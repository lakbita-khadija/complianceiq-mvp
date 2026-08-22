# Azure `identity` module

Entra principals and Azure RBAC — the capability STEP 8C implemented.

## Why this module exists

`RoleAssignmentCollector` and `RoleDefinitionCollector` read this, and
it is the source of four of the five Azure graph relationships.

## Resources

| Resource | Billable |
|---|---|
| `azurerm_user_assigned_identity` | **no** |
| `azurerm_role_assignment` × 1–2 | **no** |
| `azurerm_role_definition` (Owner, Reader) | read via `data`, not created |

**Free.** The cost of this module is **blast radius, not money** — which
is exactly why no billing alert will remind you to remove it.

## Why a managed identity

Chosen over a user, a group or an app registration because it is created
deterministically by Terraform with no Entra admin consent, no directory
licence, and **no credential to store or leak**. An app registration
would need a client secret this repository has a standing rule against
creating.

## Two flags, two blast radii

| Flag | Default | Creates | Reach |
|---|---|---|---|
| *(module present)* | — | identity + **Reader @ resource group** | read-only, one RG |
| `enable_privileged_assignment` | `false` | **Owner @ subscription** | anything in the subscription |

The privileged assignment is the **only** way to exercise
`azure-privileged-role-assigned-at-subscription-scope` — that rule needs
an unrestricted role AND subscription scope, and nothing narrower
reproduces it. It stays available behind a deliberate, separate yes.

Never enable it in a subscription you are not willing to expose.

## Relationships produced

```
azure_role_assignment --ATTACHED_TO--> azure_principal
azure_role_assignment --ATTACHED_TO--> azure_role_definition
azure_role_assignment --ALLOWS-------> scope   (resource group / subscription)
```

All three are **informational**, never traversable. RBAC proves
permission, not reachability.

## Scenarios

| Fixture | Rule | Expected |
|---|---|---|
| Reader @ resource group | `azure-privileged-role-assigned-at-subscription-scope` | PASS |
| Owner @ subscription | same | FAIL (opt-in only) |

## Cleanup caution

Deleting a managed identity does **not** always remove its role
assignments — Azure can leave an orphan pointing at a dead object id.
That orphan is a real-world instance of the unenumerated-principal case
STEP 8C reports as INDETERMINATE. Pass the same flags to `destroy` as to
`apply`, then verify with `az role assignment list`.
