import { cn } from "@/lib/utils";
import type { SegmentLine } from "./run";

/** Where each segment begins and ends along the agenda, as shares of the whole. */
export function cutOf(seconds: readonly number[]): { from: number; to: number }[] {
  const total = seconds.reduce((sum, s) => sum + Math.max(0, s), 0);
  if (!(total > 0)) return [];
  let at = 0;
  return seconds.map((s) => {
    const from = at / total;
    at += Math.max(0, s);
    return { from, to: at / total };
  });
}

const pct = (share: number) => `${Math.round(share * 10000) / 100}%`;

/**
 * An agenda as a strip of paper cut where its segments end, every other piece
 * tinted, so an agenda's shape shows before anybody reads it. Decorative.
 */
export function AgendaCut({
  seconds,
  className,
}: {
  seconds: readonly number[];
  className?: string;
}) {
  const cut = cutOf(seconds);
  if (cut.length < 2) return null;
  return (
    <span
      className={cn(
        "pointer-events-none relative block h-2.5 w-20 overflow-hidden rounded-[3px] border border-text/70 bg-card",
        className
      )}
      aria-hidden="true"
      data-cut={cut.length}
    >
      {cut.map((c, i) => (
        <span
          key={i}
          className={cn(
            "absolute inset-y-0",
            i > 0 && "border-l border-text/70",
            i % 2 === 0 && "bg-accent/30 print:[print-color-adjust:exact]"
          )}
          style={{ left: pct(c.from), width: pct(c.to - c.from) }}
        />
      ))}
    </span>
  );
}

/** How far along the agenda the meeting is: the segments done, and the part of the one that's on. */
export function agendaDone(lines: readonly SegmentLine[]): number[] {
  return lines.map((l) =>
    l.state === "done"
      ? 1
      : l.state === "next" || l.segment.seconds <= 0
        ? 0
        : Math.min(1, l.spentSeconds / l.segment.seconds)
  );
}

/**
 * The whole meeting under the clock: a piece for each segment, as long as it is
 * planned and filled as far as it is done, and a hand at the time really spent. On
 * time the hand stands where the paint ends; late, it is ahead of it, and past the
 * meeting's own end what it runs over sticks out behind the strip. Decorative: the
 * line under it says how long is left and how far behind the meeting is.
 */
export function MeetingStrip({
  lines,
  totalSpent,
  totalPlanned,
}: {
  lines: readonly SegmentLine[];
  totalSpent: number;
  totalPlanned: number;
}) {
  const cut = cutOf(lines.map((l) => l.segment.seconds));
  if (cut.length < 2) return null;
  const done = agendaDone(lines);
  // Past the planned end the strip runs on, as a segment's own ribbon does.
  const range = Math.max(totalPlanned, totalSpent);
  const at = range > 0 ? totalSpent / range : 0;
  const over = Math.max(0, totalSpent - totalPlanned);
  return (
    <div
      className="pointer-events-none w-full max-w-sm px-2"
      aria-hidden="true"
      data-meeting-strip={pct(at)}
    >
      <div className="relative">
        <div className="flex h-4 items-center">
          <div
            className="relative h-full flex-none overflow-hidden rounded-[5px] border-[1.75px] border-text bg-card"
            style={{ width: pct(range > 0 ? totalPlanned / range : 1) }}
            data-planned=""
          >
            {cut.map((c, i) => (
              <span
                key={lines[i].segment.id}
                className={cn("absolute inset-y-0", i > 0 && "border-l-[1.75px] border-text")}
                style={{ left: pct(c.from), width: pct(c.to - c.from) }}
              >
                <span
                  className={cn(
                    "block h-full print:[print-color-adjust:exact]",
                    lines[i].state === "current" ? "bg-accent" : "bg-accent/40"
                  )}
                  style={{ width: pct(done[i]) }}
                />
              </span>
            ))}
          </div>
          {over > 0 && (
            <span
              className="h-2 min-w-0 flex-1 rounded-r-[3px] bg-warning print:[print-color-adjust:exact]"
              data-over={over}
            />
          )}
        </div>
        <svg
          viewBox="0 0 12 10"
          className="absolute top-[calc(100%+1px)] h-2.5 w-3 -translate-x-1/2"
          style={{ left: pct(at) }}
          focusable="false"
        >
          <path
            className="ink-fill-ink"
            d="M6 0.6Q8.6 4.6 11.2 8.4Q11.6 9.6 10.2 9.6L1.8 9.6Q0.4 9.6 0.8 8.4Q3.4 4.6 6 0.6Z"
          />
        </svg>
      </div>
      <div className="h-3" />
    </div>
  );
}

/**
 * One segment's own ribbon in the list, to the same scale as its neighbours: as long
 * as its planned time, filled with the time it has had, and what it took beyond that
 * sticking out past its end. Decorative: the row's times say the same.
 */
export function SegmentRibbon({
  planned,
  spent,
  longest,
}: {
  planned: number;
  spent: number;
  /** The longest time any row shows: the full width. */
  longest: number;
}) {
  if (!(longest > 0)) return null;
  const over = Math.max(0, spent - planned);
  return (
    <span className="pointer-events-none flex h-2.5 w-full items-center" aria-hidden="true">
      <span
        className="meter meter-sm flex-none"
        style={{ width: pct(planned / longest), minWidth: 8 }}
      >
        <span
          className="meter-fill"
          style={{ width: pct(planned > 0 ? Math.min(1, spent / planned) : 0) }}
        />
      </span>
      {over > 0 && (
        <span
          // It gives way to a very short segment's smallest box, never past the row's end.
          className="h-1.5 min-w-0 rounded-r-[3px] bg-warning print:[print-color-adjust:exact]"
          style={{ width: pct(over / longest) }}
          data-over={over}
        />
      )}
    </span>
  );
}
