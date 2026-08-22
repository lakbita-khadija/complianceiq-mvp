import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Select, Tooltip } from "@/components/ui";
import type { ScanPage } from "@/lib/api/scans";
import { cn } from "@/lib/utils/cn";

/** Capped one below the API maximum (100) so the has-more probe in
 * `listScans` can always request `limit + 1` without tripping the 422. */
const PAGE_SIZES = [
  { value: "10", label: "10" },
  { value: "25", label: "25" },
  { value: "50", label: "50" },
];

export interface ScansPaginationProps {
  page: ScanPage;
  onOffsetChange: (offset: number) => void;
  onLimitChange: (limit: number) => void;
}

/**
 * Offset/limit paging over an endpoint that returns a **bare array**.
 *
 * Unlike `/findings`, `GET /api/v1/scans` has no `items/total/limit/
 * offset/has_more` envelope — there is no `total` anywhere in the
 * contract. So this deliberately shows neither a total count nor a page
 * count ("Page 2 of 3" would be a number nobody computed), only the
 * range on screen and whether another page exists.
 */
export function ScansPagination({ page, onOffsetChange, onLimitChange }: ScansPaginationProps) {
  const { limit, offset, items, hasMore } = page;
  const first = items.length === 0 ? 0 : offset + 1;
  const last = offset + items.length;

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

      <Tooltip content="The scan API reports no total count">
        <p className="text-caption" aria-live="polite">
          Showing {first}–{last}
        </p>
      </Tooltip>

      <div className="flex items-center gap-1">
        <PageButton
          label="Previous page"
          disabled={offset === 0}
          onClick={() => onOffsetChange(Math.max(0, offset - limit))}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </PageButton>
        <PageButton label="Next page" disabled={!hasMore} onClick={() => onOffsetChange(offset + limit)}>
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
