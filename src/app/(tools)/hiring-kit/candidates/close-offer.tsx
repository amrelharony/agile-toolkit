"use client";

import { forwardRef } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { countText } from "@/lib/hiring/candidates/model";
import { HIRING_CLOSE_OFFER_LINE } from "@/lib/site/hiring-disclosure";

/** What closing a role with candidates asks. */
export const CLOSE_OFFER_LINE = `${HIRING_CLOSE_OFFER_LINE} Remove them now?`;

/**
 * Shown on the Plan tab right after a role with candidates is closed:
 * "Remove its <n> candidates now" (with Undo) or keep them.
 */
export const CloseOffer = forwardRef<
  HTMLButtonElement,
  { count: number; onRemove: () => void; onKeep: () => void }
>(function CloseOffer({ count, onRemove, onKeep }, ref) {
  return (
    <div
      role="group"
      aria-label="This role's candidates"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-4 py-3 text-sm text-text"
    >
      <p className="min-w-0 flex-1 basis-56">{CLOSE_OFFER_LINE}</p>
      <Button ref={ref} type="button" size="sm" variant="outline" onClick={onRemove}>
        <Trash2 aria-hidden="true" />
        Remove its {countText(count, "candidate")} now
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onKeep}>
        Keep them
      </Button>
    </div>
  );
});
