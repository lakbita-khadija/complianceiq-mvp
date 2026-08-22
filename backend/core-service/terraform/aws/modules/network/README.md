# AWS `network` module

The network foundation the whole AWS estate attaches to: one dedicated,
**non-default** VPC with public and private zones, explicit routing, and
every security group.

## Why this module exists

Five ComplianceIQ collectors read this capability — `VpcCollector`,
`SubnetCollector`, `RouteTableCollector`, `InternetGatewayCollector`,
`NetworkAclCollector` — plus `SecurityGroupCollector`. They are one
module because they are one thing: a network is not meaningful as six
independent pieces, and the relationships between them are most of what
the graph reasons about.

This module absorbed the former `network_test_resource`, which held only
security groups in the account's **default VPC**. Two modules both
claiming "network", one orphaned in a VPC nothing else used, was the
architecture defect this restructure fixes.

## Resources

| Resource | Count | Purpose |
|---|---|---|
| `aws_vpc` | 1 | `10.42.0.0/16`, non-default |
| `aws_subnet` | 3 | public, private A, private B (RDS two-AZ requirement) |
| `aws_route_table` | 2 | public (→ IGW), private (local only) |
| `aws_route_table_association` | 3 | **explicit** — the main-table fallback is unmodelled by the collectors |
| `aws_internet_gateway` | 1 | the only route target `route-table-has-internet-route` accepts |
| `aws_network_acl` | 2 | permissive (public) / restrictive (private) |
| `aws_security_group` | 4 | compliant, non-compliant, chained-exposure, database |

**All free.** No resource in this module carries a charge.

## Relationships produced

```
aws_vpc            --CONTAINS-->     aws_subnet
aws_route_table    --ATTACHED_TO-->  aws_subnet
aws_route_table    --CONNECTS_TO-->  aws_internet_gateway   (public only)
aws_network_acl    --PROTECTS-->     aws_subnet
internet_gateway   --ATTACHED_TO-->  aws_vpc
security_group     --ALLOWS-->       security_group         (chained group)
```

## Scenarios

| Fixture | Rule | Expected |
|---|---|---|
| public route table | `route-table-has-internet-route` | FAIL |
| private route table | same | PASS |
| public NACL | `nacl-allows-unrestricted-ingress` | FAIL |
| private NACL | same | PASS |
| public subnet | `subnet-auto-assigns-public-ip-with-internet-route` | FAIL |
| private subnets | same | PASS |
| non-compliant SG | `security-group-ssh-open-to-world` | FAIL |
| chained SG | `security-group-allows-another-open-security-group` | FAIL |
| compliant SG | the eight SG rules | PASS |

## No NAT gateway

Deliberate. It is the one expensive component of a conventional
public/private VPC, nothing under test needs egress from the private
subnet, and a local-only private route table is *exactly* the compliant
shape the rules check for.
