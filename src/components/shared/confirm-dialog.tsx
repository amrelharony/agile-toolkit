"use client";

import { AmrStill } from "@/components/shared/amr-still";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AMR_ERASE_CHECK } from "@/lib/mascot/pictures/erase-check";
import type { AmrPicture } from "@/lib/mascot/pictures/picture";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A question naming the action, e.g. "Clear this board?" */
  title: string;
  /** What will be lost, e.g. "All 12 cards will be removed." */
  description?: React.ReactNode;
  /** Names the action, e.g. "Clear board". Never just "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` for anything that deletes or discards work. */
  tone?: "danger" | "default";
  /** What Amr shows beside the question. By default he holds the bin shut, for
   * `danger` only; null for a question that throws nothing away. */
  picture?: AmrPicture | null;
  onConfirm: () => void;
  /** Stay open when the data behind a confirmation has changed. */
  beforeConfirm?: () => boolean;
  confirmDisabled?: boolean;
  /** More to read or do before deciding, between the description and the buttons. */
  children?: React.ReactNode;
  /** Where focus goes when the button that opened this can't take it back (it went, or is disabled). */
  fallbackFocus?: () => readonly HTMLElement[];
}

/**
 * In-page confirmation for destructive or disruptive actions.
 *
 * Use it instead of `window.confirm` (unstyled, and blocked in some embedded
 * contexts). Focus lands on Cancel, so Enter never destroys work by accident.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "danger",
  picture = tone === "danger" ? AMR_ERASE_CHECK : undefined,
  onConfirm,
  beforeConfirm,
  confirmDisabled,
  children,
  fallbackFocus,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md"
        fallbackFocus={fallbackFocus}
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <div className="flex items-center gap-3">
          {picture && <AmrStill picture={picture} size="sm" decorative />}
          <DialogHeader className="min-w-0 flex-1 text-left">
            <DialogTitle>{title}</DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
        </div>
        {children}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            autoFocus
            data-testid="confirm-dialog-cancel"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone === "danger" ? "destructive" : "default"}
            disabled={confirmDisabled}
            onClick={() => {
              if (beforeConfirm && !beforeConfirm()) return;
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
