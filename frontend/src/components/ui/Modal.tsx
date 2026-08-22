import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { X } from "lucide-react";

import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils/cn";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

/**
 * Foundation only — built on the native `<dialog>` element rather than a
 * hand-rolled portal, so focus trapping, `Escape`-to-close, and
 * inert-background-on-open all come from the browser instead of being
 * reimplemented (and re-debugged) here. `showModal()`/`close()` are
 * called imperatively from `open`, which is the documented way to drive
 * `<dialog>` from React state.
 */
export function Modal({ open, onClose, title, children, className }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (open && !node.open) {
      node.showModal();
    } else if (!open && node.open) {
      node.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-title"
      className={cn(
        "m-auto w-full max-w-md rounded-lg border border-border bg-surface p-0 shadow-lg",
        "backdrop:bg-text/40",
        className,
      )}
      // The native "cancel" event fires on Escape; "close" covers every
      // other dismissal path (backdrop click is not built in, so callers
      // that want it wire it explicitly — kept out of this foundation).
      onClose={onClose}
      onCancel={onClose}
    >
      <div className="flex items-center justify-between border-b border-border p-4">
        <h2 id="modal-title" className="text-card-title text-text">
          {title}
        </h2>
        <IconButton icon={<X className="size-4" />} aria-label="Close dialog" onClick={onClose} />
      </div>
      <div className="p-4">{children}</div>
    </dialog>
  );
}
