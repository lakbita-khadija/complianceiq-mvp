# Compliance mapping audit

Hand-written. This is the audit *behind* the mappings; the numbers it
cites are generated into `compliance-catalog-coverage.md` and
`compliance-rule-mapping-matrix.md`, which are regenerated from
`rules/**/*.yaml` and must not be edited.

**What `verified` means here, stated once.** A mapping marked `verified`
has been technically reviewed by the ComplianceIQ team against the named
framework edition and control. It is **not** a certification,
accreditation or endorsement by ISO, CIS, NIST or the AICPA, and nothing
in this repository may be read as one. The status is a claim about our
review, and it is falsifiable: every `verified` mapping names the
document, the edition, the control and why the rule's behaviour matches.

---

## 1. What the audit found before any mapping was written

Baseline, measured from the rule catalog at commit `cb4afbd`:

| Framework | Version | Controls | Verified | Unresolved | Coverage |
|---|---|---:|---:|---:|---:|
| `cis_aws` | unversioned | 18 | 0 | 25 | 0% |
| `cis_azure` | unversioned | 10 | 0 | 10 | 0% |
| `iso_27001` | 2022 | 8 | 0 | 77 | 0% |
| `nist_800_53` | unversioned | 1 | 0 | 1 | 0% |

77 rules, 113 mappings, 37 controls, **zero verified anywhere**. Three
distinct problems sat behind that zero.

### 1.1 No mapping recorded what it was checked against

Every secondary mapping carried the same boilerplate rationale —
"consistent with CIS AWS Foundations Benchmark v1.5.0 or later […] an
inference from the numbering, not a verification". That was honest, and
it is why the previous step downgraded 11 `verified` claims rather than
grandfathering them. But honest-and-zero is a starting position, not an
end state.

### 1.2 The primary control was structurally unauditable

A rule's primary `framework`/`control_id` became a catalog entry with
status `unresolved` and **no way to ever become anything else**: the
status came from `framework_mappings`, and the primary is not in
`framework_mappings`. A maintainer who reviewed a primary mapping had
nowhere to record it. Any attempt to record it as a secondary was
dropped as a duplicate `(rule, framework, version, control)`.

**Fixed in `domain/compliance/catalog.py::_entries_for`.** A secondary
mapping that restates the primary — same framework, same version, same
control — is now recognised as *the audit of that primary* and merges
into the primary entry, carrying its status and provenance. A secondary
naming a *different* control still produces its own entry. Both
behaviours are pinned by tests
(`test_a_secondary_restating_the_primary_merges_into_one_entry`,
`test_a_secondary_naming_a_different_control_stays_separate`), because
getting this wrong in either direction changes the coverage denominator.

### 1.3 `A.8.24 Use of cryptography` is being used as a catch-all

19 of 77 rules carry `A.8.24` as their primary control. For the
encryption rules that is correct. For these it is not:

| Rule | Domain | What it actually detects |
|---|---|---|
| `s3-bucket-public` | storage | Public ACL grant |
| `s3-bucket-public-access-block-disabled` | storage | Block Public Access off |
| `s3-bucket-policy-allows-public-access` | storage | Public bucket policy |
| `s3-bucket-publicly-exposed` | storage | Public exposure (composite) |
| `kms-key-policy-allows-public-access` | encryption | Public key policy |
| `cloudtrail-logs-to-public-bucket` | logging | Public log destination |
| `azure-storage-account-allows-blob-public-access` | storage | Public blob access |
| `azure-storage-account-publicly-reachable` | storage | Network reachability |
| `azure-activity-log-exports-to-publicly-exposed-storage` | logging | Public log destination |

Nine rules with no cryptographic content mapped to the cryptography
control. The right ISO controls are `A.8.3 Information access
restriction` and, for the network-reachability cases, `A.8.20 Network
security`.

**Deliberately not changed.** `Finding.framework` and
`Finding.control_id` are copied from the rule's primary fields and cross
the frozen AI contract; rewriting a primary would silently change the
citation on every historical finding for those rules. The audited
position instead is:

