/**
 * The sprint's hours in the page's measuring jug: full time is its top mark,
 * each deduction the glass between two marks, in the order the table takes
 * them off, and the paint what is left for sprint work. Decorative: the verdict
 * and the table say every number.
 */

import { useMemo } from "react";
import { Nib } from "@/components/ink/diagram";
import { nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";
import { fmt, type HoursBreakdown } from "./model";
import { placeLabels } from "./side-labels";

/** Full time is at `top`, no hours at `ground`; the glass runs from `left` to `right`. */
export const JUG = { width: 156, height: 192, top: 34, ground: 186, left: 44, right: 140 } as const;

const GLASS =
  "M44 14.4L44.2 177Q44.4 186 53 186L131 185.8Q139.8 186 140 177L139.8 31Q140.4 20.6 151 12.4Q98 15.8 44 14.4Z";
const HANDLE =
  "M44 44Q13.6 39.4 13.8 79Q14 118.6 44 122.4L44 109.4Q27.4 105.4 27 79Q26.8 54 44 57Z";
const GLASS_LINE = nib(GLASS, 2.6, 3);
const HANDLE_LINE = nib(HANDLE, 2.4, 7);
const LIP = "M45 17Q92 25.4 146.4 16.4";
const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/** Where that many hours stand in the glass. */
export function hoursLevel(hours: number, fullTime: number): number {
  const share = fullTime > 0 ? Math.max(0, Math.min(1, hours / fullTime)) : 0;
  return JUG.ground - share * (JUG.ground - JUG.top);
}

export interface JugBand {
  name: string;
  /** Its upper and its lower mark. */
  from: number;
  to: number;
}

/** The glass each deduction empties, top down; one that takes nothing has none. */
export function jugBands(b: HoursBreakdown): JugBand[] {
  let hours = b.fullTime;
  const taken: [string, number][] = [
    ["Days off", b.daysOffHours],
    ["Time away", b.availabilityHours],
    ["Scrum events", b.ceremonyHours],
    ["Interruptions", b.interruptionHours],
  ];
  return taken.flatMap(([name, off]): JugBand[] => {
    if (off <= 0) return [];
    const from = hoursLevel(hours, b.fullTime);
    hours -= off;
    return [{ name, from, to: hoursLevel(hours, b.fullTime) }];
  });
}

/** What lies in the glass up to `y`, with its rounded floor. */
function water(y: number): string {
  const r = Math.min(8, JUG.ground - y);
  const [x1, x2, g] = [JUG.left + 0.4, JUG.right - 0.4, JUG.ground];
  return (
    `M${x1} ${r1(y)}L${x2} ${r1(y)}L${x2} ${r1(g - r)}Q${x2} ${g} ${r1(x2 - r)} ${g}` +
    `L${r1(x1 + r)} ${g}Q${x1} ${g} ${x1} ${r1(g - r)}Z`
  );
}

/** A mark for every tenth of full time, the fifth one longer. */
const MARKS = Array.from({ length: 9 }, (_, i) => {
  const y = r1(hoursLevel(i + 1, 10));
  return `M${JUG.left + 3} ${y}L${JUG.left + (i === 4 ? 20 : 11)} ${y}`;
}).join("");

const NAME = 18;
const TOTAL = 32;
/** The drawing starts at its handle, and the words past the lines that lead to them. */
const START = 11;
const WORDS = 172;

export function HoursJug({ breakdown: b }: { breakdown: HoursBreakdown }) {
  const art = useMemo(() => {
    const bands = jugBands(b);
    const level = hoursLevel(b.capacity, b.fullTime);
    const [full, ...rest] = placeLabels(
      [
        { at: JUG.top, height: NAME },
        ...bands.map((d) => ({ at: (d.from + d.to) / 2, height: NAME })),
        { at: (level + JUG.ground) / 2, height: TOTAL },
      ],
      JUG.top - NAME / 2,
      JUG.height
    );
    const total = rest[rest.length - 1];
    /** A bracket along the glass, and the line from its middle to the word. */
    const lead = (from: number, to: number, word: number) => {
      const mid = (from + to) / 2;
      const inset = Math.min(1.5, (to - from) / 4);
      return (
        `M145 ${r1(from + inset)}L149 ${r1(from + inset)}L149 ${r1(to - inset)}L145 ${r1(to - inset)}` +
        `M149 ${r1(mid)}L${WORDS - 16} ${r1(word)}L${WORDS - 5} ${r1(word)}`
      );
    };
    return {
      bands: bands.map((d, i) => ({ ...d, word: rest[i], lead: lead(d.from, d.to, rest[i]) })),
      paint: b.capacity > 0 ? water(level) : null,
      surface: `M${JUG.left} ${r1(level)}L${JUG.right} ${r1(level)}`,
      level,
      full,
      total,
      totalLead: lead(level, JUG.ground, total),
    };
  }, [b]);
  const some = b.fullTime > 0;
  return (
    <div
      className="relative mb-4 w-full max-w-xs"
      style={{ height: JUG.height }}
      aria-hidden="true"
      data-hours-jug={some ? r1(art.level) : ""}
    >
      <svg
        viewBox={`${START} 0 ${WORDS - START} ${JUG.height}`}
        width={WORDS - START}
        height={JUG.height}
        className="pointer-events-none absolute left-0 top-0"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={HANDLE} />
        <path className="ink-fill-ink" d={HANDLE_LINE} />
        <path className="ink-paint ink-fill-paper" d={GLASS} />
        {some && (
          <>
            {art.paint && <path className="ink-paint" d={art.paint} style={TOOL_PAINT} />}
            <path
              className="ink-rule ink-tone-ink"
              d={[JUG.top, ...art.bands.slice(1).map((d) => d.from)]
                .map((y) => `M${JUG.left + 25} ${r1(y)}L${JUG.right - 1} ${r1(y)}`)
                .join("")}
              strokeWidth={1.4}
              strokeDasharray="3.4 3.6"
            />
            {art.paint && <Nib d={art.surface} width={2.2} seed={5} />}
          </>
        )}
        <path className="ink-rule ink-tone-ink" d={MARKS} strokeWidth={1.4} />
        <path className="ink-rule ink-tone-sub" d={LIP} strokeWidth={1.4} />
        <path className="ink-fill-ink" d={GLASS_LINE} />
        {some && (
          <path
            className="ink-rule ink-tone-ink"
            d={
              `M145 ${JUG.top}L${WORDS - 5} ${JUG.top}` +
              art.bands.map((d) => d.lead).join("") +
              art.totalLead
            }
            strokeWidth={1.4}
          />
        )}
      </svg>
      {some && (
        <>
          <Word y={art.full}>Full time</Word>
          {art.bands.map((d) => (
            <Word key={d.name} y={d.word}>
              {d.name}
            </Word>
          ))}
          <Word y={art.total} className="font-data text-xl font-bold text-accent sm:text-2xl">
            {`${fmt(b.capacity)} h`}
          </Word>
        </>
      )}
    </div>
  );
}

function Word({
  y,
  className,
  children,
}: {
  y: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "absolute -translate-y-1/2 whitespace-nowrap text-sm leading-none text-text",
        className
      )}
      style={{ left: WORDS - START, top: y }}
    >
      {children}
    </span>
  );
}

