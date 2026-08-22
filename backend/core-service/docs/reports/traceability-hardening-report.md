# Traceability hardening + primary mapping correction

Eight phases, executed in the order specified. Two commits: the three
independent defects first (`5f5fd49`), then the primary corrections on
top (`6586b2c`), so the corrections are revertable without losing the
fixes they depend on.

---

## 1. Corrected primary mappings — 13 of 77 rules

### Cluster 2 — `A.5.17` ↔ `A.8.5` were inverted, in both directions

ISO/IEC 27001:2022 separates authentication *information* (A.5.17 — the
secret, its allocation and management) from secure *authentication*
(A.8.5 — the technology and procedure proving identity, where MFA
lives). The catalog had both halves backwards at once, which is why five
mapping batches passed over it: each rule looked individually plausible.

| Rule | Old | New | Version |
|---|---|---|---|
| `iam-root-account-mfa-disabled` | A.5.17 | **A.8.5** | 1.0.0 → 1.1.0 |
| `iam-user-mfa-disabled` | A.5.17 | **A.8.5** | 1.1.0 → 1.2.0 |
| `iam-user-access-key-without-mfa` | A.5.17 | **A.8.5** | 1.0.0 → 1.1.0 |
| `iam-user-multiple-active-access-keys` | A.8.5 | **A.5.17** | 1.0.0 → 1.1.0 |

The four password-policy rules on A.5.17 are correct and were left
alone — they genuinely concern management of authentication information.

### Cluster 1 — nine public-access rules on the cryptography control

Each reads a public-reachability setting, evaluates nothing
cryptographic, and would emit an identical finding on a fully encrypted
resource.

| Rule | Old | New | Version |
|---|---|---|---|
| `s3-bucket-public` | A.8.24 | **A.8.3** | 1.1.0 → 1.2.0 |
| `s3-bucket-public-access-block-disabled` | A.8.24 | **A.8.3** | 1.0.0 → 1.1.0 |
| `s3-bucket-policy-allows-public-access` | A.8.24 | **A.8.3** | 1.0.0 → 1.1.0 |
| `s3-bucket-publicly-exposed` | A.8.24 | **A.8.3** | 1.0.0 → 1.1.0 |
| `kms-key-policy-allows-public-access` | A.8.24 | **A.8.3** | 1.0.0 → 1.1.0 |
| `cloudtrail-logs-to-public-bucket` | A.8.24 | **A.8.3** | 1.0.0 → 1.1.0 |
| `azure-storage-account-allows-blob-public-access` | A.8.24 | **A.8.3** | 1.0.0 → 1.1.0 |
| `azure-storage-account-publicly-reachable` | A.8.24 | **A.8.3** | 1.0.0 → 1.1.0 |
| `azure-activity-log-exports-to-publicly-exposed-storage` | A.8.24 | **A.8.3** | 1.0.0 → 1.1.0 |

`kms-key-policy-allows-public-access` is the clearest case: it sits in
the `encryption` domain and cited the cryptography control, but what it
reads is a **resource policy**. The key's cryptography is fine; its
authorization is not.

### Not a sweep — 10 rules keep `A.8.24`

All ten read a genuinely cryptographic setting. A blanket
`A.8.24 → A.8.3` replace would have been far easier and would have
broken every one, so the list is now pinned by name in
`test_the_genuinely_cryptographic_rules_kept_a_8_24`:

`azure-storage-account-https-not-enforced` ·
`azure-storage-account-infrastructure-encryption-disabled` ·
`azure-storage-account-weak-tls-version` ·
`cloudtrail-not-encrypted-with-kms` ·
`ec2-instance-root-volume-not-encrypted` ·
`kms-key-not-customer-managed` · `kms-key-pending-deletion` ·
`kms-key-rotation-disabled` · `rds-storage-not-encrypted` ·
`s3-bucket-not-encrypted`

### Deliberately **not** corrected — `ec2-instance-imds-v1-allowed`

`A.8.20 Networks security` is a poor fit: IMDSv1 changes nothing about
the instance's network posture. What it does is serve the role's
temporary credentials without a bound session token, so an SSRF in an
application on the host can read them. The object is the credential.

Three controls were defensible and the audit established none:

