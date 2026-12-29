"use client";

/**
 * Setting up a practice: a scene (which fills in who they are, what it's
 * about and what you want, all of it editable) or "My own talk"; who
 * you'll talk to, by their role; what it's about, what you want and what
 * you're worried about; how they may react and how hard they push. "Save
 * and practise" keeps the plan; the talk itself is never kept.
 */

import { useId } from "react";
import { Play } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  OWN_SCENE,
  OWN_SCENE_NAME,
  PRACTICE_PUSH_LIST,
  PRACTICE_STANCE_INFO,
  PRACTICE_STANCE_LIST,
  PUSH_INFO,
  SCENES,
} from "@/lib/coaching/scenes";
import {
  EMPTY_PRACTICE,
  validatePractice,
  withScene,
  type PracticeDraft,
  type PracticeField,
  type PracticeValues,
} from "@/lib/coaching/practice";
import {
  OWN_SCENE_ART,
  PUSH_ART,
  REACTION_ART,
  sceneArt,
} from "@/lib/ink/drawings/options/coaching-studio-practice";
import { outlined } from "@/lib/ink/unpainted";
import { COACHING_MAX } from "@/lib/stores/workspace-types";

/** A native select: 44 px and 16 px text on touch, smaller only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 pointer-fine:md:h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-base pointer-fine:md:text-sm text-text shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** Before a scene is picked: a stage with no light on it. */
const EMPTY_STAGE = outlined(OWN_SCENE_ART);
/** Three across in a narrow form, in one row from there. */
const TILES = "grid grid-cols-3 @md:inline-flex";

export function PracticeSetup({
  onSave,
  onCancel,
}: {
  onSave: (values: PracticeValues) => void;
  onCancel?: () => void;
}) {
  const form = useItemForm<PracticeDraft, PracticeValues, PracticeField>({
    initial: EMPTY_PRACTICE,
    validate: validatePractice,
    onSave,
  });
  const { draft, update, errors } = form;
  const reactId = useId();
  const pushId = useId();

  return (
    <ItemForm
      form={form}
      submitLabel="Save and practise"
      submitIcon={<Play className="h-4 w-4" aria-hidden="true" />}
      onCancel={onCancel}
      className="space-y-4 @container"
    >
      <div className="flex min-w-0 flex-col gap-3 @xs:flex-row @xs:items-start">
        <Field
          label="Scene"
          hint="A scene fills in the rest. Change anything."
          error={errors.scene}
          required
          className="min-w-0 @xs:flex-1"
        >
          {(props) => (
            <select
              {...props}
              value={draft.scene}
              onChange={(e) => update(withScene(draft, e.target.value))}
              className={SELECT_CLASS}
            >
              <option value="">Pick a scene</option>
              {SCENES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value={OWN_SCENE}>{OWN_SCENE_NAME}</option>
            </select>
          )}
        </Field>
        <InkArt
          drawing={draft.scene ? sceneArt(draft.scene) : EMPTY_STAGE}
          still
          rich
          className="mt-1 h-16 w-16 shrink-0"
        />
      </div>

      <Field
        label="Who you'll talk to"
        hint="Their role, not their name."
        error={errors.who}
        required
      >
        {(props) => (
          <Input
            {...props}
            value={draft.who}
            maxLength={COACHING_MAX.sceneWho}
            onChange={(e) => update({ who: e.target.value })}
            placeholder="e.g. our Product Owner"
          />
        )}
      </Field>

      <Field label="What it's about" error={errors.about} required>
        {(props) => (
          <Textarea
            {...props}
            rows={3}
            value={draft.about}
            maxLength={COACHING_MAX.sceneAbout}
            onChange={(e) => update({ about: e.target.value })}
            placeholder="e.g. New work arrives mid-sprint"
          />
        )}
      </Field>

      <div className="grid gap-3 @md:grid-cols-2">
        <Field label="What you want from it" error={errors.want} required>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={draft.want}
              maxLength={COACHING_MAX.sceneWant}
              onChange={(e) => update({ want: e.target.value })}
              placeholder="e.g. Agree when new work waits"
            />
          )}
        </Field>
        <Field label="What you're worried about" error={errors.worry}>
          {(props) => (
            <Textarea
              {...props}
              rows={2}
              value={draft.worry}
              maxLength={COACHING_MAX.sceneWorry}
              onChange={(e) => update({ worry: e.target.value })}
              placeholder="e.g. Sounding as if I'm blocking them"
            />
          )}
        </Field>
      </div>

      <div className="min-w-0 space-y-1.5">
        <p id={reactId} className="text-sm text-text">
          How they may react
        </p>
        <ToggleGroup
          label="How they may react"
          size="sm"
          className={TILES}
          aria-describedby={`${reactId}-means`}
          options={PRACTICE_STANCE_LIST.map((st) => ({
            value: st,
            label: PRACTICE_STANCE_INFO[st].label,
            art: REACTION_ART[st],
            description: PRACTICE_STANCE_INFO[st].meaning,
          }))}
          value={draft.stance}
          onValueChange={(stance) => update({ stance })}
        />
        <p id={`${reactId}-means`} className="text-xs text-sub">
          {PRACTICE_STANCE_INFO[draft.stance].meaning}.
        </p>
      </div>

      <div className="min-w-0 space-y-1.5">
        <p id={pushId} className="text-sm text-text">
          How hard they push
        </p>
        <ToggleGroup
          label="How hard they push"
          size="sm"
          className={TILES}
          aria-describedby={`${pushId}-means`}
          options={PRACTICE_PUSH_LIST.map((p) => ({
            value: p,
            label: PUSH_INFO[p].label,
            art: PUSH_ART[p],
            description: PUSH_INFO[p].meaning,
          }))}
          value={draft.push}
          onValueChange={(push) => update({ push })}
        />
        <p id={`${pushId}-means`} className="text-xs text-sub">
          {PUSH_INFO[draft.push].meaning}.
        </p>
      </div>
    </ItemForm>
  );
}
