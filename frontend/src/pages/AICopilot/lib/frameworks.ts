import { AI_FRAMEWORK_LABELS } from "@/lib/api/ai";
import type { AiFramework } from "@/lib/api/ai";

/**
 * Display name for a framework slug.
 *
 * Falls back to the raw value on purpose: the AI Service's corpus
 * vocabulary can grow ahead of this frontend's label map, and showing
 * the real slug is better than showing nothing or a wrong guess.
 *
 * Lives outside the component files so those export only components
 * (which is what keeps fast refresh working).
 */
export function frameworkLabel(framework: string): string {
  return AI_FRAMEWORK_LABELS[framework as AiFramework] ?? framework;
}