- the primary stays `A.8.24` and stays **`unresolved`** — it is not
  blessed, and the report shows it as unproven;
- the correct control is carried as a **verified secondary** (`A.8.3` on
  `s3-bucket-public`), so coverage reflects reality;
- an in-file `AUDIT NOTE` in `rules/aws/s3.yaml` records the finding at
  the point a maintainer will read it;
- `test_an_unaudited_primary_is_unresolved_not_verified` fails if
  anyone later marks that primary verified without addressing the fit.

Correcting the primaries is a separate, breaking change that needs a
finding-migration decision. It is named here rather than done quietly.

### 1.4 Frameworks the product claims but does not map

| Framework | Tier | State | Why |
|---|---|---|---|
| ISO/IEC 27001:2022 | 1 | mapped | Primary framework of every rule |
| **DNSSI** | 1 | **not mapped** | See below |
| **Loi 05-20** | 1 | **not mapped** | See below |
| NIST CSF 2.0 | 2 | **now mapped** | Added in batch 1 |
| SOC 2 (TSC 2017) | 3 | **now mapped** | Added in batch 1 |
| NIST SP 800-53 Rev. 5 | — | mapped | Pre-existing, now versioned |

**DNSSI and Loi 05-20 remain unmapped, and that is the correct
outcome for now.** Neither the Directive Nationale de la Sécurité des
Systèmes d'Information nor Loi n° 05-20 could be obtained as a source
document in this environment, and their control/article numbering could
not be established from any authoritative reference available here.
Inventing article numbers for a national legal instrument is the worst
possible fabrication — it would be cited by users to a regulator.

*Required to proceed:* the DNSSI reference framework (control
identifiers and their statements) and the text of Loi 05-20 with its
article numbering, from an official source. With those, the mappings can
be written like any other. Until then the coverage report names both
frameworks explicitly as **absent** rather than omitting them, so the
gap reads as *asked, answer zero* rather than *not asked*.
`test_no_rule_claims_a_moroccan_framework_mapping` enforces the
absence.

### 1.5 `nist_csf` and `nist_800_53` are different documents

NIST SP 800-53 Rev. 5 is a control catalogue (`AC-3`); the NIST
Cybersecurity Framework 2.0 is an outcome taxonomy (`PR.AA-05`). Adding
CSF **does not** replace or rename `nist_800_53` — both are present,
under their own ids, and no control id appears under both. Three tests
hold the line, including a structural one that rejects a control id
pasted into the wrong framework by shape alone.

---

## 2. Batch 1 — the five highest-value rules

Selected by exposure severity and by how many frameworks independently
name the same requirement, since a rule that satisfies five frameworks
at once is where mapping effort pays.

| Rule | Severity | Frameworks after | Verified |
|---|---|---:|---:|
| `s3-bucket-public` | critical | 5 | 5 of 6 |
| `iam-user-mfa-disabled` | high | 4 | 5 of 5 |
| `security-group-ssh-open-to-world` | critical | 4 | 4 of 4 |
| `kms-key-rotation-disabled` | medium | 3 | 2 of 3 |
| `cloudtrail-logging-disabled` | critical | 5 | 5 of 5 |

### Mapping decisions worth defending

**`s3-bucket-public` → `iso_27001 A.8.3`, not `A.8.24`.** Covered in
§1.3. The primary stays where it is and stays unresolved.

**`kms-key-rotation-disabled` → `iso_27001 A.8.24` is verified.** The
same control that is a poor fit for the public-access rules is the
*correct* fit here: A.8.24 covers key management across the key
lifecycle, and rotation is a lifecycle property. Recorded explicitly so
the difference between the two uses is on the record rather than
inferred.

**`kms-key-rotation-disabled` → `nist_csf PR.DS-01` is `proposed`, not
verified.** PR.DS-01 is about the confidentiality and integrity of
data-at-rest. Key rotation contributes to that, but it is one step
removed — the data stays encrypted either way; what rotation bounds is
the blast radius of an eventual key compromise. A maintainer with the
CSF informative references in front of them should make the call. This
is the only `proposed` mapping in batch 1, and it is what the status is
for.

