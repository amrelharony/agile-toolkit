import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * A count of people as raised hands or heads: one for each, and once there is no
 * room for that, one for every 5, 10, 50 or 100, the last one inked only as far as
 * it is filled and dashed above that. Decorative: the count is written beside it.
 */

const HAND =
  "M8.6 27.4L8.4 22.4Q6.6 20.6 5.4 17.6L2.6 14.4Q1.6 12.6 3.2 11.8Q4.6 11.4 5.8 12.8L7.4 14.6L6.2 7.6Q6 5.8 7.4 5.6Q8.8 5.6 9.2 7.2L10.2 11.6L10.2 3.8Q10.4 2.2 11.8 2.2Q13.2 2.4 13.2 4L13.4 11.4L14.8 4.8Q15.4 3.2 16.8 3.6Q18 4.2 17.6 5.8L16.6 12.2L18.6 8.4Q19.6 7.2 20.6 7.8Q21.6 8.6 21 10L18.4 16.4Q18 20 15.8 22.4L15.8 27.4Z";
const HEAD = ring(10, 6.6, 4.4, 4.4, -2.2, 0.3);
const SHOULDERS = "M2.4 18.4Q3 12.4 10 12.2Q17.2 12.4 17.6 18.4";

const SHAPES = {
  hand: { w: 24, h: 28, fill: HAND, edge: HAND, line: nib(HAND, 1.5, 4), size: "h-7 w-6" },
  head: {
    w: 20,
    h: 20,
    fill: `${disc(10, 6.6, 4.4)}${SHOULDERS}Z`,
    edge: `${HEAD}${SHOULDERS}`,
    line: nib(`${HEAD}${SHOULDERS}`, 1.7, 2),
    size: "h-5 w-5",
  },
};

const UNITS = [1, 5, 10, 50, 100];

/** How many people one figure stands for, so that `most` of them take `places` at the most. */
export function crowdUnit(most: number, places: number): number {
  return UNITS.find((u) => most <= u * places) ?? UNITS[UNITS.length - 1];
}

export function Crowd({
  shape,
  count,
  unit = 1,
  tone,
  itemClassName,
}: {
  shape: keyof typeof SHAPES;
  count: number;
  /** People to a figure (`crowdUnit`); the same for all the crowds that are compared. */
  unit?: number;
  tone: InkTone;
  itemClassName?: string;
}) {
  const { w, h, fill, edge, line, size } = SHAPES[shape];
  return (
    <>
      {Array.from({ length: Math.ceil(count / unit) }, (_, i) => {
        const top = Math.round(h * (1 - Math.min(1, count / unit - i)) * 10) / 10;
        return (
          <svg
            key={i}
            viewBox={`0 0 ${w} ${h}`}
            className={cn("pointer-events-none shrink-0", size, itemClassName)}
            aria-hidden="true"
            focusable="false"
            data-figure={shape}
            data-part={top > 0 ? "" : undefined}
          >
            <path className="ink-paint ink-fill-paper" d={fill} />
            {top > 0 && (
              <path
                className="ink-rule ink-tone-sub"
                d={edge}
                strokeWidth={1.1}
                strokeDasharray="1.6 1.8"
              />
            )}
            <svg y={top} width={w} height={h - top} viewBox={`0 ${top} ${w} ${h - top}`}>
              <path className="ink-paint ink-fill-paper" d={fill} />
              <path className={`ink-paint ink-fill-${tone}`} d={fill} />
              <path className="ink-fill-ink" d={line} />
            </svg>
          </svg>
        );
      })}
    </>
  );
}
