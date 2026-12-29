import { HUNDRED } from "@/lib/hundred-dollar/allocation";
import { draftBox, nib } from "@/lib/ink/draft";
import { disc, dot, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/**
 * The money still to give, as $10 notes standing in a wallet: ten places, a note
 * for each $10 left and a dashed one where it has gone. The last note stands as
 * far out as the dollars of it that are left. A split over the $100 shows torn
 * notes, one for each $10 too many. Decorative: the amount is written beside it.
 */

const NOTES = 10;
const PER_NOTE = HUNDRED / NOTES;

const TOP = 6;
/** Where the wallet's front begins: what is above it can be seen. */
const MOUTH = 62;
const slotX = (i: number) => 26 + i * 27;

interface Note {
  paper: string;
  line: string;
  print: string;
}

const print = (x: number, y: number, i: number) =>
  `${ring(x + 12, y + 27, 5.6, 7.4, -2 + i * 0.7, 0.3)}${dot(x + 12, y + 9)}`;

function standing(i: number, share: number): Note {
  const x = slotX(i);
  const y = MOUTH - share * (MOUTH - TOP);
  const paper = draftBox(x, y, 24, MOUTH + 8 - y, { seed: i + 3, r: 2.4, bow: 0.7 });
  return { paper, line: nib(paper, 1.8, i + 2), print: print(x, y, i) };
}

function torn(i: number, share: number): Note {
  const x = slotX(i);
  const y = MOUTH - share * (MOUTH - TOP);
  const at = (dx: number, dy: number) => `${x + dx} ${Math.round((y + dy) * 10) / 10}`;
  // The tear climbs one way on one note and the other way on the next.
  const tear =
    i % 2
      ? [at(0.4, 4), at(5, 9), at(8.6, 8), at(13, 15), at(17.4, 14), at(20.6, 21), at(24, 20)]
      : [at(0.4, 21), at(4, 15), at(7.6, 17), at(12, 9), at(15.6, 11), at(20, 3), at(23.6, 5)];
  const paper = `M${at(0, MOUTH + 8 - y)}L${tear.join("L")}L${at(24, MOUTH + 8 - y)}Z`;
  return { paper, line: nib(paper, 1.8, i + 2), print: print(x, y + 5, i) };
}

const each = (note: (i: number, share: number) => Note) =>
  Array.from({ length: NOTES }, (_, i) => note(i, 1));
const WHOLE = { left: each(standing), over: each(torn) };

const BACK = draftBox(12, 48, 296, 40, { seed: 5, r: 7 });
const FRONT = draftBox(6, MOUTH, 308, 48, { seed: 9, r: 11 });
const TAB = draftBox(268, MOUTH + 13, 46, 21, { seed: 4, r: 9 });
const LINES = { back: nib(BACK, 2, 4), front: nib(FRONT, 2.4, 6), tab: nib(TAB, 2, 3) };
const SEAM = draftBox(13, MOUTH + 6.5, 294, 35, { seed: 12, r: 7 });
const STUD = ring(282, MOUTH + 23.5, 4.6);
const LEATHER = { fill: "var(--tool-pigment, var(--pigment-accent))" };

export function Wallet({ left, className }: { left: number; className?: string }) {
  const count = Math.min(NOTES, Math.abs(left) / PER_NOTE);
  const over = left < 0;
  // A legacy split in cents drifts by a hair: 2.9999 notes are three.
  const whole = Math.floor(count + 1e-6);
  const part = Math.max(0, count - whole);
  const there = WHOLE[over ? "over" : "left"].slice(0, whole);
  if (part > 1e-6) there.push((over ? torn : standing)(whole, part));
  return (
    <svg
      viewBox="0 0 320 114"
      className={cn("pointer-events-none block h-auto", className)}
      aria-hidden="true"
      focusable="false"
      data-notes={`${over ? "-" : ""}${Math.round(count * 1000) / 1000}`}
    >
      <Leather d={BACK} line={LINES.back} />
      {WHOLE.left.slice(whole).map((n) => (
        <path
          key={n.paper}
          className="ink-rule ink-tone-sub"
          d={n.paper}
          strokeWidth={1.2}
          strokeDasharray="3 3.4"
        />
      ))}
      {there.map((n) => (
        <g key={n.paper}>
          <path className="ink-paint ink-fill-paper" d={n.paper} />
          <path
            className={cn("ink-paint", over ? "ink-fill-danger" : "ink-fill-moss")}
            d={n.paper}
          />
          <path className="ink-rule ink-tone-ink" d={n.print} strokeWidth={1.4} />
          <path className="ink-fill-ink" d={n.line} />
        </g>
      ))}
      <path className="ink-shade" d={FRONT} transform="translate(3 3.4)" />
      <Leather d={FRONT} line={LINES.front} />
      <path className="ink-rule ink-tone-ink" d={SEAM} strokeWidth={1.2} strokeDasharray="5 4" />
      <Leather d={TAB} line={LINES.tab} />
      <path className="ink-paint ink-fill-paper" d={disc(282, MOUTH + 23.5, 4.6)} />
      <path className="ink-rule ink-tone-ink" d={STUD} strokeWidth={1.8} />
    </svg>
  );
}

function Leather({ d, line }: { d: string; line: string }) {
  return (
    <>
      <path className="fill-card" d={d} />
      <path className="ink-paint" d={d} style={LEATHER} />
      <path className="ink-fill-ink" d={line} />
    </>
  );
}
