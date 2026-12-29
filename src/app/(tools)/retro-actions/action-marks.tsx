import { CalendarLeaf, leafOf } from "@/components/ink/calendar-leaf";
import { Meter } from "@/components/ink/meter";
import { TickBox, type TickState } from "@/components/ink/tick-box";
import { OwnerBadge } from "@/components/retro/owner-badge";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/** What a row of the list is drawn with. All decorative: the row's words and controls say the same. */

/**
 * The row's checkbox as the pen draws it, lying over the real one: that stays in
 * the page, unseen, with its size and its keys. Comes right after it, so the ring
 * follows its focus. Windows' own high contrast gets the real box back.
 */
export function DrawnBox({ checked }: { checked: boolean }) {
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-sm peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-4 peer-focus-visible:ring-offset-card peer-disabled:opacity-60 pointer-coarse:h-5 pointer-coarse:w-5 forced-colors:hidden">
      {/* The box stands left of the middle of its drawing: the tick runs out over its corner. */}
      <TickBox
        state={checked ? "done" : "open"}
        className="absolute left-1/2 top-1/2 h-7 w-7 -translate-x-[45%] -translate-y-1/2 pointer-coarse:h-[2.125rem] pointer-coarse:w-[2.125rem]"
      />
    </span>
  );
}

const NOBODY = {
  ring: ring(14, 14, 11.6, 11.4, -2.2, 0),
  head: `${ring(14, 11, 3.4, 3.4, -2.2, 0.2)}M7.8 20.6Q9 16.4 14 16.4Q19 16.4 20.2 20.6`,
};

/** Whose it is: their badge, or a dotted place for somebody. */
export function OwnerMark({ name }: { name: string }) {
  if (name) return <OwnerBadge name={name} className="h-7 w-7" />;
  return (
    <svg
      viewBox="0 0 28 28"
      className="h-7 w-7 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-owner="none"
    >
      <path
        className="ink-rule ink-tone-sub"
        d={NOBODY.ring}
        strokeWidth={1.6}
        strokeDasharray="3 3.4"
      />
      <path className="ink-rule ink-tone-sub" d={NOBODY.head} strokeWidth={1.4} />
    </svg>
  );
}

/** A small leaf's size, a little over its field's height: the row stays as tall as it was. */
const LEAF_BOX = "-my-0.5 h-10 w-[2.15rem]";

/** The day it is due, its band in amber once that has gone by; a pale dotted leaf while it has none. */
export function DueLeaf({ date, overdue }: { date: string | undefined; overdue: boolean }) {
  if (date && leafOf(date)) {
    return (
      <CalendarLeaf date={date} small tone={overdue ? "warning" : undefined} className={LEAF_BOX} />
    );
  }
  return (
    <svg
      viewBox="0 0 48 56"
      className={cn("shrink-0 opacity-70", LEAF_BOX)}
      aria-hidden="true"
      focusable="false"
      data-leaf="blank"
    >
      <path
        className="ink-rule ink-tone-sub"
        d="M3 8Q3 4.4 6.4 4.4L42 4Q45.4 4.4 45.4 7.6L45.2 51.4L3.2 51.6Z"
        strokeWidth={1.6}
        strokeDasharray="3.4 4.4"
      />
    </svg>
  );
}

const FROM_BEFORE = nib("M3 2.4Q2.8 8.6 7 8.8L12.6 8.8M9.6 5.4L13 8.8L9.4 12", 1.8, 3);

/** Down and round to here: an earlier retro agreed it, and it came along. */
export function CarriedArrow() {
  return (
    <svg
      viewBox="0 0 15 14"
      className="mr-1 inline-block h-3.5 w-[0.9375rem] align-[-0.1875rem]"
      aria-hidden="true"
      focusable="false"
      data-carried=""
    >
      <path className="ink-fill-ink" d={FROM_BEFORE} />
    </svg>
  );
}

/** Boxes laid out one by one; more actions than this lie in a tube. */
export const BOXES_SHOWN = 20;

/**
 * Every action there is as a box on one line: ticked, then past its day, then open.
 * It leaves the filters alone, as the sentence over it does.
 */
export function ActionTally({
  done,
  open,
  overdue,
}: {
  done: number;
  /** Not done, the overdue ones among them. */
  open: number;
  overdue: number;
}) {
  const total = done + open;
  if (total === 0) return null;
  if (total > BOXES_SHOWN) {
    return (
      <Meter value={done} max={total} fill="bg-success" className="max-w-sm">
        {overdue > 0 && (
          <div className="meter-fill bg-warning" style={{ width: `${(overdue / total) * 100}%` }} />
        )}
      </Meter>
    );
  }
  const boxes: TickState[] = [
    ...Array<TickState>(done).fill("done"),
    ...Array<TickState>(overdue).fill("late"),
    ...Array<TickState>(open - overdue).fill("open"),
  ];
  return (
    <span
      className="pointer-events-none flex flex-wrap gap-x-1 gap-y-0.5"
      aria-hidden="true"
      data-action-tally={`${done}/${overdue}/${open - overdue}`}
    >
      {boxes.map((state, i) => (
        <TickBox key={i} state={state} />
      ))}
    </span>
  );
}
