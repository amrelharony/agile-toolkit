"use client";

import type { ReactNode } from "react";
import { MethodInputControl } from "@/components/prioritization/method-inputs";
import type { MethodInputsSlotProps } from "@/components/prioritization/method-tool";
import { RICE_ART } from "@/components/prioritization/rice-scoring-art";
import { isOnScale } from "@/components/shared/scale-picker";
import type { ScaleStep } from "@/lib/prioritization/methods";
import { formatNumber, toChoice, toNumber } from "@/lib/prioritization/methods/fields";
import {
  REACH_PEOPLE,
  REACH_PERIODS,
  REACH_PER_QUARTER,
  RICE_CONFIDENCE_STEPS,
  RICE_IMPACT_STEPS,
  RICE_MOONSHOT_TEXT,
  reachPerQuarter,
  reachPeopleText,
  reachPeriodText,
  type ReachPeople,
  type ReachPeriod,
} from "@/lib/prioritization/methods/rice";
import type { RankedRow } from "@/lib/prioritization/rank";
import { cn } from "@/lib/utils";

/** The line under Reach: how many people the score counts a quarter, and by which rule. */
function perQuarterText(
  reach: number | undefined,
  period: ReachPeriod | undefined,
  people: ReachPeople | undefined
): string {
  if (reach === undefined || reach < 0 || !period || period === "quarter") return "";
  if (period === "year")
    return `= ${formatNumber(reachPerQuarter(reach, period), 1)} per quarter, what the score counts.`;
  if (!people) return `Pick who comes each ${period} to see it per quarter.`;
  const count = formatNumber(reachPerQuarter(reach, period, people), 1);
  const rule = people === "same" ? "counted once" : `× ${REACH_PER_QUARTER[period]}`;
  return `= ${count} per quarter: ${reachPeopleText(people, period)}, ${rule}.`;
}

/**
 * RICE's inputs in the method-tool shell, laid out from the registry's
 * definitions (lib/prioritization/methods/rice):
 *
 * - Reach with its period beside it, always visible (the form starts on
 *   the period of the last initiative scored); for a week or a month, who
 *   comes each time; and the per-quarter count the score uses spelled out,
 *   with the rule behind it, when the period isn't a quarter;
 * - Impact on Intercom's 3 / 2 / 1 / 0.5 / 0.25 scale;
 * - Confidence on 100 / 80 / 50, with a "How sure?" rubric of examples and
 *   the moonshot line;
 * - Effort in person-months, at least 0.5 (the registry's inline error).
 */
export function RiceInputs({ method, draft, update, errors, custom, size }: MethodInputsSlotProps) {
  const byKey = new Map(method.inputs.map((i) => [i.key, i]));
  const control = (key: string) => {
    const defined = byKey.get(key);
    const input = defined?.forDraft ? defined.forDraft(draft) : defined;
    if (!input) return null;
    return (
      <MethodInputControl
        input={input}
        value={draft[key]}
        custom={custom?.[key]}
        error={errors[key]}
        size={size}
        art={key === "impact" || key === "confidence" ? RICE_ART[key] : undefined}
        onChange={(v) => update({ [key]: v })}
      />
    );
  };
  const people = control("reachPeople");
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-2">
        <div className="min-w-0">
          {control("reach")}
          <p className="mt-1 min-h-4 text-xs text-sub" aria-live="polite">
            {perQuarterText(
              toNumber(draft.reach),
              toChoice(REACH_PERIODS, draft.reachPeriod),
              toChoice(REACH_PEOPLE, draft.reachPeople)
            )}
          </p>
        </div>
        {control("reachPeriod")}
        {people && <div className="min-w-0 sm:col-span-2">{people}</div>}
      </div>
      <div className="min-w-0 @container">{control("impact")}</div>
      <div className="min-w-0 @container">
        {control("confidence")}
        <ConfidenceRubric />
      </div>
      {control("effort")}
    </div>
  );
}

/** "How sure?": what earns each confidence step, and the moonshot line. */
function ConfidenceRubric() {
  return (
    <details className="mt-2 text-xs text-sub">
      <summary className="min-touch-coarse inline-flex cursor-pointer items-center rounded underline-offset-2 hover:text-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        How sure? See examples
      </summary>
      <ul className="mt-2 space-y-1.5">
        {RICE_CONFIDENCE_STEPS.map((s) => (
          <li key={s.value}>
            <span className="font-mono text-text">{s.value}%</span> {s.name},{" "}
            {s.meaning?.toLowerCase()}: {s.example}
          </li>
        ))}
        <li>
          {RICE_MOONSHOT_TEXT} Write it up as a hypothesis in the Hypothesis Tracker before you
          build.
        </li>
      </ul>
    </details>
  );
}

