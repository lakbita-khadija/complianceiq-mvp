# AI / RAG integration boundary

How the separate AI Service consumes ComplianceIQ findings, and — more
importantly — what it is not permitted to do with them.

**The governing rule:** the Core owns the truth. The AI Service produces
*interpretation*. The two must never be confusable in storage, in
transport, or on a screen.

---

## 1. The two directions

They are independent, and conflating them is the source of most
confusion about this integration.

```mermaid
flowchart LR
    subgraph A["Direction A — AI pulls findings (IMPLEMENTED)"]
      AI1["AI Service<br/>HttpCoreClient"] -->|"GET /findings/ai-contract<br/>+ Bearer JWT"| C1["Core<br/>findings router"]
    end
    subgraph B["Direction B — Core pushes for enrichment (NOT BUILT)"]
      C2["Core<br/><i>no HTTP client exists</i>"] -.->|"POST /api/v1/ai/enrich<br/>(never sent)"| AI2["AI Service<br/>ai router"]
    end
    style A fill:#e6f4ea
    style B fill:#fef7e0
```

| | Direction A | Direction B |
|---|---|---|
| Who calls | AI → Core | Core → AI |
| Core side | ✅ `/findings/ai-contract` + ACL | ❌ **no outbound HTTP client** |
| AI side | ✅ `HttpCoreClient` | ✅ `/api/v1/ai/*` endpoints ready |
| Status | **Working** | **Not implemented** |

Direction B is a *missing feature*, not an incompatibility: the Core
already builds the exact payload the AI Service expects
(`FindingContract.to_payload()`), it simply has no adapter that sends
it. Building one is a Core `application/ports` interface plus an
`infrastructure` httpx adapter, wired in `composition.py` with the
`ai-service` token — deliberately out of scope for this step.

---

## 2. AI input contract — what the AI may consume

Exactly 11 fields, frozen:

```
id · tenant_id · resource_id · rule_id
framework · control_id · domain
status · severity
evidence · detected_at
```

Produced by `contracts/ai_service/translation.py::finding_to_contract`
— an anti-corruption layer, not a serializer. The API's `/ai-contract`
routes project through that **same** ACL rather than rebuilding the
shape, so the wire format and the internal contract cannot drift.

### What the AI never receives

| Not sent | Why |
|---|---|
| Credentials, cloud tokens, keys | Never enter a Finding in the first place; asserted by a test that greps every payload key |
| SDK clients, sessions | Live behind the collector boundary |
| ORM rows, domain entities | Every field is a plain JSON-serializable value; asserted |
| Raw cloud API responses | Normalizers preserve structure, not payloads |
| `graph_context`, `risk`, `related_attack_path_ids` | Rich API fields, outside the frozen 11 |

---

## 3. Inconclusive findings never cross

**The most important rule in this document.**

The AI contract's status enum has two values: `pass` and `fail`. The
domain has four. So an inconclusive finding — `unknown` or
`indeterminate` — **cannot** be represented without choosing a verdict
for a check the scanner explicitly refused to decide.

That is laundering a data gap into a compliance claim, and it is
forbidden structurally rather than by convention:

```python
if finding.status not in _STATUS_MAP:      # only PASS and FAIL are in the map
    raise ContractTranslationError(...)
```

The guard is **map membership**, so a future inconclusive status is
refused by construction — nobody has to remember to update a condition.

| Surface | Behaviour on an inconclusive finding |
|---|---|
| `GET /findings/ai-contract` (list) | **omitted**; `total` still counts it, so `len(items) < total` |
| `GET /findings/{id}/ai-contract` | **409 Conflict** — not a 200 with an invented status, and not a 404 pretending it does not exist |
| `GET /findings[/{id}]` (rich) | **served normally** — the gap must stay visible to operators |

The 409 is deliberate. A 404 would hide a real finding; a 200 would
invent a verdict. "It exists and cannot be represented" is the truth,
and that is what the status code says.

### The AI must never reinterpret

Explicitly prohibited, and unreachable through this contract:

```
UNKNOWN       → PASS   ✗
UNKNOWN       → FAIL   ✗
INDETERMINATE → PASS   ✗
INDETERMINATE → FAIL   ✗
```

