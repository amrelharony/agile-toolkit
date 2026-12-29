"use client";

import {
  MethodInputControl,
  MethodInputs,
  type MethodInputArt,
} from "@/components/prioritization/method-inputs";
import type { MethodInputsSlotProps } from "@/components/prioritization/method-tool";
import { useToday } from "@/hooks/use-today";
import { cn } from "@/lib/utils";
import { formatNumber, toChoice, toNumber } from "@/lib/prioritization/methods/fields";
import {
  COD_URGENCIES,
  COD_URGENCY_MEANING,
  cd3,
} from "@/lib/prioritization/methods/cost-of-delay";
import type { RankedRow } from "@/lib/prioritization/rank";
import { CodBlock, StartLine, URGENCY_ART } from "./cod-art";
import { fixedDateStart, startText } from "./lanes";

/** Shorter labels than the registry's, since the unit follows in brackets. */
const LABELS = { perWeekUsd: "Cost of delay", durationWeeks: "Duration" } as const;

const ART: Readonly<Record<string, MethodInputArt>> = {
  urgency: { options: URGENCY_ART, optionsClassName: "grid grid-cols-2 sm:inline-flex" },
};

/**
 * Cost of Delay's inputs in the method-tool shell: the cost of a week's
 * wait and the weeks of work side by side (the CD3 they make spelled out
 * under them), the urgency profile as the curve its cost follows, with what
 * the picked one means, and, only for a fixed date, the day it must land by (it can be any day,
 * past ones included, so a missed date still reads as late).
 */
export function CodInputs({ method, draft, update, errors, custom, size }: MethodInputsSlotProps) {
  const perWeek = toNumber(draft.perWeekUsd);
  const duration = toNumber(draft.durationWeeks);
  const urgency = toChoice(COD_URGENCIES, draft.urgency);
  const preview =
    perWeek !== undefined && perWeek >= 0 && duration !== undefined && duration > 0
      ? formatNumber(cd3(perWeek, duration), 2)
      : null;
  const common = { method, draft, update, errors, custom, size, labels: LABELS };
  const fixedDate = method.inputs.find((i) => i.key === "fixedDate");
  return (
    <div className="space-y-4">
      <div>
        <MethodInputs
          {...common}
          only={["perWeekUsd", "durationWeeks"]}
          className="sm:grid-cols-2"
        />
        <p className="mt-1 min-h-4 text-xs text-sub" aria-live="polite">
          {preview !== null
            ? `CD3 = ${preview}: the cost of each week of waiting, per week of work.`
            : ""}
        </p>
      </div>
      <div>
        <MethodInputs {...common} only={["urgency"]} art={ART} />
        <p className="mt-1 min-h-4 text-xs text-text">
          {urgency ? COD_URGENCY_MEANING[urgency] : ""}
        </p>
      </div>
      {/* Needed only for a fixed date (the registry's validate asks for it
          then), so it's marked required here although the method lists it
          as optional for the other profiles. */}
      {urgency === "fixed_date" && fixedDate && (
        <div className="sm:max-w-xs">
          <MethodInputControl
            input={{ ...fixedDate, optional: false }}
            value={draft.fixedDate}
            error={errors.fixedDate}
            size={size}
            onChange={(v) => update({ fixedDate: v })}
          />
        </div>
      )}
    </div>
  );
}

/**
 * A row's inputs as "$12,000/wk · 3 wks" beside a block that high and that
 * wide, a fixed date's start ("Start by 3 Nov to land by 1 Dec", in the danger
 * colour once it's late) over its line of days, and for a row from before CD3
 * its old total and what it needs.
 */
export function CodRowValues({ ranked, rows }: { ranked: RankedRow; rows: readonly RankedRow[] }) {
  const today = useToday();
  const perWeek = toNumber(ranked.values.perWeekUsd);
  const duration = toNumber(ranked.values.durationWeeks);
  const start = fixedDateStart(ranked, today);
  const legacy = toNumber(ranked.result.extra?.totalCost);
  return (
    <div className="flex min-w-0 basis-full items-center justify-between gap-4 text-xs @[50rem]:basis-auto">
      <div className="flex min-w-0 max-w-[17rem] flex-col gap-1 @[50rem]:items-end @[50rem]:text-right">
        <span className="font-mono text-sub">
          <span className="text-text">
            {perWeek === undefined ? "—" : `$${formatNumber(perWeek, 2)}`}
          </span>
          /wk ·{" "}
          <span className="text-text">
            {duration === undefined ? "—" : formatNumber(duration, 2)}
          </span>{" "}
          {duration === 1 ? "wk" : "wks"}
        </span>
        {start && (
          <div className="min-w-0">
            <span
              className={cn(
                start.late ? "text-danger" : start.daysLate > 0 ? "text-warning" : "text-sub"
              )}
            >
              {startText(start, today)}
            </span>
            <StartLine start={start} today={today} className="mt-0.5" />
          </div>
        )}
        {ranked.result.score === null && (
          <span className="text-warning">
            Add a duration to score it
            {legacy !== undefined
              ? ` (old total $${formatNumber(legacy, 2)}, per week × weeks delayed)`
              : ""}
            .
          </span>
        )}
      </div>
      <CodBlock ranked={ranked} rows={rows} />
    </div>
  );
}
