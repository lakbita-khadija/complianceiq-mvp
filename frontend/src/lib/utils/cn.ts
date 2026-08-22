import { clsx, type ClassValue } from "clsx";

/**
 * Thin wrapper around `clsx` so every component imports one thing from
 * one place. No `tailwind-merge` on top — this project doesn't yet have
 * a case where conflicting Tailwind classes need last-one-wins resolution,
 * and adding a dependency to solve a problem that hasn't appeared yet is
 * exactly what Phase 0 asks us not to do.
 */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
