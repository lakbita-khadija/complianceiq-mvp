# AWS `storage` module

S3 buckets covering the three distinct exposure mechanisms.

## Why this module exists

`S3Collector` feeds the eight rules in `rules/aws/s3.yaml`.

## Resources

Three buckets, all free at test volumes (S3 bills per GB-month and per
request; these hold no objects).

## Scenarios

| Bucket | State | Rules |
|---|---|---|
| compliant | private, encrypted, versioned, access-logged | PASS |
| non-compliant | public **via ACL**, unencrypted | FAIL |
| policy-public | public **via bucket policy** | `s3-bucket-policy-allows-public-access` FAIL |

The ACL and bucket-policy cases are separate fixtures because they are
separate rules: a bucket can be public through either mechanism, and a
scanner that only checks one misses half the real-world cases.
