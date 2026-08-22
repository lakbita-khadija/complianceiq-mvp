# AI Service — CORS change needed for the ComplianceIQ frontend

**Repository:** `fatii-elb/ciq-final`, `ai-service/`
**Audience:** the AI service maintainer
**Status:** blocking browser integration. Nothing else about the AI service needs to change.

## The problem

`ai-service` mounts its own bundled single-page app at `/` and is therefore
same-origin with its own client (`composition.py`, `_mount_frontend`). No
`CORSMiddleware` is registered anywhere in the service — verified by grep across
`src/`, and by reading `composition.build_app`.

The ComplianceIQ React frontend is a **separate origin** (`http://localhost:5173`
in development, and its own host in deployment). As shipped, every call it makes
to `/api/v1/ai/*` fails the browser's CORS preflight before the request reaches
FastAPI. The endpoints themselves are correct; the browser never gets to use them.

This is the same situation the Core Service was in, and it was resolved there the
same way: CORS as operator configuration, not a code special case.

## The change

Add one setting and one middleware registration. Both mirror what already exists
in the Core Service.

### 1. `src/complianceiq/infrastructure/config/settings.py`

Add to `Settings`, near the other HTTP server fields:

```python
    # Browser origins allowed to call this API cross-origin. Empty (the
    # default) keeps today's behaviour exactly: no CORS middleware is added,
    # which is correct when the bundled same-origin frontend is the only
    # client. Set CIQ_CORS_ORIGINS to a comma-separated list to allow a
    # separately-hosted frontend.
    cors_origins: tuple[str, ...] = ()
```

`pydantic-settings` parses a comma-separated environment variable into a tuple
of strings without further work.

### 2. `src/complianceiq/composition.py`, in `build_app`

Register it with the other middleware. Note that middleware executes in reverse
registration order, so this must be added **last** (outermost) — a preflight
`OPTIONS` must be answered before `RequestSizeLimitMiddleware` or the metrics
middleware see it:

```python
    if settings.cors_origins:
        from fastapi.middleware.cors import CORSMiddleware

        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(settings.cors_origins),
            allow_credentials=True,
            allow_methods=["GET", "POST"],
            allow_headers=["Authorization", "Content-Type"],
        )
```

Place this after the `CorrelationIdMiddleware` registration and before
`_mount_frontend(app, settings)`.

### 3. `.env.example`

```
# Comma-separated browser origins allowed to call this API cross-origin.
# Empty means same-origin only (the bundled frontend).
CIQ_CORS_ORIGINS=http://localhost:5173
```

## Why these specific values

- **`allow_origins` explicit, never `*`.** The API is authenticated with a
  bearer token and returns tenant-scoped data. A wildcard origin on a
  credentialed API is what lets any page on the internet read a signed-in
  user's findings.
- **`GET, POST` only.** That is the complete method surface of the service —
  every AI capability is a POST, the findings and health reads are GETs.
- **`Authorization, Content-Type` only.** The frontend sends the bearer token
  and a JSON content type. Nothing else.
- **Default empty.** With no `CIQ_CORS_ORIGINS` set, `build_app` behaves
  byte-identically to today, so this cannot regress the bundled frontend or any
  existing deployment.

## What is *not* being asked for

No change to any endpoint, schema, agent, graph, prompt, retrieval parameter, or
auth rule. The ComplianceIQ frontend consumes the existing contract exactly as
published — `CopilotAnswer`, `EnrichedFinding`, `RemediationProposal`,
`ControlMapping`, `FinancialRiskAssessment`, and the `{error: {...}}` envelope —
and it has been written against the shapes the running service actually returns.

## Verification

With the setting applied and the service running:

```bash
curl -i -X OPTIONS http://localhost:8100/api/v1/ai/ask \
  -H 'Origin: http://localhost:5173' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: authorization,content-type'
```

Expected: `204`, with `access-control-allow-origin: http://localhost:5173` and
`access-control-allow-headers` naming both requested headers.

## Separate, unrelated, and urgent

`secrets/core-signing.pem` in the repository root is an **RSA private key**, and
it is tracked in git in a public repository (`git ls-files` lists it, alongside a
tracked `.env` holding the matching public key). Any RS256 token signed with that
key must be considered forgeable by anyone who has read the repository.

Rotate the key pair, purge both files from git history, and add them to
`.gitignore`. This is independent of the CORS change and does not block the
frontend, but it should not wait on it.
