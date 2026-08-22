# Backend API contract

The read/query boundary over findings, scores, scans and attack paths.

**The scanner owns finding creation.** This API is deliberately not a
CRUD surface: there is no `POST /findings`, no `PATCH`, no `DELETE`. A
finding is an observation, and an observation that a client can edit is
not evidence.

---

## 1. Shape

```
/api/v1
├── /findings                      list, filtered + paginated
├── /findings/ai-contract          the frozen 11-field AI shape
├── /findings/{id}                 one finding, with graph context
├── /findings/{id}/ai-contract     one finding, AI shape
├── /attack-paths[/{id}]
├── /scores
├── /scans                         POST to trigger (scanner role)
├── /healthz · /readyz · /version
└── /.well-known/jwks.json
```

`/ai-contract` is a **separate path**, not a `?view=ai` parameter. A
query parameter that changes the response *schema* makes the OpenAPI
document ambiguous, and a client generated from it gets one type for two
shapes. Two paths, two response models, one generated client per shape.

The route is registered **before** `/{finding_id}`, or `"ai-contract"`
would be captured as a finding id.

---

## 2. Response envelope

Lists:

```json
{
  "items": [ ... ],
  "total": 127,
  "limit": 50,
  "offset": 0,
  "has_more": true
}
```

`total` is the unfiltered match count across all pages. `has_more` is a
convenience every client would otherwise compute identically and some
would get wrong.

One consequence, documented on the endpoint: on `/ai-contract`,
`len(items)` may be **smaller** than the page size, because inconclusive
findings are omitted from that projection while `total` still counts
them. A client that assumed `len(items) == total` would silently lose
findings.

Errors — every error, from every route:

```json
{
  "error": {
    "code": "not_found",
    "message": "…",
    "correlation_id": "…",
    "details": {}
  }
}
```

`code` is the stable machine-readable value; branch on it. `message` may
be reworded and must not be parsed. `correlation_id` echoes
`X-Correlation-ID` and is per-request by design — two identical requests
produce different ids, which is why contract tests compare
`code`/`message`/`details` and not the whole body.

| Code | HTTP |
|---|---|
| `authentication_error` | 401 |
| `authorization_error` | 403 |
| `not_found` | 404 |
| `validation_error` | 409, 422 |

---

## 3. Filtering, sorting, pagination

### Filters

`framework`, `severity`, `status`, `lifecycle_state`, `domain`,
`provider`, `resource_id`, `rule_id`, `scan_key`, `account_id`,
`detected_after`, `detected_before`.

Every enum-valued parameter is **declared as its enum**, so FastAPI
rejects an unknown value with a 422 listing the permitted ones before
any application code runs. There is no free-form filter parameter and no
path by which caller input becomes part of a query structure.

`tenant_id` is conspicuously **absent**. It is the security boundary,
taken from the verified token — see §4.

### Sorting

A closed enum, not a free "sort by" string:

```
detected_at_desc | detected_at_asc | severity_desc
```

Arbitrary sort fields are both an injection surface and a performance
trap (sorting by an unindexed column on a large tenant). Every value is
backed by an index, and **every order ends with a unique tiebreaker**
(`id`) — without one, rows with equal `detected_at` can be returned in a
different order on each query, so a row appears on two pages or none.

### Pagination

`limit` default 50, **maximum 100**; `offset` minimum 0. Both bounds are
published in the OpenAPI document and enforced before any query runs, so
a client cannot request the whole table.

Offset paging, deliberately. Its known weakness — a row inserted during
traversal shifts later pages — is mitigated by the mandatory
deterministic ordering above. Cursor paging can be added later as an
additive alternative without breaking this shape.

---

## 4. Tenant isolation

**The security invariant of this service.**

