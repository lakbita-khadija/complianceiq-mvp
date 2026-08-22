# Backend security hardening

A review of the API boundary against the finalization brief's checklist,
with what was found, what was fixed, and what is accepted risk.

**Method:** every item below was checked against the running code and
its tests, not against previous documentation. Where a control already
existed, it is marked verified rather than re-implemented — the brief's
instruction to avoid security theater is taken literally. Nothing was
"hardened" by adding complexity that no threat required.

No destructive testing was performed.

---

## 1. Summary

| | Count |
|---|---|
| Controls audited | 20 |
| Already implemented and verified | 19 |
| **Real defects found** | **1** |
| Defects fixed | 1 |
| Security theater added | 0 |

The single defect was a **contract drift**, not a missing control — and
it was found by a test, not by reading. See §3.

---

## 2. Verified controls

Each row: the threat, the existing control, and the test that proves it.

| # | Threat | Control | Proof |
|---|---|---|---|
| 1 | Unauthenticated read | Bearer JWT required on every data route | `TestAuthenticationIsRequired` |
| 2 | Token forgery (`alg:none`, HS/RS confusion) | RS256 **pinned**; algorithm never taken from the header | `TestTokenForgeryIsRejected` |
| 3 | Expired / wrong-audience token | `iss`, `aud`, `exp` all verified | `TestTokenForgeryIsRejected` |
| 4 | **Cross-tenant read** | Tenant from the **verified token only**; every query scoped `tenant_id AND …` | `TestTenantIsolation` |
| 5 | **IDOR** on `/findings/{id}` | Foreign finding → **404**, byte-identical to a nonexistent one | `test_a_missing_finding_and_a_foreign_finding_are_indistinguishable` |
| 6 | Scope widening via parameter | **No `tenant_id` parameter exists**; supplying one is ignored | `test_a_tenant_id_query_parameter_cannot_change_scope` + an OpenAPI-wide sweep |
| 7 | Privilege escalation via role inheritance | Roles do **not** inherit; `admin` ≠ `reader` | `test_admin_does_not_implicitly_grant_reader` |
| 8 | Unauthorized write | `POST /scans` requires `scanner` | `TestAuthorization` |
| 9 | Resource exhaustion via page size | `limit` max **100**, min 1; enforced before any query | `test_pagination_parameters_document_their_bounds` |
| 10 | Negative / pathological offset | `offset` min 0, validated in `PageRequest.__post_init__` | domain test |
| 11 | SQL injection via filters | Every enum filter **typed as its enum** → 422 before application code; no free-form filter | `TestFilterContract` |
| 12 | Injection / perf trap via sort | Closed `SortOrder` enum, every value index-backed | `application/ports/queries.py` |
| 13 | Unstable pagination | Every sort ends with a unique tiebreaker (`id`) | `SortOrder` docstring + query tests |
| 14 | Error leakage (traces, SQL, paths) | Uniform `ErrorEnvelope`; handlers registered for every error class | `TestErrorEnvelope` |
| 15 | Secret leakage in responses | No credential-shaped field on any DTO | `TestNoSecretsLeak` |
| 16 | Secret leakage in logs | Evidence redacted before persistence; no credential logging | `TestNoSecretsLeak` |
| 17 | Mass assignment | `extra="forbid"` on every request schema → unknown field is a 422 | `_Schema` base |
| 18 | Browser confused-deputy (CORS) | Configured origins, **never `*`** with credentials | `presentation/app.py` |
| 19 | Missing security headers | `SecurityHeadersMiddleware` at the HTTP boundary | `TestSecurityHeaders` |
| 20 | ORM entity exposure | Every response is a DTO projected from a domain object | `TestLayering` |

### Not applicable, and why

- **Path traversal** — no route accepts a filesystem path.
- **SSRF** — the API makes no outbound request on behalf of a caller.
  (The Core→AI push that *would* is not built; see
  `ai-finding-integration.md` §1.)
- **Command injection** — no subprocess is invoked from a request path.
- **Unsafe deserialization** — no `pickle`, `eval`, or `yaml.load`
  without `SafeLoader` on any request path.

