import { InkArt } from "@/components/ink/ink-art";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

const SEAL = disc(12, 12, 9.4);
const RIM = nib(ring(12, 12, 9.4, 9.4, -2.2, 0.3), 2, 4);
const TICK = nib("M7.4 12.6Q9.4 13.8 10.8 16Q13 10.6 17 7.8", 2.6, 5);

/** The tick on the choice that was made. Decorative: the control says "checked". */
export function ChosenTick({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none h-5 w-5 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-chosen=""
    >
      <path className="ink-paint ink-fill-paper" d={SEAL} />
      <path className="ink-paint ink-fill-success" d={SEAL} style={{ opacity: 0.45 }} />
      <path className="ink-fill-ink" d={RIM} />
      <path className="ink-fill-ink" d={TICK} />
    </svg>
  );
}

/**
 * The picture of one choice among a few that differ in kind (a drawing from
 * lib/ink/drawings/options), and a tick on its corner once it is the one chosen.
 * It goes inside the tile's own button or label, above the word. Decorative.
 */
export function ChoicePicture({
  drawing,
  chosen = false,
  className,
}: {
  drawing: InkDrawing;
  chosen?: boolean;
  /** Its size. Default `h-12 w-12`. */
  className?: string;
}) {
  return (
    <span
      className={cn(
        "pointer-events-none relative inline-block h-12 w-12 shrink-0",
        // On paper the drawing stays off, and its box too; the tick stands before the word.
        chosen ? "print:inline-flex print:h-4 print:w-4" : "ink-slot",
        className
      )}
      aria-hidden="true"
    >
      {/* Important: a Button makes every svg in it 16 px. */}
      <InkArt drawing={drawing} still rich className="!h-full !w-full" />
      {chosen && (
        <ChosenTick className="absolute -right-2 -top-1 !h-5 !w-5 print:static print:!h-4 print:!w-4" />
      )}
    </span>
  );
}