Because inconclusive findings never reach the AI at all, there is
nothing for it to reinterpret. The consequence — and it is a real
trade-off — is that **an AI consumer reading only `/ai-contract` never
learns a check could not be evaluated.** It must read `/findings` to see
gaps. That is the honest cost of a two-valued contract, recorded as a
limitation rather than papered over.

---

## 4. AI output contract — what the AI may generate

| Allowed | Notes |
|---|---|
| Explanation of a finding | Prose, grounded in the supplied evidence |
| Risk summary | Narrative, not a score that replaces `risk` |
| Remediation explanation | Expanding the rule's own guidance |
| Contextual recommendation | Prioritisation, grouping |
| Affected-resource explanation | Reading the evidence back in plain language |

### Authoritative fields the AI may never modify

```
status · severity · evidence
resource_id · rule_id · tenant_id
framework · control_id · domain · detected_at
```

Enforced by architecture, not by policy: the Core exposes **no write
path** for findings. There is no `POST`, `PATCH` or `DELETE` on
`/findings`. An AI service holding a `reader` token cannot alter a
finding even if it tried.

AI output lives on the AI Service's side of the boundary, in its own
`EnrichedFinding` shape that *references* a finding id. It never enters
the Core's authoritative record. A screen showing both must label which
is which — scanner evidence is measured, AI text is inferred.

---

## 5. Authentication

Both services agree by design:

| Property | Value |
|---|---|
| Algorithm | RS256, pinned on both sides |
| Issuer | `complianceiq-core` |
| Audience | `complianceiq` |
| Claims | `sub`, `tenant_id`, `roles`, `iss`, `aud`, `exp` |
| Key distribution | Core publishes JWKS at `/.well-known/jwks.json` |

**Tenant isolation holds across the boundary.** The Core takes the
tenant from the verified token only, and a cross-tenant read returns
404. The AI Service re-checks every finding's tenant as defence in
depth.

One configuration detail worth stating: the Core publishes a **JWKS
wrapper** `{"keys": [...]}`, while the AI verifier is configured with a
**single JWK**. Extract `keys[0]` when wiring it. Both implement
standard RS256 — the Core signs with `cryptography`, the AI verifies
with its own PKCS#1 v1.5 implementation — which is the one pair worth an
explicit end-to-end signature test.

---

## 6. Reconciliation with the compatibility report

The uploaded `CORE_AI_COMPATIBILITY.md` was checked against this
repository. **Every Core-side claim it makes is accurate:**

| Claim | Verified |
|---|---|
| `contracts/ai_service/` ACL exists | ✅ `enums.py`, `models.py`, `translation.py` |
| `/ai-contract` endpoints exist | ✅ list and detail |
| `PageResponse` includes `has_more` | ✅ |
| `AiFindingContract` in `presentation/schemas.py` | ✅ |
| Contract fixtures frozen | ✅ `tests/contracts/fixtures/` |
| Integration doc | ✅ `docs/integration/ai-service-integration.md` |
| No Core→AI HTTP client | ✅ confirmed absent |

Its two P0 items were **AI-side**, and the uploaded ZIP contains those
fixes: `HttpCoreClient` now targets `/ai-contract`, and `Page` accepts
`has_more`. No Core change was required for either.

**One thing the report could not have known:** it predates the status
split. Its statement that the Core "cannot express an INDETERMINATE
finding" across the boundary is still true and now broader — the Core
cannot express any *inconclusive* finding, `unknown` included. The
refusal mechanism is unchanged, so no AI-side change follows from it.

---

## 7. Known limitations

1. **Direction B is not built.** The Core never calls the AI. §1.
2. **Inconclusive findings are invisible to `/ai-contract` consumers.**
   §3. Read `/findings` to see gaps.
3. **`NormalizedResource.region` nullability** differs between the Core
   (`str | None`) and the AI's stricter model. Latent — no AI endpoint
   ingests resources today; it reasons over findings.
4. **Both services default to port 8000.** Fine in separate containers;
   on one host, give one a different port.
5. **No shared contract package.** The 11-field shape is frozen by
   fixtures on the Core side and by models on the AI side. Code
   generation from the published OpenAPI would make silent drift
   impossible; today it is prevented by tests on both sides.
