import { InkArt } from "@/components/ink/ink-art";
import { Nib } from "@/components/ink/diagram";
import { draftBox, draftLine, nib } from "@/lib/ink/draft";
import {
  COSMETIC,
  COSMETIC_MARK,
  CRITICAL,
  CRITICAL_MARK,
  LATER,
  MAJOR,
  MAJOR_MARK,
  MINOR,
  MINOR_MARK,
  NEXT,
  NOW,
  SOMEDAY,
} from "@/lib/ink/drawings/options/bug-triage";
import { disc, ring } from "@/lib/ink/pen";
import type { InkDrawing, InkTone } from "@/lib/ink/types";
import {
  BUG_PRIORITIES,
  BUG_SEVERITIES,
  type BugPriority,
  type BugSeverity,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** The tool's pictures. All decorative: the words beside each say the same. */

export const SEVERITY_ART: Readonly<Record<BugSeverity, InkDrawing>> = {
  critical: CRITICAL,
  major: MAJOR,
  minor: MINOR,
  cosmetic: COSMETIC,
};

export const PRIORITY_ART: Readonly<Record<BugPriority, InkDrawing>> = {
  now: NOW,
  next: NEXT,
  later: LATER,
  someday: SOMEDAY,
};

const MARKS: Readonly<Record<BugSeverity, InkDrawing>> = {
  critical: CRITICAL_MARK,
  major: MAJOR_MARK,
  minor: MINOR_MARK,
  cosmetic: COSMETIC_MARK,
};

/** One bug, small, as its severity draws it. */
export function BugMark({ severity, className }: { severity: BugSeverity; className?: string }) {
  return <InkArt drawing={MARKS[severity]} still className={cn("h-5 w-5 shrink-0", className)} />;
}

/** How many bugs a cell draws beside its number; the number says the rest. */
export const SWARM_MAX = 4;
/** Each bug's lean and its step off the line, so they crawl rather than queue. */
const CRAWL = [
  { rotate: "-16deg", translate: "0 1px" },
  { rotate: "12deg", translate: "0 -2px" },
  { rotate: "-5deg", translate: "0 2px" },
  { rotate: "20deg", translate: "0 -1px" },
];

/** A cell's open bugs, one drawing each up to four. */
export function Swarm({ severity, count }: { severity: BugSeverity; count: number }) {
  const shown = Math.min(SWARM_MAX, Math.max(0, count));
  if (shown === 0) return null;
  return (
    <span className="inline-flex shrink-0" aria-hidden="true" data-swarm={shown}>
      {CRAWL.slice(0, shown).map((style, i) => (
        // Closer on a phone, where four would touch the cell's lines.
        <span key={i} className="-mx-0.5 inline-flex sm:mx-0" style={style}>
          <BugMark severity={severity} className="h-3.5 w-3.5 sm:h-5 sm:w-5" />
        </span>
      ))}
    </span>
  );
}

export interface Place {
  severity: BugSeverity;
  priority: BugPriority;
}

const SEVERITY_PAINT: Readonly<Record<BugSeverity, InkTone>> = {
  critical: "danger",
  major: "warning",
  minor: "info",
  cosmetic: "plum",
};

const CELL = 12.5;
const EDGE = 3;
const SHEET = draftBox(EDGE, EDGE, CELL * 4, CELL * 4, { seed: 5, r: 3 });
const RULES = [1, 2, 3]
  .map(
    (i) =>
      draftLine(EDGE + CELL * i, EDGE, EDGE + CELL * i, EDGE + CELL * 4, { seed: i }) +
      draftLine(EDGE, EDGE + CELL * i, EDGE + CELL * 4, EDGE + CELL * i, { seed: i + 7 })
  )
  .join("");
const RULED = nib(RULES, 1, 3);

/** Where a cell's square starts on the small grid, in its drawing's units. */
export const squareAt = (p: Place): { x: number; y: number } => ({
  x: EDGE + CELL * BUG_PRIORITIES.indexOf(p.priority),
  y: EDGE + CELL * BUG_SEVERITIES.indexOf(p.severity),
});

/**
 * The grid in small, for beside the suggestion: the suggested square painted,
 * with a dot (high contrast has no paint), and, when somebody picked another,
 * a heavy outline round that one.
 */
export function PlaceSketch({ suggested, picked }: { suggested: Place; picked: Place }) {
  const s = squareAt(suggested);
  const p = squareAt(picked);
  const moved = s.x !== p.x || s.y !== p.y;
  return (
    <svg
      viewBox="0 0 56 56"
      className="pointer-events-none h-14 w-14 shrink-0"
      aria-hidden="true"
      focusable="false"
      data-place-sketch={`${suggested.severity}:${suggested.priority}`}
      data-picked={moved ? `${picked.severity}:${picked.priority}` : undefined}
    >
      <path className="ink-paint ink-fill-paper" d={SHEET} />
      <rect
        className={`ink-paint ink-fill-${SEVERITY_PAINT[suggested.severity]}`}
        x={s.x}
        y={s.y}
        width={CELL}
        height={CELL}
      />
      <path className="ink-fill-sub" d={RULED} />
      <Nib d={SHEET} width={1.8} />
      <circle className="ink-fill-ink" cx={s.x + CELL / 2} cy={s.y + CELL / 2} r={2.6} />
      {moved && (
        <rect
          className="ink-rule ink-tone-accent"
          x={p.x + 0.8}
          y={p.y + 0.8}
          width={CELL - 1.6}
          height={CELL - 1.6}
          rx={2}
          strokeWidth={2.4}
        />
      )}
    </svg>
  );
}

const HEAD = `${disc(7, 5.4, 3.6)}M0.8 17.2Q1.2 10.6 7 10.4Q12.8 10.6 13.2 17.2Z`;
const HEAD_LINE = nib(
  `${ring(7, 5.4, 3.6, 3.6, -2.2, 0.3)}M0.8 17.2Q1.2 10.6 7 10.4Q12.8 10.6 13.2 17.2Z`,
  1.5,
  2
);
const STEP = 6.4;

/** So many people, shoulder to shoulder; painted in the answer that was given. */
export function Crowd({ heads, painted = false }: { heads: number; painted?: boolean }) {
  const width = 14 + STEP * (heads - 1);
  return (
    <svg
      viewBox={`0 0 ${width} 18`}
      className="h-[18px] shrink-0"
      style={{ width }}
      aria-hidden="true"
      focusable="false"
    >
      {Array.from({ length: heads }, (_, i) => (
        <g key={i} transform={`translate(${STEP * i} 0)`}>
          <path className="ink-paint ink-fill-paper" d={HEAD} />
          {painted && <path className="ink-paint ink-fill-wood" d={HEAD} />}
          <path className="ink-fill-ink" d={HEAD_LINE} />
        </g>
      ))}
    </svg>
  );
}