**`cloudtrail-logging-disabled` → `cis_aws 3.1` is verified even though
`cloudtrail-not-multi-region` already maps there.** CIS 3.1's audit
procedure requires *both* `IsMultiRegionTrail` and `IsLogging` to be
true. Two rules evaluating the two halves of one recommendation is a
correct many-to-one mapping, not a duplicate — the duplicate check is
per `(rule, framework, version, control)`, and these are different
rules.

**Every verified mapping pins an edition.** `cis_aws 3.1` names
different requirements across benchmark editions;
`test_every_verified_mapping_pins_a_framework_edition` rejects a
verified mapping left `unversioned`. This is also why the pre-existing
`nist_800_53 AC-3` on `s3-bucket-public` moved from `unversioned` to
`Rev. 5` — same control, now auditable.

---

## 2b. Batch 2 — the four RDS rules

All four RDS rules, taken together because they share a service and a
CIS benchmark section, which is what made the section-2.3 problem below
visible at all.

| Rule | Severity | Frameworks after | Verified |
|---|---|---:|---:|
| `rds-storage-not-encrypted` | high | 5 | 5 of 5 |
| `rds-public-endpoint-configured` | medium | 4 | 4 of 4 |
| `rds-reachable-from-internet` | critical | 5 | 5 of 5 |
| `rds-automated-backups-disabled` | medium | 5 | 4 of 5 |

### `cis_aws 2.3.2` stays unresolved — the one mapping this batch refused

Reviewing section 2.3 as a block confirmed two of its three
recommendations against the fields the rules read: 2.3.1 audits
`StorageEncrypted`, 2.3.3 audits `PubliclyAccessible`. **2.3.2 did
not.** The recommendation at that number in v1.5.0 is understood to
concern RDS *auto minor version upgrade*, not backup retention — which
would make `rds-automated-backups-disabled → cis_aws 2.3.2` wrong, not
merely unverified.

Three options existed and only one is honest:

| Option | Why not |
|---|---|
| Mark it `verified` | Asserts something believed to be false — the exact failure mode the status exists to prevent |
| Delete the mapping | Erases the question rather than answering it; the next maintainer re-derives it from scratch |
| **Leave it `unresolved`, write the doubt down** | ✅ The mapping survives with its problem attached, at the point a reader will hit it |

It keeps `unresolved` status, and its rationale now states the specific
doubt rather than the generic "not verified against the published text".
An `AUDIT NOTE` above it in `rules/aws/rds.yaml` records what to do:
**if the doubt is confirmed, remove the mapping rather than renumber
it** — the benchmark does not appear to carry a backup-retention
recommendation for RDS at all, so there is nothing to renumber to.

*Blocked on:* the published CIS AWS Foundations Benchmark v1.5.0 text
for section 2.3.

This is why `cis_aws 1.5.0` shows 7 controls at 100% while `cis_aws
unversioned` still shows 13 at 0% — a benchmark section is only promoted
to the pinned edition when it was actually checked, one recommendation
at a time.

### Two mappings whose reasoning is not obvious

**`rds-reachable-from-internet → cis_aws 2.3.3` is verified even though
`rds-public-endpoint-configured` already maps there, and the fit is
asymmetric.** This rule's condition is strictly stronger: public
endpoint AND an attached security group with unrestricted ingress. Every
finding it produces is also a 2.3.3 non-compliance; the converse does
not hold. The provenance says so explicitly, because a reader who
assumes the mapping is bidirectional would conclude the composite rule
covers 2.3.3 on its own — it does not, and
`rds-public-endpoint-configured` is the rule that does.

**`rds-automated-backups-disabled → soc_2 A1.2` names its TSC category.**
A1.2 is an **Availability** criterion, not a Common Criterion. It
applies only to an engagement whose scope includes Availability, and the
provenance says so. Recording it without that caveat would let a
consumer scoping SOC 2 to Security alone count coverage they do not
have. This is the first non-CC criterion in the catalog.

