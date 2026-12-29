import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/*
 * The five levels as a small flight of stairs: the steps a team stands on or has
 * passed are painted, the others dashed. Platform Maturity's levels are the same
 * five, so it draws them with this too. Decorative: the level is written beside it.
 */

const LEVELS = 5;
const BOX = { width: 68, height: 48 };
const LEFT = 2.5;
const TREAD = 11.2;
const FLOOR = 46;
const FIRST = 7;
const RISE = 6;

/** Where step `level` (1 to 5) starts and how high its top is, in the picture's units. */
export function stepAt(level: number): { x: number; top: number } {
  return { x: LEFT + TREAD * (level - 1), top: FLOOR - FIRST - RISE * (level - 1) };
}

const n1 = (v: number) => Math.round(v * 10) / 10;

/** The outline round steps `from` to `to`. */
function flight(from: number, to: number): string {
  let d = `M${n1(stepAt(from).x)} ${FLOOR}`;
  for (let l = from; l <= to; l++) {
    const { x, top } = stepAt(l);
    // A hand's rise and tread are never quite square.
    d += `L${n1(x + (l % 2 ? 0.3 : -0.2))} ${n1(top)}L${n1(x + TREAD)} ${n1(top - (l % 2 ? 0.3 : -0.2))}`;
  }
  return `${d}L${n1(stepAt(to).x + TREAD)} ${FLOOR}Z`;
}

/** Everything the picture can show, worked out once: a level is a whole number from 0 to 5. */
const REACHED = Array.from({ length: LEVELS + 1 }, (_, l) => {
  if (l === 0) return null;
  const fill = flight(1, l);
  return { fill, line: nib(fill, 2.1, l + 2) };
});
const AHEAD = Array.from({ length: LEVELS + 1 }, (_, l) =>
  l < LEVELS ? flight(l + 1, LEVELS) : ""
);
const NEXT = Array.from({ length: LEVELS }, (_, l) => {
  const box = flight(l + 1, l + 1);
  if (l === 0) return { box, arrow: "" };
  const from = stepAt(l);
  const to = stepAt(l + 1);
  const [x1, y1] = [n1(from.x + TREAD * 0.3), n1(from.top - 3)];
  const [x2, y2] = [n1(to.x + TREAD * 0.3), n1(to.top - 3)];
  return {
    box,
    arrow: `M${x1} ${y1}Q${x1} ${n1(y2 - 8)} ${n1(x2 - 0.6)} ${n1(y2 - 0.6)}M${n1(x2 - 4.4)} ${n1(y2 - 1.6)}L${x2} ${y2}L${n1(x2 + 0.9)} ${n1(y2 - 4.6)}`,
  };
});
const FLAGS = Array.from({ length: LEVELS }, (_, i) => {
  const { x, top } = stepAt(i + 1);
  const [px, py] = [n1(x + TREAD * 0.92), n1(top)];
  const cloth = `M${px} ${n1(py - 12.4)}Q${n1(px + 4)} ${n1(py - 13.6)} ${n1(px + 8.6)} ${n1(py - 11.4)}L${n1(px + 7)} ${n1(py - 9)}L${n1(px + 8.4)} ${n1(py - 6.4)}Q${n1(px + 4)} ${n1(py - 7.8)} ${px} ${n1(py - 6.2)}Z`;
  return {
    cloth,
    line: nib(cloth, 1.4, i + 3),
    pole: nib(`M${px} ${py}L${px} ${n1(py - 13.4)}`, 1.9, i + 5),
  };
});

const whole = (level: number | null | undefined) =>
  level === null || level === undefined || !Number.isFinite(level)
    ? 0
    : Math.min(LEVELS, Math.max(1, Math.floor(level)));

export function LevelSteps({
  level,
  next = false,
  target,
  className,
}: {
  /** The level reached, 1 to 5; null while nothing is scored: all steps dashed. */
  level: number | null;
  /** Outline the step after it, with an arrow up to it. */
  next?: boolean;
  /** The level aimed at: a flag stands on its step. */
  target?: number;
  /** Its size. Default `h-7 w-[3.2rem]`, for stairs with nothing on them. */
  className?: string;
}) {
  const at = whole(level);
  const reached = REACHED[at];
  const up = next && at > 0 && at < LEVELS ? NEXT[at] : null;
  const flag = target ? FLAGS[whole(target) - 1] : null;
  return (
    <svg
      // Nothing stands over the stairs then: no room is kept for it.
      viewBox={next || target ? `0 0 ${BOX.width} ${BOX.height}` : `0 11 ${BOX.width} 37`}
      className={cn("pointer-events-none h-7 w-[3.2rem] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-steps={at}
      data-flag={flag ? whole(target) : undefined}
    >
      {at < LEVELS && (
        <path
          className="ink-rule ink-tone-sub"
          d={AHEAD[at]}
          strokeWidth={1.4}
          strokeDasharray="2.4 2.6"
        />
      )}
      {up && (
        <>
          <path className="ink-paint ink-fill-paper" d={up.box} />
          <path className="ink-rule ink-tone-accent" d={up.box} strokeWidth={1.9} />
        </>
      )}
      {reached && (
        <>
          <path className="ink-paint ink-fill-paper" d={reached.fill} />
          <path
            className="ink-paint"
            d={reached.fill}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
          />
          <path className="ink-fill-ink" d={reached.line} />
        </>
      )}
      {up && <path className="ink-rule ink-tone-accent" d={up.arrow} strokeWidth={1.9} />}
      {flag && (
        <>
          <path d={flag.cloth} fill="var(--accent)" />
          <path className="ink-fill-ink" d={flag.line} />
          <path className="ink-fill-ink" d={flag.pole} />
        </>
      )}
    </svg>
  );
}