/** The same jug, small, on its own 48 units: filled to the share of full time that is left. */
const SMALL = { top: 11, ground: 43 };
const SMALL_GLASS =
  "M14.6 6L14.8 39.6Q15 43 18.4 43L37 42.8Q40.4 42.8 40.4 39.4L40.4 13Q41 8.6 45 5.2Q28 7 14.6 6Z";
const SMALL_LINE = nib(SMALL_GLASS, 2.3, 4);
const SMALL_HANDLE = nib("M14.8 14Q3.2 12.4 3.4 23.4Q3.6 33.4 14.8 33", 2.6, 6);
const SMALL_MARKS = "M16.6 19L20.4 19M16.6 27L22.6 27M16.6 35L20.4 35";

export function JugMark({ share, className }: { share: number; className?: string }) {
  const y = SMALL.ground - Math.max(0, Math.min(1, share || 0)) * (SMALL.ground - SMALL.top);
  const r = Math.min(3, SMALL.ground - y);
  return (
    <svg
      viewBox="0 0 48 48"
      className={cn("pointer-events-none h-11 w-11 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-jug={r1(y)}
    >
      <path className="ink-paint ink-fill-paper" d={SMALL_GLASS} />
      {y < SMALL.ground && (
        <>
          <path
            className="ink-paint"
            d={`M14.8 ${r1(y)}L40.4 ${r1(y)}L40.4 ${r1(43 - r)}Q40.4 43 ${r1(40.4 - r)} 43L${r1(14.8 + r)} 43Q14.8 43 14.8 ${r1(43 - r)}Z`}
            style={TOOL_PAINT}
          />
          <path
            className="ink-rule ink-tone-ink"
            d={`M14.8 ${r1(y)}L40.4 ${r1(y)}`}
            strokeWidth={1.8}
          />
        </>
      )}
      <path className="ink-rule ink-tone-ink" d={SMALL_MARKS} strokeWidth={1.5} />
      <path className="ink-fill-ink" d={SMALL_HANDLE} />
      <path className="ink-fill-ink" d={SMALL_LINE} />
    </svg>
  );
}
