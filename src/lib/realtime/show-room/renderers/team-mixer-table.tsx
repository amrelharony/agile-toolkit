import type { CSSProperties } from "react";
import { PersonBadge } from "@/components/ink/person-badge";
import { PoleFlag } from "@/components/ink/ruler";
import { nib } from "@/lib/ink/draft";
import { star } from "@/lib/ink/drawings/people";
import { disc, ring } from "@/lib/ink/pen";
import type { InkTone } from "@/lib/ink/types";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

/**
 * A group round its table, seen from above: one seat a person, and the group's
 * number on the table. The page and everyone's phone draw the same one, so the
 * `/join` page loads this too: it stays small. Decorative: the names are in the
 * list beside it.
 */

/** Seats drawn before the last one says how many more. */
export const TABLE_SEATS = 8;

/** Tables in a café tell apart by these: none of them means a state. */
const TABLE_PAINTS: readonly InkTone[] = ["accent2", "wood", "plum", "accent3", "moss", "info"];

/** The paint of table `i`, the same wherever it is drawn. */
export const tablePaint = (i: number): InkTone => TABLE_PAINTS[i % TABLE_PAINTS.length];

interface Seat {
  /** The middle of the seat, in px from the top left. */
  x: number;
  y: number;
  /** Which way the chair's back stands, in radians. */
  turn: number;
}

/** How far from the middle people sit round a table: their badges are 28 px. */
const REACH = 43;

/**
 * Where `n` people sit, and the room that takes: two face each other over a small
 * table, more sit round it from the top on, clockwise.
 */
export function seatsFor(n: number): { width: number; height: number; seats: Seat[] } {
  if (n <= 1)
    return { width: 76, height: 44, seats: [{ x: 21, y: 22, turn: Math.PI }].slice(0, n) };
  if (n === 2) {
    return {
      width: 116,
      height: 44,
      seats: [
        { x: 21, y: 22, turn: Math.PI },
        { x: 95, y: 22, turn: 0 },
      ],
    };
  }
  const count = Math.min(n, TABLE_SEATS);
  const seats = Array.from({ length: count }, (_, i) => {
    const turn = -Math.PI / 2 + (2 * Math.PI * i) / count;
    return { x: 60 + Math.cos(turn) * REACH, y: 60 + Math.sin(turn) * REACH, turn };
  });
  // Three or five leave the side across from the first one empty.
  return { width: 120, height: Math.ceil(Math.max(...seats.map((s) => s.y)) + 17), seats };
}

/**
 * Where the flag of a found seat stands on its badge, clear of the initials of the next
 * seat up: on the side away from a round table, or over the table from its foot.
 */
function flagAt({ turn }: Seat, round: boolean): CSSProperties {
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const out = round && Math.abs(cos) > 0.6 ? 11 * Math.sign(cos) : 0;
  const mirrored = out < 0 || (out === 0 && sin > 0.5 && cos > 0.1);
  return {
    left: (mirrored ? 2.5 : 11.5) + out,
    top: out ? -13 : -18,
    transform: mirrored ? "scaleX(-1)" : undefined,
  };
}

/** The back of a chair behind the seat at (x, y): a short bar, bent round whoever sits there. */
function chairBack({ x, y, turn }: Seat): string {
  const at = (a: number) =>
    `${r1(x + Math.cos(turn + a) * 15.6)} ${r1(y + Math.sin(turn + a) * 15.6)}`;
  return `M${at(-0.62)}A15.6 15.6 0 0 1 ${at(0.62)}`;
}

/** Each number of people is laid out once. */
const LAYOUTS = Array.from({ length: TABLE_SEATS + 1 }, (_, n) => {
  const room = seatsFor(n);
  const two = n <= 2;
  const [cx, cy, r, cup] = two ? [58, 22, 15.4, 10.8] : [60, 60, 24.4, 13];
  return {
    ...room,
    cx,
    cy,
    backs: room.seats.map((s, i) => nib(chairBack(s), 3.4, i + 2)),
    top: disc(cx, cy, r),
    edge: nib(ring(cx, cy, r, r * 0.985, -2.2, 0.24), 2.4, 4),
    rim: nib(ring(cx, cy, r - 3.6, r - 3.8, -1.2, 0.2), 1.1, 6),
    // A cup of coffee from above, round the number. The small table has no room for its handle.
    handle: two
      ? ""
      : nib(
          `M${cx + 8} ${cy - 8}Q${cx + 16.6} ${cy - 15.6} ${cx + 18.6} ${cy - 9.6}Q${cx + 19} ${cy - 4} ${cx + 11} ${cy - 3}`,
          2.8,
          8
        ),
    cup: disc(cx, cy, cup),
    lip: nib(ring(cx, cy, cup, cup - 0.2, -2.4, 0.3), 2, 7),
    coffee: disc(cx, cy, cup - 2.6),
  };
});

const STAR = star(10, 10.4, 8.6, 3.9);
const STAR_LINE = nib(STAR, 1.8, 3);

