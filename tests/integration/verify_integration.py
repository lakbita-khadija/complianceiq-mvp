#!/usr/bin/env python3
"""End-to-end verification that Core and AI actually work together.

Checks the seams that only exist once both services are running — the
things neither service's own test suite can cover, because each one
passes in isolation while the pair is still broken:

  * the Core issues an RS256 token the AI Service accepts (one key pair,
    shared correctly between JWT_PRIVATE_KEY and CIQ_JWT_PUBLIC_KEY)
  * tenant isolation holds across the service boundary
  * the Core's AI-contract projection matches what the AI Service's
    strict model will parse, including its refusals
  * every AI capability answers over that contract
  * both APIs answer a browser preflight from the frontend origin

Run it against two already-running services:

    python tests/integration/verify_integration.py \
        --core http://localhost:8000 \
        --ai   http://localhost:8100 \
        --origin http://localhost:5173

Exit code 0 means every check passed.
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request

PASSED: list[str] = []
FAILED: list[tuple[str, str]] = []


def check(name: str, condition: bool, detail: str = "") -> bool:
    (PASSED if condition else FAILED).append(name if condition else (name, detail))  # type: ignore[arg-type]
    print(f"{'PASS' if condition else 'FAIL'}  {name}{'' if condition else '  ' + detail}")
    return condition


def request(
    url: str,
    *,
    method: str = "GET",
    body: dict | None = None,
    token: str | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, dict | list | None, dict[str, str]]:
    """Return (status, parsed JSON or None, response headers).

    Errors are returned, not raised: a 401/403/409 is the expected
    outcome of several checks below, not an exception.
    """
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Accept", "application/json")
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    for key, value in (headers or {}).items():
        req.add_header(key, value)

    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            raw = response.read()
            # A successful response is not always JSON — a CORS preflight
            # answers with a short plain-text body, and the headers are
            # the whole point of that call.
            try:
                parsed = json.loads(raw) if raw else None
            except json.JSONDecodeError:
                parsed = None
            return response.status, parsed, dict(response.headers)
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        try:
            parsed = json.loads(raw) if raw else None
        except json.JSONDecodeError:
            parsed = None
        return exc.code, parsed, dict(exc.headers)
    except urllib.error.URLError as exc:
        return 0, {"error": str(exc)}, {}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--core", default="http://localhost:8000")
    parser.add_argument("--ai", default="http://localhost:8100")
    parser.add_argument("--origin", default="http://localhost:5173")
    parser.add_argument("--email", default="admin@acme.example")
    parser.add_argument("--password", default="Correct-Horse-Battery-Staple-9")
    args = parser.parse_args()

    core, ai = args.core.rstrip("/"), args.ai.rstrip("/")

    # ---- 1. Core is the token authority -----------------------------
    status, payload, _ = request(
        f"{core}/api/v1/auth/login",
        method="POST",
        body={"email": args.email, "password": args.password},
    )
    if not check("core: login issues a token", status == 200 and bool(payload), f"HTTP {status}"):
        print("\nCannot continue without a token.")
        return 1
    token = payload["access_token"]  # type: ignore[index]

    status, identity, _ = request(f"{core}/api/v1/auth/me", token=token)
    check("core: /auth/me accepts it", status == 200, f"HTTP {status}")
    tenant = (identity or {}).get("tenant_id")
    check("core: identity carries a tenant", bool(tenant), repr(tenant))

    status, jwks, _ = request(f"{core}/.well-known/jwks.json")
    check(
        "core: publishes its public JWKS",
        status == 200 and bool((jwks or {}).get("keys")),
        f"HTTP {status}",
    )

    # ---- 2. The AI Service verifies the CORE's token -----------------
    # The single most important integration check: it fails whenever
    # JWT_PRIVATE_KEY and CIQ_JWT_PUBLIC_KEY are not two halves of one
    # key pair, or the issuer/audience disagree.
    status, answer, _ = request(
        f"{ai}/api/v1/ai/ask",
        method="POST",
        token=token,
        body={"question": "What does ISO 27001 require for access control?"},
    )
    if not check("ai: accepts a Core-issued RS256 token", status == 200, f"HTTP {status} {answer}"):
        print("\nThe key pair does not match. Re-run scripts/generate-dev-keys.py --force.")
        return 1

    for field in ("question", "answer", "citations", "citation_verified", "abstained"):
        check(f"ai: /ask returns `{field}`", field in (answer or {}))

    status, _, _ = request(f"{ai}/api/v1/ai/ask", method="POST", body={"question": "x"})
    check("ai: rejects an unauthenticated call", status == 401, f"HTTP {status}")

    # ---- 3. Tenant isolation across the boundary --------------------
    foreign = {
        "id": "f-foreign",
        "tenant_id": "some-other-tenant",
        "resource_id": "bucket-x",
        "rule_id": "s3-bucket-public",
        "framework": "iso_27001",
        "control_id": "A.5.15",
        "domain": "storage",
        "status": "fail",
        "severity": "high",
        "evidence": {},
        "detected_at": "2026-01-01T00:00:00Z",
    }
    status, body, _ = request(
        f"{ai}/api/v1/ai/enrich", method="POST", token=token, body={"findings": [foreign]}
    )
    code = ((body or {}).get("error") or {}).get("code")
    check(
        "ai: blocks a cross-tenant finding",
        status == 403 and code == "tenant_isolation_violation",
        f"HTTP {status} code={code}",
    )

    # ---- 4. The Core -> AI finding contract --------------------------
    status, page, _ = request(f"{core}/api/v1/findings?limit=100", token=token)
    check("core: /findings responds", status == 200, f"HTTP {status}")
    all_findings = (page or {}).get("items", [])

    status, ai_page, _ = request(f"{core}/api/v1/findings/ai-contract?limit=100", token=token)
    check("core: /findings/ai-contract responds", status == 200, f"HTTP {status}")
    contract_items = (ai_page or {}).get("items", [])

    check(
        "contract: exactly 11 fields",
        all(len(item) == 11 for item in contract_items),
        str({len(i) for i in contract_items}),
    )
    check(
        "contract: status is only pass/fail",
        all(item["status"] in ("pass", "fail") for item in contract_items),
    )

    inconclusive = [f for f in all_findings if f.get("status") in ("unknown", "indeterminate")]
    check(
        "contract: inconclusive findings are omitted, not coerced",
        len(contract_items) == len(all_findings) - len(inconclusive),
        f"{len(contract_items)} of {len(all_findings)}, {len(inconclusive)} inconclusive",
    )

    if inconclusive:
        status, _, _ = request(
            f"{core}/api/v1/findings/{inconclusive[0]['id']}/ai-contract", token=token
        )
        check("contract: an inconclusive finding is a 409", status == 409, f"HTTP {status}")
    else:
        check("contract: an inconclusive finding is a 409", False, "no inconclusive finding seeded")

    # ---- 5. Every AI capability over the real contract ---------------
    if not contract_items:
        check("ai: capabilities have a finding to work on", False, "contract page empty")
        return 1 if FAILED else 0

    subject = contract_items[0]

    status, enriched, _ = request(
        f"{ai}/api/v1/ai/enrich", method="POST", token=token, body={"findings": [subject]}
    )
    check(
        "ai: /enrich explains a real finding",
        status == 200 and bool(enriched) and "explanation" in enriched[0],  # type: ignore[index]
        f"HTTP {status}",
    )

    status, proposal, _ = request(
        f"{ai}/api/v1/ai/remediate", method="POST", token=token, body={"finding": subject}
    )
    check("ai: /remediate proposes Terraform", status == 200 and "terraform" in (proposal or {}), f"HTTP {status}")
    check(
        "ai: a remediation is never approved",
        (proposal or {}).get("approved") is False,
        repr((proposal or {}).get("approved")),
    )

    status, mapping, _ = request(
        f"{ai}/api/v1/ai/map", method="POST", token=token, body={"finding": subject}
    )
    check("ai: /map returns a cross-framework mapping", status == 200 and "mappings" in (mapping or {}), f"HTTP {status}")

    status, money, _ = request(
        f"{ai}/api/v1/ai/financial", method="POST", token=token, body={"finding": subject}
    )
    check("ai: /financial returns a range", status == 200 and "min_mad" in (money or {}), f"HTTP {status}")
    if status == 200:
        check(
            "ai: the range is ordered, not a point estimate",
            float(money["min_mad"]) <= float(money["max_mad"]),  # type: ignore[index]
            f"{money.get('min_mad')}..{money.get('max_mad')}",  # type: ignore[union-attr]
        )

    status, narrative, _ = request(
        f"{ai}/api/v1/ai/correlate",
        method="POST",
        token=token,
        body={"findings": contract_items[: min(3, len(contract_items))]},
    )
    check("ai: /correlate returns a narrative", status == 200 and "narrative" in (narrative or {}), f"HTTP {status}")

    if status == 200 and enriched:
        status, draft, _ = request(
            f"{ai}/api/v1/ai/report", method="POST", token=token, body={"findings": enriched}
        )
        check(
            "ai: /report drafts an executive summary",
            status == 200 and "executive_summary" in (draft or {}),
            f"HTTP {status}",
        )

    # ---- 6. Browser reachability (CORS) ------------------------------
    for label, base in (("core", core), ("ai", ai)):
        path = "/api/v1/auth/login" if label == "core" else "/api/v1/ai/ask"
        _, _, headers = request(
            f"{base}{path}",
            method="OPTIONS",
            headers={
                "Origin": args.origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        allowed = headers.get("access-control-allow-origin") or headers.get(
            "Access-Control-Allow-Origin"
        )
        check(f"{label}: answers a browser preflight from {args.origin}", allowed == args.origin, repr(allowed))
        check(f"{label}: does not allow a wildcard origin", allowed != "*", repr(allowed))

    print(f"\n{len(PASSED)} passed, {len(FAILED)} failed")
    return 1 if FAILED else 0


if __name__ == "__main__":
    raise SystemExit(main())
