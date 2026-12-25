"use client";

import { ArrowDownUp } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * "Scores changed — Re-sort", shown while a `useStableOrder` list is out of
 * date. A polite status, so screen readers hear that the order on screen no
 * longer matches the scores without focus being moved.
 *
 * It stands above the rows someone is tapping in, so it keeps its place
 * while there is nothing to say: showing up only then, it pushed the rows
 * down under the finger and the next tap hit another one.
 */
export function ResortChip({
  isStale,
  onResort,
  what = "Scores",
}: {
  isStale: boolean;
  onResort: () => void;
  /** What changed, plural: "Scores", "Ratings". */
  what?: string;
}) {
  return (
    // Always mounted, so the message is announced when it appears, and as
    // tall as its button (`size="sm"`): the text wraps beside it, not above.
    <div
      role="status"
      aria-live="polite"
      className="mb-2 flex min-h-9 items-center gap-2 text-xs text-sub pointer-coarse:min-h-11"
    >
      {isStale && (
        <>
          <span className="min-w-0">{what} changed since the last sort.</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0 gap-1"
            onClick={onResort}
          >
            <ArrowDownUp aria-hidden="true" />
            Re-sort
          </Button>
        </>
      )}
    </div>
  );
}
