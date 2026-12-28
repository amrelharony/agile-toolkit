"use client";

/**
 * A game's title and context, edited in place under its heading. Only what
 * was changed here is written, and a save that is refused keeps the form
 * open with its words.
 */

import { useEffect } from "react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { gameDetailsErrors, oneLine } from "@/lib/meddlers/model";
import { MEDDLERS_MAX, type MeddlersGame } from "@/lib/stores/workspace-types";
import { editedOver } from "@/lib/utils/edited-over";
import { hasErrors } from "@/lib/utils/form";
import { sameStored } from "@/lib/utils/put-back";

interface DetailsDraft {
  title: string;
  context: string;
}
type DetailsValues = Pick<MeddlersGame, "title" | "context">;

export function DetailsForm({
  game,
  problem,
  onSave,
  onCancel,
}: {
  game: MeddlersGame;
  /** Why the last save was refused. */
  problem: string | null;
  /** The change to make to the game as it is stored by then (null: nothing changed). */
  onSave: (edit: (now: MeddlersGame) => MeddlersGame | null) => void;
  onCancel: () => void;
}) {
  const form = useItemForm<DetailsDraft, DetailsValues, keyof DetailsDraft>({
    initial: () => ({ title: game.title, context: game.context ?? "" }),
    validate: (d) => {
      const errors = gameDetailsErrors(d);
      if (hasErrors(errors)) return { ok: false, errors };
      return {
        ok: true,
        values: { title: oneLine(d.title), context: d.context.trim() || undefined },
      };
    },
    onSave: (values) =>
      onSave((now) => {
        const next = editedOver(now, game, { ...game, ...values });
        return sameStored(next, now) ? null : next;
      }),
    resetOnSave: false,
  });
  const { draft, update, errors, formRef } = form;
  // Edit details went from the page as this opened: start on the title.
  useEffect(() => formRef.current?.querySelector("input")?.focus(), [formRef]);
  return (
    <ItemForm
      form={form}
      submitLabel="Save details"
      onCancel={onCancel}
      className="rounded-lg border border-accent/40 bg-card p-3"
    >
      <Field label="Title" error={errors.title} required>
        {(props) => (
          <Input
            {...props}
            value={draft.title}
            maxLength={MEDDLERS_MAX.title}
            onChange={(e) => update({ title: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Context"
        hint="What's changing, and why the teams may need to."
        error={errors.context}
      >
        {(props) => (
          <Textarea
            {...props}
            rows={2}
            value={draft.context}
            maxLength={MEDDLERS_MAX.context}
            onChange={(e) => update({ context: e.target.value })}
          />
        )}
      </Field>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </ItemForm>
  );
}
