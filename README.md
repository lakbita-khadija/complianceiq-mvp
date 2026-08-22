# ComplianceIQ

A multi-cloud compliance and security posture platform (CSPM) with a grounded
AI copilot. It scans AWS and Azure accounts against a rule catalog, scores the
result against compliance frameworks, and lets a security team investigate
findings with an AI service whose every claim is backed by a citation from a
compliance corpus.

---

## 1. Overview

ComplianceIQ is three deployable components and one shared identity model.

| Component | What it owns |
|---|---|
| **Core Service** | Authentication, tenants, RBAC, cloud scanning, the rule engine, findings, compliance scores, resources, risk and attack paths. The **only** issuer of tokens. |
| **AI Service** | Retrieval-augmented compliance intelligence: grounded Q&A, finding explanation, remediation proposals, cross-framework control mapping, financial exposure, correlation, report drafting. It **only verifies** tokens; it never issues them. |
| **Frontend** | A React single-page application over both APIs. |

The two backends are independent services that share nothing but a JWT public
key and one narrow data contract. The AI Service never touches the Core's
database and never scans a cloud; the Core knows nothing about retrieval or
language models.

---

## 2. Architecture

```
                        ┌──────────────────────────┐
                        │     React Frontend       │
                        │  Overview · Findings     │
                        │  Compliance · Scans      │
                        │  Risk · AI Copilot       │
                        └───────┬──────────┬───────┘
                                │          │
                RS256 JWT ──────┘          └────── RS256 JWT
                                │          │        (same token)
                    ┌───────────▼──┐   ┌───▼──────────┐
                    │ Core Service │   │  AI Service  │
                    │              │   │              │
                    │ Auth (signs) │   │ RAG pipeline │
                    │ Findings     │◄──┤ LangGraph    │
                    │ Compliance   │   │ Copilot      │
                    │ Scans        │   │ Remediation  │
                    │ Risk         │   │ Mapping      │
                    │ Resources    │   │ Financial    │
                    └───────┬──────┘   └───────┬──────┘
                            │                  │
                     ┌──────▼──────┐    ┌──────▼───────┐
                     │ PostgreSQL  │    │ Corpus +     │
                     │ (Alembic)   │    │ vector store │
                     └─────────────┘    └──────────────┘

                            Terraform (AWS / Azure)
                     reference + test infrastructure
```

Two arrows matter:

* **Frontend → both APIs with the same token.** One login. The Core signs it;
  the AI Service verifies it with the public half of the same key pair.
* **AI Service → Core.** When `CIQ_CORE_CLIENT=http`, the AI Service fetches
  findings from the Core over REST, forwarding the caller's own token, so the
  Core authorizes the request against the same identity. There is no service
  account and no ambient credential.

---

## 3. Repository structure

```
.
├── backend/
│   ├── core-service/          Core Service (FastAPI, hexagonal)
│   │   ├── domain/            Entities, value objects, policies
│   │   ├── application/       Use cases
│   │   ├── infrastructure/    Persistence, cloud SDKs, auth, rules
│   │   ├── presentation/      HTTP routers and schemas
│   │   ├── contracts/         The published AI-service contract
│   │   ├── rules/             AWS/Azure rule catalog (YAML)
│   │   ├── terraform/         Reference + test infrastructure
│   │   ├── migrations/        (under infrastructure/persistence/postgres)
│   │   ├── docs/              Contract, ADR and architecture docs
│   │   ├── tests/             2247 tests
│   │   ├── composition.py     Composition root
│   │   └── Dockerfile
│   │
│   └── ai-service/            AI Service (FastAPI, hexagonal)
│       ├── src/complianceiq/
│       │   ├── domain/        Contracts, grounding + tenant policies
│       │   ├── application/   Agents, LangGraph graphs, retrieval
│       │   ├── infrastructure/ LLM providers, vector store, auth
│       │   └── presentation/  HTTP routers and schemas
│       ├── corpus/frameworks/ The compliance corpus (5 documents)
│       ├── prompts/           Versioned prompt templates
│       ├── migrations/        pgvector schema
│       ├── tests/             282 tests
│       └── Dockerfile
│
├── frontend/                  React 19 + TypeScript + Vite + Tailwind v4
│   ├── src/pages/             Overview, Findings, Compliance, Scans, AICopilot…
│   ├── src/lib/api/           One API client, both services
│   └── Dockerfile
│
├── tests/integration/         Cross-service verification (see §19)
├── scripts/                   Key generation and operational helpers
├── docs/                      Cross-cutting architecture notes
├── docker-compose.yml         The whole stack
├── .env.example               Every variable, documented
└── README.md
```

