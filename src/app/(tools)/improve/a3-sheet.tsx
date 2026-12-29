import { useMemo, type ReactNode } from "react";
import { TickBox } from "@/components/ink/tick-box";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { hasCondition, sortedReadings, valueText, type StepDone } from "@/lib/improve/model";
import type {
  Improvement,
  ImprovementReading,
  RootCauseAnalysis,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/*
 * The A3 as the one sheet of paper it is named after: seven boxes, the problem
 * down the left and what is done about it down the right, with what the cards
 * under it say so far. A picture of the page, so it is hidden from readers; a
 * box nobody has written in shows its lines still blank.
 */

/** More countermeasures than this are counted, not listed. */
const STEPS_MAX = 4;

const tenth = (n: number) => Math.round(n * 10) / 10;

const SPARK_W = 120;
const SPARK_H = 34;

/** The readings on one scale with the target: the points of their line, and the target's height. */
export function sparkOf(readings: readonly ImprovementReading[], target: number | undefined) {
  const all = readings.map((r) => r.value).concat(target === undefined ? [] : [target]);
  const low = Math.min(...all);
  const high = Math.max(...all);
  const y = (v: number) =>
    tenth(high > low ? SPARK_H - 5 - ((v - low) / (high - low)) * (SPARK_H - 10) : SPARK_H / 2);
  const points = readings.map((r, i): [number, number] => [
    tenth(4 + (i / Math.max(1, readings.length - 1)) * (SPARK_W - 10)),
    y(r.value),
  ]);
  return { points, target: target === undefined ? null : y(target) };
}

function Spark({
  readings,
  target,
}: {
  readings: readonly ImprovementReading[];
  target: number | undefined;
}) {
  const { points, target: goal } = sparkOf(readings, target);
  const [x, y] = points[points.length - 1];
  return (
    <svg
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      className="h-[2.125rem] w-[7.5rem] min-w-0 shrink"
      focusable="false"
      data-spark={readings.length}
    >
      {goal !== null && (
        <path
          className="ink-rule"
          d={`M2 ${goal}H${SPARK_W - 2}`}
          stroke="var(--success)"
          strokeWidth={1.8}
          strokeDasharray="4 4"
        />
      )}
      <path
        className="ink-rule ink-tone-ink"
        d={`M${points.map((p) => p.join(" ")).join("L")}`}
        strokeWidth={2}
      />
      <circle cx={x} cy={y} r={3} fill="var(--card)" stroke="var(--text)" strokeWidth={2} />
    </svg>
  );
}

const RING = nib(ring(10, 10, 8.4, 8.4, -2.2, 0.3), 1.6, 4);

function Box({
  n,
  title,
  className,
  children,
}: {
  n: number;
  title: string;
  className?: string;
  /** What is written in it; null while nothing is. */
  children: ReactNode | null;
}) {
  return (
    <div
      className={cn("min-w-0 border-b-[1.5px] border-sub px-2 py-1.5 last:border-b-0", className)}
      data-box={children ? "written" : "blank"}
    >
      <p className="flex items-center gap-1.5 text-xs font-semibold text-text">
        <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center font-data">
          <svg viewBox="0 0 20 20" className="absolute inset-0 h-full w-full" focusable="false">
            <path className="ink-fill-sub" d={RING} />
          </svg>
          {n}
        </span>
        <span className="line-clamp-2 min-w-0 leading-4">{title}</span>
      </p>
      <div className="mt-1 text-xs text-text">
        {children ?? (
          <span className="block space-y-3 pb-1.5 pt-2.5">
            <span className="block border-b border-dashed border-sub" />
            <span className="block w-2/3 border-b border-dashed border-sub" />
          </span>
        )}
      </div>
    </div>
  );
}

/** A state of things in its box: its number large, its words under it. */
function Condition({ value, words }: { value: string; words: string }) {
  return (
    <>
      {value && <p className="truncate font-data text-lg font-bold leading-6">{value}</p>}
      {words && <p className="line-clamp-2 break-words">{words}</p>}
    </>
  );
}

export function A3Sheet({
  item,
  analysis,
  done,
}: {
  item: Improvement;
  /** The Root Cause analysis it links, if it still exists. */
  analysis: RootCauseAnalysis | undefined;
  done: StepDone;
}) {
  const readings = useMemo(() => sortedReadings(item), [item]);
  const cause = item.analysis?.trim() || analysis?.rootCause?.trim();
  const steps = item.steps.filter((s) => s.status !== "dropped");
  const unit = item.target.unit ?? item.current.unit;
  const latest = readings[readings.length - 1];
  const check = item.check?.trim();
  return (
    <div className="ink-box overflow-hidden" aria-hidden="true" data-a3-sheet="">
      <div className="relative isolate flex items-baseline justify-between gap-3 border-b-[1.5px] border-text px-3 py-1.5">
        <span
          className="ink-tint absolute inset-0 -z-10"
          style={{
            backgroundColor: "var(--tool-pigment, var(--pigment-accent))",
            opacity: 0.35,
          }}
        />
        <p className="line-clamp-2 min-w-0 break-words text-sm font-semibold text-text">
          {item.title}
        </p>
        {item.owner && (
          <p className="max-w-[35%] shrink-0 truncate text-xs text-text">{item.owner}</p>
        )}
      </div>
      <div className="grid grid-cols-2 divide-x-[1.5px] divide-sub">
        <div className="flex min-w-0 flex-col">
          <Box n={1} title="Why it matters" className="flex-auto">
            {item.background.trim() ? (
              <p className="line-clamp-3 break-words">{item.background}</p>
            ) : null}
          </Box>
          <Box n={2} title="Where we are" className="flex-auto">
            {hasCondition(item.current) ? (
              <Condition value={valueText(item.current)} words={item.current.text.trim()} />
            ) : null}
          </Box>
          <Box n={3} title="Where we want to be" className="flex-auto">
            {hasCondition(item.target) ? (
              <Condition value={valueText(item.target)} words={item.target.text.trim()} />
            ) : null}
          </Box>
          <Box n={4} title="Why it happens" className="flex-auto">
            {cause ? <p className="line-clamp-3 break-words">{cause}</p> : null}
          </Box>
        </div>
        <div className="flex min-w-0 flex-col">
          <Box n={5} title="What we'll change" className="flex-[2_1_auto]">
            {steps.length > 0 ? (
              <div className="space-y-1">
                {steps.slice(0, STEPS_MAX).map((s) => (
                  <p key={s.id} className="flex items-start gap-1.5">
                    <TickBox state={done(s).done ? "done" : "open"} className="h-4 w-4" />
                    <span className="line-clamp-2 min-w-0 break-words">{s.text}</span>
                  </p>
                ))}
                {steps.length > STEPS_MAX && (
                  <p className="pl-[1.375rem] text-sub">+{steps.length - STEPS_MAX}</p>
                )}
              </div>
            ) : null}
          </Box>
          <Box n={6} title="Did it work?" className="flex-auto">
            {latest || check ? (
              <>
                {latest && (
                  <div className="flex flex-wrap items-center gap-x-3">
                    <span className="truncate font-data text-lg font-bold leading-6">
                      {valueText({ value: latest.value, unit })}
                    </span>
                    {readings.length > 1 && (
                      <Spark readings={readings} target={item.target.value} />
                    )}
                  </div>
                )}
                {check && <p className="line-clamp-3 break-words">{check}</p>}
              </>
            ) : null}
          </Box>
          <Box n={7} title="What's next" className="flex-auto">
            {item.followUp?.trim() ? (
              <p className="line-clamp-3 break-words">{item.followUp}</p>
            ) : null}
          </Box>
        </div>
      </div>
    </div>
  );
}