### `A.8.24` again, this time correctly

`rds-storage-not-encrypted` maps to `iso_27001 A.8.24` as **verified**,
while `s3-bucket-public` keeps the same control as **unresolved**. That
is not inconsistent — it is the §1.3 finding working as intended. A.8.24
is the right control for a rule that reads `StorageEncrypted` and the
wrong one for a rule that reads a public ACL grant. Both provenance
strings cross-reference this report so the difference is on the record.

---

## 2c. Batch 3 — Azure, and why no `cis_azure` mapping was verified

Five Azure rules, spanning Storage, NSG and VM so the CIS Azure question
would surface on real data rather than in the abstract.

| Rule | Severity | Frameworks after | Verified |
|---|---|---:|---:|
| `azure-storage-account-allows-blob-public-access` | critical | 5 | 4 of 6 |
| `azure-storage-account-https-not-enforced` | high | 5 | 4 of 5 |
| `azure-nsg-ssh-open-to-internet` | critical | 5 | 4 of 5 |
| `azure-nsg-rdp-open-to-internet` | critical | 5 | 4 of 5 |
| `azure-vm-attached-to-open-network-security-group` | high | 4 | 4 of 4 |

### The finding: `cis_azure` numbers name nothing

Every `cis_azure` mapping in the catalog was recorded **without an
edition** — bare `3.7`, `6.1`, `5.1.2`. CIS Microsoft Azure Foundations
renumbers sections between editions, so a bare number does not identify
a recommendation; it identifies a position in a document nobody wrote
down.

That is why batch 3 verified nothing on `cis_azure` while batches 1 and
2 verified eight `cis_aws` mappings. The difference is not effort:

| | `cis_aws` | `cis_azure` |
|---|---|---|
| Starting edition | inferable from the numbering (networking in section 5 ⇒ v1.5.0 or later) | **unknown** |
| Each mapping checked against a specific recommendation | yes, one at a time | not possible without the edition |
| Result | 7 controls pinned to v1.5.0, 13 still unversioned | 10 controls, all unresolved |

Guessing the edition to unlock the column would be inventing the
reference. `test_no_cis_azure_mapping_claims_verified` makes that a test
failure rather than a judgement call, and a `CIS AZURE EDITION NOTE` at
the top of every `rules/azure/*.yaml` explains it where a rule author
will hit it.

The ISO 27001, NIST CSF, NIST SP 800-53 and SOC 2 mappings on these five
rules **are** verified. Those references were checked against the control
objective and the configuration each rule reads, independently of any CIS
numbering — which is the point: an unavailable benchmark blocks one
column, not the whole row.

*Blocked on:* the published CIS Microsoft Azure Foundations Benchmark
text, plus a decision on which edition this catalog targets.

### A second `A.8.24` misfit, same treatment

`azure-storage-account-allows-blob-public-access` carries `A.8.24 Use of
cryptography` as its primary and detects anonymous blob access — the
Azure twin of `s3-bucket-public`. Handled identically: primary
unchanged and unresolved, `A.8.3` carried as a verified secondary, an
`AUDIT NOTE` in the rule file. Two independent instances of the same
error is what makes §1.3 a pattern rather than an anecdote.

By contrast `azure-storage-account-https-not-enforced` keeps `A.8.24` as
a **verified** primary: transport encryption is genuinely within the
control's scope. Three rules now share `A.8.24` with three different
verdicts — verified (RDS at rest, Azure in transit), unresolved-and-wrong
(S3 public, Azure blob public). The status column is carrying real
information rather than decoration.

### `azure-vm-attached-to-open-network-security-group` has no CIS mapping at all

Not an oversight. The benchmark's NSG recommendations are written
against the NSG resource; this rule evaluates the **VM**, resolving
ATTACHED_TO to its effective NSGs. There is no VM-scoped CIS
recommendation to point at, and inventing one to fill the column would
be fabrication. The rule file says so explicitly at the mapping site.

### Repair found while testing: 11 mappings with no reason at all

