"use client";

import type { ReactNode } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { QuarterPicker } from "@/components/shared/quarter-picker";
import type { ItemFormState } from "@/components/shared/item-form";
import { DORA_DESCRIPTION_MAX } from "@/lib/dora/samples";
import { currentQuarterIndex, dashQuarter } from "@/lib/roadmap/quarters";
import { NOT_MEASURED_FIELD, isNotMeasured, type DoraDraft, type DoraDraftField } from "./form";

/** How many years back the quarter picker reaches. */
export const DORA_YEARS_BACK = 6;

/**
 * One numeric field: text with a decimal keypad, so a typed "1." isn't
 * snapped away mid-edit, and a "Not measured" box under it for a quarter
 * with nothing to measure (no incident to time): ticked, the field is off
 * and the metric saves as null, with no band, never as a 0 that would band
 * Elite. Unticking clears the field for a number.
 */
function NumberField({
  form,
  field,
  label,
  hint,
  placeholder,
}: {
  form: ItemFormState<DoraDraft, DoraDraftField>;
  field: "deployFreqPerWeek" | "leadTimeHours" | "changeFailRatePct" | "mttrHours";
  label: string;
  hint: ReactNode;
  placeholder: string;
}) {
  const off = isNotMeasured(form.draft[field]);
  const set = (value: string) => form.update({ [field]: value } as Partial<DoraDraft>);
  return (
    <div>
      <Field label={label} hint={hint} error={form.errors[field]} required={!off}>
        {(props) => (
          <Input
            {...props}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={off ? "" : form.draft[field]}
            onChange={(e) => set(e.target.value)}
            placeholder={off ? "Not measured" : placeholder}
            disabled={off}
            className="font-data"
          />
        )}
      </Field>
      <label className="mt-1 flex min-h-9 w-fit items-center gap-2 text-xs text-sub">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[var(--accent)]"
          checked={off}
          onChange={(e) => set(e.target.checked ? NOT_MEASURED_FIELD : "")}
        />
        Not measured <span className="sr-only">({label})</span>
      </label>
    </div>
  );
}

/**
 * The quarter, the four DORA numbers and a note: the fields of both the
 * "Log a quarter" form and a row's editor. `quarterNote` sits under the
 * picker (the "already logged: edit it" path); `metricNote` under a metric
 * (why "Fill from your data" couldn't work it out).
 */
export function SampleFields({
  form,
  now,
  logged,
  quarterNote,
  metricNote,
  quarterRef,
}: {
  form: ItemFormState<DoraDraft, DoraDraftField>;
  now: Date;
  /** Quarters that already have a sample, tagged in the picker. */
  logged: ReadonlySet<string>;
  quarterNote?: ReactNode;
  metricNote?: (field: DoraDraftField) => ReactNode;
  quarterRef?: (el: HTMLSelectElement | null) => void;
}) {
  const note = (field: DoraDraftField, hint: ReactNode) => {
    const extra = metricNote?.(field);
    return extra ? (
      <>
        {hint} {extra}
      </>
    ) : (
      hint
    );
  };
  return (
    <div className="space-y-3">
      <div>
        <QuarterPicker
          label="Quarter"
          format="dash"
          value={form.draft.quarter}
          onChange={(quarter) => form.update({ quarter })}
          now={now}
          // A quarter that hasn't started can't be measured; the one still
          // running can, over the weeks so far, and says so.
          latest={dashQuarter(currentQuarterIndex(now))}
          currentLabel="in progress"
          // Six years of history to backdate (the roadmap's pickers offer two).
          yearsBack={DORA_YEARS_BACK}
          selectRef={quarterRef}
          also={Array.from(logged)}
          marked={logged}
          markLabel="logged"
          error={form.errors.quarter}
          required
        />
        {quarterNote}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <NumberField
          form={form}
          field="deployFreqPerWeek"
          label="Deploys a week"
          hint={note("deployFreqPerWeek", "Deployments to production, per week.")}
          placeholder="e.g. 4"
        />
        <NumberField
          form={form}
          field="leadTimeHours"
          label="Lead time (hours)"
          hint={note("leadTimeHours", "Commit (or start of work) to production. 24 h is a day.")}
          placeholder="e.g. 36"
        />
        <NumberField
          form={form}
          field="changeFailRatePct"
          label="Change failure rate (%)"
          hint={note(
            "changeFailRatePct",
            "Deployments that needed a fix or a rollback; with no deploys, tick Not measured."
          )}
          placeholder="e.g. 12"
        />
        <NumberField
          form={form}
          field="mttrHours"
          label="Time to restore (hours)"
          hint={note(
            "mttrHours",
            "From a failure in production to service restored; with no incident, tick Not measured."
          )}
          placeholder="e.g. 3"
        />
        <Field
          label="Deployment rework rate (%, optional)"
          hint="Unplanned deployments made to fix an incident in production, as a share of all."
          error={form.errors.reworkRatePct}
        >
          {(props) => (
            <Input
              {...props}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={form.draft.reworkRatePct}
              onChange={(e) => form.update({ reworkRatePct: e.target.value })}
              placeholder="e.g. 8"
              className="font-data"
            />
          )}
        </Field>
      </div>
      <Field label="What changed this quarter (optional)" error={form.errors.description}>
        {(props) => (
          <Textarea
            {...props}
            value={form.draft.description}
            onChange={(e) => form.update({ description: e.target.value })}
            placeholder="A new pipeline, a major incident, a team change…"
            rows={2}
            maxLength={DORA_DESCRIPTION_MAX}
            className="resize-y text-sm"
          />
        )}
      </Field>
    </div>
  );
}
