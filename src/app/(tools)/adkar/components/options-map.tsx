/**
 * The options on a square: value goes up, cost goes across, each at its two
 * scores with the number its card has in the list. The corner of much value for
 * little cost is painted. Up to four options with the same scores stand side by
 * side in their square, the rest are counted; one without both scores isn't on it. Decorative: the pickers in
 * the list say the scores.
 */

import { MapAxes } from "@/components/ink/diagram";
import { MapDot } from "@/components/ink/map-dot";
import type { LeanChangeOption } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

const SCALE_MAX = 5;
/** Half a square of the five by five, in %: from one dot to the next beside it. */
const HALF = 10;
/** As many as fit into one square without covering each other's number. */
const ROOM = 4;

export interface OptionDot {
  id: string;
  /** Its number in the list, from 1. */
  n: number;
  /** Middle of the dot, in % from the left and from the bottom. */
  left: number;
  bottom: number;
  /** It shares its square with another, so its dot is smaller. */
  small: boolean;
  /** Set where its square is full: how many the first of those counts, 0 for the others. */
  more?: number;
}

const scored = (v: number | null | undefined): v is number =>
  typeof v === "number" && v >= 1 && v <= SCALE_MAX;

/** Where the options with both scores stand: in the middle of their square of the five by five. */
export function optionDots(options: readonly LeanChangeOption[]): OptionDot[] {
  const at = (v: number) => ((v - 0.5) / SCALE_MAX) * 100;
  const placed = options.flatMap((o, k) =>
    scored(o.value) && scored(o.cost) ? [{ o, n: k + 1, key: `${o.value}/${o.cost}` }] : []
  );
  return placed.map(({ o, n, key }) => {
    const mates = placed.filter((p) => p.key === key);
    const k = mates.findIndex((p) => p.o.id === o.id);
    const full = mates.length > ROOM && k >= ROOM - 1;
    const place = Math.min(k, ROOM - 1);
    const rows = mates.length > 2 ? 2 : 1;
    const alone = mates.length === 1 || (mates.length === 3 && k === 2);
    return {
      id: o.id,
      n,
      left: at(o.cost as number) + (alone ? 0 : (place % 2) * HALF - HALF / 2),
      bottom: at(o.value as number) + (rows === 1 ? 0 : HALF / 2 - Math.floor(place / 2) * HALF),
      small: mates.length > 1,
      ...(full && { more: k === ROOM - 1 ? mates.length - ROOM + 1 : 0 }),
    };
  });
}

export function OptionsMap({
  dots,
  className,
}: {
  dots: readonly OptionDot[];
  className?: string;
}) {
  return (
    <div className={cn("w-full max-w-[15rem]", className)} aria-hidden="true">
      <div className="relative ml-5 aspect-square">
        <span className="absolute right-full top-1/2 mr-1 -translate-y-1/2 rotate-180 text-xs text-sub [writing-mode:vertical-rl]">
          Value
        </span>
        {/* Much for little. */}
        <span
          className="absolute left-0 top-0 h-1/2 w-1/2 rounded-tl-sm"
          style={{
            backgroundColor: "color-mix(in srgb, var(--pigment-success) 28%, transparent)",
          }}
        />
        <MapAxes x={0} y={0} />
        {dots.map((d) =>
          d.more === 0 ? null : (
            <span
              key={d.id}
              className="absolute flex -translate-x-1/2 translate-y-1/2"
              style={{ left: `${d.left}%`, bottom: `${d.bottom}%` }}
              data-option-dot={d.more ? `+${d.more}` : d.n}
            >
              {d.more ? (
                <span className="font-data text-xs font-bold leading-none text-text">
                  +{d.more}
                </span>
              ) : (
                <MapDot className={cn("bg-accent", d.small ? "h-5 w-5" : "h-6 w-6")}>{d.n}</MapDot>
              )}
            </span>
          )
        )}
      </div>
      <p className="ml-5 mt-1 text-center text-xs text-sub">Cost</p>
    </div>
  );
}
