import { Gauge } from "@/components/ink/gauge";
import { draftBox, nib } from "@/lib/ink/draft";
import { turn } from "@/lib/ink/pen";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { InkTone } from "@/lib/ink/types";
import type { LoadReading } from "@/lib/team-topologies/model";
import { cn } from "@/lib/utils";

const box = (x: number, y: number, seed: number, deg = 0) => {
  const d = draftBox(x, y, 11, 8, { seed, r: 1 });
  return deg ? turn(d, deg, x + 5.5, y + 4) : d;
};

/** One box that stands; two, one shifted; three, about to come down. */
const STACKS: readonly { tone: InkTone; boxes: string[] }[] = [
  { tone: "success", boxes: [box(8.6, 17, 1)] },
  { tone: "warning", boxes: [box(8.6, 17, 2), box(10.8, 8.6, 3, 5)] },
  { tone: "danger", boxes: [box(6.4, 17, 4), box(9, 8.8, 5, 8), box(13.8, 0.8, 6, 20)] },
];
const INKED = STACKS.map((s) => s.boxes.map((d, i) => nib(d, 1.9, i + 2)));
const GROUND = nib("M2.4 26.4Q14 25.6 25.8 26.2", 1.9, 3);

/**
 * A team's load as boxes piled on one another: as many as its band's place among the
 * check's bands. Decorative: the band's word is beside it. Nothing for a band it doesn't
 * know.
 */
export function LoadMark({
  band,
  inst,
  className,
}: {
  band: string | null | undefined;
  inst: AssessmentInstrument | null;
  className?: string;
}) {
  const at = inst?.bands?.findIndex((b) => b.label === band) ?? -1;
  const stack = STACKS[at];
  if (!stack) return null;
  return (
    <svg
      viewBox="-1 -3.4 30 31"
      className={cn("pointer-events-none h-7 w-7 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-load={at + 1}
    >
      <path className="ink-fill-ink" d={GROUND} />
      {stack.boxes.map((d, i) => (
        <g key={i}>
          <path className="ink-paint ink-fill-paper" d={d} />
          <path className={cn("ink-paint", `ink-fill-${stack.tone}`)} d={d} />
          <path className="ink-fill-ink" d={INKED[at][i]} />
        </g>
      ))}
    </svg>
  );
}

/** A higher score is more load, so the dial runs from fine to too much. */
const BAND_COLOURS = ["var(--success)", "var(--warning)", "var(--danger)"];

/** The whole check as a dial: the needle on the overall score, the bands at the check's own limits. */
export function LoadDial({ inst, reading }: { inst: AssessmentInstrument; reading: LoadReading }) {
  const { overall, band, score } = reading;
  const bands = inst.bands ?? [];
  if (overall === null || bands.length === 0) return null;
  return (
    <span aria-hidden="true" className="flex shrink-0 flex-col items-center gap-0.5">
      <Gauge
        value={overall}
        min={score.range.min}
        max={score.range.max}
        bands={bands.map((b, i) => ({
          to: bands[i + 1]?.min ?? score.range.max,
          color: BAND_COLOURS[Math.min(i, BAND_COLOURS.length - 1)],
        }))}
        className="h-20"
      />
      {band && <span className="text-xs font-semibold text-text">{band.label}</span>}
    </span>
  );
}
