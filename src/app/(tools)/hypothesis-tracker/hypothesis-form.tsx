"use client";

/**
 * "New hypothesis" (a button that opens the form) and the editor that
 * opens in place on a card. Nothing is saved until lib/hypotheses'
 * validateHypothesis passes: a failed save shows what's missing and
 * focuses it. Enter saves, Escape closes.
 */

import { useEffect, useRef, useState } from "react";
import { Lightbulb, Plus } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { useDraftDay } from "@/hooks/use-today";
import type { Hypothesis, HypothesisMeasuredBy } from "@/lib/stores/workspace-types";
import {
  TRACKER_FULL,
  emptyHypothesisDraft,
  hypothesisDraftFrom,
  validateHypothesis,
  type HypothesisDraft,
  type HypothesisField,
  type HypothesisValues,
} from "@/lib/hypotheses/model";
import { HypothesisFields } from "./hypothesis-fields";

/** A New hypothesis form opened pre-filled (a `?metric=` link): a new `key` opens it again. */
export interface HypothesisSeed {
  key: number;
  draft: HypothesisDraft;
  measuredBy?: HypothesisMeasuredBy;
  /** How it is measured, in words, shown above the fields. */
  measuredLabel?: string;
}

export function NewHypothesisForm({
  today,
  onAdd,
  seed,
}: {
  today: string;
  /** Adds it; false when the tracker has no room for it (nothing was saved). */
  onAdd: (values: HypothesisValues, measuredBy?: HypothesisMeasuredBy) => boolean;
  seed?: HypothesisSeed | null;
}) {
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const reopenFocus = useRef(false);
  const [measured, setMeasured] = useState<Pick<HypothesisSeed, "measuredBy" | "measuredLabel">>(
    {}
  );
  // The tracker refused the last Add: the form stays open with what was typed, and says why.
  const [full, setFull] = useState(false);
  const form = useItemForm<HypothesisDraft, HypothesisValues, HypothesisField>({
    initial: () => emptyHypothesisDraft(today),
    validate: (d) => validateHypothesis(d, today),
    onSave: (values) => {
      if (!onAdd(values, measured.measuredBy)) {
        setFull(true);
        return;
      }
      close();
    },
    // A save closes the form (and starts it again); one the tracker refuses keeps what was typed.
    resetOnSave: false,
  });
  const { formRef, reset } = form;
  useDraftDay(form, "raisedAt", today);
  useDraftDay(form, "resolvedAt", today);

  function close() {
    setOpen(false);
    reset();
    setMeasured({});
    setFull(false);
    reopenFocus.current = true;
  }

  // A seed opens the form with its draft and its measure.
  useEffect(() => {
    if (!seed) return;
    reset(seed.draft);
    setMeasured({ measuredBy: seed.measuredBy, measuredLabel: seed.measuredLabel });
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per seed
  }, [seed?.key]);

  // Open on the first line; closed, back to the button that opened it.
  useEffect(() => {
    if (open) formRef.current?.querySelector<HTMLElement>("input")?.focus();
    else if (reopenFocus.current) {
      reopenFocus.current = false;
      openerRef.current?.focus();
    }
  }, [open, formRef]);

  if (!open) {
    return (
      <Button
        ref={openerRef}
        variant="toolkit"
        className="gap-2"
        onClick={() => setOpen(true)}
        // The page focuses it once a delete empties the list.
        data-new-hypothesis=""
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        New hypothesis
      </Button>
    );
  }

  return (
    <SectionCard title="New hypothesis" icon={Lightbulb} className="w-full">
      <ItemForm
        form={form}
        submitLabel="Add hypothesis"
        submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
        onCancel={close}
      >
        {measured.measuredLabel && (
          <p className="text-sm text-sub">Measured by {measured.measuredLabel}.</p>
        )}
        <HypothesisFields form={form} today={today} />
      </ItemForm>
      {full && (
        <p role="alert" className="mt-2 break-words text-sm text-danger">
          {TRACKER_FULL}
        </p>
      )}
    </SectionCard>
  );
}

/** Edit in place: the same fields with this hypothesis's values. Enter saves, Escape cancels. */
export function HypothesisEditor({
  hypothesis,
  today,
  onSave,
  onCancel,
}: {
  hypothesis: Hypothesis;
  today: string;
  onSave: (values: HypothesisValues) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<HypothesisDraft, HypothesisValues, HypothesisField>({
    initial: () => hypothesisDraftFrom(hypothesis),
    // What the row holds already (a long text, a day an agent stamped) is kept.
    validate: (d) => validateHypothesis(d, today, { stored: hypothesis }),
    onSave,
    resetOnSave: false,
  });
  const { formRef } = form;
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("input")?.focus();
  }, [formRef]);
  return (
    <div className="rounded-lg border border-accent/40 bg-card p-3 sm:p-4">
      <ItemForm form={form} submitLabel="Save" onCancel={onCancel}>
        <HypothesisFields form={form} today={today} stored={hypothesis} />
      </ItemForm>
    </div>
  );
}
