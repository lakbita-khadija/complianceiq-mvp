/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Base URL of the ComplianceIQ Core REST API, e.g. `http://localhost:8000`.
   * Every request built by `src/lib/api/client.ts` is resolved against this.
   * Set in `.env.local` for development; provided by the deployment
   * environment in production. Never hardcode a production URL in source.
   */
  readonly VITE_API_BASE_URL: string
  /**
   * Base URL of the ComplianceIQ AI Service, e.g. `http://localhost:8100`.
   * A SEPARATE deployment from Core with its own origin. Optional: when
   * it is absent the AI Copilot reports itself unconfigured instead of
   * guessing an origin, and the rest of the app is unaffected.
   */
  readonly VITE_AI_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
