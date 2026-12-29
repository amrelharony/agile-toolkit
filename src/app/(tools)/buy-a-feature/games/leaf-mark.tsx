import type { TreeRing } from "@/lib/stores/workspace-types";
import type { InkTone } from "@/lib/ink/types";
import { draftBox, nib } from "@/lib/ink/draft";
import { disc, ring as penRing } from "@/lib/ink/pen";

/**
 * An idea of a feature tree as what it is on its ring: a stone the roots hold, a
 * board nailed to the trunk, a leaf (full near the trunk, paler further out, a
 * bud on Someday), a brown one on the ground. The number is the idea's own, the
 * same in the picture and on its card.
 */

const LEAF =
  "M-15.6 0.6Q-9.4 -10.8 1.6 -10.2Q10.6 -9.2 16.2 -0.2Q9.6 9.6 0.4 10.4Q-10.2 10.6 -15.6 0.6Z";
const BOARD = draftBox(-13, -9, 26, 18, { seed: 4, r: 2.4 });
const STONE = disc(0, 0, 13, 10);

const LOOK: Record<TreeRing, { d: string; line: string; tone: InkTone; coat: number }> = {
  roots: { d: STONE, line: nib(penRing(0, 0, 13, 10, -2.2, 0.3), 2, 3), tone: "info", coat: 0.32 },
  trunk: { d: BOARD, line: nib(BOARD, 2, 5), tone: "warning", coat: 0.34 },
  near: { d: LEAF, line: nib(LEAF, 2.1, 2), tone: "moss", coat: 0.62 },
  later: { d: LEAF, line: nib(LEAF, 2, 3), tone: "moss", coat: 0.26 },
  someday: { d: LEAF, line: "", tone: "paper", coat: 1 },
  off: { d: LEAF, line: nib(LEAF, 2, 6), tone: "wood", coat: 0.36 },
};

/** The mark's own drawing round (0, 0), for an SVG that puts it somewhere. */
export function LeafShape({ ring, n, turn = 0 }: { ring: TreeRing; n: number; turn?: number }) {
  const { d, line, tone, coat } = LOOK[ring];
  return (
    <>
      <g transform={turn ? `rotate(${turn})` : undefined}>
        <path className="ink-paint ink-fill-paper" d={d} />
        <path className={`ink-tint ink-fill-${tone}`} d={d} style={{ opacity: coat }} />
        {line ? (
          <path className="ink-fill-ink" d={line} />
        ) : (
          <path
            className="ink-rule ink-tone-ink"
            d={d}
            strokeWidth={1.5}
            strokeDasharray="3.4 3.2"
          />
        )}
      </g>
      <text y={4.3} textAnchor="middle" className="ink-word">
        {n}
      </text>
    </>
  );
}

/** The same mark on the idea's card. Decorative: it only says which leaf of the picture this is. */
export function LeafMark({ ring, n }: { ring: TreeRing; n: number }) {
  return (
    <svg
      viewBox="-17 -12 34 24"
      className="pointer-events-none h-6 w-[2.125rem] shrink-0"
      aria-hidden="true"
      focusable="false"
      data-leaf={n}
    >
      <LeafShape ring={ring} n={n} />
    </svg>
  );
}
