import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Select } from "@/components/ui";
import type { PageResponse } from "@/lib/api/pagination";
import type { FindingResource } from "@/lib/api/findings";
import { cn } from "@/lib/utils/cn";

/** The API caps `limit` at 100 and rejects anything larger with a 422
 * rather than silently clamping, so these are the real allowed sizes. */
const PAGE_SIZES = [
  { value: "10", label: "10" },
  { value: "25", label: "25" },
  { value: "50", label: "50" },
  { value: "100", label: "100" },
];

export interface FindingsPaginationProps {
  page: PageResponse<FindingResource>;
  onOffsetChange: (offset: number) => void;
  onLimitChange: (limit: number) => void;
}

/**
 * Offset/limit pagination, matching the API's real envelope
 * (`items` / `total` / `limit` / `offset` / `has_more`). `has_more` is
 * used for the next-page control rather than recomputing it from
 * `total`, since the server already answers that question.
 */
export function FindingsPagination({ page, onOffsetChange, onLimitChange }: FindingsPaginationProps) {
  const { total, limit, offset, has_more } = page;
  const currentPage = Math.floor(offset / limit) + 1;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const firstRow = total === 0 ? 0 : offset + 1;
  const lastRow = offset + page.items.length;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <span className="text-caption">Rows per page</span>
        <div className="w-20">
          <Select
            label="Rows per page"
            options={PAGE_SIZES}
            value={String(limit)}
            onChange={(e) => onLimitChange(Number(e.target.value))}
          />
        </div>
      </div>

      <p className="text-caption" aria-live="polite">
        {firstRow}–{lastRow} of {total}
      </p>

      <div className="flex items-center gap-1">
        <PageButton
          label="Previous page"
          disabled={offset === 0}
          onClick={() => onOffsetChange(Math.max(0, offset - limit))}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </PageButton>
        <span className="px-2 text-label text-text">
          Page {currentPage} of {pageCount}
        </span>
        <PageButton label="Next page" disabled={!has_more} onClick={() => onOffsetChange(offset + limit)}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </PageButton>
      </div>
    </div>
  );
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-8 items-center justify-center rounded-md border border-border bg-surface text-text-secondary transition-colors duration-150",
        disabled ? "cursor-not-allowed opacity-50" : "hover:bg-surface-secondary hover:text-text",
      )}
    >
      {children}
    </button>
  );
}
