# Finalization readiness

Is ComplianceIQ ready for the separate AI/RAG and frontend integration
work? This report answers that with evidence.

**Verdict: READY FOR AI/BACKEND INTEGRATION.** No blockers. The
qualifications below are scope decisions and documented limitations, not
gaps in the contract.

---

## 1. The pipeline, end to end

```mermaid
flowchart TD
    C["Collectors<br/><small>10 AWS · 6 Azure</small>"]
    N["Normalizers<br/><small>22 resource types</small>"]
    G["Resource Graph<br/><small>17 typed relationships</small>"]
    R["Rule Engine<br/><small>73 rules · Kleene logic</small>"]
    F["<b>FINDING</b><br/><small>the contract boundary</small>"]
    API["API<br/><small>/api/v1 · JWT · tenant-scoped</small>"]
    FE["Frontend"]
    AI["AI / RAG Service"]
    REP["Compliance scoring<br/>+ reporting"]

    C --> N --> G --> R --> F --> API
    API --> FE
    API --> AI
    API --> REP

    style F fill:#e8f0fe,stroke:#1a73e8,stroke-width:4px
```

Every stage is implemented, tested and documented. The Finding is the
only thing that crosses the boundary.

---

## 2. Readiness by requirement

The brief's ten objectives:

| # | Objective | State | Evidence |
|---|---|---|---|
| 1 | Stable Finding contract | ✅ | One canonical `Finding`; two documented projections, both through one ACL |
| 2 | Stable API contract | ✅ | `/api/v1`, published OpenAPI, frozen contract fixtures |
| 3 | Secure backend boundary | ✅ | 20 controls audited, 19 pre-existing, 1 defect fixed |
| 4 | Tenant isolation | ✅ | Structural — no `tenant_id` parameter exists anywhere |
| 5 | Deterministic Finding identity | ✅ | Two-tier: logical (stable) + observation (per-scan) |
| 6 | Structured evidence | ✅ | Frozen mapping, redacted, JSON-serializable |
| 7 | Explicit AI/RAG boundary | ✅ | Frozen 11 fields; inconclusive findings refused by construction |
| 8 | Strong regression tests | ✅ | **2190 passed**, 78 skipped, 0 failed |
| 9 | Documented architecture | ✅ | 5 documents, this one included |
| 10 | Production-oriented hardening | ✅ | Real fixes only; accepted risks stated |

---

## 3. What changed in this step

### Finding status split — the primary deliverable

`FindingStatus` gained `UNKNOWN`, carved out of cases that previously
reported `INDETERMINATE`:

| Cause | Before | After | Operator action |
|---|---|---|---|
| Attribute on the resource unreadable | `indeterminate` | **`unknown`** | permission / collector |
| Neighbour never enumerated, or unevaluable | `indeterminate` | `indeterminate` | widen scan scope |

The evaluator is **unchanged** and still three-valued. The split is a
*reporting* refinement driven by evidence the evaluator already
recorded (`RelationshipTrace.indeterminate_resource_ids`), so no
guessing was introduced. A consumer can verify the classification: an
`indeterminate` finding names the neighbours it could not resolve, an
`unknown` one names none.

Blast radius handled: evaluator mapping, compliance scoring, persistence
check constraint (migration `0005`), API schema and filter, AI
translation guard, conformance scenarios, and 22 tests.

### Defect found and fixed

**S-1** — the API restated the status vocabulary as a hardcoded
`Literal`, so it would have returned **500** on a valid `unknown`
finding. The same hardcoding existed in the test, which is why nothing
caught it. Both now derive from the domain enum. Full analysis:
`docs/security/backend-security-hardening.md` §3.

### Verified, not changed

Tenant isolation, IDOR protection, bounded pagination, the sort
allowlist, the error envelope, CORS, security headers, and the two-tier
finding identity were all already correct. They are now covered by
additional tests rather than rebuilt.

---

## 4. Reconciliation with the supplied documents

The brief said the repository is authoritative where it contradicts the
Markdown. **It did not contradict it.** Every Core-side claim in
`CORE_AI_COMPATIBILITY.md` was checked and holds — see
`ai-finding-integration.md` §6.

The uploaded ZIP contained three **AI Service** files, not Core files:
the two P0 fixes the report recommended (`HttpCoreClient` → `/ai-contract`,
`Page` accepts `has_more`) plus their test. **No Core change was
required for either**, which is consistent with the report's own
finding that both P0s were AI-side.

