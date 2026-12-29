import { draftBox, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

const BOX = draftBox(3, 4.6, 15.4, 15, { seed: 6, r: 1.4 });
const BOX_LINE = nib(BOX, 1.9, 4);

export type TickState = "open" | "done" | "carried" | "late";

const PAINT: Partial<Record<TickState, string>> = {
  done: "ink-fill-success",
  carried: "ink-fill-accent2",
  late: "ink-fill-warning",
};

const MARK: Partial<Record<TickState, string>> = {
  /** A heavy nib's tick, out over the corner of the box. */
  done: nib("M6 12.6Q8.8 13.8 10.6 17Q14.4 7.4 21.8 2.8", 3.4, 5),
  /** Bent round to the right: it moved on to another list. */
  carried: nib("M6 16.4Q5.6 9.6 12.6 9.8L18.4 9.8M14.6 5.4L19.4 9.8L14.8 14.4", 2.4, 6),
  /** Still open, and past its day. */
  late: nib("M10.8 8.2L10.6 13.2M10.6 16.4L10.8 16.6", 2.6, 8),
};

const PALE = { opacity: 0.4 };

/**
 * A box on a list: empty while its line is open, ticked once it is done, a bent
 * arrow where it was carried on to a later list, a mark where it is late.
 * Decorative: the row says it in words, or the checkbox it stands in for does.
 */
export function TickBox({ state, className }: { state: TickState; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("pointer-events-none h-6 w-6 shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-tick={state}
    >
      <path className="ink-paint ink-fill-paper" d={BOX} />
      {PAINT[state] && <path className={cn("ink-paint", PAINT[state])} d={BOX} style={PALE} />}
      <path className="ink-fill-ink" d={BOX_LINE} />
      {MARK[state] && <path className="ink-fill-ink" d={MARK[state]} />}
    </svg>
  );
}
