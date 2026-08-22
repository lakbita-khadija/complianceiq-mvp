# Compliance Catalog — Coverage

> **Generated from the rule catalog.** Do not edit by hand —
> run `python scripts/generate_compliance_reports.py`. Every number
> below is computed from `rules/**/*.yaml`; none is typed.

## Coverage metric

```
coverage = controls with >= 1 VERIFIED mapping
           / controls represented in the Platform Catalog
```

Deliberately strict, and worth stating why. Counting `unresolved`
mappings would let the number rise by asserting things nobody
checked — which is how a compliance product ends up selling
coverage it cannot defend in an audit. A 0% here is honest and
actionable; an inflated 80% is neither.

Note the denominator: **controls**, not rules and not findings.
Sixty-eight rules mapping to seven controls is seven controls of
coverage, not sixty-eight.

## Frameworks referenced by the rule catalog

| Framework | Version | Controls | Verified | Unresolved | Proposed | Rules mapped | Coverage |
|---|---|---:|---:|---:|---:|---:|---:|
| `cis_aws` | 1.5.0 | 12 | 13 | 0 | 0 | 13 | 100.0% |
| `cis_aws` | unversioned | 8 | 0 | 13 | 0 | 13 | 0.0% |
| `cis_azure` | unversioned | 10 | 0 | 10 | 0 | 10 | 0.0% |
| `iso_27001` | 2022 | 9 | 35 | 44 | 0 | 77 | 100.0% |
| `nist_800_53` | Rev. 5 | 8 | 17 | 0 | 0 | 17 | 100.0% |
| `nist_csf` | 2.0 | 7 | 20 | 0 | 3 | 23 | 100.0% |
| `soc_2` | 2017 | 6 | 20 | 0 | 0 | 20 | 100.0% |

## Product framework priority

The tiers as asked for, including the ones with no coverage — a
matrix that omitted them would read as *not asked* rather than
*asked, answer zero*.

| Tier | Framework | Present in Platform | Controls | Coverage |
|---|---|---|---:|---:|
| Tier 1 | ISO/IEC 27001:2022 | ✅ `iso_27001` | 9 | 100.0% |
| Tier 1 | DNSSI | ❌ **absent** | 0 | 0% |
| Tier 1 | Loi 05-20 | ❌ **absent** | 0 | 0% |
| Tier 2 | NIST CSF | ✅ `nist_csf` | 7 | 100.0% |
| Tier 3 | SOC 2 | ✅ `soc_2` | 6 | 100.0% |

**On NIST.** The catalog contains **both** `nist_800_53` and
`nist_csf`, on separate rows, because they are **not** the same
document. NIST SP 800-53 and the NIST Cybersecurity Framework have
different structures (`AC-3` versus `PR.AA-05`) and different
purposes. Counting one as the other would be a fabricated coverage
claim, so the Tier 2 row above reads `nist_csf` only — an
`nist_800_53` mapping never contributes to it, and vice versa.

## Catalog totals

- Rules in catalog: **77**
- Mappings (rule → control): **175**
- Distinct controls: **60**
- Distinct (framework, version) pairs: **7**
- Rules mapping to more than one framework: **38**
- Rules with no mapping at all: **0**
- Orphan controls (no rule): **0**
- Duplicate mappings: **0**

## Frameworks

| Id | Name | Version | Jurisdiction | Authority |
|---|---|---|---|---|
| `cis_aws` | CIS Amazon Web Services Foundations Benchmark | 1.5.0 | International | Center for Internet Security |
| `cis_aws` | CIS Amazon Web Services Foundations Benchmark | unversioned | International | Center for Internet Security |
| `cis_azure` | CIS Microsoft Azure Foundations Benchmark | unversioned | International | Center for Internet Security |
| `iso_27001` | ISO/IEC 27001 | 2022 | International | ISO/IEC |
| `nist_800_53` | NIST SP 800-53 | Rev. 5 | United States | NIST |
| `nist_csf` | NIST Cybersecurity Framework | 2.0 | United States | NIST |
| `soc_2` | SOC 2 Trust Services Criteria | 2017 | United States | AICPA |

## Controls and the rules that assess them