One thing the report could not have known: it predates the status split.
Its statement that the Core cannot express an `INDETERMINATE` finding
across the boundary is still true and now broader — no *inconclusive*
finding crosses, `unknown` included. The refusal mechanism is membership
in `_STATUS_MAP`, so it covers the new value without modification, and
no AI-side change follows.

---

## 5. Test evidence

| Suite | Count |
|---|---|
| Total | **2190 passed, 78 skipped, 0 failed** |
| Added this step | 47 (31 contract + 16 API status) |
| Updated this step | 22 (status-cause reclassification) |
| Weakened or deleted | **0** |

Skips are the credential-gated cloud integration suites, which skip by
design without AWS/Azure credentials.

Gates: `ruff` clean · `mypy` clean over **197 source files** ·
`terraform fmt` clean.

New coverage, by the brief's categories:

- **Finding** — vocabulary, determinacy, cause discrimination, deterministic serialization
- **Identity** — logical stability, observation change, tenant/rule/resource separation, rule-version bump does not fork, status does not enter identity
- **API** — status filtering, invalid filter rejection, deterministic ordering, tenant-scoped filtering
- **Security** — tenant isolation under filtering, IDOR, 409-not-coercion at the AI boundary, no credential-shaped keys
- **AI contract** — inconclusive refused in both directions, determinate passes through unchanged, external enum stays two-valued, payload is plain JSON

---

## 6. Azure scope — frozen

| Capability | State |
|---|---|
| Entra principals, RBAC role assignments, role definitions, scopes | ✅ **COMPLETE** (STEP 8C) |
| Azure Private Endpoint | ❌ **NOT IMPLEMENTED — intentionally deferred** |
| Azure SQL | ❌ **NOT IMPLEMENTED — intentionally deferred** |
| Additional Azure services | ❌ out of scope |

**Reason: time/scope constraint**, stated by the project owner. Azure
8C is the Azure boundary. Verified absent by grep across
`infrastructure/` and `rules/` — no collector, normalizer or rule
exists for either, so no Terraform was written for them: infrastructure
the scanner cannot see is orphan by definition.

---

## 7. Known limitations

Real, and none blocking.

1. **`not_applicable` is not emitted.** Needs rule-level preconditions
   in the DSL — a rule engine change. The narrow real case (a rule whose
   precondition does not hold, e.g. root-volume encryption on an
   instance-store AMI) currently reports `unknown`, which understates
   it. `finding-contract.md` §2.
2. **Historic rows keep the collapsed status.** Migration `0005` widens
   the constraint without rewriting data.
3. **Inconclusive findings are invisible to `/ai-contract` consumers.**
   By design; they must read `/findings` to see gaps.
4. **Core→AI push is not built.** The payload exists, the outbound
   client does not. A missing feature, not an incompatibility.
5. **`Evidence.data` is not a closed schema.** Redacted and
   serializable, but a rule author can add an arbitrary key.
6. **No application-layer rate limiting.** Belongs at the ingress.
7. **Offset paging** shifts under concurrent inserts; mitigated by
   deterministic ordering.
8. **No live cloud validation** in this environment — credentials are
   invalid/absent and the Terraform registry is proxy-blocked. All
   verification is against fakes and the real Postgres.

---

## 8. For the integrating engineers

**AI Service:** consume `/api/v1/findings/ai-contract` (list) and
`/api/v1/findings/{id}/ai-contract` (detail). Expect `has_more` in the
page envelope. Expect a **409** on an inconclusive finding — that is
correct behaviour, not an error to retry. Configure `CIQ_JWT_PUBLIC_KEY`
from `keys[0]` of the Core's JWKS. Read `/findings` if you need to see
gaps.

**Frontend:** consume `/api/v1/findings`. Handle **four** status values;
`unknown` and `indeterminate` must be visually distinct from `pass`,
and neither may be rendered as compliant. `indeterminate_resources`
tells the user *what* could not be resolved.

**Both:** generate clients from the published OpenAPI. `FindingStatus`
is a named enum there, so a future vocabulary change is a compile-time
error rather than a silent mismatch.

---

## FINAL DECISION

> ## ✅ READY FOR AI/BACKEND INTEGRATION

The Finding contract is canonical, versioned and deterministic. Status
semantics are explicit and cannot be reinterpreted across the AI
boundary. Identity separates "this issue exists" from "this scan
observed it". Tenant isolation is structural. The API is a bounded,
typed, read-only query surface. 2190 tests pass with zero failures.

No blockers.
