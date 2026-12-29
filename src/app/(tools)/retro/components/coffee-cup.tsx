import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/** The glass, inside: its foot, its brim, and how far its sides stand from the middle at each. */
const FOOT = 80;
const BRIM = 31;
const MID = 41;
const HALF_AT_FOOT = 18.4;
const HALF_AT_BRIM = 25.4;

const tenth = (n: number) => Math.round(n * 10) / 10;
const halfAt = (y: number) =>
  HALF_AT_FOOT + ((FOOT - y) / (FOOT - BRIM)) * (HALF_AT_BRIM - HALF_AT_FOOT);

/** How far down the glass a full cup's coffee stands. */
const FULL = BRIM + 6;

const clamped = (level: number) => (Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0);

/** The coffee's top for a share of the time that is left: 1 is a full cup, 0 the foot of the glass. */
export function coffeeTop(level: number): number {
  return tenth(FOOT - clamped(level) * (FOOT - FULL));
}

/** The coffee in the glass, up to its top. */
function coffee(level: number): string {
  const y = coffeeTop(level);
  const half = halfAt(y);
  return `M${tenth(MID - half)} ${y}L${tenth(MID + half)} ${y}L${MID + HALF_AT_FOOT} ${FOOT}Q${MID} ${FOOT + 2.4} ${MID - HALF_AT_FOOT} ${FOOT}Z`;
}

const GLASS = `M${MID - HALF_AT_BRIM - 0.6} ${BRIM - 0.6}L${MID - HALF_AT_FOOT - 0.4} ${FOOT}Q${MID} ${FOOT + 3} ${MID + HALF_AT_FOOT + 0.6} ${FOOT - 0.4}L${MID + HALF_AT_BRIM + 0.4} ${BRIM}`;
const LIP = `M${MID - HALF_AT_BRIM - 0.6} ${BRIM - 0.6}Q${MID} ${BRIM - 5} ${MID + HALF_AT_BRIM + 0.4} ${BRIM}Q${MID} ${BRIM + 5} ${MID - HALF_AT_BRIM - 0.6} ${BRIM - 0.6}`;
const HANDLE = "M65 41Q82.6 37.4 82 52.4Q80.8 68 62 67.4";
const HANDLE_IN = "M64.2 47.4Q75.6 45 75 53Q74 61.4 62.8 61.2";
const SAUCER = "M8 85.4Q41 92.8 76 85.2Q70 91.6 41 91.8Q13.4 91.8 8 85.4Z";
const STEAM =
  "M31 21.4Q26.6 16.4 31.6 12Q35.6 8 32 3.6M42.6 20.6Q38.4 15.8 43.2 11.4Q47.4 7.2 43.8 2.8M53.8 21.6Q49.8 16.8 54.4 12.6Q58.2 8.8 55 4.8";

const LINES = [nib(GLASS, 2.6, 3), nib(LIP, 2.2, 4), nib(HANDLE, 2.6, 5), nib(HANDLE_IN, 1.8, 6)];
const SAUCER_LINE = nib(SAUCER, 2, 7);
const STEAM_LINE = nib(STEAM, 2.2, 8);
/** A quarter, a half and three quarters, scratched on the glass. */
const MARKS = [0.25, 0.5, 0.75]
  .map((at) => {
    const y = coffeeTop(at);
    const x = tenth(MID - halfAt(y));
    return `M${tenth(x + 1.6)} ${y}L${tenth(x + (at === 0.5 ? 9 : 6))} ${y}`;
  })
  .join("");

/**
 * The timebox as a glass of coffee: full when a topic starts, drunk down as its
 * time runs, empty when it is up. Decorative: the board's timer says the time.
 */
export function CoffeeCup({ level, className }: { level: number; className?: string }) {
  const left = clamped(level);
  const top = coffeeTop(left);
  const half = halfAt(top);
  return (
    <svg
      viewBox="0 0 92 96"
      className={cn("pointer-events-none h-24 w-[5.75rem] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-cup={Math.round(left * 100)}
    >
      <path className="ink-paint ink-fill-paper" d={SAUCER} />
      <path className="ink-fill-ink" d={SAUCER_LINE} />
      <path className="ink-paint ink-fill-paper" d={`${GLASS}Z`} />
      {left > 0 && (
        <>
          <path className="ink-paint ink-fill-wood" d={coffee(left)} />
          <path
            className="ink-rule ink-tone-ink"
            d={`M${tenth(MID - half)} ${top}L${tenth(MID + half)} ${top}`}
            strokeWidth={1.8}
          />
          <path className="ink-fill-sub" d={STEAM_LINE} />
        </>
      )}
      <path className="ink-rule ink-tone-ink" d={MARKS} strokeWidth={1.4} opacity={0.6} />
      {LINES.map((d) => (
        <path key={d} className="ink-fill-ink" d={d} />
      ))}
    </svg>
  );
}
