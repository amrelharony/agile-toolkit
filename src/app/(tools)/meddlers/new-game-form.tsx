"use client";

/**
 * Starting a game: a title, the context, and where its people come from:
 * the team by name (Team page names, example members left out), the team
 * by role (numbered where several share one), typed names, or
 * placeholders. Under the choice: a role only one person has still names
 * them (MEDDLERS_LABELS_NOTE).
 */

import { Plus } from "lucide-react";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PeoplePicker } from "@/components/team/person-picker";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SOURCE_ART } from "@/lib/ink/drawings/options/meddlers";
import {
  SOURCE_LABELS,
  peopleCount,
  peopleFromSource,
  realMembers,
  validateGame,
  type GameDraft,
  type GameField,
  type GameValues,
} from "@/lib/meddlers/model";
import { MEDDLERS_LABELS_NOTE } from "@/lib/site/org-disclosure";
import {
  MEDDLERS_MAX,
  MEDDLERS_PEOPLE_SOURCES,
  type TeamMember,
} from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

export const EMPTY_GAME: GameDraft = {
  title: "",
  context: "",
  source: "",
  typed: [],
  placeholders: "8",
};

export function NewGameForm({
  roster,
  onStart,
  onCancel,
}: {
  roster: readonly TeamMember[];
  onStart: (values: GameValues) => void;
  onCancel?: () => void;
}) {
  const form = useItemForm<GameDraft, GameValues, GameField>({
    initial: EMPTY_GAME,
    validate: (d) => validateGame(d, roster),
    onSave: onStart,
  });
  const { draft, update, errors } = form;
  const members = realMembers(roster).length;
  const preview =
    draft.source === "names" || draft.source === "roles"
      ? peopleFromSource(draft.source, { roster }).map((p) => p.label)
      : [];

  return (
    <ItemForm
      form={form}
      submitLabel="Start the game"
      submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      onCancel={onCancel}
      className="space-y-4"
    >
      <Field label="Title" error={errors.title} required>
        {(props) => (
          <Input
            {...props}
            value={draft.title}
            maxLength={MEDDLERS_MAX.title}
            placeholder="e.g. Next year's teams"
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
      <fieldset className="min-w-0 space-y-2 @container">
        <legend className="text-sm font-medium text-text">Where the people come from</legend>
        <div className="grid min-w-0 gap-2 @md:grid-cols-2">
          {MEDDLERS_PEOPLE_SOURCES.map((source) => {
            const on = draft.source === source;
            const off =
              (source === "names" || source === "roles") && members < 2
                ? "The Team page needs two people first."
                : null;
            return (
              <button
                key={source}
                type="button"
                aria-pressed={on}
                aria-invalid={errors.source && !draft.source ? true : undefined}
                onClick={() => update({ source })}
                className={cn(
                  "flex min-h-11 min-w-0 items-center gap-3 rounded-lg border p-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  on
                    ? "border-2 border-accent bg-accent/10"
                    : "border-border bg-card hover:border-accent/40"
                )}
              >
                <ChoicePicture drawing={SOURCE_ART[source]} chosen={on} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium text-text">{SOURCE_LABELS[source]}</span>
                  {off && <span className="text-xs text-sub">{off}</span>}
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-sub">{MEDDLERS_LABELS_NOTE}</p>
        {errors.source && (
          <p role="alert" className="text-sm text-danger">
            {errors.source}
          </p>
        )}
      </fieldset>
      {draft.source === "typed" && (
        <PeoplePicker
          label="People"
          values={draft.typed}
          onChange={(typed) => update({ typed })}
          offerAddToRoster={false}
          hideExamples
          offerEveryone
          error={errors.people}
          placeholder="e.g. Sam"
        />
      )}
      {draft.source === "placeholders" && (
        <Field
          label="How many people"
          hint={`"Person 1", "Person 2" and so on, up to ${MEDDLERS_MAX.people}.`}
          error={errors.people}
        >
          {(props) => (
            <Input
              {...props}
              type="number"
              inputMode="numeric"
              min={2}
              max={MEDDLERS_MAX.people}
              className="max-w-[8rem]"
              value={draft.placeholders}
              onChange={(e) => update({ placeholders: e.target.value })}
            />
          )}
        </Field>
      )}
      {(draft.source === "names" || draft.source === "roles") && (
        <div className="space-y-1">
          {preview.length > 0 ? (
            <p className="break-words text-sm text-sub">
              {peopleCount(preview.length)}: {preview.join(", ")}
            </p>
          ) : null}
          {errors.people && (
            <p role="alert" className="text-sm text-danger">
              {errors.people}
            </p>
          )}
        </div>
      )}
    </ItemForm>
  );
}