```mermaid
flowchart LR
    REQ["Request<br/>+ Bearer JWT"] --> V["Verify RS256<br/>iss · aud · exp"]
    V --> T["tenant_id<br/><b>from the token only</b>"]
    T --> Q["Query<br/>WHERE tenant_id = ? AND …"]
    Q --> R["Response"]
    P["?tenant_id=other"] -.->|"ignored — not a parameter"| Q
    style T fill:#e6f4ea,stroke:#137333,stroke-width:2px
    style P fill:#fce8e6,stroke:#c5221f
```

- The tenant comes from the **verified token**, never from a parameter,
  header or body.
- There is no `tenant_id` query parameter anywhere in the API — asserted
  by a test that walks every published operation.
- Every finding query is scoped `tenant_id AND …`, never by id alone.
- A finding belonging to another tenant returns **404**, byte-identical
  to a finding that does not exist. If the two responses differed at
  all, the difference would be an oracle for enumerating another
  tenant's ids. Asserted directly.

Covered in `tests/api/test_security.py::TestTenantIsolation` and
extended for status filtering in `test_finding_status_contract.py`.

---

## 5. Authentication and authorization

**Authentication:** RS256 JWT, issuer `complianceiq-core`, audience
`complianceiq`. The algorithm is **pinned** — `alg: none` and
HS/RS confusion are explicitly defended and tested. Public keys are
published at `/.well-known/jwks.json` so a consumer can verify offline.

Claims: `sub`, `tenant_id`, `roles`, `iss`, `aud`, `iat`, `exp`, `jti`.

**Authorization:** role-based, and roles do **not** inherit. `admin`
does not implicitly grant `reader` — implicit inheritance is how an
"admin" quietly acquires a capability nobody granted.

| Role | May |
|---|---|
| `reader` | read findings, scores, attack paths |
| `scanner` | additionally `POST /scans` |

A token with no roles reads nothing (403).

---

## 6. Security headers and CORS

`SecurityHeadersMiddleware` sets the standard set at the HTTP boundary.

CORS origins are **configured, never `*`**, and `allow_credentials` is
on — that combination with a wildcard is what turns a browser into a
confused deputy for any site the user visits.

---

## 7. What the API does not expose

- **No database entity.** Every response is a Pydantic DTO projected
  from a domain object.
- **No stack traces, SQL, driver messages, internal paths, or
  credentials** in any error body.
- **No secrets in logs.** Asserted by
  `tests/api/test_security.py::TestNoSecretsLeak`.
- `graph_context` is served **only** on the detail endpoint. A
  resource's edge count is unbounded, so returning it in pages would
  make page size meaningless.

---

## 8. Status in the API

`FindingResource.status` is typed from the domain enum, not restated as
a literal. That is a fix, not a style choice: the field was
`Literal["fail", "pass", "indeterminate"]`, and when the domain gained
`unknown` the API kept validating against the stale list and would have
raised a 500 serializing a perfectly valid finding. Found by a test.

The OpenAPI document therefore publishes `FindingStatus` as a **named
enum** (`$ref`), so a generated client gets a real type and a
compile-time error if the vocabulary changes — rather than an anonymous
union that silently drifts.

Full semantics: [`finding-contract.md`](finding-contract.md) §2.

---

## 9. Versioning

`/api/v1` in the path. The status split is **additive**: the three
existing values keep their meanings, and `unknown` is carved out of
cases that previously reported `indeterminate`. A client that handles
the old three still parses every response — it simply sees `unknown`
where it used to see `indeterminate`. Clients that branch on the exact
string must add the case.

---

## 10. Known limitations

1. **Offset paging** can shift pages under concurrent inserts. Mitigated
   by deterministic ordering; cursor paging is the additive fix.
2. **`total` requires a count query** on every list request. Acceptable
   at current scale; an approximate or omitted count is the escape hatch
   if it stops being.
3. **No rate limiting** at the application layer. Bounded page size caps
   the per-request cost, but request *frequency* is expected to be
   handled at the ingress. Stated rather than assumed.
