import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import { Baton } from "./marks";

const HEAD = nib("M2.4 5.6Q6.4 8.8 8 13.6Q9.6 8.8 13.6 5.4", 2.8, 3);
/** Down, round, and back up: the last shift hands over to the first. */
const ROUND = "M16 0V9Q16 25.4 9.2 25.4Q3.6 25.4 3.4 15.6";
const ROUND_HEAD = nib("M0.6 17.4Q2.6 13.6 3.4 9.4Q4.6 13.6 7.4 16.6", 2.6, 4);

/**
 * The way from one shift to the next: a whole line once that shift has posted today, a
 * dashed one until then, and a baton on it when a hand-over was left. It runs down beside
 * the shifts, or across between them where they stand side by side (`across`).
 * Decorative: the shift's own lines say both.
 */
export function RelayLeg({
  posted,
  carried,
  last,
  across,
}: {
  posted: boolean;
  carried: boolean;
  /** The last shift's: it turns back to the first. */
  last: boolean;
  across: boolean;
}) {
  return (
    <span
      className={cn(
        "pointer-events-none relative block min-h-14 w-12 flex-1",
        across && "@3xl:h-12 @3xl:min-h-0 @3xl:w-auto"
      )}
      aria-hidden="true"
      data-leg={posted ? "posted" : "waiting"}
    >
      {/* The clock's middle lies 21 px in and 27 px down: so does the line. */}
      <span
        className={cn(
          "absolute left-[20px] top-1 border-l-[2.5px]",
          last ? "bottom-8" : "bottom-1.5",
          posted ? "border-text" : "border-dashed border-sub",
          across &&
            "@3xl:bottom-auto @3xl:left-1 @3xl:top-[26px] @3xl:border-l-0 @3xl:border-t-[2.5px]",
          across && (last ? "@3xl:right-10" : "@3xl:right-3")
        )}
      />
      {last ? (
        <svg
          viewBox="0 0 32 32"
          className={cn(
            "absolute bottom-0 left-[5px] h-8 w-8 overflow-visible",
            across && "@3xl:bottom-auto @3xl:left-auto @3xl:right-2 @3xl:top-[11px] @3xl:-rotate-90"
          )}
          focusable="false"
        >
          <path
            className={cn("ink-rule", posted ? "ink-tone-ink" : "ink-tone-sub")}
            d={ROUND}
            strokeWidth={2.5}
            strokeDasharray={posted ? undefined : "5 5"}
          />
          <path className={posted ? "ink-fill-ink" : "ink-fill-sub"} d={ROUND_HEAD} />
        </svg>
      ) : (
        <svg
          viewBox="0 0 16 16"
          className={cn(
            "absolute bottom-0 left-[13px] h-4 w-4",
            across && "@3xl:bottom-auto @3xl:left-auto @3xl:right-2 @3xl:top-[19px] @3xl:-rotate-90"
          )}
          focusable="false"
        >
          <path className={posted ? "ink-fill-ink" : "ink-fill-sub"} d={HEAD} />
        </svg>
      )}
      {carried && (
        <Baton
          className={cn(
            "absolute left-[4px] top-1/2 -translate-y-1/2",
            last && "top-[calc(50%-1rem)]",
            across && "@3xl:left-1/2 @3xl:top-[27px] @3xl:-translate-x-1/2",
            across && last && "@3xl:left-[calc(50%-1rem)]"
          )}
        />
      )}
    </span>
  );
}
