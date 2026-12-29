import { InkArt } from "@/components/ink/ink-art";
import { CRACKED_JAR, FLICKER, JAR, PLASTER } from "@/lib/ink/drawings/options/flaky-tests";
import type { InkDrawing } from "@/lib/ink/types";
import type { FlakyStatus } from "@/lib/stores/workspace-types";

export const STATUS_ART: Record<FlakyStatus, InkDrawing> = {
  active: FLICKER,
  quarantined: JAR,
  fixed: PLASTER,
};

/**
 * Where a test stands: a bulb that flickers, a jar with the days it has sat
 * there on its label (cracked once that is too long), or a plaster. The card
 * says the same in words.
 */
export function StatusArt({
  status,
  days,
  tooLong,
}: {
  status: FlakyStatus;
  /** Whole days in quarantine; null when the day isn't known. */
  days: number | null;
  tooLong: boolean;
}) {
  const quarantined = status === "quarantined";
  return (
    <span className="ink-slot relative block h-12 w-12 shrink-0" aria-hidden="true">
      <InkArt
        drawing={quarantined && tooLong ? CRACKED_JAR : STATUS_ART[status]}
        still
        className="h-12 w-12"
      />
      {quarantined && (
        <span className="absolute inset-x-0 top-7 text-center font-data text-xs leading-[0.8125rem] text-text">
          {days === null ? "?" : days > 999 ? "999+" : days}
        </span>
      )}
    </span>
  );
}
