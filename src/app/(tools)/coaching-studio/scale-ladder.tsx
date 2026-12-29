"use client";

/**
 * OSKAR's 0 to 10 as a ladder leaning across the box: somebody on today's
 * rung, a flag on the one they'd be happy with, and the way from one to the
 * other painted. Either may be missing, or stand below the other. Decorative:
 * both numbers are picked, or read, in the words with it.
 */

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftLine, nib, type Point } from "@/lib/ink/draft";
import { WALKER } from "@/lib/ink/drawings/options/coaching-studio";
import { cn } from "@/lib/utils";

const RUNGS = 11;
/** Room over the upper rail for whoever stands on it. */
const OVER = 34;
const RISE = 26;
/** From one rail to the other. */
const DEEP = 13;
const EDGE = 14;
const HEIGHT = OVER + RISE + DEEP + 20;

const FLAG = "M2.4 2Q9 0.4 17 3L13.6 7.4L17 12Q9 9.4 2.4 11.4Z";
const FLAG_LINE = nib(FLAG, 1.6, 4);
const POLE = nib("M2.4 33.6L2.2 1.2", 2.4, 3);

/** Where rung `n` meets the upper rail, on a ladder `wide` px across. */
export function rungAt(n: number, wide: number): Point {
  const t = n / (RUNGS - 1);
  return [EDGE + t * (wide - EDGE * 2), OVER + RISE * (1 - t)];
}

export function ScaleLadder({ now, wanted }: { now?: number; wanted?: number }) {
  const [ref, room] = useBoxWidth<HTMLDivElement>();
  const wide = room || 300;
  const lines = useMemo(() => {
    const [x0, y0] = rungAt(0, wide);
    const [x1, y1] = rungAt(RUNGS - 1, wide);
    const lean = (y0 - y1) / (x1 - x0);
    const rail = (down: number, seed: number) =>
      nib(
        draftLine(x0 - 9, y0 + 9 * lean + down, x1 + 9, y1 - 9 * lean + down, { seed, bow: 1 }),
        3,
        seed
      );
    return {
      rails: [rail(0, 3), rail(DEEP, 6)],
      rungs: Array.from({ length: RUNGS }, (_, n) => {
        const [x, y] = rungAt(n, wide);
        return nib(draftLine(x, y, x, y + DEEP, { seed: n + 2, bow: 0.4 }), 2.6, n + 1);
      }),
    };
  }, [wide]);
  const both = now !== undefined && wanted !== undefined && now !== wanted;
  const [from, to] = both ? [Math.min(now, wanted), Math.max(now, wanted)] : [0, 0];
  const [ax, ay] = rungAt(from, wide);
  const [zx, zy] = rungAt(to, wide);
  const foot = (n: number) => {
    const [x, y] = rungAt(n, wide);
    return { left: `${(x / wide) * 100}%`, bottom: HEIGHT - y - 1 };
  };
  return (
    <div
      ref={ref}
      className="relative mx-auto w-full max-w-md"
      style={{ height: HEIGHT }}
      aria-hidden="true"
      data-ladder={`${now ?? "-"} ${wanted ?? "-"}`}
    >
      <svg
        viewBox={`0 0 ${wide} ${HEIGHT}`}
        // On paper the box is another width than the measured one: the rungs keep over their numbers.
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        {both && (
          <path
            d={`M${ax} ${ay}L${zx} ${zy}V${zy + DEEP}L${ax} ${ay + DEEP}Z`}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.6 }}
          />
        )}
        {[...lines.rungs, ...lines.rails].map((d) => (
          <path key={d} className="ink-fill-ink" d={d} />
        ))}
      </svg>
      {Array.from({ length: RUNGS }, (_, n) => {
        const [x, y] = rungAt(n, wide);
        const named = n === now || n === wanted;
        return (
          <span
            key={n}
            className={cn(
              "absolute -translate-x-1/2 font-data text-xs leading-none",
              named ? "font-bold text-text" : "text-sub"
            )}
            style={{ left: `${(x / wide) * 100}%`, top: y + DEEP + 6 }}
          >
            {n}
          </span>
        );
      })}
      {wanted !== undefined && (
        <svg
          viewBox="0 0 20 34"
          className="absolute h-[34px] w-5 overflow-visible"
          style={{ ...foot(wanted), marginLeft: -2 }}
          focusable="false"
        >
          <path d={FLAG} className="ink-paint ink-fill-success" />
          <path className="ink-fill-ink" d={FLAG_LINE} />
          <path className="ink-fill-ink" d={POLE} />
        </svg>
      )}
      {now !== undefined && (
        <span className="absolute h-[30px] w-[30px] -translate-x-1/2" style={foot(now)}>
          <InkArt drawing={WALKER} still prints className="h-full w-full" />
        </span>
      )}
    </div>
  );
}