| Framework | Version | Control | Rules |
|---|---|---|---:|
| `cis_aws` | 1.5.0 | `1.10` | 1 |
| `cis_aws` | 1.5.0 | `1.16` | 1 |
| `cis_aws` | 1.5.0 | `1.5` | 1 |
| `cis_aws` | 1.5.0 | `2.1.1` | 1 |
| `cis_aws` | 1.5.0 | `2.1.5` | 1 |
| `cis_aws` | 1.5.0 | `2.2.1` | 1 |
| `cis_aws` | 1.5.0 | `2.3.1` | 1 |
| `cis_aws` | 1.5.0 | `2.3.3` | 2 |
| `cis_aws` | 1.5.0 | `3.1` | 1 |
| `cis_aws` | 1.5.0 | `3.8` | 1 |
| `cis_aws` | 1.5.0 | `5.2` | 1 |
| `cis_aws` | 1.5.0 | `5.3` | 1 |
| `cis_aws` | unversioned | `1.8` | 2 |
| `cis_aws` | unversioned | `2.1.3` | 1 |
| `cis_aws` | unversioned | `2.1.5` | 2 |
| `cis_aws` | unversioned | `2.3.2` | 1 |
| `cis_aws` | unversioned | `3.1` | 1 |
| `cis_aws` | unversioned | `3.2` | 1 |
| `cis_aws` | unversioned | `5.1` | 4 |
| `cis_aws` | unversioned | `5.6` | 1 |
| `cis_azure` | unversioned | `1.23` | 1 |
| `cis_azure` | unversioned | `3.1` | 1 |
| `cis_azure` | unversioned | `3.15` | 1 |
| `cis_azure` | unversioned | `3.7` | 1 |
| `cis_azure` | unversioned | `3.8` | 1 |
| `cis_azure` | unversioned | `5.1.2` | 1 |
| `cis_azure` | unversioned | `6.1` | 1 |
| `cis_azure` | unversioned | `6.2` | 1 |
| `cis_azure` | unversioned | `8.4` | 1 |
| `cis_azure` | unversioned | `8.5` | 1 |
| `iso_27001` | 2022 | `A.5.15` | 4 |
| `iso_27001` | 2022 | `A.5.17` | 8 |
| `iso_27001` | 2022 | `A.8.13` | 8 |
| `iso_27001` | 2022 | `A.8.15` | 7 |
| `iso_27001` | 2022 | `A.8.2` | 1 |
| `iso_27001` | 2022 | `A.8.20` | 29 |
| `iso_27001` | 2022 | `A.8.24` | 10 |
| `iso_27001` | 2022 | `A.8.3` | 9 |
| `iso_27001` | 2022 | `A.8.5` | 3 |
| `nist_800_53` | Rev. 5 | `AC-3` | 2 |
| `nist_800_53` | Rev. 5 | `AC-6` | 2 |
| `nist_800_53` | Rev. 5 | `AU-12` | 1 |
| `nist_800_53` | Rev. 5 | `CP-9` | 1 |
| `nist_800_53` | Rev. 5 | `IA-2` | 1 |
| `nist_800_53` | Rev. 5 | `SC-28` | 3 |
| `nist_800_53` | Rev. 5 | `SC-7` | 6 |
| `nist_800_53` | Rev. 5 | `SC-8` | 1 |
| `nist_csf` | 2.0 | `PR.AA-03` | 2 |
| `nist_csf` | 2.0 | `PR.AA-05` | 4 |
| `nist_csf` | 2.0 | `PR.DS-01` | 4 |
| `nist_csf` | 2.0 | `PR.DS-02` | 1 |
| `nist_csf` | 2.0 | `PR.DS-11` | 3 |
| `nist_csf` | 2.0 | `PR.IR-01` | 8 |
| `nist_csf` | 2.0 | `PR.PS-04` | 1 |
| `soc_2` | 2017 | `A1.2` | 1 |
| `soc_2` | 2017 | `CC6.1` | 7 |
| `soc_2` | 2017 | `CC6.3` | 2 |
| `soc_2` | 2017 | `CC6.6` | 8 |
| `soc_2` | 2017 | `CC6.7` | 1 |
| `soc_2` | 2017 | `CC7.2` | 1 |
