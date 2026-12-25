"use client";

/**
 * A change's details: its title, why, the day, the check-in day and notes.
 * A change that's done can't be dated after today.
 */

import { useEffect, useRef } from "react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { doneDateProblem, isDay, oneLine } from "@/lib/reteaming/model";
import { RETEAMING_MAX, type Reteaming } from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";

export interface DetailsDraft {
  title: string;
  why: string;
  date: string;
  checkInOn: string;
  notes: string;
}

export interface DetailsValues {
  title: string;
  why?: string;
  date?: string;
  checkInOn?: string;
  notes?: string;
}

type DetailsField = keyof DetailsDraft;

/** The details checked: a title, days that are days (done: not after today), each field within its cap. */
export function validateDetails(
  draft: DetailsDraft,
  status: Reteaming["status"],
  today: string
): Validation<DetailsValues, DetailsField> {
  const errors: Partial<Record<DetailsField, string>> = {};
  const title = oneLine(draft.title);
  const why = draft.why.trim();
  const notes = draft.notes.trim();
  if (!title) errors.title = "Give the change a title.";
  else if (title.length > RETEAMING_MAX.title) {
    errors.title = `The title is ${RETEAMING_MAX.title} characters at most.`;
  }
  if (why.length > RETEAMING_MAX.why)
    errors.why = `Why is ${RETEAMING_MAX.why} characters at most.`;
  if (draft.date && !isDay(draft.date)) errors.date = "Pick a day.";
  else if (status === "done") {
    const problem = doneDateProblem(draft.date || undefined, today);
    if (problem) errors.date = problem;
  }
  if (draft.checkInOn && !isDay(draft.checkInOn)) errors.checkInOn = "Pick a day.";
  if (notes.length > RETEAMING_MAX.notes) {
    errors.notes = `Notes are ${RETEAMING_MAX.notes} characters at most.`;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      title,
      ...(why ? { why } : {}),
      ...(draft.date ? { date: draft.date } : {}),
      ...(draft.checkInOn ? { checkInOn: draft.checkInOn } : {}),
      ...(notes ? { notes } : {}),
    },
  };
}

export function DetailsForm({
  reteaming: r,
  today,
  onSave,
  onCancel,
}: {
  reteaming: Reteaming;
  today: string;
  onSave: (values: DetailsValues) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<DetailsDraft, DetailsValues, DetailsField>({
    initial: () => ({
      title: r.title,
      why: r.why ?? "",
      date: r.date ?? "",
      checkInOn: r.checkInOn ?? "",
      notes: r.notes ?? "",
    }),
    validate: (d) => validateDetails(d, r.status, today),
    onSave,
    resetOnSave: false,
  });
  const { draft, update, errors } = form;
  // The status can change while this is open, and moves the day and the
  // check-in: a box nobody typed in follows, or Save writes the old day back.
  const { date = "", checkInOn = "" } = r;
  const shown = useRef({ date, checkInOn });
  useEffect(() => {
    const was = shown.current;
    shown.current = { date, checkInOn };
    if (date !== was.date && draft.date === was.date) update({ date });
    if (checkInOn !== was.checkInOn && draft.checkInOn === was.checkInOn) update({ checkInOn });
  }, [date, checkInOn, draft.date, draft.checkInOn, update]);
  return (
    <ItemForm form={form} submitLabel="Save details" onCancel={onCancel} className="space-y-3">
      <Field label="Title" error={errors.title} required>
        {(props) => (
          <Input
            {...props}
            value={draft.title}
            maxLength={RETEAMING_MAX.title}
            onChange={(e) => update({ title: e.target.value })}
          />
        )}
      </Field>
      <Field label="Why it's happening" error={errors.why}>
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            value={draft.why}
            maxLength={RETEAMING_MAX.why}
            onChange={(e) => update({ why: e.target.value })}
          />
        )}
      </Field>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Field
          label="Day"
          hint={r.status === "done" ? "The day it happened." : "The day it's planned for."}
          error={errors.date}
        >
          {(props) => (
            <Input
              {...props}
              type="date"
              value={draft.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Check-in day"
          hint="When to see how the new teams are doing. Empty: four weeks after the day."
          error={errors.checkInOn}
        >
          {(props) => (
            <Input
              {...props}
              type="date"
              value={draft.checkInOn}
              onChange={(e) => update({ checkInOn: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Notes" error={errors.notes}>
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            value={draft.notes}
            maxLength={RETEAMING_MAX.notes}
            onChange={(e) => update({ notes: e.target.value })}
          />
        )}
      </Field>
    </ItemForm>
  );
}
