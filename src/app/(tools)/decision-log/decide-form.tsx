"use client";

import { CheckCircle2, CircleX } from "lucide-react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PersonPicker } from "@/components/team/person-picker";
import { useDraftDay } from "@/hooks/use-today";
import type { Decision, TeamMember } from "@/lib/stores/workspace-types";
import {
  DECISION_TEXT_MAX,
  decideError,
  optionsOf,
  templateOf,
  type DecideInput,
} from "@/lib/decisions/model";
import { TEMPLATES } from "@/lib/decisions/templates";
import { findRosterMember } from "@/lib/team/names";
import { followUntouched } from "@/lib/utils/follow-untouched";
import type { FormErrors, Validation } from "@/lib/utils/form";
import { decidedDayError } from "./view";

export interface DecideDraft {
  outcome: string;
  /** An option id, or "" for none. */
  chosenOptionId: string;
  decider: string;
  date: string;
}

type DecideField = keyof DecideDraft;

/**
 * Check a decision being recorded: the outcome is required, DACI and RAPID
 * need their decider (lib/decisions decideError), and the day can be
 * backdated to the day it was raised but not set in the future.
 */
export function validateDecide(
  d: Decision,
  draft: DecideDraft,
  today: string,
  roster: readonly TeamMember[] = [],
  /** The answer is no: the outcome is why, and no option is picked. */
  rejected = false
): Validation<DecideInput, DecideField> {
  const decider = draft.decider.trim()
    ? (findRosterMember(roster, draft.decider)?.name ?? draft.decider.trim())
    : undefined;
  const input: DecideInput = {
    outcome: draft.outcome,
    ...(draft.chosenOptionId && !rejected ? { chosenOptionId: draft.chosenOptionId } : {}),
    ...(decider ? { decider } : {}),
    date: draft.date,
  };
  const errors: FormErrors<DecideField> = {};
  const day = decidedDayError(draft.date, d.date, today);
  if (day) errors.date = day;
  const outcome = draft.outcome.trim();
  if (!outcome) errors.outcome = rejected ? "Write down why not." : "Write down what was decided.";
  else if (outcome.length > DECISION_TEXT_MAX) {
    errors.outcome = `Keep the outcome to ${DECISION_TEXT_MAX} characters.`;
  }
  const spec = TEMPLATES[templateOf(d)];
  if (spec.deciderRequiredToDecide && !decider && !d.decider?.trim()) {
    errors.decider = `Name the ${spec.deciderLabel} before deciding.`;
  }
  if (input.chosenOptionId && !optionsOf(d).some((o) => o.id === input.chosenOptionId)) {
    errors.chosenOptionId = "Pick one of the record's options.";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // The model's own check, so the page can never accept what the agent would refuse.
  const why = decideError(d, input, rejected);
  return why ? { ok: false, errors: { outcome: why } } : { ok: true, values: input };
}

/**
 * "Record the decision": what was decided, the option it picked, who made
 * the call and when. Saving accepts the record (lib/decisions decide). Or
 * "Turn it down": why not, who and when (lib/decisions turnDown).
 */
export function DecideForm({
  decision: d,
  rejecting = false,
  today,
  roster,
  offerAddToRoster,
  onSave,
  onCancel,
}: {
  decision: Decision;
  /** The answer is no. */
  rejecting?: boolean;
  today: string;
  roster: readonly TeamMember[];
  offerAddToRoster: boolean;
  onSave: (input: DecideInput) => void;
  onCancel: () => void;
}) {
  const spec = TEMPLATES[templateOf(d)];
  const options = rejecting ? [] : optionsOf(d);
  const form = useItemForm<DecideDraft, DecideInput, DecideField>({
    initial: () => ({
      // Decided before: that text is what is being revisited (the card shows
      // it as "Last decided"). Filled in here, a refusal's reason would be
      // saved as the decision by one press of the button.
      outcome: d.reopenedAt || d.decidedAt ? "" : d.decision,
      chosenOptionId: d.chosenOptionId ?? "",
      decider: d.decider ?? "",
      date: today < d.date ? d.date : today,
    }),
    validate: (draft) => validateDecide(d, draft, today, roster, rejecting),
    onSave: (input) => onSave(input),
    resetOnSave: false,
    // The words and the option they pick are one answer: another tab's option
    // never lands beside the words typed here.
    follow: (typed, was, now) => {
      const next = followUntouched(typed, was, now);
      const same = typed.outcome === was.outcome && typed.chosenOptionId === was.chosenOptionId;
      return same
        ? next
        : { ...next, outcome: typed.outcome, chosenOptionId: typed.chosenOptionId };
    },
  });
  const { draft, update, errors } = form;
  useDraftDay(form, "date", today);
  // Opened by its button, which gives way to it: focus goes to the first field.
  const { formRef } = form;
  useEffect(() => {
    formRef.current?.querySelector("textarea")?.focus();
  }, [formRef]);

  return (
    <ItemForm
      form={form}
      submitLabel={rejecting ? "Turn it down" : "Record the decision"}
      submitIcon={
        rejecting ? (
          <CircleX className="h-4 w-4" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        )
      }
      onCancel={onCancel}
      className="rounded-md border border-border bg-surface-deep p-3"
    >
      <Field
        label={rejecting ? "Why not" : "What was decided"}
        required
        error={errors.outcome}
        hint={
          rejecting
            ? "The reason, so the same talk isn't held again: “Not worth the licence cost this year.”"
            : "Write it as the team will act on it: “We will …”."
        }
      >
        {(props) => (
          <Textarea
            {...props}
            // The button that opened this form is gone: focus would fall to the page.
            autoFocus
            rows={3}
            maxLength={DECISION_TEXT_MAX}
            value={draft.outcome}
            onChange={(e) => update({ outcome: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                form.submit();
              }
            }}
          />
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        {options.length > 0 && (
          <Field label="Option chosen" error={errors.chosenOptionId}>
            {(props) => (
              <select
                {...props}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={draft.chosenOptionId}
                onChange={(e) => update({ chosenOptionId: e.target.value })}
              >
                <option value="">None of them</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.text}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="Decided on" error={errors.date}>
          {(props) => (
            <Input
              {...props}
              type="date"
              min={d.date || undefined}
              max={today}
              value={draft.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          )}
        </Field>
      </div>
      <PersonPicker
        label={spec.deciderLabel}
        value={draft.decider}
        onChange={(decider) => update({ decider })}
        error={errors.decider}
        required={spec.deciderRequiredToDecide}
        hint="Who made the call."
        offerAddToRoster={offerAddToRoster}
      />
    </ItemForm>
  );
}
