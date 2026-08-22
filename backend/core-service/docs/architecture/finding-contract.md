# The Finding contract

**The Finding is the boundary.** Everything upstream of it — collectors,
normalizers, the graph, the rule engine — is ComplianceIQ's internal
business. Everything downstream — the API, the frontend, compliance
reporting, the separate AI/RAG service — consumes findings and nothing
else.

```mermaid
flowchart TD
    C["Collectors<br/><small>AWS · Azure SDK calls</small>"]
    N["Normalizers<br/><small>→ NormalizedResource</small>"]
    G["Resource Graph<br/><small>nodes + typed edges</small>"]
    R["Rule Engine<br/><small>three-valued Kleene evaluation</small>"]
    F["<b>FINDING</b><br/><small>the contract boundary</small>"]
    A["API<br/><small>/api/v1/findings</small>"]
    FE["Frontend"]
    AI["AI / RAG Service"]
    REP["Compliance reporting<br/>+ scoring"]

    C --> N --> G --> R --> F --> A
    A --> FE
    A --> AI
    A --> REP

    style F fill:#e8f0fe,stroke:#1a73e8,stroke-width:4px
```

Nothing below the boundary reaches a consumer. No consumer sees a
collector, an SDK client, an ORM row, or a graph implementation detail.

---

## 1. There is exactly one Finding

`domain/findings/models.py::Finding`. Every other representation is a
*projection* of it, produced by a single translation path:

| Representation | Where | Purpose |
|---|---|---|
| `Finding` | `domain/findings/models.py` | The authority. All 20+ fields. |
| `FindingResource` | `presentation/schemas.py` | The API view. Rich; four-value status. |
| `AiFindingContract` | `presentation/schemas.py` | Wire mirror of the frozen 11-field AI shape. |
| `FindingContract` | `contracts/ai_service/models.py` | The anti-corruption layer that produces it. |

The two API shapes exist because the AI Service's contract is frozen at
11 fields with `extra="forbid"` and a **two-valued** status, while the
API must expose inconclusive findings — hiding them would reintroduce
the hidden compliance the whole engine exists to prevent.

Neither redefines the other: both derive from the domain entity, and
the AI shape goes through the existing ACL rather than being rebuilt in
the router.

---

## 2. Status semantics

Four values. The split between the last two is the most consequential
decision in this contract.

| Status | Meaning | Determinate | Operator action |
|---|---|---|---|
| `pass` | Evidence confirms the control is met | ✅ | none |
| `fail` | Evidence confirms it is violated | ✅ | remediate |
| `unknown` | **Insufficient evidence on the resource itself** | ❌ | grant a permission, or fix the collector |
| `indeterminate` | **An unresolved dependency** — a neighbour was never enumerated, or could not itself be evaluated | ❌ | widen the scan scope |

### Why the split

Before it, both causes were reported as `indeterminate`. An operator
reading that could not tell whether the fix was a permission or a scan
scope — two different teams, two different tickets.

The rule evaluator is still genuinely three-valued (Kleene). Only the
*reporting* distinguishes the cause, and it does so from evidence the
evaluator already recorded:

```
EvaluationResult.MATCHED       → FAIL
EvaluationResult.NOT_MATCHED   → PASS
EvaluationResult.INDETERMINATE → INDETERMINATE  if trace named unresolved neighbours
                               → UNKNOWN        otherwise
```

The discriminator is `RelationshipTrace.indeterminate_resource_ids`,
surfaced on the finding as `indeterminate_resources`. **A consumer can
always check our reasoning** rather than take the status on trust: an
`indeterminate` finding names the neighbours it could not resolve; an
`unknown` one names none.

One deliberate consequence: a rule that reads an unreadable attribute
*and* traverses to an unenumerated neighbour reports `indeterminate`.
The unresolved dependency is the larger gap — widening scan scope may
also resolve the attribute, whereas fixing the attribute leaves the
dependency dangling.

### Both are inconclusive, and inconclusive is never compliance

`FindingStatus.is_determinate` / `.is_inconclusive` exist so that code
which genuinely does not care *why* — score denominators, "needs
attention" counts — says so once rather than enumerating statuses and
silently omitting a future one.

Compliance scoring excludes both from the denominator. An estate where
nothing could be checked scores `None`, not 100%.

### `not_applicable` is deliberately absent

A finding is only created when `Rule.applies_to(resource)` is true, so a
rule that does not apply produces **no finding at all** — there is
nothing for such a status to describe. Emitting one per non-applicable
pair would multiply findings by the size of the rule catalog.

There is a narrower, genuine sense: the rule applies to the type but its
*precondition* does not hold — root-volume encryption on an
instance-store-backed AMI, where `root_volume_encrypted` is `None`
because encryption does not apply rather than because it is off. That
case currently surfaces as `unknown`, which understates it.

Representing it honestly requires **rule-level preconditions in the
DSL** — a rule engine change, not a contract change. Adding an enum
value nothing can emit would be dead data, so it is recorded here as a
known limitation instead of shipped.

---

## 3. Identity — two tiers

```mermaid
flowchart LR
    LF["<b>logical_finding_id</b><br/>tenant : account : resource : rule<br/><i>'this issue exists'</i>"]
    O1["id = logical : scan-1<br/><i>'scan 1 observed it'</i>"]
    O2["id = logical : scan-2<br/><i>'scan 2 observed it'</i>"]
    O3["id = logical : scan-3<br/><i>'scan 3 observed it'</i>"]
    LF --> O1
    LF --> O2
    LF --> O3
    style LF fill:#e6f4ea,stroke:#137333,stroke-width:2px
```

| Tier | Field | Stable across scans | Answers |
|---|---|---|---|
| Logical | `logical_finding_id` | **yes** | "Does this compliance issue exist?" |
| Observation | `id` | **no**, by design | "Which scan saw it, and what did it see?" |