**Terraform lives under `backend/core-service/terraform/`**, not at the
repository root. It provisions the infrastructure the Core scans, and the
Core's own test suite asserts that its modules line up with the rule catalog.
Moving it away from the service it belongs to would break that relationship.

---

## 4. Services

| Service | Port (local) | Docs | Health |
|---|---|---|---|
| Frontend | 5173 | — | — |
| Core Service | 8000 | `/docs` | `/health` |
| AI Service | 8100 | `/docs` | `/health`, `/health/ready` |
| PostgreSQL | 5432 | — | — |

---

## 5. Frontend

React 19, TypeScript, Vite 8, Tailwind CSS v4 (CSS-based `@theme`, no
`tailwind.config.js`), oxlint, Vitest.

Pages: Login, Overview, Findings, Cloud, Compliance, Scans, Risk & Attack
Paths, Reports, **AI Copilot**, Settings.

One API client (`src/lib/api/client.ts`) serves both backends. It takes an
optional per-request `baseUrl`; the AI module passes the AI origin. There is
deliberately no second client and no second state library.

An AI-service `401` does **not** log you out. A 401 from the AI Service usually
means *that* service is misconfigured (wrong issuer, audience or public key),
which says nothing about your Core session, so it surfaces as an error inside
the AI panel.

---

## 6. Core API

Base path `/api/v1`.

```
POST /auth/login                     email + password  -> RS256 token
GET  /auth/me                        the caller's identity
GET  /.well-known/jwks.json          public verification keys

GET  /findings                       filter, sort, paginate
GET  /findings/{id}                  one finding, with graph context
GET  /findings/ai-contract           the AI-contract projection (list)
GET  /findings/{id}/ai-contract      the AI-contract projection (one)

GET  /scores                         compliance scores by scope
GET  /scans, /scans/{key}            scan history
GET  /resources, /attack-paths       inventory and risk
```

---

## 7. AI/RAG service

Base path `/api/v1`.

```
POST /ai/ask            question (+ optional framework)  -> grounded answer
POST /ai/enrich         findings[]                       -> explanations
POST /ai/enrich/by-ids  finding ids                      -> explanations
POST /ai/remediate      finding                          -> Terraform proposal
POST /ai/map            finding                          -> cross-framework map
POST /ai/financial      finding                          -> MAD exposure range
POST /ai/correlate      findings[]                       -> risk narrative
POST /ai/report         enriched findings[]              -> executive summary

GET  /findings, /findings/{id}       read-through to the Core
```

**Remediation is never applied.** `RemediationProposal.approved` is forced to
`false` on construction — a caller that explicitly passes `true` still gets
`false` — and no code path in the service applies anything. It proposes;
a human disposes.

---

## 8. Authentication

One issuer, one key pair, one token.

```
User → POST /auth/login (Core)
     → RS256 JWT { sub, tenant_id, roles, iss, aud, exp }
     → Frontend stores it
     → sent to BOTH the Core API and the AI API
```

