/**
 * Core's closed role vocabulary (`application/ports/auth.py::Role`).
 * Not a frontend invention, and not a selector — the backend is the
 * only thing that ever assigns a role to a session. This exists so
 * route guards and future nav-visibility checks (Phase 2) have one
 * place to spell a role correctly instead of typing the string
 * literal at each call site.
 */
export type Role = "reader" | "scanner" | "admin";

export const ROLES: readonly Role[] = ["reader", "scanner", "admin"];