Lifecycle (`domain/scans/lifecycle.py`) tracks `first_seen_scan_key` and
`last_seen_scan_key` against the *logical* id, which is what makes "open
since March" expressible.

Properties asserted in `tests/unit/domain/test_finding_contract.py`:

- the logical id is **stable** across repeated scans of unchanged infrastructure
- the observation id **changes** every scan
- both separate **tenants**, **rules**, and **resources**
- a **rule version bump does not fork** the logical identity — otherwise
  editing a rule's wording would resolve every open finding and reopen
  an identical one, destroying the history the logical id exists for
- the **status does not enter identity** — a finding that flips
  FAIL → PASS is the same issue resolved, not a different issue

`account_key` is folded into the logical id with an explicit sentinel
for a missing account, because rendering `None` merged two different
accounts' histories onto one row. (Found in Phase 4, documented in
`phase-4-persistence-audit.md` §3.)

---

## 4. Evidence

`Evidence.data` is a `Mapping[str, Any]`, frozen into a
`MappingProxyType` at construction. Requirements it meets:

| Requirement | How |
|---|---|
| Structured | A mapping of collected facts, not prose |
| Deterministic | Rendered from the rule's `evidence_template` against observed values |
| Machine-readable | Plain JSON-serializable values |
| Human-readable | Carries a `narrative` string alongside the structured facts |
| Traceable | Keys name the observed fields; `related_resources` names the resources involved |
| Safe to serialize | Redacted on the way into the database (Phase 4) |

**Not** stored: raw SDK response objects, credentials, tokens, whole
cloud API payloads. The collectors deliberately preserve *structure*
(ordered NACL entries, route target types) rather than dumping
responses, and redaction runs before persistence.

---

## 5. Field inventory

Every field justified. "Consumer" answers the brief's *who reads this?*

| Field | Why it exists | Consumer | Authoritative | Deterministic |
|---|---|---|---|---|
| `id` | Observation identity | API, persistence | ✅ scanner | ✅ |
| `logical_finding_id` | Issue identity across scans | lifecycle, dashboard | ✅ scanner | ✅ |
| `tenant_id` | **Security boundary** | every layer | ✅ from JWT | ✅ |
| `scan_id` | Which scan observed it | API filter, lifecycle | ✅ scanner | ✅ |
| `rule_id`, `rule_version` | What was checked, and which revision | API, AI, reporting | ✅ rule catalog | ✅ |
| `resource_id`, `region`, `account_id` | What was checked | API, AI, dashboard | ✅ collector | ✅ |
| `framework`, `control_id`, `domain` | Compliance mapping | reporting, AI | ✅ rule catalog | ✅ |
| `status` | The verdict, or why there is none | **all** | ✅ rule engine | ✅ |
| `severity` | Static seriousness | API, AI, scoring | ✅ rule catalog | ✅ |
| `evidence` | The facts behind the verdict | API, AI | ✅ rule engine | ✅ |
| `detected_at` | When | API, lifecycle | ✅ scan clock | ✅ |
| `related_resources` | Resources that contributed | API, AI | ✅ trace | ✅ |
| `indeterminate_resources` | **Which neighbours could not be resolved** | API, AI, operators | ✅ trace | ✅ |
| `graph_context` | Neighbourhood at scan time | API detail, AI | ✅ graph | ✅ |
| `related_attack_path_ids` | Paths this resource lies on | API, AI | ✅ analyzer | ✅ |
| `risk`, `confidence` | Contextual scoring | dashboard | ✅ scorer | ✅ |
| `version`, `superseded_by` | Finding revision | persistence | ✅ | ✅ |

Deliberately **absent**: any AI-generated text. Explanations,
recommendations and summaries live on the AI Service's side of the
boundary and never enter the authoritative record — see
`ai-finding-integration.md`.

---

## 6. Versioning

| Thing | Where | Changes when |
|---|---|---|
| API version | `/api/v1` path prefix | breaking wire change |
| AI contract shape | frozen 11 fields, `contracts/ai_service` | never, without a new contract module |
| Rule version | `Finding.rule_version` | a rule's logic or text is edited |
| Finding revision | `Finding.version` (default 1) | a finding is superseded in place |

The status split is **additive** at the wire level: `pass`, `fail` and
`indeterminate` keep their meanings, and `unknown` is a new value
carved out of cases that previously reported `indeterminate`. A client
that handles the three old values still parses every response; it will
simply see `unknown` where it used to see `indeterminate`.

Consumers that branch on the exact string must add the new case. The
OpenAPI document publishes `FindingStatus` as a named enum
(`$ref`), so a generated client gets a compile-time error rather than a
silent mismatch.

**Database:** migration `0005` widens the check constraint. Existing
rows are **not** rewritten — the engine that wrote them could not
distinguish the causes, and re-deriving one from data the row does not
carry would be an invention. Downgrade folds `unknown` back to
`indeterminate`, which is lossy and says so.

---

## 7. Known limitations

1. **`not_applicable` is not emitted** — needs rule-level preconditions
   in the DSL. §2.
2. **Historic rows keep the collapsed status.** Findings persisted
   before migration `0005` say `indeterminate` regardless of cause.
3. **The AI contract cannot carry inconclusive findings at all.** By
   design — see `ai-finding-integration.md`. The consequence is that
   an AI consumer polling only `/ai-contract` never learns that a check
   could not be evaluated; it must read `/findings` to see gaps.
4. **`Evidence.data` is `Mapping[str, Any]`**, not a closed schema. It
   is redacted and JSON-serializable, but a rule author can put an
   arbitrary key in it. Tightening this to a structured evidence-item
   list is a worthwhile future change and is not required by any
   current consumer.