| Candidate | For | Against |
|---|---|---|
| `A.5.17` Authentication information | the credential *is* authentication information | reads mainly on allocation by a process, not on a retrieval interface |
| `A.8.2` Privileged access rights | the role is usually privileged | the rule never reads the role's permissions — a read-only role trips it identically |
| `A.8.9` Configuration management | it is a hardening baseline | true of most rules here; weak discriminator |

Left as-is with the reasoning written above the rule, and its primary
stays `unresolved` so it does not present as reviewed. Resolving it is a
catalog-wide taxonomy decision about credential-exposure findings, not a
per-rule one.

### Every corrected primary is now `verified`, not merely changed

A correction with no provenance is the same unfalsifiable claim the
status vocabulary exists to prevent, with a better control id. Each
corrected rule carries a restating secondary the catalog merges; four
rules that had **no** `framework_mappings` at all gained one.

*(Correction to the earlier audit: it said 7 of the 9 Cluster 1 rules
already carried `A.8.3`. The real number was **2** — `s3-bucket-public`
and `azure-storage-account-allows-blob-public-access`. Seven needed new
provenance written, not promoted.)*

---

## 2. Findings affected

**No finding identity changed.** `logical_finding_id` is
`tenant:account:resource:rule` — no control, no framework, no version.
Verified by rebuilding each rule as it stood pre-correction, running
both through the real evaluator, and asserting the ids are byte-identical
while `control_id` and `rule_version` differ.

| Consequence | Effect |
|---|---|
| Lifecycle history | **unchanged** — same logical id, so one continuing issue, not 13 resolved + 13 discovered |
| Framework compliance scores | **unchanged** — scored on `framework`, not `control_id`; all 13 stay `iso_27001` |
| Domain scores | changed for 2 rules — see D1 below |
| Stored historical rows | keep their original `control_id` and `rule_version`; nothing rewritten |
| API queries | unaffected — `control_id` is not a filter, sort key, or index |

---

## 3. Phases 1–4: the three independent defects

### D1 — two rules' findings never reached the AI Service

`azure-privileged-role-assigned-at-subscription-scope` (**high**) and
`rds-automated-backups-disabled` carried `domain` values outside the
boundary's closed `RiskDomain`. Translation raised; the list route
answered with a bare `continue`. A subscription-wide privilege finding
arrived as *absent* — which the AI Service cannot distinguish from "no
such risk exists".

Fixed in three places, because any one alone leaves a hole:

1. **The two refusals are now distinct exception types.**
   `InconclusiveFinding` = the Core correctly declining to decide, which
   the contract defines as omitted. `UnmappableVocabulary` = a real
   determinate finding that cannot cross. Treating them alike is what
   made the loss silent.
2. **The list route skips only the former.** The latter is a **409**
   naming the finding and rule, plus a structured log line — consistent
   with what the detail route already returned.
3. **Both rules re-tagged** (`identity`→`iam`, `resilience`→`storage`).
   Each was the *sole* user of its value, which is how the mistake
   survived review. Widening the enum instead would only move the
   rejection to the AI Service, which validates against its own copy.

A guard test now rejects any rule whose `domain` or `framework` the
boundary cannot carry, at authoring time. **Trade-off stated:**
`resilience` was the more precise label and was given up to keep the
finding visible; if the AI Service adds it, retagging back is one line.

### D3 — verified provenance was dropped on the way to storage

The rule snapshot mapper hand-wrote `{framework, control, status}`,
discarding `version`, `provenance` and `rationale` — the entire
evidentiary basis of a `verified` mapping, keeping the claim and losing
the proof. Same defect shape as the API's hardcoded status `Literal`.

Serialization moved onto the model (`to_payload`/`from_payload`), derived
from one tuple of field names, so a seventh field cannot be added and
silently not stored. The round trip **cannot downgrade evidence**: a row
claiming `verified` with no provenance raises on read rather than
rebuilding as an unfalsifiable claim. Legacy three-field rows read back
as `None`, never an invented default.

