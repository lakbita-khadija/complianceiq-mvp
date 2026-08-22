variable "name_prefix" {
  description = "Prefix for resource names (see the root module's variable of the same name)."
  type        = string
}

variable "location" {
  description = "Azure region."
  type        = string
}

variable "resource_group_name" {
  description = "Resource group to create the managed identity in."
  type        = string
}

variable "resource_group_id" {
  description = "Full resource id of the resource group, used as the scope of the benign (control-case) role assignment."
  type        = string
}

variable "enable_privileged_assignment" {
  description = <<-EOT
    Create the Owner-at-SUBSCRIPTION-scope assignment (STEP 9).

    Separate from creating the module at all, because the two
    assignments differ by orders of magnitude in blast radius:

      * Reader at resource-group scope  — always created, read-only,
        one resource group. This is the compliant/control case.
      * Owner at subscription scope     — this flag. The managed
        identity can then modify or delete ANYTHING in the
        subscription, including the audit settings that would record
        the change and the role assignments that would revoke it.

    Only the second is needed to exercise
    `azure-privileged-role-assigned-at-subscription-scope`, and only
    the second warrants a conscious decision. Defaults to false.

    Requires Microsoft.Authorization/roleAssignments/write on the
    SUBSCRIPTION — typically Owner or User Access Administrator.
  EOT
  type        = bool
  default     = false
}
