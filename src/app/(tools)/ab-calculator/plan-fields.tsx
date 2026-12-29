"use client";

/**
 * Plan: the current rate, how the change is counted (a share of the rate
 * or points) and the smallest change worth finding, confidence, power,
 * one- or two-sided, and visitors a day. The answer updates as you type:
 * people each version needs, the total, the days and whole weeks it runs,
 * and the smallest effect the traffic could find in 1 to 4 weeks.
 * lib/experiments' validatePlan checks the fields, for the page and the
 * agent alike; a blank field waits quietly until "Save" asks for it.
 */

import { InkArt } from "@/components/ink/ink-art";
import { Meter } from "@/components/ink/meter";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  digitsFor,
  liftText,
  percentText,
  planDigits,
  pointsText,
  rateText,
} from "@/lib/experiments/ab";
import {
  PLAN_CONFIDENCES,
  PLAN_POWERS,
  countOf,
  countText,
  effectTable,
  isUneven,
  needText,
  planResult,
  validatePlan,
  type PlanDraft,
  type PlanField,
} from "@/lib/experiments/model";
import { nib } from "@/lib/ink/draft";
import { CROWD } from "@/lib/ink/drawings/options/ab-calculator";
import type { FormErrors } from "@/lib/utils/form";
import { PlanBells } from "./bells";
import { WeekPages } from "./week-pages";

export function ToggleField<T extends string | number>({
  label,
  groupLabel,
  options,
  value,
  onChange,
}: {
  label: string;
  /** The group's accessible name when the visible label needs more context ("Status of …"). */
  groupLabel?: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm text-text" aria-hidden="true">
        {label}
      </span>
      <ToggleGroup
        label={groupLabel ?? label}
        size="sm"
        options={options}
        value={value}
        onValueChange={onChange}
      />
    </div>
  );
}

/** Which errors show: a typed field's at once, every field's once Save was tried. */
export function shownErrors<K extends string>(
  errors: FormErrors<K>,
  draft: Record<K, unknown>,
  all: boolean
): FormErrors<K> {
  if (all) return errors;
  const out: FormErrors<K> = {};
  for (const [k, v] of Object.entries(errors) as [K, string | undefined][]) {
    const typed = draft[k];
    if (typeof typed !== "string" || typed.trim() !== "") out[k] = v;
  }
  return out;
}

const TICK = nib("M2.4 9.2Q5.2 10.8 6.8 14Q9.6 6.8 14.6 2.8", 2.8, 5);

/**
 * The smallest effect a run could find, as a tube: the shorter, the finer it sees.
 * The line across is the change the plan looks for, and the tick the first run
 * that is fine enough for it.
 */
function EffectTube({
  size,
  planned,
  most,
  first,
}: {
  size: number;
  planned: number;
  most: number;
  first: boolean;
}) {
  return (
    <span className="flex min-w-[6.5rem] flex-1 items-center gap-2" aria-hidden="true">
      <span className="relative block flex-1">
        <Meter value={size} max={most} small fill={size <= planned ? "bg-accent" : "bg-sub"} />
        <span
          className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-text [print-color-adjust:exact]"
          style={{ left: `${(planned / most) * 100}%` }}
          data-planned=""
        />
      </span>
      <svg viewBox="0 0 17 17" className="h-4 w-4 shrink-0" focusable="false">
        {first && <path className="ink-fill-success" d={TICK} data-found="" />}
      </svg>
    </span>
  );
}

