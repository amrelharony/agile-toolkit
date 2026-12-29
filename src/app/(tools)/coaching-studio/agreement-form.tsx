"use client";

/**
 * Starting a coaching agreement with one person: a title (a topic, not a
 * name), the coach ("Me" to start with), the person coached (from the team
 * list or typed) and, for a three-way agreement, a sponsor. A whole team's
 * agreement belongs in Working Agreement or Kickoff's Team Canvas.
 */

import { useEffect, type MutableRefObject } from "react";
import Link from "@/components/motion/transition-link";
import { Plus } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PersonPicker } from "@/components/team/person-picker";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getToolById } from "@/lib/constants/tools";
import {
  EMPTY_AGREEMENT,
  validateAgreement,
  type AgreementDraft,
  type AgreementField,
  type AgreementValues,
} from "@/lib/coaching/model";
import { COACHING_MAX } from "@/lib/stores/workspace-types";

export function AgreementForm({
  typed,
  onStart,
  onCancel,
}: {
  /** What is typed so far, held by the page: the form can close and open again without losing it. */
  typed: MutableRefObject<AgreementDraft | null>;
  onStart: (values: AgreementValues) => void;
  onCancel?: () => void;
}) {
  const form = useItemForm<AgreementDraft, AgreementValues, AgreementField>({
    initial: () => typed.current ?? EMPTY_AGREEMENT,
    validate: validateAgreement,
    onSave: (values) => {
      typed.current = null;
      onStart(values);
    },
  });
  const { draft, update, errors } = form;
  useEffect(() => {
    typed.current = draft;
  }, [draft, typed]);
  const wa = getToolById("working-agreement");
  const kickoff = getToolById("kickoff");

  return (
    <div className="space-y-3">
      <ItemForm
        form={form}
        submitLabel="Start agreement"
        submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        onCancel={onCancel}
        className="space-y-4 @container"
      >
        <Field label="Title" hint="Use a topic, not a name." error={errors.title} required>
          {(props) => (
            <Input
              {...props}
              value={draft.title}
              maxLength={COACHING_MAX.title}
              onChange={(e) => update({ title: e.target.value })}
              placeholder="e.g. Coaching a new Product Owner"
            />
          )}
        </Field>
        <div className="grid gap-3 @lg:grid-cols-3">
          <Field label="Coach" error={errors.coach} required>
            {(props) => (
              <Input
                {...props}
                value={draft.coach}
                maxLength={COACHING_MAX.who}
                onChange={(e) => update({ coach: e.target.value })}
              />
            )}
          </Field>
          <PersonPicker
            label="Person coached"
            value={draft.coachee}
            onChange={(coachee) => update({ coachee })}
            error={errors.coachee}
            required
            hideExamples
          />
          <PersonPicker
            label="Sponsor"
            hint="Optional: it makes the agreement three-way."
            value={draft.sponsor}
            onChange={(sponsor) => update({ sponsor })}
            error={errors.sponsor}
            hideExamples
          />
        </div>
      </ItemForm>
      {wa && kickoff && (
        <p className="text-xs text-sub">
          Agreeing how a whole team works? Use{" "}
          <Link
            href={wa.path}
            className="min-touch-coarse text-accent underline-offset-2 hover:underline"
          >
            Working Agreement
          </Link>
          , or{" "}
          <Link
            href={kickoff.path}
            className="min-touch-coarse text-accent underline-offset-2 hover:underline"
          >
            Kickoff&apos;s Team Canvas
          </Link>
          .
        </p>
      )}
    </div>
  );
}
