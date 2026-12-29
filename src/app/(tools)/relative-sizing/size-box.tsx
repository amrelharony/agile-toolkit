import { memo, useMemo } from "react";
import { draftLine } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

const tenth = (n: number) => Math.round(n * 10) / 10;
/** One unit of the drawing is a sixteenth of a rem, so a box grows with its letters. */
const rem = (n: number) => `${tenth(n) / 16}rem`;

export interface BoxSize {
  /** Its front, in the drawing's units. */
  w: number;
  h: number;
  /** How far its top and side go back. */
  d: number;
}

/**
 * How big the box of a bucket is: from a matchbox for the smallest to a crate
 * for the largest, in even steps, and never narrower than its label.
 */
export function boxSize(rank: number, of: number, label: string): BoxSize {
  const t = of > 1 ? rank / (of - 1) : 0.5;
  return {
    w: Math.max(Math.round(32 + 46 * t), Array.from(label).length * 9 + 14),
    h: Math.round(20 + 28 * t),
    d: Math.round(6 + 9 * t),
  };
}

const M = 2;

/** Room for a bucket's box and the shelf's line under it. */
export function boxRoom(rank: number, of: number): string {
  const { h, d } = boxSize(rank, of, "");
  return rem(h + tenth(d * 0.7) + 2 * M + 1.5);
}

function boxPaths({ w, h, d }: BoxSize, rank: number, of: number) {
  const back = tenth(d * 0.7);
  const x = M;
  const y = tenth(M + back);
  const right = x + w;
  const base = tenth(y + h);
  const line = (a: [number, number], b: [number, number], seed: number) =>
    draftLine(a[0], a[1], b[0], b[1], { seed: seed + rank, bow: 0.5, over: 0 });
  // Two units of lean: no side of a box somebody carried in is quite square.
  const front = `M${x} ${tenth(y + 0.4)}L${right} ${y}L${right - 0.4} ${base}L${x + 0.5} ${tenth(base - 0.3)}Z`;
  const top = `M${x} ${tenth(y + 0.4)}L${x + d} ${M}L${right + d} ${M + 0.3}L${right} ${y}Z`;
  const side = `M${right} ${y}L${right + d} ${M + 0.3}L${right + d - 0.3} ${tenth(base - back)}L${right - 0.4} ${base}Z`;
  const middle = x + w / 2;
  const tape = tenth(Math.min(9, w / 6) / 2);
  const kind = of > 1 && rank === 0 ? "matchbox" : of > 1 && rank === of - 1 ? "crate" : "carton";
  return {
    kind,
    size: [tenth(w + d + 2 * M), tenth(h + back + 2 * M)] as const,
    front,
    top,
    side,
    // A carton's tape runs over the top and down its front a little.
    tape: `M${tenth(middle - tape)} ${tenth(y + 0.2)}L${tenth(middle - tape + d)} ${M}L${tenth(middle + tape + d)} ${M}L${tenth(middle + tape)} ${tenth(y + 0.2)}L${tenth(middle + tape)} ${tenth(y + 4.4)}L${tenth(middle - tape)} ${tenth(y + 4)}Z`,
    // A crate's planks, clear of the letters in its middle.
    planks: [
      line([x, tenth(y + h * 0.22)], [right, tenth(y + h * 0.21)], 3),
      line([x, tenth(y + h * 0.79)], [right, tenth(y + h * 0.78)], 9),
      line([right, tenth(y + h * 0.21)], [right + d, tenth(y + h * 0.21 - back)], 5),
      line([right, tenth(y + h * 0.78)], [right + d, tenth(y + h * 0.78 - back)], 7),
      line(
        [tenth(x + d * 0.5), tenth(M + back / 2)],
        [tenth(right + d * 0.5), tenth(M + back / 2)],
        11
      ),
    ],
    nails: [
      [x + 4, y + h * 0.11],
      [right - 4, y + h * 0.11],
      [x + 4, y + h * 0.9],
      [right - 4, y + h * 0.9],
    ].map(([cx, cy]) => [tenth(cx), tenth(cy)] as const),
    // A matchbox: the strip to strike on, along its side.
    strip: `M${right - 0.2} ${tenth(y + h * 0.3)}L${tenth(right + d)} ${tenth(y + h * 0.3 - back)}L${tenth(right + d)} ${tenth(y + h * 0.72 - back)}L${right - 0.2} ${tenth(y + h * 0.72)}Z`,
  };
}

const TOOL = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/** A bucket's label on the front of its box, which grows with the bucket's place on the board. */
export const SizeBox = memo(function SizeBox({
  label,
  rank,
  of,
  className,
}: {
  label: string;
  /** The bucket's place, the smallest 0. */
  rank: number;
  of: number;
  className?: string;
}) {
  const size = useMemo(() => boxSize(rank, of, label), [rank, of, label]);
  const box = useMemo(() => boxPaths(size, rank, of), [size, rank, of]);
  const [width, height] = box.size;
  const crate = box.kind === "crate";
  return (
    <span
      className={cn("relative inline-block shrink-0", className)}
      style={{ width: rem(width), height: rem(height) }}
      data-size-box={rank}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        aria-hidden="true"
        focusable="false"
      >
        {[box.front, box.top, box.side].map((d) => (
          <path key={d} className="ink-paint ink-fill-paper" d={d} />
        ))}
        <path
          className={cn("ink-tint", crate && "ink-fill-wood")}
          d={box.front}
          style={crate ? undefined : TOOL}
        />
        <path
          className={cn("ink-tint", crate && "ink-fill-wood")}
          d={box.top}
          style={crate ? undefined : TOOL}
        />
        <path
          className={cn("ink-paint", crate && "ink-fill-wood")}
          d={box.side}
          style={crate ? undefined : TOOL}
        />
        {box.kind === "matchbox" && <path className="ink-paint ink-fill-ink" d={box.strip} />}
        {box.kind === "carton" && (
          <>
            <path className="ink-paint ink-fill-paper" d={box.tape} />
            <path className="ink-rule ink-tone-ink" d={box.tape} strokeWidth={1} />
          </>
        )}
        {crate && (
          <>
            {box.planks.map((d) => (
              <path key={d} className="ink-rule ink-tone-ink" d={d} strokeWidth={1.2} />
            ))}
            {box.nails.map(([cx, cy]) => (
              <circle key={`${cx}-${cy}`} className="ink-fill-ink" cx={cx} cy={cy} r={0.9} />
            ))}
          </>
        )}
        {[box.top, box.side, box.front].map((d) => (
          <path key={d} className="ink-rule ink-tone-ink" d={d} strokeWidth={1.7} />
        ))}
      </svg>
      <span
        className="absolute flex items-center justify-center whitespace-nowrap leading-none"
        style={{ left: rem(M), bottom: rem(M), width: rem(size.w), height: rem(size.h) }}
      >
        {label}
      </span>
    </span>
  );
});