export function PlanFields({
  draft,
  onChange,
  showAll,
}: {
  draft: PlanDraft;
  onChange: (patch: Partial<PlanDraft>) => void;
  /** Save was tried: blank fields say what they need too. */
  showAll: boolean;
}) {
  const checked = validatePlan(draft);
  const errors = shownErrors<PlanField>(
    checked.ok ? {} : checked.errors,
    draft as unknown as Record<PlanField, unknown>,
    showAll
  );
  const plan = checked.ok ? checked.values : null;
  const sized = plan ? planResult(plan) : null;
  const digits = plan ? planDigits(plan) : 1;
  const effects = plan ? effectTable(plan) : [];
  // One count of decimals down the column: the smallest effect decides.
  const effectDigits = Math.max(
    digitsFor(plan ? [plan.baseline] : []),
    ...effects.map((e) => digitsFor([], e.absolute ?? 0))
  );
  // What the plan looks for, on the same scale as what each run could find.
  const wanted = plan && sized ? Math.abs(sized.treatment - plan.baseline) : 0;
  const most = Math.max(wanted, ...effects.map((e) => Math.abs(e.absolute ?? 0)));
  const firstFound = effects.findIndex(
    (e) => e.absolute !== null && Math.abs(e.absolute) <= wanted
  );
  const relative = draft.mdeMode === "relative";
  // A rate that should fall (drop-off, churn) and an uneven split change
  // the sample, and the result is read and checked by them.
  const falls = draft.direction === "decrease";
  const uneven = plan !== null && isUneven(plan);

  return (
    <div className="space-y-4">
      {/* The rate, then how the change is counted, then the change: the
          toggle comes before the field it relabels, for reading and for Tab.
          From sm the rate holds the left column; the change's two controls
          stack on the right. */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          label="Current conversion rate (%)"
          hint={
            falls
              ? "Of the people who see the step today, the share the rate counts, e.g. those who drop off."
              : "Of the people who see the step today, the share who convert."
          }
          error={errors.baselinePct}
          required
          className="sm:row-span-2"
        >
          {(props) => (
            <Input
              {...props}
              inputMode="decimal"
              value={draft.baselinePct}
              placeholder="e.g. 10"
              onChange={(e) => onChange({ baselinePct: e.target.value })}
            />
          )}
        </Field>
        <ToggleField
          label="Count the change as"
          value={draft.mdeMode}
          onChange={(mdeMode) => onChange({ mdeMode })}
          options={[
            { value: "relative", label: "% of the rate" },
            { value: "absolute", label: "Points" },
          ]}
        />
        <Field
          label={
            relative
              ? "Smallest change worth finding (%)"
              : "Smallest change worth finding (points)"
          }
          hint={
            relative
              ? `As a share of the current rate: 20 finds 10% → ${falls ? 8 : 12}%.`
              : `In percentage points: 2 finds 10% → ${falls ? 8 : 12}%.`
          }
          error={errors.mde}
          required
        >
          {(props) => (
            <Input
              {...props}
              inputMode="decimal"
              value={draft.mde}
              placeholder={relative ? "e.g. 20" : "e.g. 2"}
              onChange={(e) => onChange({ mde: e.target.value })}
            />
          )}
        </Field>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-3">
        <ToggleField
          label="Confidence"
          value={draft.confidence}
          onChange={(confidence) => onChange({ confidence })}
          options={PLAN_CONFIDENCES.map((c) => ({ value: c, label: percentText(c) }))}
        />
        <ToggleField
          label="Power"
          value={draft.power}
          onChange={(power) => onChange({ power })}
          options={PLAN_POWERS.map((p) => ({ value: p, label: percentText(p) }))}
        />
        <ToggleField
          label="Sides"
          value={draft.sided}
          onChange={(sided) => onChange({ sided })}
          options={[
            { value: "two", label: "Two-sided" },
            { value: "one", label: "One-sided" },
          ]}
        />
        <ToggleField
          label="The rate should"
          value={draft.direction}
          onChange={(direction) => onChange({ direction })}
          options={[
            { value: "increase", label: "Rise" },
            { value: "decrease", label: "Fall" },
          ]}
        />
      </div>
      <PlanBells
        confidence={draft.confidence}
        power={draft.power}
        sided={draft.sided}
        direction={draft.direction}
        rateA={plan ? rateText(plan.baseline, digits) : undefined}
        rateB={plan && sized ? rateText(sized.treatment, digits) : undefined}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field
          label="Visitors a day (optional)"
          hint="Both versions together: it says how long the test runs."
          error={errors.dailyTraffic}
        >
          {(props) => (
            <Input
              {...props}
              inputMode="numeric"
              value={draft.dailyTraffic}
              placeholder="e.g. 800"
              onChange={(e) => onChange({ dailyTraffic: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="A's share of visitors (%, optional)"
          hint="Leave it blank for an even split. The result is checked against it."
          error={errors.shareAPct}
        >
          {(props) => (
            <Input
              {...props}
              inputMode="decimal"
              value={draft.shareAPct}
              placeholder="50"
              onChange={(e) => onChange({ shareAPct: e.target.value })}
            />
          )}
        </Field>
      </div>

      <div
        className="flex items-start gap-3 rounded-md border border-border bg-surface-deep p-3"
        role="status"
      >
        <InkArt drawing={CROWD} still rich className="h-12 w-12 shrink-0" />
        {!plan || !sized ? (
          <p className="text-sm text-sub">
            Enter the current rate and the smallest change worth finding to see how many people each
            version needs.
          </p>
        ) : sized.tooBig ? (
          <p className="text-sm text-warning">
            Pick a bigger effect: this needs over 100 million people a version.
          </p>
        ) : (
          <div className="min-w-0 space-y-1.5 text-sm">
            <p className="text-balance text-base font-semibold leading-snug text-text sm:text-lg">
              {needText(sized, true)}, {countText(sized.total)} in all
            </p>
            <p className="text-sub">
              From {rateText(plan.baseline, digits)} to {rateText(sized.treatment, digits)}
              {sized.run
                ? `: ${countOf(sized.run.days, "day")} at ${countText(plan.dailyTraffic ?? 0)} a day, so run ${countOf(sized.run.weeks, "whole week")}.`
                : ". Add visitors a day to see how long that takes."}
            </p>
            {sized.run && <WeekPages days={sized.run.days} weeks={sized.run.weeks} />}
          </div>
        )}
      </div>

      {effects.length > 0 && (
        <table className="w-full text-sm">
          <caption className="pb-1 text-left text-xs text-sub">
            The smallest effect you could find
          </caption>
          <thead>
            <tr className="border-b border-border text-left text-xs text-sub">
              <th scope="col" className="py-1 pr-2 sm:pr-3 font-medium">
                Run for
              </th>
              <th scope="col" className="py-1 pr-2 sm:pr-3 text-right font-medium">
                {uneven ? "Visitors" : "A version"}
              </th>
              <th scope="col" className="py-1 font-medium">
                Smallest effect
              </th>
            </tr>
          </thead>
          <tbody>
            {effects.map((e, i) => (
              <tr key={e.weeks} className="border-b border-border">
                <th
                  scope="row"
                  className="whitespace-nowrap py-1 pr-2 sm:pr-3 text-left font-normal text-text"
                >
                  {e.weeks} {e.weeks === 1 ? "week" : "weeks"}
                </th>
                <td className="py-1 pr-2 sm:pr-3 text-right tabular-nums">
                  {countText(uneven ? e.perVariant * 2 : e.perVariant)}
                </td>
                <td className="py-1 tabular-nums">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="sm:min-w-[9.5rem]">
                      {e.absolute === null || e.relative === null
                        ? "Not enough people"
                        : `${pointsText(e.absolute, effectDigits)} points (${liftText(e.relative)})`}
                    </span>
                    {e.absolute !== null && wanted > 0 && (
                      <EffectTube
                        size={Math.abs(e.absolute)}
                        planned={wanted}
                        most={most}
                        first={i === firstFound}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