/** The pin a table's host wears. */
export function HostStar({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={cn("pointer-events-none h-4 w-4 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-host=""
    >
      <path className="ink-paint ink-fill-paper" d={STAR} />
      <path className="ink-paint ink-fill-warning" d={STAR} style={{ opacity: 0.9 }} />
      <path className="ink-fill-ink" d={STAR_LINE} />
    </svg>
  );
}

/** The seat of everybody there was no room to draw. */
function More({ count }: { count: number }) {
  return (
    <span className="flex h-7 min-w-7 items-center justify-center rounded-full border-[1.5px] border-text bg-card px-0.5 font-data text-xs font-bold text-text">
      +{count}
    </span>
  );
}

export interface GroupTableProps {
  people: readonly string[];
  /** The group's number, as the page counts them. */
  number: number;
  /** A café table: its paint, a cup round its number, and the first person hosts it. */
  cafe?: boolean;
  /** Whose seats are marked: the names somebody looked for. */
  marked?: (name: string) => boolean;
  className?: string;
}

export function GroupTable({ people, number, cafe = false, marked, className }: GroupTableProps) {
  const table = LAYOUTS[Math.min(people.length, TABLE_SEATS)];
  // More people than seats: the last seat says how many are left.
  const shown = people.length > TABLE_SEATS ? TABLE_SEATS - 1 : people.length;
  const rest = people.length - shown;
  const paint = tablePaint(number - 1);
  return (
    <span
      className={cn("pointer-events-none relative block shrink-0", className)}
      style={{ width: table.width, height: table.height }}
      aria-hidden="true"
      data-table={people.length}
    >
      <svg
        viewBox={`0 0 ${table.width} ${table.height}`}
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        {table.backs.map((d, i) => (
          <path key={i} className="ink-fill-ink" d={d} />
        ))}
        <path className="ink-paint ink-fill-paper" d={table.top} />
        <path
          className={cn("ink-paint", cafe ? `ink-fill-${paint}` : "ink-fill-wood")}
          d={table.top}
          style={{ opacity: 0.5 }}
        />
        <path className="ink-fill-ink" d={table.edge} />
        {cafe ? (
          <>
            <path className="ink-fill-ink" d={table.handle} />
            <path className="ink-paint ink-fill-paper" d={table.cup} />
            <path className="ink-tint ink-fill-wood" d={table.coffee} style={{ opacity: 0.5 }} />
            <path className="ink-fill-ink" d={table.lip} />
          </>
        ) : (
          <path className="ink-fill-wood" d={table.rim} />
        )}
      </svg>
      <span
        className={cn(
          "absolute flex h-6 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center font-data font-bold text-text",
          cafe ? "text-xs" : "text-sm"
        )}
        style={{ left: table.cx, top: table.cy }}
      >
        {number}
      </span>
      {table.seats.map((seat, i) => {
        const at = { left: seat.x, top: seat.y };
        if (i < shown) {
          const name = people[i];
          const found = marked?.(name) ?? false;
          return (
            <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={at}>
              <PersonBadge name={name} className="h-7 w-7" />
              {cafe && i === 0 && <HostStar className="absolute -left-2 -top-1.5" />}
              {found && (
                <PoleFlag className="absolute" style={flagAt(seat, table.seats.length > 2)} />
              )}
            </span>
          );
        }
        if (i === shown && rest > 0) {
          return (
            <span key={i} className="absolute -translate-x-1/2 -translate-y-1/2" style={at}>
              <More count={rest} />
            </span>
          );
        }
        return null;
      })}
    </span>
  );
}

/** People drawn on the bench before the last one says how many more. */
const BENCH_PLACES = 3;
const BENCHES = Array.from({ length: BENCH_PLACES }, (_, i) => {
  const w = 24 + (i + 1) * 30;
  const plank = (y: number, h: number, x: number) =>
    `M${x} ${y + 0.6}L${w - x} ${y}L${w - x + 0.4} ${y + h}L${x + 0.4} ${y + h + 0.4}Z`;
  const [back, sit] = [plank(11, 6, 5), plank(29.6, 6, 2.4)];
  const legs = `M11 36L10.4 44M${w - 11} 35.8L${w - 10.6} 43.8`;
  return {
    w,
    back,
    sit,
    lines: [nib(back, 1.8, i + 2), nib(sit, 2.2, i + 5), nib(legs, 2.8, i + 8)],
  };
});

/** Whoever sits this round out, on the bench. Decorative: the words beside it name them. */
export function SitOutBench({ people }: { people: readonly string[] }) {
  if (people.length === 0) return null;
  const places = Math.min(people.length, BENCH_PLACES);
  const shown = people.length > BENCH_PLACES ? BENCH_PLACES - 1 : people.length;
  const bench = BENCHES[places - 1];
  return (
    <span
      className="pointer-events-none relative block h-[46px] shrink-0"
      style={{ width: bench.w }}
      aria-hidden="true"
      data-bench={people.length}
    >
      <svg
        viewBox={`0 0 ${bench.w} 46`}
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        <path className="ink-paint ink-fill-wood" d={bench.back} />
        <path className="ink-paint ink-fill-wood" d={bench.sit} />
        {bench.lines.map((d) => (
          <path key={d} className="ink-fill-ink" d={d} />
        ))}
      </svg>
      <span className="absolute inset-x-0 top-0.5 flex justify-center gap-0.5">
        {people.slice(0, shown).map((name, i) => (
          <PersonBadge key={i} name={name} className="h-7 w-7" />
        ))}
        {shown < people.length && <More count={people.length - shown} />}
      </span>
    </span>
  );
}