**Where mappings deliberately stop.** They reach no `Finding`, no API
response, no AI payload — and should not. The frozen 11-field contract
will not gain fields, and denormalising kilobytes of provenance onto
every finding row is what `rule_versions` exists to avoid. The chain is
**by reference**: `Finding` carries `rule_id`, which resolves to the
catalog entry carrying the provenance. A test proves that hop works for
all 77 rules.

### D4 — published contract docs were a version behind

Both documents the AI engineer builds against said `status` was
three-valued; it has been four since migration `0005`. A consumer
following them would have written an exhaustive three-branch match and
hit an unhandled `unknown`. Updated with the cause of each inconclusive
status and the fact that neither reaches `/ai-contract`, then pinned by
test — matched narrowly against claims about **`status`**, since the rule
engine really *is* three-valued and the external status really *is*
two-valued.

### Phase 4 — SOC 2 had two spellings

Core said `soc2` in 21 rule files; the AI contract publishes `soc_2`.
Both internally consistent, which is why nothing failed — no rule makes
SOC 2 primary, and only the primary crosses. The first one that did
would have been rejected at the boundary.

**Canonical: `soc_2`** — the value with external consumers, and the one
matching the convention every other identifier follows (`iso_27001`,
`nist_csf`, `loi_05_20`: body, separator, designator). `nist_csf` and
`nist_800_53` remain strictly distinct, now with a test asserting their
control-id *shapes* are mutually exclusive, so a paste into the wrong
framework fails on shape alone.

---

## 4. API contract changes

| Change | Breaking? |
|---|---|
| `/findings/ai-contract` list returns **409** on an untranslatable finding instead of silently omitting it | Behavioural. Previously the failure was invisible; now it is loud. Unreachable for shipped rules after the re-tag. |
| Inconclusive findings still omitted from that list | unchanged |
| Two rules' `domain` changed (`identity`→`iam`, `resilience`→`storage`) | affects `?domain=` filtering and DOMAIN-scope scores for those rules |
| 13 rules' `control_id` changed | see §2 — no structural break |
| `status` documentation now states four values | corrects a doc that was wrong |

**No schema change. No migration. No new endpoint or field.**

---

## 5. Persistence changes

Exactly one, and it is to a table nothing writes yet: `rule_versions`
rows now carry all six mapping fields instead of three
(`infrastructure/persistence/postgres/mappers/mappers.py`).

`finding_snapshots` is untouched — no column added, no row rewritten.
Historical findings keep the `control_id` and `rule_version` they were
written with, which is the point of §6.

---

## 6. Historical traceability strategy

**Chosen: the mechanism that already existed.** `Rule.version` →
`Finding.rule_version` → persisted per finding row, and **not** part of
`logical_finding_id`. Bumping it on each corrected rule marks the audit
boundary for free.

| Requirement | How it is met |
|---|---|
| Distinguish previous from current citation | `rule_version` differs across the boundary; the pair `(rule_version, control_id)` is the citation as of that scan |
| Do not break Finding identity | `control_id` and `rule_version` are absent from `logical_finding_id`; asserted by test |
| Minimal | no schema change, no migration, no backfill, no new versioning concept |

Rejected alternatives: a `previous_control_id` column (denormalises a
rule-scoped fact onto every finding row); a backfill rewriting historical
`control_id` (destroys the record of what was actually cited at the
time); a separate citation-history table (a large versioning system for
one event).

**A version bump has to keep meaning something.** A test asserts no
unrelated rule was bumped — `ec2-instance-imds-v1-allowed` is the
control case: reviewed, left alone, still `1.0.0`. Without that, a
consumer could no longer read "version changed" as "the citation may
have changed".

---

## 7. Tests added — 66 new, across 7 files

