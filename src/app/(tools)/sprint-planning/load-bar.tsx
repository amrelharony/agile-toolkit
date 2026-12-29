import { useId, useMemo } from "react";
import { PoleFlag } from "@/components/ink/ruler";
import { cn } from "@/lib/utils";

export interface LoadStory {
  id: string;
  /** 0 or less: not estimated, so it takes no place in the box. */
  points: number;
}

/** A stretch of the box, in percent of its length. */
interface Stretch {
  left: number;
  width: number;
}

export interface Load {
  stories: (Stretch & { id: string; points: number })[];
  /** Where the capacity target stands; null without one. */
  target: number | null;
  /** The end of the target that is kept free for interrupts. */
  kept: Stretch | null;
  /** The stories up to the target, and what is planned past it. */
  within: Stretch;
  over: Stretch | null;
}

/**
 * Where everything lies in the sprint's box. It is as long as the capacity target, or as
 * the stories when they come to more; every story as long as its points. `room` is what
 * fits beside the interrupt buffer: the rest of the target is kept.
 */
export function loadOf(
  stories: readonly LoadStory[],
  target: number | null,
  room: number | null = null
): Load | null {
  const sized = stories.filter((s) => Number.isFinite(s.points) && s.points > 0);
  const planned = sized.reduce((sum, s) => sum + s.points, 0);
  const goal = target !== null && target > 0 ? target : null;
  const whole = Math.max(planned, goal ?? 0);
  if (whole <= 0) return null;
  const pct = (points: number) => (points / whole) * 100;
  let from = 0;
  const lying = sized.map((s) => {
    const at = { id: s.id, points: s.points, left: pct(from), width: pct(s.points) };
    from += s.points;
    return at;
  });
  const free = goal !== null && room !== null && room < goal ? Math.max(0, room) : null;
  return {
    stories: lying,
    target: goal === null ? null : pct(goal),
    kept: goal !== null && free !== null ? { left: pct(free), width: pct(goal - free) } : null,
    within: { left: 0, width: pct(Math.min(planned, goal ?? planned)) },
    over: goal !== null && planned > goal ? { left: pct(goal), width: pct(planned - goal) } : null,
  };
}

const box = ({ left, width }: Stretch) => ({ left: `${left}%`, width: `${width}%` });

/** The tool's own colour, and red past the flag: both thin enough to read a number on. */
const PAINT = {
  backgroundColor:
    "color-mix(in srgb, var(--tool-pigment, var(--pigment-accent)) 38%, var(--card))",
};
const PAINT_OVER = {
  backgroundColor: "color-mix(in srgb, var(--pigment-danger) 40%, var(--card))",
};

/**
 * The sprint as a box being packed: a slip for every story, as long as its points, the flag
 * at the capacity target, the end that is kept for interrupts hatched, and a red stretch
 * where the stories run past the flag. Decorative: the sentence beside it has the numbers.
 */
export function LoadBar({
  stories,
  target,
  room = null,
  small = false,
  className,
}: {
  stories: readonly LoadStory[];
  target: number | null;
  /** The points of stories that fit beside the interrupt buffer; null without one. */
  room?: number | null;
  /** A thinner box without the numbers, over a list that has them. */
  small?: boolean;
  className?: string;
}) {
  const hatch = `kept${useId().replace(/:/g, "")}`;
  const load = useMemo(() => loadOf(stories, target, room), [stories, target, room]);
  if (!load) return null;
  return (
    <div
      className={cn(
        "relative [print-color-adjust:exact]",
        load.target !== null && "pr-3 pt-[1.125rem]",
        className
      )}
      aria-hidden="true"
      data-load={load.stories.length}
    >
      <div className="relative">
        <div className={cn("ink-box relative overflow-hidden", small ? "h-5" : "h-11")}>
          {load.kept && (
            <svg
              className="absolute inset-y-0 h-full"
              style={box(load.kept)}
              focusable="false"
              data-kept=""
            >
              <defs>
                <pattern
                  id={hatch}
                  width={8}
                  height={8}
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <path className="ink-rule ink-tone-sub" d="M1 0V8" strokeWidth={1.6} />
                </pattern>
              </defs>
              <rect className="ink-tint ink-fill-warning" width="100%" height="100%" />
              <rect width="100%" height="100%" fill={`url(#${hatch})`} />
              <path className="ink-rule ink-tone-ink" d="M0.8 0V60" strokeWidth={1.6} />
            </svg>
          )}
          {/* The paint first and the slips' edges over it: one may lie across the flag. */}
          <span
            className="absolute inset-y-0"
            style={{ ...box(load.within), ...PAINT }}
            data-within=""
          />
          {load.over && (
            <span
              className="absolute inset-y-0 border-l-2 border-dashed border-text"
              style={{ ...box(load.over), ...PAINT_OVER }}
              data-over=""
            />
          )}
          {load.stories.map((s) => (
            <span
              key={s.id}
              className={cn(
                "absolute inset-y-0 flex items-center justify-center overflow-hidden border-text @container",
                // The box's own edge closes the last one when it reaches it.
                s.left + s.width < 99.9 && "border-r-[1.5px]"
              )}
              style={box(s)}
              data-slip=""
            >
              {!small && (
                <span className="hidden font-data text-xs font-semibold text-text @[1.75rem]:inline">
                  {s.points}
                </span>
              )}
            </span>
          ))}
        </div>
        {load.target !== null && (
          <PoleFlag
            className="absolute bottom-[calc(100%-3px)]"
            style={{ left: `calc(${load.target}% - 2.5px)` }}
          />
        )}
      </div>
    </div>
  );
}
