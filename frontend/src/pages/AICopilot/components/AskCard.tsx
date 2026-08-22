import { Sparkles } from "lucide-react";
import { useState } from "react";

import { Select } from "@/components/ui";
import { AI_FRAMEWORKS, AI_FRAMEWORK_LABELS } from "@/lib/api/ai";
import type { AiFramework } from "@/lib/api/ai";

/**
 * The question composer.
 *
 * Two inputs, matching `POST /ai/ask`'s two body fields exactly: the
 * question and an optional framework scope. The framework list is the
 * service's closed retrieval vocabulary — anything outside it is a 422 —
 * so it is a select rather than free text.
 *
 * Nothing here attaches a finding, control or resource to the question.
 * `/ai/ask` takes no such parameter, and smuggling one into the question
 * string would be a client-side illusion of contextual retrieval. Real
 * finding context runs through the endpoints that genuinely accept a
 * finding, from the actions card beside this one.
 */
export function AskCard({
  onAsk,
  busy,
}: {
  onAsk: (question: string, framework: AiFramework | null) => void;
  busy: boolean;
}) {
  const [question, setQuestion] = useState("");
  const [framework, setFramework] = useState<AiFramework | "">("");

  function submit() {
    const trimmed = question.trim();
    if (!trimmed || busy) return;
    onAsk(trimmed, framework === "" ? null : framework);
    setQuestion("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col rounded-lg border border-border bg-surface p-4"
    >
      <h2 className="text-card-title text-text">Ask ComplianceIQ</h2>

      <label htmlFor="ai-question" className="sr-only">
        Ask a question about compliance frameworks and controls
      </label>
      <textarea
        id="ai-question"
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        onKeyDown={(e) => {
          // Enter submits, Shift+Enter inserts a newline — the
          // convention for a composer whose content is usually one line.
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        rows={3}
        maxLength={2000}
        placeholder="How should encryption at rest be implemented for production databases under ISO 27001?"
        className="mt-3 w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-body text-text placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
      />

      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-label text-text-secondary">Framework:</span>
          <div className="w-40">
            <Select
              label="Framework scope"
              hideLabel
              options={[
                { value: "", label: "All frameworks" },
                ...AI_FRAMEWORKS.map((f) => ({ value: f, label: AI_FRAMEWORK_LABELS[f] })),
              ]}
              value={framework}
              onChange={(e) => setFramework(e.target.value as AiFramework | "")}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={question.trim().length === 0 || busy}
          className="flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-label font-semibold text-white transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles className="size-4" aria-hidden="true" />
          Ask Copilot
        </button>
      </div>

      <p className="mt-2 text-caption">
        Answers come from the compliance framework corpus. This does not read your tenant&apos;s
        posture — investigate a finding for that.
      </p>
    </form>
  );
}