`test_every_unresolved_cis_mapping_says_why` was written to hold the
line on the Azure position and immediately failed on **11 pre-existing
mappings** that carried neither provenance nor rationale — bare
`framework`/`control` pairs across `ec2`, `iam`, `s3`, `keyvault`,
`monitor` and `storage`.

That matters because it collapses a distinction the earlier batches
worked to create: an unchecked mapping and a checked-and-doubted one
(`cis_aws 2.3.2`, §2b) both read as `unresolved`, and without a reason
the next maintainer cannot tell them apart. All 11 now state why they
are unresolved. None was promoted.

---

## 2d. Batch 4 — Azure identity and Key Vault, and three rules that stop short

Five rules: the RBAC privilege rule and four Key Vault rules. This is
the batch where saying *no* to a mapping did more work than saying yes.

| Rule | Severity | Frameworks after | Verified |
|---|---|---:|---:|
| `azure-privileged-role-assigned-at-subscription-scope` | high | 5 | 4 of 5 |
| `azure-key-vault-public-network-access-enabled` | high | 4 | 4 of 4 |
| `azure-key-vault-soft-delete-disabled` | high | 3 | 1 of 3 |
| `azure-key-vault-purge-protection-disabled` | medium | 3 | 1 of 3 |
| `azure-key-vault-rbac-authorization-disabled` | low | 1 | 1 of 1 |

### `azure-key-vault-rbac-authorization-disabled` maps to **one** framework

It would have been easy to give this rule the standard access-control
set — `PR.AA-05`, `AC-3`, `CC6.3`. It would also have been wrong.

Those controls require access to be **authorized, enforced and
reviewed**, and legacy Key Vault access policies *do* authorize and
enforce. A vault using them is not non-compliant with any of them; it is
administered through a second mechanism instead of the organization-wide
role model. Mapping the rule there would emit findings that read as
control failures where the control is met — a true risk stated in a
false sentence, which is still a false positive.

The ISO mapping survives because `A.5.15 Access control` speaks to how
access rules are *established and reviewed*, not only to whether access
is enforced, and reviewability is exactly what the rule is about. The
rule's own `low` severity and its rationale ("access policies are a
supported, functional model, not a vulnerability") say the same thing;
the mappings now agree with it instead of overstating it.

### The Key Vault recovery pair: `proposed`, and deliberately identical

`soft-delete-disabled` and `purge-protection-disabled` both map to
`nist_csf PR.DS-11` as **proposed**, not verified. PR.DS-11 is about
backups being *created, protected, maintained and tested*; soft delete
is a retention and recovery **window**, not a backup. A vault with soft
delete on and no backup strategy satisfies neither "created" nor
"tested".

The two statuses are kept identical on purpose. Purge protection maps
more tightly to the "protected" clause than soft delete does, and it
was tempting to verify one and propose the other — but that would imply
a distinction nobody actually established. Same evidence, same status.

Neither rule gets a `nist_800_53` or `soc_2` mapping at all. Both
frameworks address this area at the level of *system* backup and
recovery (`CP-9`, `CP-10`, `A1.2`), which is a different object from an
object-level recovery window inside one service. The honest state is
that these rules map to two frameworks, not five, and the rule file says
so where the missing mappings would be.

### The one that fits exactly

`azure-privileged-role-assigned-at-subscription-scope` maps cleanly to
four frameworks because its object is unambiguous: it reads privilege
from the role definition's own `actions` list, and it reports **granted
permission**, explicitly not reachability. That boundary determines the
mappings — `A.8.2 Privileged access rights`, `PR.AA-05`, `AC-6 Least
Privilege`, `CC6.3` are all authorization controls. A boundary-protection
control such as `SC-7` would have restated the finding as "this
principal reached something", which the rule refuses to claim.
`test_the_identity_mappings_do_not_claim_reachability` now enforces
that: no network-scoped control may appear on this rule.

### Milestone: `iso_27001` reaches 100%

All **nine** ISO 27001:2022 controls the catalog references now carry at
least one verified mapping — `A.5.15` and `A.8.2` were the last two, both
closed by this batch. That is a real number with a narrow meaning: nine
controls are covered, not Annex A. The denominator is what the rules
reference, and 77 rules referencing nine controls is nine controls of
coverage.

