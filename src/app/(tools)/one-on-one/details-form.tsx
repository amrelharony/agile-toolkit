"use client";

import { useEffect, useState } from "react";
import { nameKey } from "@/lib/team/names";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PersonPicker } from "@/components/team/person-picker";
import type { Meeting } from "./model";
import { validateStart, type StartDraft, type StartField, type StartValues } from "./start-form";

/**
 * A 1:1's who, when and what, edited in place with the same checks as
 * Start: two different people and a real day. Escape or Cancel keeps it.
 */
export function DetailsForm({
  meeting,
  formerManager,
  formerReport,
  offerAddToRoster,
  onSave,
  onCancel,
}: {
  meeting: Meeting;
  formerManager: boolean;
  formerReport: boolean;
  offerAddToRoster: boolean;
  onSave: (values: StartValues) => void;
  onCancel: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const form = useItemForm<StartDraft, StartValues, StartField>({
    initial: () => ({
      manager: meeting.manager,
      report: meeting.report,
      date: meeting.date,
      description: meeting.description ?? "",
    }),
    validate: validateStart,
    onSave: (v) => {
      const changing =
        (formerManager && nameKey(v.manager) !== nameKey(meeting.manager)) ||
        (formerReport && nameKey(v.report) !== nameKey(meeting.report));
      if (changing && !confirm) {
        setConfirm(true);
        return;
      }
      onSave(v);
    },
    resetOnSave: false,
  });
  const { draft, update, errors, formRef } = form;
  // It opens in place of "Edit details", so focus moves into it.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("input, select, textarea")?.focus();
  }, [formRef]);
  return (
    <ItemForm
      form={form}
      submitLabel={confirm ? "Confirm reassignment" : "Save details"}
      onCancel={onCancel}
    >
      {(formerManager || formerReport) && (
        <p className="text-sm text-sub">
          This meeting includes a former team member. Keeping their name leaves their record
          separate from anyone who shares it.
        </p>
      )}
      {confirm && (
        <p role="alert" className="text-sm text-warning">
          Reassign this meeting, including its agenda, actions and private notes, to {draft.manager}{" "}
          and {draft.report}?
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <PersonPicker
          label="Manager"
          required
          value={draft.manager}
          onChange={(manager) => {
            setConfirm(false);
            update({ manager });
          }}
          error={errors.manager}
          offerAddToRoster={offerAddToRoster}
        />
        <PersonPicker
          label="Report"
          required
          value={draft.report}
          onChange={(report) => {
            setConfirm(false);
            update({ report });
          }}
          error={errors.report}
          offerAddToRoster={offerAddToRoster}
        />
        <Field label="Date" required error={errors.date}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={draft.date}
              onChange={(e) => update({ date: e.target.value })}
            />
          )}
        </Field>
      </div>
      <Field label="Description (optional)">
        {(props) => (
          <Textarea
            {...props}
            value={draft.description}
            onChange={(e) => update({ description: e.target.value })}
            rows={2}
            className="resize-none text-sm"
          />
        )}
      </Field>
    </ItemForm>
  );
}
