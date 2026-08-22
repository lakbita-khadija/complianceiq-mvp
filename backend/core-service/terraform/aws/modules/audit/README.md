# AWS `audit` module

CloudTrail and its log destination.

## Why this module exists

`CloudTrailCollector` feeds the six rules in `rules/aws/cloudtrail.yaml`,
and produces one of only three **traversable** AWS relationships.

## Resources

| Resource | Purpose |
|---|---|
| `aws_cloudtrail` | multi-region trail, log file validation enabled |
| `aws_s3_bucket` (+ versioning, encryption, public-access block, policy) | the trail's log destination |

**Billable:** the first copy of management events is free; the S3
storage is negligible at test volumes.

## Why this module creates its own bucket

Rather than reusing one from `storage`. A CloudTrail destination bucket
must be versioned, non-public and carry a specific bucket policy —
whereas `storage`'s buckets exist to be deliberately misconfigured.
Pointing a trail at one of those would couple the CloudTrail rules to
the S3 scenarios and make both harder to reason about.

## Relationship produced

```
cloudtrail --ACCESSES--> s3_bucket        (traversable)
```

## Scenarios

All six CloudTrail rules → **PASS**, including
`cloudtrail-logs-to-non-versioned-bucket` and
`cloudtrail-logs-to-public-bucket`, which traverse the `ACCESSES` edge
to inspect the destination bucket rather than the trail itself.
