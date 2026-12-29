import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { washPath } from "@/lib/ink/wash";
import { cn } from "@/lib/utils";

const round = (n: number) => Math.round(n * 10) / 10;

/* ── The mug ─────────────────────────────────────────────────────────────── */

const TOP = 52;
const FLOOR = 124;
/** The inside of the glass at a height: it narrows a little towards the floor. */
const wall = (y: number) => {
  const t = (y - 40) / (FLOOR - 40);
  return [27 + 4 * t, 99 - 4 * t] as const;
};

const GLASS = "M20 38Q61 45 105 37L100.6 126Q99.6 134 91 134.4L35 134.6Q26 134 25 126Z";
const HANDLE = "M103.6 57Q131 52 130.4 78Q128 101 101.6 99.6";
const HANDLE_IN = "M103 67Q119.4 65 119 78.6Q117.6 90.6 102 89.8";
const RIM = ring(62.4, 38, 42.4, 6.6, -2.4, 0.2);
const GLASS_WASH = washPath({ cx: 66, cy: 92, rx: 62, ry: 58, seed: 31 }, 0.1);
const STEAM = [
  "M42 26Q34 20 41 13Q47 7 42 0",
  "M61 24Q53 17 60 10Q66 4 61 -4",
  "M80 26Q72 20 79 13Q85 7 80 0",
];
const LINES = {
  glass: nib(GLASS, 3.6, 3),
  rim: nib(RIM, 2.6, 5),
  handle: nib(HANDLE, 3.6, 7),
  handleIn: nib(HANDLE_IN, 2.6, 8),
};

/** Where the coffee stands for a share of the break, from the floor of the glass up. */
export const coffeeLevel = (left: number): number =>
  round(FLOOR - Math.max(0, Math.min(1, left)) * (FLOOR - TOP));

/**
 * The break as a glass of coffee: it goes down with the time, steams while most of it
 * is left, and at the end there's a stain on the floor of the glass.
 */