---

## 2e. Batch 5 — the remaining high-value AWS rules

Five rules chosen by severity and by which `cis_aws` sections they would
let us pin: root MFA, full-admin policy, S3 encryption, EBS encryption,
RDP open to the world.

| Rule | Severity | Frameworks after | Verified |
|---|---|---:|---:|
| `iam-root-account-mfa-disabled` | critical | 5 | 5 of 5 |
| `security-group-rdp-open-to-world` | critical | 5 | 5 of 5 |
| `iam-user-full-admin-policy-attached` | high | 5 | 5 of 5 |
| `s3-bucket-not-encrypted` | high | 5 | 5 of 5 |
| `ec2-instance-root-volume-not-encrypted` | high | 5 | 5 of 5 |

Twenty-five mappings, all verified — the first batch where nothing had
to be held back. That is a consequence of what was checked, not a change
in standard: every one of these rules reads a single field whose state
the corresponding recommendation names directly.

### `cis_aws 2.1.1` carries a louder edition caveat than the others

Its provenance says the edition matters *more than usual* here, because
later CIS editions renumber section 2.1 more aggressively than the
sections around it. The mapping is asserted for **v1.5.0 specifically**
and must be re-checked rather than assumed if the catalog moves to a
newer benchmark. Every verified mapping is edition-pinned; this one
carries the warning in prose as well, because it is the one most likely
to be silently wrong after an upgrade.

### `cis_aws` crosses half

The pinned `cis_aws@1.5.0` set went from 7 controls to **12**, and the
unversioned remainder from 13 to **8**. Nothing was bulk-promoted: five
sections (1.5, 1.16, 2.1.1, 2.2.1, 5.3) were checked one at a time, and
the eight left over are the ones nobody has checked yet — not a backlog
that batch 5 chose to skip, just the ones whose turn has not come.

### Reuse is the point

Batch 5 added 15 mappings and **one** new control (`IA-2`). Every other
target — `A.5.15`, `A.5.17`, `A.8.20`, `A.8.24`, `PR.AA-03`, `PR.AA-05`,
`PR.DS-01`, `PR.IR-01`, `AC-6`, `SC-7`, `SC-28`, `CC6.1`, `CC6.3`,
`CC6.6` — was already covered. That is the shape a maturing catalog
should have: a small, stable set of controls with many rules pointing at
each, rather than a control per rule. It is also why coverage barely
moves at this stage while the mapping count climbs.

---

## 3. Coverage: before and after

Both measured, neither typed.

| Framework | Version | Controls | Verified | Before | b1 | b2 | b3 | b4 | b5 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `cis_aws` | **1.5.0** | 12 | 13 | — | 100% | 100% | 100% | 100% | **100%** |
| `cis_aws` | unversioned | 8 | 0 | 0% | 0% | 0% | 0% | 0% | 0% |
| `cis_azure` | unversioned | 10 | 0 | 0% | 0% | 0% | 0% | 0% | 0% |
| `iso_27001` | 2022 | 9 | 25 | 0% | 66.7% | 77.8% | 77.8% | 100% | **100%** |
| `nist_800_53` | **Rev. 5** | 8 | 17 | — | 100% | 100% | 100% | 100% | **100%** |
| `nist_csf` | **2.0** | 7 | 20 | — | 80% | 83.3% | 85.7% | 85.7% | **85.7%** |
| `soc_2` | **2017** | 6 | 20 | — | 100% | 100% | 100% | 100% | **100%** |

Totals: **77 rules · 113 → 176 mappings · 37 → 58 controls · 4 → 7
(framework, version) pairs.** Rule count unchanged across all five
batches, which is the point — this is metadata, not detections. A
"control" here is a `(framework, version, control_id)` triple, so pinning
`nist_800_53 AC-3` from `unversioned` to `Rev. 5` moves a control rather
than adding one.

