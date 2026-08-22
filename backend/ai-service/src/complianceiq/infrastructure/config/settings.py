"""Application configuration (twelve-factor, via ``pydantic-settings``).

All configuration comes from environment variables (prefix ``CIQ_``) or a local
``.env`` file — never from hard-coded literals in source. Settings are validated
once at startup and then treated as immutable; a misconfiguration fails fast and
loudly rather than surfacing as a mysterious runtime error later.

Secrets (API keys, JWT keys, DB URLs) are typed as ``SecretStr`` so they cannot
be accidentally logged: their ``repr`` is ``**********`` and the raw value is
only reachable via an explicit ``.get_secret_value()`` call.
"""

from __future__ import annotations

from decimal import Decimal
from enum import StrEnum
from functools import lru_cache

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Environment(StrEnum):
    """Deployment environment. Governs environment-specific behaviour."""

    LOCAL = "local"
    DEV = "dev"
    STAGING = "staging"
    PRODUCTION = "production"


class LLMProviderName(StrEnum):
    """Selectable primary LLM provider. ``fake`` requires no credentials."""

    FAKE = "fake"
    ANTHROPIC = "anthropic"
    OPENAI_COMPATIBLE = "openai_compatible"


class Settings(BaseSettings):
    """Strongly-typed, validated application settings.

    Field names map to ``CIQ_<UPPER_SNAKE>`` environment variables. See
    ``.env.example`` for the full template.
    """

    model_config = SettingsConfigDict(
        env_prefix="CIQ_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        frozen=True,
    )

    # --- Identity ---
    app_name: str = "complianceiq-ai"
    environment: Environment = Environment.LOCAL
    debug: bool = False

    # --- Logging ---
    log_level: str = "INFO"
    log_json: bool = True

    # --- HTTP server ---
    host: str = "0.0.0.0"
    port: int = Field(default=8000, ge=1, le=65535)
    request_max_bytes: int = Field(default=1_048_576, ge=1_024)
    # Browser origins allowed to call this API cross-origin. Empty (the
    # default) adds no CORS middleware at all, which is correct when the
    # bundled same-origin frontend is the only client. Set
    # CIQ_CORS_ORIGINS to a comma-separated list so a separately-hosted
    # frontend (the ComplianceIQ React app) can reach these endpoints.
    # Never "*": this API is bearer-authenticated and tenant-scoped, and
    # a wildcard origin on a credentialed API lets any page read a
    # signed-in user's findings.
    #
    # Typed as a plain string, not a tuple: pydantic-settings JSON-decodes
    # any "complex" (sequence) field straight from the environment, before
    # validators run, so a tuple-typed field would reject the plain
    # comma-separated form outright. Read it through
    # `allowed_cors_origins` below.
    cors_origins: str = ""

    # --- Frontend / developer affordances ---
    # Serve the bundled single-page frontend (``frontend/``) from this app at the
    # same origin (no CORS needed). Static assets only; the API is unchanged.
    serve_frontend: bool = True
    # Expose ``POST /api/v1/auth/dev-token`` to mint short-lived HS256 tokens for
    # local testing. Gated to non-production environments and refuses to run in
    # production even if forced on — never a way to bypass real auth.
    enable_dev_login: bool = True
    # Seed the in-process Core stub with a richer, realistic demo dataset (a
    # superset of the canonical sample) so the frontend has meaningful findings to
    # render offline. Ignored when ``core_client == "http"``.
    core_demo_seed: bool = True

    # --- Security / auth (verification only; Core Service issues tokens) ---
    jwt_audience: str = "complianceiq"
    jwt_issuer: str = "complianceiq-core"
    jwt_public_key: SecretStr = SecretStr("")
    # Phase 5 uses a symmetric HS256 verifier for local dev/testing; Phase 6
    # swaps in the Core's asymmetric public key (jwt_public_key) behind the same
    # TokenVerifier port. This shared secret both mints (Core, in dev) and
    # verifies HS256 tokens.
    jwt_hs256_secret: SecretStr = SecretStr("dev-insecure-hs256-secret-change-me")

    # --- Database (wired in Phase 6) ---
    database_url: SecretStr = SecretStr(
        "postgresql+asyncpg://complianceiq:complianceiq@postgres:5432/complianceiq"
    )

    # --- LLM providers (Phase 2) ---
    llm_primary_provider: LLMProviderName = LLMProviderName.FAKE

    # Anthropic (Claude) — primary provider when selected.
    anthropic_api_key: SecretStr = SecretStr("")
    anthropic_model_reasoning: str = "claude-3-5-sonnet-latest"
    anthropic_model_fast: str = "claude-3-5-haiku-latest"

    # OpenAI-compatible — secondary provider / fallback / embeddings.
    openai_base_url: str = ""
    openai_api_key: SecretStr = SecretStr("")
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    openai_embedding_dimensions: int = Field(default=1536, gt=0)

    # --- AI gateway policies (Phase 2) ---
    gateway_request_timeout_seconds: float = Field(default=30.0, gt=0)
    gateway_max_retries: int = Field(default=2, ge=0)
    gateway_retry_base_delay_seconds: float = Field(default=0.5, gt=0)
    gateway_retry_max_delay_seconds: float = Field(default=8.0, gt=0)
    gateway_rate_limit_per_minute: int = Field(default=60, gt=0)
    gateway_tenant_budget_usd: Decimal = Field(default=Decimal("50"), ge=Decimal(0))
    gateway_cache_ttl_seconds: int = Field(default=3600, ge=0)

    # --- Knowledge base & retrieval (Phase 3) ---
    knowledge_corpus_dir: str = "corpus/frameworks"
    knowledge_corpus_version: str = "v1"
    knowledge_autoload: bool = True  # ingest the bundled corpus at startup
    retrieval_candidate_multiplier: int = Field(default=4, ge=1, le=20)
    retrieval_rerank_top_k: int = Field(default=20, ge=1, le=100)
    retrieval_rrf_k: int = Field(default=60, ge=1)
    retrieval_mmr_lambda: float = Field(default=0.5, ge=0.0, le=1.0)
    retrieval_context_token_budget: int = Field(default=2000, ge=128)
    retrieval_chunk_max_tokens: int = Field(default=400, ge=64)

    # --- Prompts & agents (Phase 4) ---
    prompts_dir: str = "prompts"
    agent_max_iterations: int = Field(default=8, ge=1, le=100)
    agent_wall_clock_seconds: float = Field(default=60.0, gt=0)

    # --- Core Service client (Phase 6) ---
    # `stub` uses the in-process seeded client (offline default); `http` calls the
    # real Core over REST at core_api_base_url, forwarding the caller's JWT.
    core_api_base_url: str = "http://core-stub:9000"
    core_client: str = "stub"
    core_request_timeout_seconds: float = Field(default=10.0, gt=0)

    # --- Vector store backend (Phase 6) ---
    # `memory` is the offline default; `pgvector` uses PostgreSQL + pgvector at
    # database_url (see ADR-0005 / migrations/).
    vector_store: str = "memory"

    @property
    def allowed_cors_origins(self) -> tuple[str, ...]:
        """`CIQ_CORS_ORIGINS` split into individual origins.

        Comma-separated is the convention operators expect and what the
        Core Service already uses for its own CORS_ORIGINS, so the two
        services are configured the same way. Empty means no CORS
        middleware at all — same-origin only.
        """
        return tuple(origin.strip() for origin in self.cors_origins.split(",") if origin.strip())

    @property
    def is_production(self) -> bool:
        """Whether this instance runs in the production environment."""
        return self.environment is Environment.PRODUCTION


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return the process-wide settings singleton.

    Cached so the ``.env`` file and environment are read exactly once. Tests that
    need to override configuration clear this cache (see ``tests/conftest.py``).
    """
    return Settings()