---

## 3. Defect found and fixed

### S-1 — API status vocabulary drifted from the domain

| | |
|---|---|
| **Threat** | Availability, and a correctness failure that reads as a security one: a valid finding could not be serialized. |
| **Weakness** | `FindingResource.status` was `Literal["fail", "pass", "indeterminate"]` — the domain vocabulary restated by hand. When the domain gained `unknown`, the API kept validating against the stale list. Any request touching such a finding would have raised a `ValidationError` inside the response model → **500**. |
| **Why it matters beyond a crash** | A 500 on the *detail* route while the *list* route worked would let a caller infer which findings are inconclusive without being able to read them — a weak but real information channel. More practically, an operator's view of their gaps would break exactly when gaps existed. |
| **Fix** | Type the field as `FindingStatus` itself. The two representations cannot drift because there is now only one. |
| **Test** | `tests/api/test_finding_status_contract.py` — every status is fetchable through list and detail; and `test_architecture.py::test_enums_are_published_so_clients_can_generate_types` now derives the expected set from the domain enum instead of restating it. |
| **Impact** | Also improves the published contract: OpenAPI now emits `FindingStatus` as a **named enum** (`$ref`), so generated clients get a real type and a compile-time error on change, rather than an anonymous union that drifts silently. |

The same hardcoding existed **in the test**, which is why nothing caught
it earlier: the assertion and the code restated the same list, so they
were wrong together. Both now derive from the enum.

---

## 4. Tenant isolation — treated as an invariant

Called out separately because the brief marks it high priority.

```
Request → verify RS256 → tenant_id from token → WHERE tenant_id = ? AND …
                              ▲
                              └── never from a parameter, header, or body
```

Applied consistently to **list, detail, filtering, counts and the
`/ai-contract` projections**. The rule is structural rather than
remembered: `FindingFilter` has no `tenant_id` field at all, so a query
cannot be built without the identity, and a test walks every published
OpenAPI operation asserting none accepts such a parameter.

New in this step: status filtering is covered too —
`test_status_filtering_stays_inside_the_tenant` proves a filter cannot
widen scope.

---

## 5. Accepted risks

Stated rather than mitigated, with the reasoning.

| # | Risk | Why accepted |
|---|---|---|
| R-1 | **No application-layer rate limiting** | Bounded page size caps per-request cost. Request *frequency* belongs at the ingress (proxy/gateway), where it can see all traffic. Adding a per-process limiter would be theater in a multi-replica deployment. |
| R-2 | **`total` requires a count query per list request** | Acceptable at current scale. A tenant with millions of findings would want an approximate or omitted count; that is a scale decision, not a security one. |
| R-3 | **Offset paging shifts under concurrent inserts** | Mitigated by mandatory deterministic ordering. Cursor paging is the additive fix when needed. |
| R-4 | **`Evidence.data` is `Mapping[str, Any]`** | Redacted before persistence and JSON-serializable, but not a closed schema — a rule author could put an arbitrary key in it. Tightening to structured evidence items is worthwhile and required by no current consumer. |
| R-5 | **JWKS wrapper vs single JWK** in AI wiring | A configuration step, not a vulnerability: extract `keys[0]`. Worth one live RS256 round-trip test at deployment. |
| R-6 | **Historic rows keep the collapsed status** | Migration `0005` does not rewrite them. Re-deriving a cause from data the row does not carry would be an invention — the honest choice is to leave them less specific. |

---

## 6. What was deliberately not done

- **No new auth system.** Authentication exists, is RS256, and is
  tested against forgery. The brief says to strengthen obvious
  weaknesses, not to invent — none were found.
- **No new middleware.** Security headers, CORS and correlation ids are
  already in place. Adding more layers without a threat to point at is
  the definition of theater.
- **No input sanitisation layer.** Typed enums and Pydantic validation
  reject bad input before application code runs. A second, string-level
  "sanitiser" would add a bypass surface, not remove one.
- **No destructive testing.** Per the brief.