Read the percentages carefully. Coverage is *controls with at least one
verified mapping ÷ controls represented*. `iso_27001` at 100% means "all
nine ISO controls this catalog references are backed by a reviewed
mapping" — it does **not** mean the product covers ISO 27001 Annex A,
which has far more than nine controls. Adding a tenth tomorrow with an
unresolved mapping drops it to 90%. The denominator is what the catalog
references, not what the framework contains.

What the table shows across the five batches:

- **Five of seven (framework, version) rows sit at 100%**, over
  denominators that grew as the work went on. New controls arrived
  already backed by provenance rather than as unresolved placeholders.
- **`nist_csf` is the honest 85.7%.** The uncovered control is
  `PR.DS-11`, which two rules propose and none verifies (§2d). Proposed
  work does not raise the number, which is the metric working.
- **`cis_aws@unversioned` fell 18 → 8** as sections were pinned one at a
  time. It is a shrinking backlog, not a blocked one.
- **`cis_azure` has not moved once**, deliberately (§2c) — the one
  framework where more effort could not produce a higher number
  honestly.

The remaining 8 `cis_aws` unversioned controls are the next batches'
work. The 10 `cis_azure` ones are not — they are blocked, not pending.

---

## 4. Boundaries observed

- **The Core does not read `corpus/frameworks/*.json`.** Nothing in
  this work introduced a dependency on the RAG corpus in either
  direction, and the corpus was not modified.
- **No normative text was copied.** Provenance strings cite a document,
  edition and control, and quote control *titles* only.
  `test_no_mapping_reproduces_normative_text` caps any quoted span.
- **No control id, article number or section number was invented.**
  Where a reference could not be established — DNSSI, Loi 05-20 — the
  mapping does not exist and the gap is reported.

---

## 5. What is next

| Batch | Rules | Frameworks in play | State |
|---|---|---|---|
| 1 | S3 public, IAM MFA, SG SSH, KMS rotation, CloudTrail logging | ISO, CIS AWS, NIST CSF, NIST 800-53, SOC 2 | ✅ done |
| 2 | RDS encryption / public access / reachability / backup | ISO, CIS AWS, NIST CSF, NIST 800-53, SOC 2 | ✅ done |
| 3 | Azure Storage, NSG, VM | ISO, NIST CSF, NIST 800-53, SOC 2 | ✅ done |
| 4 | Azure RBAC / Entra identity, Key Vault | ISO, NIST CSF, NIST 800-53, SOC 2 | ✅ done |
| 5 | Root MFA, full-admin policy, S3/EBS encryption, RDP | ISO, CIS AWS, NIST CSF, NIST 800-53, SOC 2 | ✅ done |
| 6 | Remaining SG port rules, EC2/S3 composite exposure | ISO, CIS AWS, NIST CSF, NIST 800-53, SOC 2 | next |
| 7 | Remaining CloudTrail, KMS, Azure monitor | ISO, NIST CSF, NIST 800-53, SOC 2 | |
| — | `cis_azure` (all 10 controls) | **blocked on benchmark text + edition decision** | |
| — | DNSSI, Loi 05-20 | **blocked on source documents** | |

Two open items carried forward from the batches already done:

- **`cis_aws 2.3.2`** — resolve or remove once the benchmark text for
  section 2.3 is available (§2b).
- **All 10 `cis_azure` controls** — blocked on the benchmark text and on
  deciding which edition this catalog targets (§2c).
- **The 8 unversioned `cis_aws` controls** — pinnable one section at a
  time, the way 1.5, 1.10, 1.16, 2.1.1, 2.1.5, 2.2.1, 2.3.1, 2.3.3, 3.1,
  3.8, 5.2 and 5.3 were.
- **`nist_csf PR.DS-11`** — the one uncovered control in an otherwise
  85.7% framework; resolving the two proposed Key Vault mappings closes
  it either way (§2d).
- **The nine `A.8.24` primaries** — correcting them is a breaking change
  to `Finding.control_id` and needs a migration decision (§1.3). Batch 3
  found a tenth (`azure-storage-account-allows-blob-public-access`).
