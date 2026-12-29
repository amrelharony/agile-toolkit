import { draftBox, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

export type TallyShape = "head" | "card" | "slip" | "sheet" | "coin" | "ball" | "drop";

const HEAD = `${disc(10, 6.6, 4.4)}M2.4 18.4Q3 12.4 10 12.2Q17.2 12.4 17.6 18.4Z`;
const DROP = "M10 2Q16.4 9.6 15.6 13.4Q14.2 18.4 9.8 18.2Q4.8 17.8 4.4 13.2Q4 9.6 10 2Z";

/** Each shape on a 20-unit square: what is painted, and the lines over it. */
const SHAPES: Record<TallyShape, { fill: string; line: string }> = {
  head: {
    fill: HEAD,
    line: `${ring(10, 6.6, 4.4, 4.4, -2.2, 0.3)}M2.4 18.4Q3 12.4 10 12.2Q17.2 12.4 17.6 18.4`,
  },
  card: {
    fill: draftBox(4, 2, 12, 16, { seed: 3, r: 2 }),
    line: draftBox(4, 2, 12, 16, { seed: 3, r: 2 }),
  },
  slip: {
    fill: draftBox(3, 4, 14, 12, { seed: 5, r: 1.4 }),
    line: `${draftBox(3, 4, 14, 12, { seed: 5, r: 1.4 })}M6.4 10.4L9 12.8L13.6 7.4`,
  },
  sheet: {
    fill: "M4.2 2.2L12.2 2L16.2 6L16 18L4 17.8Z",
    line: "M4.2 2.2L12.2 2L16.2 6L16 18L4 17.8ZM12.2 2L12.4 6.2L16.2 6M6.8 10L13.2 9.8M6.8 13.2L11.8 13.2",
  },
  coin: {
    fill: disc(10, 10, 7.6),
    line: `${ring(10, 10, 7.6, 7.6, -2, 0.2)}${ring(10, 10, 4.4, 4.4, -1, 0.2)}`,
  },
  ball: {
    fill: disc(10, 10.4, 7),
    line: `${ring(10, 10.4, 7, 7, -2.2, 0.3)}M6.6 8.6Q7.6 6 10 5.8`,
  },
  drop: { fill: DROP, line: DROP },
};
const INKED = Object.fromEntries(
  Object.entries(SHAPES).map(([k, s], i) => [k, nib(s.line, 1.7, i + 2)])
) as Record<TallyShape, string>;
const MORE = disc(3.4, 14.6, 1.6) + disc(10, 14.4, 1.6) + disc(16.6, 14.6, 1.6);

/**
 * A few out of a few, as things that are there or still missing: the first
 * `count` painted, the rest dashed outlines. For numbers people picture one by one
 * (people, votes, cards), up to about twenty; more than that is a `Meter`. Past
 * `limit` three dots say that there are more.
 * Decorative: the count is written beside it.
 */
export function Tally({
  count,
  of,
  shape,
  tone,
  limit = 20,
  more = true,
  className,
  itemClassName,
}: {
  count: number;
  /** How many places there are. Default: only the ones that are there. */
  of?: number;
  shape: TallyShape;
  /** Their paint. Default the tool's own colour. */
  tone?: InkTone;
  /** Draw no more than this many: the words beside it carry the rest. */
  limit?: number;
  /** Three dots after a row that `limit` cut short. False where a number beside it says so. */
  more?: boolean;
  className?: string;
  /** One item's size. Default `h-5 w-5`. */
  itemClassName?: string;
}) {
  const all = Math.max(0, Math.floor(of ?? count));
  const places = Math.min(limit, all);
  const there = Math.max(0, Math.floor(count));
  const { fill } = SHAPES[shape];
  return (
    <span
      className={cn("pointer-events-none inline-flex flex-wrap gap-0.5", className)}
      aria-hidden="true"
      data-tally={`${Math.min(there, places)}/${places}`}
    >
      {Array.from({ length: places }, (_, i) => (
        <svg
          key={i}
          viewBox="0 0 20 20"
          className={cn("h-5 w-5 shrink-0", itemClassName)}
          focusable="false"
        >
          {i < there ? (
            <>
              <path className="ink-paint ink-fill-paper" d={fill} />
              <path
                className={cn("ink-paint", tone && `ink-fill-${tone}`)}
                d={fill}
                style={tone ? undefined : TOOL_PAINT}
              />
              <path className="ink-fill-ink" d={INKED[shape]} />
            </>
          ) : (
            <path
              className="ink-rule ink-tone-sub"
              d={fill}
              strokeWidth={1.3}
              strokeDasharray="2.2 2.4"
            />
          )}
        </svg>
      ))}
      {more && all > places && (
        <svg
          viewBox="0 0 20 20"
          className={cn("h-5 w-5 shrink-0", itemClassName)}
          focusable="false"
          data-more=""
        >
          <path className="ink-fill-ink" d={MORE} />
        </svg>
      )}
    </span>
  );
}

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };
