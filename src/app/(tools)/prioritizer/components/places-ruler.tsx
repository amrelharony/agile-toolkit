import { Ruler } from "@/components/ink/ruler";
import { cn } from "@/lib/utils";
import { DISAGREE_SPREAD } from "../verdict";
import { piles } from "../piles";

/** A dot's lift for each one under it, less where the pile is high: the line above keeps its room. */
const LIFT = 6;
const ROOM = 18;
/** Pale, so the rings of a pile can be counted. */
const DOT = "color-mix(in srgb, var(--accent) 45%, var(--card))";

/**
 * Where the methods put one item, on a line from first to last of the list: a
 * dot a method, piled up where they agree, and the reach from its best place to
 * its worst. Shares of the list (0 first, 1 last), as Agreement counts them.
 * Decorative: the places and the share are written in the item's row.
 */
export function PlacesRuler({
  places,
  className,
}: {
  places: readonly number[];
  className?: string;
}) {
  const dots = piles(places);
  if (dots.length === 0) return null;
  const from = dots[0].at;
  const to = dots[dots.length - 1].at;
  const high = Math.max(...dots.map((d) => d.level));
  const lift = high > 0 ? Math.min(LIFT, ROOM / high) : 0;
  return (
    <div className={cn("relative", className)} aria-hidden="true" data-places={dots.length}>
      <Ruler
        min={0}
        max={1}
        ticks={2}
        marks={
          to > from
            ? [
                {
                  kind: "range",
                  from,
                  to,
                  // Hollow or painted, not two colours: high contrast has one for both.
                  color: to - from > DISAGREE_SPREAD ? "var(--warning)" : "var(--card)",
                },
              ]
            : []
        }
      />
      <div className="pointer-events-none absolute inset-x-2 inset-y-0">
        {dots.map((d, i) => (
          <span
            key={i}
            className="absolute h-[11px] w-[11px] -translate-x-1/2 rounded-full border-[1.5px] border-text"
            style={{ left: `${d.at * 100}%`, bottom: d.level * lift - 0.5, backgroundColor: DOT }}
          />
        ))}
      </div>
    </div>
  );
}

const KEY = "flex items-center gap-1.5";

/** What the marks on the lines are, in the words of the paragraph above the table. */
export function PlacesKey() {
  const bar = "h-2 w-8 rounded-full border-[1.5px] border-text";
  return (
    <div
      className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sub"
      aria-hidden="true"
    >
      <span className={KEY}>
        first
        <span className="w-10 border-t-2 border-sub" />
        last
      </span>
      <span className={KEY}>
        <span
          className="h-[11px] w-[11px] rounded-full border-[1.5px] border-text"
          style={{ backgroundColor: DOT }}
        />
        a method&apos;s place
      </span>
      <span className={KEY}>
        <span className={bar} />
        best to worst
      </span>
      <span className={KEY}>
        <span
          className={bar}
          style={{ backgroundColor: "color-mix(in srgb, var(--warning) 30%, var(--card))" }}
        />
        over {Math.round(DISAGREE_SPREAD * 100)}% apart
      </span>
    </div>
  );
}
