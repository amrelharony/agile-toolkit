import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

const [CX, CY, R] = [24, 28, 18];
const FACE = disc(CX, CY, R);
const CASE = nib(ring(CX, CY, R, R, -2.1, 0.2), 2.6, 3);
const CROWN = nib("M20.4 3.4L27.8 3.2M24 4L24 9.4M38.6 12.2L41.4 9.4", 3, 2);
const COIN = disc(0, 0, 4);
const COIN_LINE = nib(ring(0, 0, 4, 4, -2, 0.3), 1.6, 3);

/** The place on the dial `seconds` come to, `out` from its middle: once round is a minute. */
export function dialPoint(seconds: number, out: number): [string, string] {
  const a = ((seconds % 60) / 60) * 2 * Math.PI;
  return [r1(CX + Math.sin(a) * out), r1(CY - Math.cos(a) * out)];
}

const TICKS = Array.from({ length: 12 }, (_, i) => {
  const [a, b] = [dialPoint(i * 5, i % 3 === 0 ? 11.8 : 13.4), dialPoint(i * 5, 15.4)];
  return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
}).join("");

/**
 * The stopwatch for a round with real coins, counting up: its hand goes round once a
 * minute, and a coin stays on the rim where the first ones came out. It waits at
 * twelve between rounds. Decorative: the seconds are written beside the buttons.
 */
export function CoinWatch({
  seconds,
  firstOut,
  className,
}: {
  seconds: number;
  firstOut?: number;
  className?: string;
}) {
  const [x, y] = dialPoint(seconds, 12.6);
  const coin = firstOut === undefined ? null : dialPoint(firstOut, R);
  return (
    <svg
      viewBox="0 0 48 50"
      className={cn("pointer-events-none h-14 w-[3.375rem] shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-hand={Math.round(seconds % 60)}
    >
      <path className="ink-paint ink-fill-paper" d={FACE} />
      <path className="ink-rule ink-tone-sub" d={TICKS} strokeWidth={1.5} />
      <path className="ink-fill-ink" d={CASE} />
      <path className="ink-fill-ink" d={CROWN} />
      <path className="ink-rule ink-tone-accent" d={`M${CX} ${CY}L${x} ${y}`} strokeWidth={2.4} />
      <path className="ink-fill-ink" d={disc(CX, CY, 2)} />
      {coin && (
        <g transform={`translate(${coin[0]} ${coin[1]})`}>
          <path className="ink-paint ink-fill-paper" d={COIN} />
          <path className="ink-paint ink-fill-wood" d={COIN} />
          <path className="ink-fill-ink" d={COIN_LINE} />
        </g>
      )}
    </svg>
  );
}
