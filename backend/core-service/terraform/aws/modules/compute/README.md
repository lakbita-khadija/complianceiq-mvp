# AWS `compute` module

The EC2 capability: one hardened instance and one deliberately soft one.

## Why this module exists

`Ec2Collector` reads instance exposure and hardening facts, and
`rules/aws/ec2.yaml` evaluates five of them. The instances are also the
only source of two graph edges.

## Resources

| Resource | Count | Billable |
|---|---|---|
| `aws_instance` | 2 (`t3.micro`) | **yes** — ~$0.01/hour each |
| `aws_iam_role` + `aws_iam_instance_profile` | 1 each | no |

The role has **zero** managed policies attached. It exists to prove the
profile-attached case and the `ASSUMES` edge, not to grant permission.

## Relationships produced

```
ec2_instance --ATTACHED_TO--> security_group
ec2_instance --ATTACHED_TO--> aws_subnet      (STEP 8A.1)
ec2_instance --ASSUMES-->     iam_role        (compliant only)
```

## Scenarios

| | Compliant | Non-compliant |
|---|---|---|
| Subnet | **private** | **public** |
| Public IP | no | yes |
| IMDS | v2 required | v1 allowed |
| Root volume | encrypted | unencrypted |
| Instance profile | attached | none |
| Security group | restrictive | SSH open to world |

The subnet placement is not cosmetic: it is what makes
`ec2-instance-in-internet-routed-subnet-with-public-ip` fire, since that
rule traverses instance → subnet → route table.

## Inputs

Subnet ids and security group ids come from the `network` module. The
security groups **must** come from the same VPC — a security group
belongs to exactly one VPC and a cross-VPC attachment fails at apply
time. That is an AWS constraint, not a style choice.

## Known limitation

If the account has "EBS encryption by default" enabled, AWS encrypts the
non-compliant root volume regardless of `encrypted = false`, and
`ec2-instance-root-volume-not-encrypted` legitimately does not fire. The
account's stronger default is working as intended.