* The **Core** signs with `JWT_PRIVATE_KEY` (PKCS#8 PEM) and publishes the
  public half at `/.well-known/jwks.json`.
* The **AI Service** verifies with `CIQ_JWT_PUBLIC_KEY` (the same key as a JWK).
* `JWT_ISSUER` / `JWT_AUDIENCE` must match `CIQ_JWT_ISSUER` / `CIQ_JWT_AUDIENCE`.

`scripts/generate-dev-keys.py` derives both values from one generated key pair
and writes them to `.env`, which is what keeps them in step.

Neither service generates a key at boot: a key created at startup would
invalidate every outstanding token on each restart and would differ between
replicas, so two instances behind a load balancer would reject each other's
tokens.

The AI Service can mint its own HS256 tokens for standalone testing
(`CIQ_ENABLE_DEV_LOGIN`). **Keep it `false`** in the integrated stack and in
production — it is a second authority and defeats the model above.

---

## 9. Tenant isolation

The tenant always comes from the verified token, never from a request
parameter. There is no `tenant_id` query parameter or body field a client can
set.

The AI Service re-checks every finding it is given against the caller's tenant
and answers `403 tenant_isolation_violation` on a mismatch — including for
findings it fetched from the Core itself, so a Core bug cannot leak another
tenant's data through it.

---

## 10. API contracts

### The finding AI contract

The AI Service's `Finding` model is a strict 11-field shape whose `status` is
only `pass` or `fail`, and whose `framework` and `domain` are closed
vocabularies. The Core's own `FindingResource` is richer and has a four-valued
status (`pass`, `fail`, `unknown`, `indeterminate`).

The Core therefore publishes a dedicated projection at
`/findings/ai-contract`, and **that** is what reaches the AI Service. The
translation is lossy on purpose:

| Case | Behaviour |
|---|---|
| `unknown` / `indeterminate` finding, list endpoint | **Omitted.** `total` still counts it, so `len(items)` can be smaller than the page size. |
| `unknown` / `indeterminate` finding, detail endpoint | **409 Conflict.** |
| Framework or domain outside the closed vocabulary | **409 Conflict.** |

Nothing is coerced. The scanner declined to reach a verdict, and the boundary
does not invent one on its behalf. The frontend disables "Analyse with AI
Copilot" for such findings and states the reason.

### Error envelope

Both services answer failures identically, so a client parses errors one way:

```json
{ "error": { "code": "...", "message": "...", "correlation_id": "...", "details": {} } }
```

No stack trace, SQL error, or filesystem path is ever returned.

---

## 11. RAG architecture

```
corpus/frameworks/*.json
        │
        ▼  ingestion + chunking
     chunks  ──────────────┐
        │                  │
        ▼ embeddings       ▼ keyword index
  vector search      lexical search
        └────────┬─────────┘
                 ▼
      Reciprocal Rank Fusion
                 ▼
             reranking
                 ▼
        MMR diversification
                 ▼
          score threshold      ← empty ⇒ abstain
                 ▼
        context assembly ([1]…[n] blocks)
                 ▼
                LLM
                 ▼
     answer + verified citations
```

* **Corpus:** ISO/IEC 27001, Loi 05-20 (Morocco), DNSSI, NIST CSF, SOC 2.
  Offline baseline: **5 documents, 23 chunks** (a verification expectation, not
  a hardcoded value — the loader reports what it actually ingested at boot).
* ISO text is **not** reproduced. The corpus holds control identifiers and
  original summaries, per that standard's copyright terms.
* Retrieved content is wrapped in untrusted-content sentinels before it reaches
  the model — a prompt-injection defence.
* Metadata filters are applied *inside* both searches, so an out-of-scope
  framework is never ranked in the first place.

### Reading `citation_verified` correctly

The AI responses carry a `citation_verified` flag. **It is not a confidence
score, and the frontend never renders it as one.** The copilot graph verifies
the retrieved citations against themselves, and the retrieval score threshold
defaults to `0`, so the flag is true for almost any question that returns
anything. The UI states *"Grounded in N sources"* — a provenance fact — and
never a percentage, a quality badge, or "verified answer".

Abstention is a real, first-class outcome: when retrieval returns nothing, the
service answers *"Not covered by the provided sources"* rather than guessing,
and the UI renders that as its own state.

---

## 12. LLM configuration

`CIQ_LLM_PRIMARY_PROVIDER` selects the provider:

| Value | Credentials | Use |
|---|---|---|
| `fake` (default) | none | **Schema and integration verification only.** |
| `anthropic` | `CIQ_ANTHROPIC_API_KEY` | Real answers. |
| `openai_compatible` | `CIQ_OPENAI_API_KEY`, `CIQ_OPENAI_BASE_URL` | Real answers. |

> **The `fake` provider echoes the rendered prompt back as the answer.** That
> is enough to verify every schema, state, error path and integration seam, and
> it is **not** enough to judge answer quality. Set a real provider before
> evaluating what the AI actually says.

Never commit an API key. `.env` is gitignored.

---

## 13. Environment variables

`.env.example` is the complete, commented list. The essentials:

| Variable | Service | Notes |
|---|---|---|
| `JWT_PRIVATE_KEY` | Core | PKCS#8 PEM. Generated by the script; never committed. |
| `CIQ_JWT_PUBLIC_KEY` | AI | The matching public key as a JWK. |
| `JWT_ISSUER` / `CIQ_JWT_ISSUER` | both | Must match. |
| `JWT_AUDIENCE` / `CIQ_JWT_AUDIENCE` | both | Must match. |
| `CORS_ORIGINS` | Core | Comma-separated browser origins. |
| `CIQ_CORS_ORIGINS` | AI | Comma-separated browser origins. |
| `CIQ_LLM_PRIMARY_PROVIDER` | AI | `fake` \| `anthropic` \| `openai_compatible` |
| `CIQ_CORE_CLIENT` | AI | `http` (real Core) or `stub` (offline) |
| `CIQ_VECTOR_STORE` | AI | `memory` or `pgvector` |
| `COMPLIANCEIQ_DB_*` | Core | PostgreSQL connection |
| `VITE_API_BASE_URL` | Frontend | Baked in at **build** time |
| `VITE_AI_API_BASE_URL` | Frontend | Baked in at **build** time |

`VITE_*` values are inlined into the bundle at build time and must be URLs the
**browser** can reach — never a Docker service name.

---

## 14. Local installation (without Docker)

Prerequisites: Python 3.11+, Node 22+, PostgreSQL 16 (optional — see §16).

```bash
cp .env.example .env
python scripts/generate-dev-keys.py       # fills in both halves of the key pair

# Core Service
python -m venv .venv-core && . .venv-core/bin/activate
pip install -e "backend/core-service[serve]"
deactivate

# AI Service
python -m venv .venv-ai && . .venv-ai/bin/activate
pip install -r backend/ai-service/requirements.txt
pip install -e backend/ai-service
deactivate

# Frontend
cd frontend && npm ci && cd ..
```

---

## 15. Docker usage

```bash
cp .env.example .env
python scripts/generate-dev-keys.py
docker compose up --build
```

Brings up PostgreSQL, applies migrations, then starts the Core, the AI Service
and the frontend. Open <http://localhost:5173>.

```bash
docker compose ps          # status
docker compose logs -f ai  # follow one service
docker compose down        # stop
docker compose down -v     # stop and delete the database volume
```

---

## 16. Database setup

The **Core Service** uses PostgreSQL with Alembic migrations. Under Docker
Compose a `migrate` service applies them once before the API starts. Manually:

```bash
cd backend/core-service
alembic upgrade head
```

The `migrate` service is separate from the API so that scaling the API to N
replicas does not run N concurrent migrations against one database.

The **AI Service** needs no database by default: `CIQ_VECTOR_STORE=memory`
builds the index in-process at boot from the bundled corpus. For persistence
set `CIQ_VECTOR_STORE=pgvector` and apply `backend/ai-service/migrations/`
against a PostgreSQL instance with the `pgvector` extension.

---

## 17. Terraform

Location: `backend/core-service/terraform/` (`aws/` and `azure/`).

```bash
cd backend/core-service/terraform/aws

terraform fmt -recursive -check     # formatting
terraform init                      # providers (needs registry access)
terraform validate                  # configuration
terraform plan  -var-file=…         # review — changes nothing
terraform apply -var-file=…         # CREATES REAL CLOUD RESOURCES, COSTS MONEY
terraform destroy -var-file=…       # tear down
```

Credentials come from your normal cloud CLI configuration (`aws configure`,
`az login`) or a CI OIDC role — deliberately **not** from `.env`, so cloud
credentials are never one `cat` away.

`plan` is safe and read-only. `apply` and `destroy` change real infrastructure;
run them only against an account you intend to change.

---

## 18. Running the application

```bash
cp .env.example .env
python scripts/generate-dev-keys.py

# Terminal 1 — Core (in-memory demo data, no database required)
set -a && . ./.env && set +a
PYTHONPATH=. python -m uvicorn tests.integration.core_harness:app --port 8000

# Terminal 2 — AI Service
cd backend/ai-service
set -a && . ../../.env && set +a
CIQ_KNOWLEDGE_CORPUS_DIR="$PWD/corpus/frameworks" \
CIQ_PROMPTS_DIR="$PWD/prompts" \
CIQ_CORE_API_BASE_URL=http://127.0.0.1:8000 \
python -m uvicorn complianceiq.asgi:app --port 8100

# Terminal 3 — Frontend
cd frontend
VITE_API_BASE_URL=http://localhost:8000 \
VITE_AI_API_BASE_URL=http://localhost:8100 \
npm run dev
```

Open <http://localhost:5173> and sign in:

```
admin@acme.example
Correct-Horse-Battery-Staple-9
```

> `tests/integration/core_harness.py` runs the **real** Core routers,
> serializers, JWT issuer and tenant scoping over in-memory repositories with a
> seeded demo tenant. It exists so the stack runs without a database. For the
> database-backed Core, use Docker Compose (§15), which runs
> `composition.build_production_app`.

---

## 19. Testing

```bash
# Core Service — 2247 tests
cd backend/core-service && python -m pytest

# AI Service — 282 tests
cd backend/ai-service && python -m pytest

# Frontend
cd frontend
npm run lint          # oxlint
npx tsc --noEmit      # typecheck
npm run build
npx vitest run

# Terraform
cd backend/core-service/terraform && terraform fmt -recursive -check
cd aws && terraform init && terraform validate

# Cross-service integration (both services must be running — see §18)
python tests/integration/verify_integration.py \
    --core http://localhost:8000 \
    --ai   http://localhost:8100 \
    --origin http://localhost:5173
```

`verify_integration.py` covers what neither service's own suite can: that the
Core's token is accepted by the AI Service, that tenant isolation holds across
the boundary, that the AI-contract projection matches what the AI Service will
parse (including its 409 refusals), that every AI capability answers over that
contract, and that both APIs answer a browser preflight without a wildcard
origin.

---

## 20. MVP verification

The end-to-end flow this MVP supports:

1. Start the stack (§15 or §18).
2. Sign in — the Core issues an RS256 token.
3. Overview, Findings, Compliance, Scans all render real data.
4. Open **AI Copilot**, ask a compliance question, get a grounded answer with
   real citations in the sources panel.
5. From **Findings**, open a finding and choose **Analyse with AI Copilot**.
6. Run **Explain**, **Remediate** (Terraform proposal, marked never-applied),
   **Map across frameworks**, **Estimate financial exposure**.
7. Select several findings, run **Correlate** and **Draft report**.
8. An inconclusive finding refuses AI analysis and says why.
9. A cross-tenant request is refused with a structured error.

---

## 21. Known limitations

* **AI answer quality is unverified.** The default `fake` provider echoes the
  prompt. Schemas, states and integration are verified; prose is not.
* **`citation_verified` is not a confidence signal** (§11).
* **The AI Service cannot see compliance posture, scans, resources, risk or
  attack paths.** It accepts findings and free-text questions only. There is
  deliberately no AI action on the Scans or Risk pages.
* **No conversation history and no streaming.** The AI Service is stateless and
  has no streaming endpoint. The Copilot's "Current investigation" feed is
  session-only React state and is labelled as such.
* **No compliance control titles or objectives over HTTP.** They exist only in
  the Core's catalog module, which no endpoint serves, so the Compliance UI
  shows control identifiers without invented prose.
* **`terraform validate` was not executed in the build environment** used to
  assemble this release — its egress policy blocks `registry.terraform.io`, so
  providers could not be downloaded. `terraform fmt -recursive -check` passes.
  Run `terraform init && terraform validate` where the registry is reachable.
* **`docker compose up` was not executed in that environment either** (no
  Docker daemon). The compose file is validated with `docker compose config`;
  the stack was verified by running the three services natively.
* **Scan submission is not wired in the demo Core.** Listing and reading scans
  work; submitting one returns the honest "not configured" 503 the composition
  root provides. Real scanning requires cloud credentials and the
  database-backed Core.

---

## 22. Security considerations

* **Never commit `.env`.** It is gitignored and holds the signing key.
* **Rotate the signing key** if it has ever been shared or committed. Rotating
  invalidates every outstanding token, which is the point.
  ```bash
  python scripts/generate-dev-keys.py --force
  ```
* **A previously published private key must be treated as compromised.** An
  earlier revision of the AI/RAG source repository committed a
  `secrets/core-signing.pem`. That file is **not** part of this project and is
  excluded from this package, but any environment that ever used it must have
  its key pair rotated and any token signed with it treated as forgeable.
* **Never use `allow_origins=["*"]`.** Both APIs are bearer-authenticated and
  tenant-scoped; a wildcard origin on a credentialed API lets any page on the
  internet read a signed-in user's findings. Both services take an explicit
  comma-separated origin list.
* **Keep `CIQ_ENABLE_DEV_LOGIN=false`.** It is a second token authority.
* **Passwords** are hashed with Argon2id; **API keys** with SHA-256 compared
  using a constant-time comparison.
* **Cloud credentials** never come from `.env` — only from the standard
  provider credential chain or a CI OIDC role.
* **No secret is logged.** Settings holding secrets are typed so their `repr`
  is masked, and error responses never carry internals.

---

## 23. Production deployment notes

The bundled `docker-compose.yml` is a **development** stack: one instance per
service, a throwaway database password, Postgres published on loopback, and
permissive local origins. For production, at minimum:

* Put the signing key in a secret manager and **mount** it; do not pass it as a
  plain environment variable.
* Use a managed PostgreSQL with backups and TLS; do not run the bundled
  container.
* Set `CIQ_ENVIRONMENT=production` (this refuses to enable dev login even if it
  is switched on) and a real `CIQ_LLM_PRIMARY_PROVIDER`.
* Terminate TLS in front of both APIs and set the real frontend origin in
  `CORS_ORIGINS` / `CIQ_CORS_ORIGINS`.
* Run the `migrate` step as a job before rolling the API, not per replica.
* Set `CIQ_VECTOR_STORE=pgvector` so the index is not rebuilt on every boot.
* Scale the Core and AI independently; both are stateless apart from their
  data stores.

---

## 24. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| AI calls return **401** while the Core works | Key pair halves do not match, or issuer/audience differ | `python scripts/generate-dev-keys.py --force`, restart both |
| Browser console shows a **CORS** error | The origin is not in `CORS_ORIGINS` / `CIQ_CORS_ORIGINS` | Add it, restart the service |
| AI answers are the prompt echoed back | `CIQ_LLM_PRIMARY_PROVIDER=fake` | Set a real provider and its key |
| Every AI question abstains | The corpus did not load | Check the boot log for `corpus_autoloaded`; set `CIQ_KNOWLEDGE_CORPUS_DIR` to an absolute path |
| Core fails to start: `JWT_PRIVATE_KEY is not set` | `.env` not loaded, or the key was never generated | `set -a && . ./.env && set +a`, then the key script |
| PEM parse error on startup | The key was written with escaped `\n` | Regenerate with `scripts/generate-dev-keys.py` (it writes real newlines inside quotes) |
| Frontend calls the wrong host | `VITE_*` are build-time | Rebuild the frontend (or the image) after changing them |
| "Analyse with AI Copilot" is disabled | The finding is inconclusive | Expected — see §10 |
| `terraform init` fails on the registry | Restricted egress | Run where `registry.terraform.io` is reachable |

---

## 25. Future roadmap

* **Real AWS scan end-to-end** — provision the Terraform test infrastructure,
  run a live scan against it with real credentials, and assert the findings it
  produces (see the handover note below).
* Azure scan coverage to parity with AWS.
* Serve compliance control titles and objectives over HTTP so the Compliance UI
  can show them without inventing prose.
* Persistent AI conversations and a streaming endpoint, if the product wants
  them — both are absent by design today, not by oversight.
* Expose compliance posture and scans to the AI Service so it can reason about
  them; today it deliberately cannot.
* PDF rendering for the executive report draft.
* Scan submission wired into the demo composition root.
