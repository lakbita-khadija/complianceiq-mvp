import { fileURLToPath, URL } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Separate from vite.config.ts on purpose: Vite's own `UserConfig` type
// doesn't know about Vitest's `test` field, and merging them fights the
// type checker for no real benefit — the alias is the only thing that
// actually needs to match between the two, so it's just repeated here.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    // `lib/api/client.ts` reads `import.meta.env.VITE_API_BASE_URL` at
    // module load time (see its own comment on why: never hardcoded,
    // configured per-environment). Outside a real `vite dev`/`build`
    // run there's no `.env.local` to source it from, so tests need a
    // placeholder — these tests mock `@/lib/api/auth` entirely and
    // never let a real `fetch` reach this URL, so any value satisfies
    // the module-load-time read without asserting anything about a
    // real deployment's URL.
    env: {
      VITE_API_BASE_URL: "http://localhost:8000",
    },
  },
});