| File | # | Proves |
|---|---:|---|
| `tests/api/test_ai_contract_finding_loss.py` | 13 | both once-lost findings reach the plain, list and detail routes; the page carries every finding it counts; a vocabulary failure is a loud 409 naming the finding; inconclusive is still quietly omitted |
| `tests/unit/contracts/test_catalog_vocabulary_guard.py` | 4 | no shipped rule uses a `domain`/`framework` the boundary cannot carry; the two lost rules pinned by name; a singleton domain is flagged |
| `tests/unit/domain/test_mapping_serialization.py` | 9 | all six fields survive; JSON round trip is lossless; the field list is derived from the dataclass; a stripped `verified` mapping raises on read; legacy rows read back honestly |
| `tests/unit/infrastructure/test_rule_snapshot_provenance.py` | 7 | 50+ verified mappings reach a row with provenance intact, over the real catalog; `Finding.rule_id` → provenance resolves for all 77 rules; the AI contract still has exactly 11 fields |
| `tests/api/test_status_documentation_matches_code.py` | 11 | every `FindingStatus` value is named in both docs; no wrong cardinality claim about `status`; no retired value advertised; the split is explained |
| `tests/unit/contracts/test_canonical_framework_identifiers.py` | 11 | one SOC 2 spelling everywhere; `nist_csf` ≠ `nist_800_53` by id, control set and shape; catalog and wire vocabularies cannot diverge in spelling |
| `tests/unit/application/test_citation_correction_traceability.py` | 11 | corrected control reaches the Finding; `rule_version` rides along; identity byte-identical before/after; lifecycle survives; all 13 bumped, nothing else bumped |

### Four existing tests were re-decided, not edited to pass

| Test | Was | Now |
|---|---|---|
| `test_each_mapped_rule_kept_its_primary_framework_and_control` | froze 5 primaries | a **ledger** of old → new for all 13 corrections plus rules reviewed and left alone; accidental changes still fail, deliberate ones must be written down |
| `test_an_unaudited_primary_is_unresolved_not_verified` | asserted `s3-bucket-public` stays A.8.24/unresolved | split: corrected primaries must be `verified` **with provenance**; the IMDS rule must stay `unresolved` |
| `test_a_secondary_naming_a_different_control_stays_separate` | A.5.17 primary, A.8.5 secondary | inverted, with the property (two controls, two entries, one primary) unchanged |
| `test_the_report_does_not_claim_nist_csf_coverage` | `soc2` in the tier row | `soc_2` |

---

## 8. Test results

```
2290 passed, 78 skipped, 0 failed
ruff check .                                    All checks passed!
mypy (project interpreter, 197 source files)    Success: no issues found
```

Baseline before this work: 2220 passed. **+70**, zero weakened, zero
deleted. Skips are the credential-gated cloud integration suites.

Rule count unchanged at **77**; rule evaluation behaviour unchanged —
`tests/unit/rules` and `tests/conformance` pass unmodified (118 tests).

Coverage after (measured):

| Framework | Version | Controls | Verified | Coverage |
|---|---|---:|---:|---:|
| `cis_aws` | 1.5.0 | 12 | 13 | 100% |
| `cis_aws` | unversioned | 8 | 0 | 0% |
| `cis_azure` | unversioned | 10 | 0 | 0% |
| `iso_27001` | 2022 | 9 | 35 | 100% |
| `nist_800_53` | Rev. 5 | 8 | 17 | 100% |
| `nist_csf` | 2.0 | 7 | 20 | 85.7% |
| `soc_2` | 2017 | 6 | 20 | 100% |

`iso_27001` verified mappings rose 25 → 35 as the corrections added
restating secondaries. Control count holds at 9: `A.8.3` and `A.8.5` were
already referenced as secondaries, so promoting them moved no
denominator.

---

## 9. Constraints observed

- RAG JSON corpus **not modified**, not read.
- AI business logic **not modified**. `contracts/ai_service/` changes are
  Core-side: two new exception subclasses and the enum left untouched.
- No regulatory control invented. The IMDS rule was left unresolved
  precisely because no correct control could be established.
- **Not pushed.** Two commits local on
  `claude/complianceiq-phase-1-domain-hdsj3c`: `5f5fd49`, `6586b2c`.

## 10. Open items

1. **`ec2-instance-imds-v1-allowed`** — needs a catalog-wide decision on
   how credential-exposure findings are classified.
2. **`resilience` as a risk domain** — given up to keep a finding
   visible; worth raising with the AI Service if the distinction matters.
3. **`rule_versions` is still never written.** The mapper is correct now;
   nothing calls it. Wiring it requires threading the rule catalog
   through `PersistScanResult`, which is a larger change than this brief
   covered.
4. **Historical rows keep their original citation**, by design. If an
   export spanning the correction must present one citation, that is a
   product decision about which — not a bug to fix silently.
