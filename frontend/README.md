# ComplianceIQ Frontend

React + TypeScript + Vite + Tailwind. Consumes the ComplianceIQ Core REST
API — it owns no data of its own and trusts Core as the sole source of
truth for authentication, RBAC, and tenant scoping.

## Configuration

```
cp .env.example .env.local
```

| Variable | Required | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | Yes | Core's base URL, no trailing slash. Read once at module load (`lib/api/client.ts`) — never hardcoded, so the same build can point at any Core deployment via environment configuration. |

`.env.local` is gitignored; the hosting platform supplies this variable
in deployment.

## Deployment requirement: CORS

This frontend and Core almost always run on different origins (different
port in dev, different subdomain in production). The browser enforces
CORS on every request between them — this is **Core's configuration to
set, not something the frontend can or should work around**:

```
Frontend origin  ──requires──▶  Core's CORS_ORIGINS env var
      (e.g. https://app.example.com)   (must include the frontend's exact origin)
                                              │
                                              ▼
                                     Core API (RS256-authenticated)
```

Core's default `cors_origins` is empty — see
`composition.py::build_production_app` in the Core repository — so
without this configured, every authenticated request (starting with
`POST /api/v1/auth/login`) fails a CORS preflight in the browser before
it reaches the frontend's own error handling at all. Verified directly:
the symptom is a browser-level `CORS policy` console error, not one of
this app's own error states.

If you hit this, the fix is operator-side: set `CORS_ORIGINS` on the
Core deployment to the frontend's origin(s). There is nothing to change
here — no `mode: "no-cors"`, no dev proxy papering over it. Either would
hide a real misconfiguration rather than fix it.

## Scripts

```
npm run dev       # Vite dev server
npm run build     # typecheck (tsc -b) + production build
npm run preview   # serve the production build locally
npm run lint      # oxlint
npm run test      # vitest
```
