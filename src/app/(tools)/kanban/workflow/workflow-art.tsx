import { Fragment } from "react";
import { Meter } from "@/components/ink/meter";
import { MapDot } from "@/components/ink/map-dot";
import { InkCircle } from "@/components/ink/ink-circle";
import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { TickBox } from "@/components/ink/tick-box";
import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/** The Definition of Workflow, drawn from what is typed under it. All decorative. */

const SHAFTS = [
  nib("M2 8.4Q14 6.8 29 8", 2.2, 3),
  nib("M2 7.6Q15 9.2 29 8", 2.2, 5),
  nib("M2 8Q16 7.4 29 8", 2.2, 7),
];
const HEAD = nib("M22.6 2.8L30 8L23 13.4", 2.2, 4);

export interface MappedStage {
  id: string;
  label: string;
  /** Its WIP limit; 0 for none. */
  limit: number;
  /** Something is written about when work enters or leaves it. */
  written: boolean;
}

/**
 * The stages in a row, each with its limit at its door: painted once it has a policy,
 * dashed until then, and Done with its tick at the end.
 */
export function StageMap({ stages }: { stages: readonly MappedStage[] }) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-1.5 gap-y-3 pb-1 text-xs font-semibold text-text"
      aria-hidden="true"
      data-stage-map=""
    >
      {stages.map((s, i) => (
        <Fragment key={s.id}>
          <span
            className={cn(
              "relative isolate inline-flex min-h-9 items-center gap-1.5 px-2.5 py-1",
              s.written
                ? "ink-box"
                : "rounded-[9px_6px_10px_7px] border-[1.75px] border-dashed border-sub bg-card"
            )}
            data-written={s.written || undefined}
          >
            {s.written && <span className="ink-tint absolute inset-0 -z-10 bg-accent" />}
            {s.label}
            {s.limit > 0 && (
              <InkCircle seed={i + 1} className="h-7 min-w-7 font-data">
                {s.limit}
              </InkCircle>
            )}
          </span>
          <svg viewBox="0 0 32 16" className="h-4 w-8 shrink-0" focusable="false">
            <path className="ink-fill-ink" d={SHAFTS[i % SHAFTS.length]} />
            <path className="ink-fill-ink" d={HEAD} />
          </svg>
        </Fragment>
      ))}
      <span className="ink-box inline-flex min-h-9 items-center gap-1.5 px-2.5 py-1">
        <TickBox state="done" className="h-5 w-5" />
        Done
      </span>
    </div>
  );
}

/** Four chart colours that stay apart, in the work types' order. */
const TYPE_COLOR = ["var(--chart-1)", "var(--chart-4)", "var(--chart-2)", "var(--chart-3)"];

/** A percentage as typed, or 0 while it isn't one. */
const share = (typed: string | undefined) => {
  const n = Number(typed);
  return typed?.trim() && Number.isFinite(n) && n > 0 ? Math.min(n, 100) : 0;
};

/**
 * The target mix as one tube the four shares lie in: room left at the end while they
 * don't fill it, and a spill once they are more than 100. The dot at each type's own
 * field is the key.
 */
export function MixMeter({
  parts,
}: {
  parts: readonly { id: string; typed: string | undefined }[];
}) {
  const shares = parts.map((p) => share(p.typed));
  const total = shares.reduce((a, b) => a + b, 0);
  // Over the top, the tube shows how the whole is split.
  const whole = Math.max(100, total);
  return (
    <div aria-hidden="true" data-mix={total}>
      <Meter value={total > 100 ? 101 : 0} fill="hidden">
        {shares.map((n, i) =>
          n > 0 ? (
            <div
              key={parts[i].id}
              className="meter-fill"
              style={{ width: `${(n / whole) * 100}%`, backgroundColor: TYPE_COLOR[i] }}
            />
          ) : null
        )}
      </Meter>
    </div>
  );
}

/** The dot of a work type: the colour its share has in the tube. */
export function TypeDot({ index }: { index: number }) {
  return (
    <span
      className="inline-flex rounded-full"
      style={{ backgroundColor: TYPE_COLOR[index % TYPE_COLOR.length] }}
    >
      <MapDot />
    </span>
  );
}

/** The end of a measure's own scale: a round figure a little past the bigger of the two. */
export function scaleEnd(values: readonly number[]): number {
  const most = Math.max(0, ...values);
  if (most <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(most));
  return [1, 1.5, 2, 3, 5, 7.5, 10].map((k) => k * step).find((end) => end >= most * 1.05) ?? most;
}

/**
 * One measure before and after a version, at their places on the measure's own scale.
 * Nothing until both sides have one: a single dot compares nothing.
 */
export function BeforeAfter({ before, after }: { before: number | null; after: number | null }) {
  if (before === null || after === null) return null;
  const max = scaleEnd([before, after]);
  const marks: RulerMark[] = [
    { kind: "before", at: before },
    { kind: "now", at: after },
  ];
  // Two dots that touch leave no room for an arrow between them.
  if (Math.abs(after - before) / max > 0.08) {
    marks.push({ kind: "move", from: before, to: after });
  }
  return (
    <Ruler max={max} ticks={4} marks={marks} className="hidden max-w-[15rem] px-1.5 @md:block" />
  );
}