export function CoffeeMug({ left, className }: { left: number; className?: string }) {
  const y = coffeeLevel(left);
  const empty = left <= 0;
  const [x1, x2] = wall(y);
  const [f1, f2] = wall(FLOOR);
  const wisps = left > 2 / 3 ? 3 : left > 1 / 3 ? 2 : 0;
  return (
    <svg
      viewBox="0 -8 136 152"
      className={cn("pointer-events-none overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-coffee={r1(Math.max(0, Math.min(1, left)) * 100)}
    >
      <path className="ink-tint ink-fill-accent" d={GLASS_WASH} style={TOOL_PAINT} />
      <path className="ink-shade" d={GLASS} transform="translate(5 5)" />
      <path className="ink-fill-paper" d={GLASS} />
      <path className="ink-fill-ink" d={LINES.handle} />
      <path className="ink-fill-ink" d={LINES.handleIn} />
      {!empty && (
        <>
          <path
            className="ink-paint ink-fill-wood"
            d={`M${r1(x1)} ${y}L${r1(x2)} ${y}L${r1(f2)} ${FLOOR}Q${r1(f2)} 129 ${r1(f2 - 5)} 129L${r1(f1 + 5)} 129Q${r1(f1)} 129 ${r1(f1)} ${FLOOR}Z`}
          />
          <path
            className="ink-rule ink-tone-ink"
            strokeWidth={2}
            d={ring((x1 + x2) / 2, y, (x2 - x1) / 2, 4.6, -2.6, 0.2)}
          />
        </>
      )}
      {empty && (
        <path
          className="ink-rule ink-tone-wood"
          strokeWidth={3}
          d="M36 122Q46 127.6 63 127Q82 127.2 90 121.6M42 116.6Q52 120 60 119.6"
        />
      )}
      {/* Quarters of the glass, to read the level by. */}
      <path
        className="ink-rule ink-tone-sub"
        strokeWidth={1.8}
        d={[0.25, 0.5, 0.75, 1]
          .map((q) => {
            const mark = coffeeLevel(q);
            const [from] = wall(mark);
            return `M${r1(from + 1)} ${mark}L${r1(from + (q === 0.5 || q === 1 ? 12 : 8))} ${mark}`;
          })
          .join("")}
      />
      <path className="ink-fill-ink" d={LINES.glass} />
      <path className="ink-fill-ink" d={LINES.rim} />
      {wisps > 0 && (
        <path
          className="ink-rule ink-tone-sub"
          strokeWidth={2.8}
          d={(wisps === 3 ? STEAM : [STEAM[0], STEAM[2]]).join("")}
        />
      )}
    </svg>
  );
}

/* ── The clock on the wall ───────────────────────────────────────────────── */

const C = 70;
const R = 58;
const CASE = nib(ring(C, C, R, R, -2.1, 0.14), 4, 3);
const HOURS = Array.from({ length: 12 }, (_, h) => {
  const a = (h / 12) * 2 * Math.PI;
  const from = h % 3 === 0 ? 41 : 46;
  return `M${r1(C + Math.sin(a) * from)} ${r1(C - Math.cos(a) * from)}L${r1(C + Math.sin(a) * 50)} ${r1(C - Math.cos(a) * 50)}`;
}).join("");
const NAIL = "M52 17Q70 -4 88 17";

const spot = (turn: number, r: number) => {
  const a = turn * 2 * Math.PI;
  return `${r1(C + Math.sin(a) * r)} ${r1(C - Math.cos(a) * r)}`;
};

/** A slice of the face, from one minute round to another. Turns are shares of an hour. */
function slice(from: number, turns: number): string {
  const sweep = Math.min(turns, 0.999);
  return `M${C} ${C}L${spot(from, 50)}A50 50 0 ${sweep > 0.5 ? 1 : 0} 1 ${spot(from + sweep, 50)}Z`;
}

const HOUR = 3_600_000;

/** The slice's edge along the rim: high contrast keeps no paint, and this still shows it. */
function edge(from: number, turns: number): string {
  return `M${spot(from, 50)}A50 50 0 ${turns > 0.5 ? 1 : 0} 1 ${spot(from + turns, 50)}`;
}

/** Turns of the minute hand the slice on the face covers: the minutes left, or the minutes over. */
export function minutesOnFace(backAt: number, now: number): number {
  return Math.min(1, Math.abs(backAt - now) / HOUR);
}

/**
 * A clock on the wall with its hands at the time to be back. The slice is the way there
 * from now, or in amber the minutes since; more than an hour off, there is no slice.
 * With no return time (the break is paused) it has no hands.
 */
export function BackClock({
  backAt,
  now,
  className,
}: {
  backAt?: number;
  now: number;
  className?: string;
}) {
  const at = backAt === undefined ? null : new Date(backAt);
  const minute = at ? at.getMinutes() / 60 : 0;
  const hour = at ? ((at.getHours() % 12) + at.getMinutes() / 60) / 12 : 0;
  const turns = backAt === undefined ? 0 : minutesOnFace(backAt, now);
  const over = backAt !== undefined && now > backAt;
  return (
    <svg
      viewBox="0 -8 144 152"
      className={cn("pointer-events-none overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-back-clock={at ? `${at.getHours() % 12}:${at.getMinutes()}` : "none"}
    >
      <path className="ink-rule ink-tone-sub" strokeWidth={2.2} d={NAIL} />
      <circle cx={C} cy={4} r={3.4} className="ink-fill-ink" />
      <path className="ink-shade" d={disc(C, C, R)} transform="translate(5 5)" />
      <path className="ink-fill-paper" d={disc(C, C, R)} />
      {at && turns > 0 && turns < 1 && (
        <>
          <path
            className={cn("ink-paint", over && "ink-fill-warning")}
            style={over ? undefined : TOOL_PAINT}
            d={slice(over ? minute : minute - turns, turns)}
          />
          <path
            className={cn("ink-rule", over ? "ink-tone-warning" : "ink-tone-accent")}
            strokeWidth={3}
            d={edge(over ? minute : minute - turns, turns)}
          />
        </>
      )}
      <path className="ink-rule ink-tone-ink" strokeWidth={2.4} d={HOURS} />
      <path className="ink-fill-ink" d={CASE} />
      {at && (
        <>
          <path
            className="ink-fill-ink"
            d={nib(`M${spot(hour + 0.5, 6)}L${spot(hour, 27)}`, 6, 3)}
          />
          <path
            className="ink-fill-ink"
            d={nib(`M${spot(minute + 0.5, 8)}L${spot(minute, 42)}`, 4, 5)}
          />
        </>
      )}
      <circle cx={C} cy={C} r={4.4} className="ink-fill-ink" />
    </svg>
  );
}

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };
