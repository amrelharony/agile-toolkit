import { draftLine, nib } from "@/lib/ink/draft";
import { disc } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/** Rows of two tens, five of them: a hundred balls before one has to stand for ten. */
const PER_ROW = 20;
const PLACES = 100;
const PITCH = 9;
const R = 4.1;
/** A ball's radius with its line on. */
const REACH = R + 0.6;
const [LEFT, FLOOR] = [16, 71];
/** The most dropped balls that lie beside it; a number under them has the rest. */
const ON_THE_FLOOR = 9;

/** How many passes one ball in the basket stands for. */
export const ballUnit = (passed: number): number => (passed <= PLACES ? 1 : 10);

/** The middle of the ball in place `i`, filled from the bottom row up. */
export function ballPlace(i: number): [number, number] {
  const col = i % PER_ROW;
  return [
    LEFT + R + 0.4 + col * PITCH + (col >= PER_ROW / 2 ? 6 : 0),
    FLOOR - 5.4 - Math.floor(i / PER_ROW) * PITCH,
  ];
}

/** Dropped balls: a little heap on the floor, three to a row. */
const dropPlace = (i: number): [number, number] => [
  223 + (i % 3) * PITCH + (Math.floor(i / 3) % 2) * 2,
  FLOOR - 1.6 - Math.floor(i / 3) * (PITCH - 1),
];

const heap = (n: number, place: (i: number) => [number, number]) =>
  Array.from({ length: n }, (_, i) => disc(...place(i), R)).join("");

const WIDE = PER_ROW * PITCH + 6;
/** The basket's sides and bottom; the front is open, so the balls can be counted. */
const SIDES = nib(
  `M${LEFT - 10} 14Q${LEFT - 5} 46 ${LEFT - 2} ${FLOOR + 1.4}L${LEFT + WIDE + 2} ${FLOOR + 1}Q${LEFT + WIDE + 5} 46 ${LEFT + WIDE + 10} 13.6`,
  2.8,
  3
);
const RIM = nib(
  `M${LEFT - 13} 14.4L${LEFT - 6} 13.8M${LEFT + WIDE + 6} 13.8L${LEFT + WIDE + 13} 13.4`,
  3.4,
  5
);
const WEAVE = `${draftLine(LEFT - 8.4, 24, LEFT + WIDE + 8.4, 23.6, { seed: 2 })}${draftLine(LEFT - 5.6, 42, LEFT + WIDE + 5.6, 41.6, { seed: 5 })}${draftLine(LEFT - 3.4, 60, LEFT + WIDE + 3.4, 59.6, { seed: 8 })}`;
const INSIDE = `M${LEFT - 10} 14Q${LEFT - 5} 46 ${LEFT - 2} ${FLOOR + 1}L${LEFT + WIDE + 2} ${FLOOR + 1}Q${LEFT + WIDE + 5} 46 ${LEFT + WIDE + 10} 14Z`;
const GROUND = `${draftLine(4, 76.4, 250, 76, { seed: 7, bow: 1.4 })}`;

/**
 * The balls a team has passed this round, in tens in their basket, and the ones it
 * dropped on the floor beside it. Its size never changes, so nothing under a tapping
 * thumb moves. Decorative: both counts are written beside their buttons.
 */
export function BallBasket({
  passed,
  dropped,
  className,
}: {
  passed: number;
  dropped: number;
  className?: string;
}) {
  const unit = ballUnit(passed);
  const balls = Math.ceil(passed / unit);
  // The last ball is inked only as far as passes have filled it, and dashed above that.
  const share = balls > 0 ? passed / unit - (balls - 1) : 0;
  const [lastX, lastY] = ballPlace(Math.max(0, balls - 1));
  const lost = Math.min(ON_THE_FLOOR, Math.max(0, dropped));
  const last = disc(lastX, lastY, R);
  const whole = heap(balls - 1, ballPlace);
  const edge = "ink-rule ink-tone-ink";
  return (
    <div className={cn("w-full max-w-xs", className)} aria-hidden="true">
      <svg
        viewBox="0 0 254 80"
        className="block h-auto w-full"
        focusable="false"
        data-balls={balls}
        data-dropped={lost}
      >
        <path className="ink-tint ink-fill-wood" d={INSIDE} />
        <path
          className="ink-rule ink-tone-sub"
          d={WEAVE}
          strokeWidth={0.9}
          style={{ opacity: 0.6 }}
        />
        <path className="ink-rule ink-tone-sub" d={GROUND} strokeWidth={1.2} />
        <path className="ink-paint ink-fill-paper" d={whole} />
        <path className="ink-paint ink-fill-warning" d={whole} />
        <path className={edge} d={whole} strokeWidth={1.1} />
        {share > 0 && share < 1 && (
          <>
            <path className="ink-paint ink-fill-paper" d={last} />
            <path
              className="ink-rule ink-tone-sub"
              d={last}
              strokeWidth={0.9}
              strokeDasharray="1.5 1.5"
              data-part=""
            />
          </>
        )}
        {balls > 0 && (
          <svg
            x={lastX - REACH}
            y={lastY + REACH - share * 2 * REACH}
            width={2 * REACH}
            height={share * 2 * REACH}
            viewBox={`${lastX - REACH} ${lastY + REACH - share * 2 * REACH} ${2 * REACH} ${share * 2 * REACH}`}
          >
            <path className="ink-paint ink-fill-paper" d={last} />
            <path className="ink-paint ink-fill-warning" d={last} />
            <path className={edge} d={last} strokeWidth={1.1} />
          </svg>
        )}
        <path className={edge} d={heap(lost, dropPlace)} strokeWidth={1.1} />
        <path className="ink-fill-ink" d={SIDES} />
        <path className="ink-fill-ink" d={RIM} />
      </svg>
      <p className="flex min-h-4 justify-between text-xs text-sub">
        <span>{unit > 1 && `In the basket, 1 ball = ${unit}`}</span>
        <span>{dropped > lost && `+${dropped - lost}`}</span>
      </p>
    </div>
  );
}