/** A scale value as a row shows it ("80%"), tagged "custom" when it isn't a step. */
function ScaleText({
  steps,
  value,
  suffix = "",
}: {
  steps: readonly ScaleStep[];
  value: unknown;
  suffix?: string;
}) {
  const n = toNumber(value);
  if (n === undefined) return <>—</>;
  return (
    <>
      {n}
      {suffix}
      {!isOnScale(steps, n) && <span className="ml-1 font-sans text-sub">custom</span>}
    </>
  );
}

/** What a full tube stands for: the list's largest reach and effort, and each scale's own top. */
export interface RiceScale {
  reach: number;
  impact: number;
  effort: number;
}

const perQuarterOf = (r: RankedRow): number =>
  reachPerQuarter(
    toNumber(r.values.reach) ?? 0,
    toChoice(REACH_PERIODS, r.values.reachPeriod) ?? "quarter",
    toChoice(REACH_PEOPLE, r.values.reachPeople) ?? undefined
  );

const scales = new WeakMap<readonly RankedRow[], RiceScale>();

/** The list's scale, worked out once for all its rows. A custom impact over 3 stretches its own. */
export function riceScale(rows: readonly RankedRow[]): RiceScale {
  let scale = scales.get(rows);
  if (!scale) {
    scale = { reach: 0, impact: 3, effort: 0 };
    for (const r of rows) {
      scale.reach = Math.max(scale.reach, perQuarterOf(r));
      scale.impact = Math.max(scale.impact, toNumber(r.values.impact) ?? 0);
      scale.effort = Math.max(scale.effort, toNumber(r.values.effort) ?? 0);
    }
    scales.set(rows, scale);
  }
  return scale;
}

/** How much of `top` a value is, in percent; null when there is no value. */
export function riceShare(value: number | undefined, top: number): number | null {
  if (value === undefined) return null;
  return top > 0 ? Math.max(0, Math.min(100, (value / top) * 100)) : 0;
}

/**
 * A row's inputs as the sum itself: "R 1,000 per month", "I 2" and "C 80%" over
 * the line and "E 2 pm" under it, each with a tube against the list's largest
 * (reach per quarter, as the score counts it). An off-scale one is tagged "custom".
 */
export function RiceRowValues({ ranked, rows }: { ranked: RankedRow; rows: readonly RankedRow[] }) {
  const v = ranked.values;
  const scale = riceScale(rows);
  const reach = toNumber(v.reach);
  const effort = toNumber(v.effort);
  const parts: {
    key: string;
    short: string;
    name: string;
    value: ReactNode;
    share: number | null;
  }[] = [
    {
      key: "reach",
      short: "R",
      name: "Reach",
      value: reach === undefined ? "—" : `${formatNumber(reach, 1)} ${reachPeriodText(v)}`,
      share: reach === undefined ? null : riceShare(perQuarterOf(ranked), scale.reach),
    },
    {
      key: "impact",
      short: "I",
      name: "Impact",
      value: <ScaleText steps={RICE_IMPACT_STEPS} value={v.impact} />,
      share: riceShare(toNumber(v.impact), scale.impact),
    },
    {
      key: "confidence",
      short: "C",
      name: "Confidence",
      value: <ScaleText steps={RICE_CONFIDENCE_STEPS} value={v.confidence} suffix="%" />,
      share: riceShare(toNumber(v.confidence), 100),
    },
    {
      key: "effort",
      short: "E",
      name: "Effort",
      value: effort === undefined ? "—" : `${formatNumber(effort, 2)} pm`,
      share: riceShare(effort, scale.effort),
    },
  ];
  return (
    <dl className="grid w-fit shrink-0 gap-y-0.5 font-mono text-xs leading-none text-sub">
      {parts.map((p) => (
        <div
          key={p.key}
          className={cn(
            "flex items-center gap-2",
            // The line everything above is divided at.
            p.key === "effort" && "mt-0.5 border-t-[1.5px] border-text pt-1"
          )}
        >
          <dt title={p.name} className="w-2">
            <span aria-hidden="true">{p.short}</span>
            <span className="sr-only">{p.name}</span>
          </dt>
          <dd className="flex items-center gap-2 text-text">
            <span className="meter meter-sm w-12 sm:w-20" aria-hidden="true">
              {/* In pencil: the accent is the score's, beside it. */}
              {p.share !== null && (
                <span
                  className="meter-fill bg-sub"
                  data-part={p.key}
                  style={{ width: `${p.share}%` }}
                />
              )}
            </span>
            <span className="sm:min-w-36">{p.value}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
