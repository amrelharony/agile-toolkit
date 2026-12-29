"use client";

/**
 * The add and edit form for a team on the map: its name, its type (four
 * radio cards with our one-liners, or none yet), its purpose, its people
 * (or a size), its areas and how hard each is, what it offers other teams,
 * how to reach it, and "This is our team" (one team only), which fills the
 * people from the team list without its example members. Only that team's
 * picker offers "Add to the team". Checked by `validateOrgTeam` (the base's
 * `orgTeamProblems` plus the caps), so nothing is saved until it passes.
 */

import { useId, useRef } from "react";
import { Plus, Trash2 } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { PeoplePicker } from "@/components/team/person-picker";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ORG_AREA_COMPLEXITY,
  ORG_TEAM_TYPES,
  TEAM_TOPOLOGY_MAX,
  type OrgAreaComplexity,
  type OrgTeam,
  type OrgTeamType,
} from "@/lib/stores/workspace-types";
import { AREA_COMPLEXITY_LABEL, NO_TYPE_LABEL, TEAM_TYPE_INFO } from "@/lib/team-topologies/labels";
import {
  EMPTY_TEAM_DRAFT,
  newAreaId,
  newTeamId,
  teamDraftOf,
  validateOrgTeam,
  type TeamDraft,
  type TeamField,
} from "@/lib/team-topologies/model";
import { useTeamRoster } from "@/lib/team/use-team-roster";
import { cn } from "@/lib/utils";
import { isExampleId } from "@/lib/utils/example-id";
import { followList, itself, rowId } from "@/lib/utils/follow-list";
import { followUntouched } from "@/lib/utils/follow-untouched";
import { removeFocusedRow } from "@/lib/utils/remove-focused-row";
import { typeArt } from "./type-art";

/** Native selects sized as <Input>: 44px on touch, smaller only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 w-full min-w-0 max-w-full rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm sm:max-w-xs";

/** A radio card or a checkbox row: a full tap on a touch screen. */
const CHOICE =
  "flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm pointer-coarse:min-h-11 has-[:checked]:border-accent has-[:checked]:bg-accent/10 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent";

export interface TeamFormProps {
  /** The team to edit, or null to add one. */
  team: OrgTeam | null;
  /** Every team on the map (names must differ, and one is ours). */
  teams: readonly OrgTeam[];
  onSave: (team: OrgTeam, added: boolean) => void;
  onCancel: () => void;
}

export function TeamForm({ team, teams, onSave, onCancel }: TeamFormProps) {
  const uid = useId();
  const roster = useTeamRoster();
  const idRef = useRef(team?.id ?? newTeamId());
  const addAreaRef = useRef<HTMLButtonElement>(null);
  const form = useItemForm<TeamDraft, OrgTeam, TeamField>({
    initial: () => (team ? teamDraftOf(team) : EMPTY_TEAM_DRAFT),
    validate: (d) =>
      validateOrgTeam(d, {
        id: idRef.current,
        others: teams,
        at: new Date().toISOString(),
        ...(team ? { current: team } : {}),
      }),
    onSave: (values) => onSave(values, team === null),
    resetOnSave: false,
    // Person by person and area by area: a save here must not take out one
    // another device added.
    follow: (d, was, now) => ({
      ...followUntouched(d, was, now),
      members: followList(d.members, was.members, now.members, itself),
      areas: followList(d.areas, was.areas, now.areas, rowId),
    }),
  });
  const { draft, update, errors } = form;

  const setOurs = (ours: boolean) => {
    // "This is our team" fills the people from the team list, leaving out its example members.
    if (ours && draft.members.length === 0) {
      const members = roster
        .filter((m) => !isExampleId(m.id))
        .map((m) => m.name.trim())
        .filter(Boolean)
        .slice(0, TEAM_TOPOLOGY_MAX.members);
      update({ ours, members });
    } else update({ ours });
  };

  const setArea = (i: number, patch: Partial<TeamDraft["areas"][number]>) =>
    update({ areas: draft.areas.map((a, n) => (n === i ? { ...a, ...patch } : a)) });

  const areasError = errors.areas ? `${uid}-areas-error` : undefined;

  return (
    <ItemForm
      form={form}
      submitLabel={team ? "Save team" : "Add team"}
      onCancel={onCancel}
      className="min-w-0"
    >
      <Field label="Name" error={errors.name} required>
        {(c) => (
          <Input
            {...c}
            value={draft.name}
            maxLength={TEAM_TOPOLOGY_MAX.name}
            placeholder="e.g. Payments"
            onChange={(e) => update({ name: e.target.value })}
            className="sm:max-w-sm"
          />
        )}
      </Field>

      <fieldset className="min-w-0 space-y-2">
        <legend className="mb-1 text-sm text-text">Type</legend>
        <div className="grid min-w-0 gap-2 sm:grid-cols-2">
          {ORG_TEAM_TYPES.map((t: OrgTeamType) => (
            <label key={t} className={CHOICE}>
              <input
                type="radio"
                name={`${uid}-type`}
                className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
                checked={draft.type === t}
                onChange={() => update({ type: t })}
              />
              <ChoicePicture
                drawing={typeArt(t).drawing}
                chosen={draft.type === t}
                className="mr-1"
              />
              <span className="min-w-0">
                <span className="block font-medium text-text">{TEAM_TYPE_INFO[t].label}</span>
                <span className="block text-xs text-sub">{TEAM_TYPE_INFO[t].about}</span>
              </span>
            </label>
          ))}
          <label className={CHOICE}>
            <input
              type="radio"
              name={`${uid}-type`}
              className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
              checked={draft.type === ""}
              onChange={() => update({ type: "" })}
            />
            <ChoicePicture
              drawing={typeArt(null).drawing}
              chosen={draft.type === ""}
              className="mr-1"
            />
            <span className="min-w-0">
              <span className="block font-medium text-text">{NO_TYPE_LABEL}</span>
              <span className="block text-xs text-sub">Place it later with Move to….</span>
            </span>
          </label>
        </div>
      </fieldset>

      <Field label="Purpose" error={errors.purpose}>
        {(c) => (
          <Textarea
            {...c}
            value={draft.purpose}
            maxLength={TEAM_TOPOLOGY_MAX.purpose}
            rows={2}
            placeholder="e.g. Takes card payments and refunds"
            onChange={(e) => update({ purpose: e.target.value })}
          />
        )}
      </Field>

      <label className={cn(CHOICE, "w-fit max-w-full items-center")}>
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0 accent-[var(--accent)]"
          checked={draft.ours}
          aria-invalid={errors.ours ? true : undefined}
          aria-describedby={errors.ours ? `${uid}-ours-error` : undefined}
          onChange={(e) => setOurs(e.target.checked)}
        />
        <span className="min-w-0 text-text">This is our team</span>
      </label>
      {errors.ours && (
        <p id={`${uid}-ours-error`} className="text-sm text-danger" role="alert">
          {errors.ours}
        </p>
      )}

      <PeoplePicker
        label="People"
        values={draft.members}
        onChange={(members) => update({ members: members.slice(0, TEAM_TOPOLOGY_MAX.members) })}
        hint={draft.ours ? "From your team list." : "Names, or leave it empty and give a size."}
        error={errors.members}
        placeholder="e.g. Sam"
        offerEveryone={draft.ours}
        offerAddToRoster={draft.ours}
        hideExamples
      />

      <Field
        label="Size"
        hint="How many people, when you don't list them."
        error={errors.size}
        className="max-w-[12rem]"
      >
        {(c) => (
          <Input
            {...c}
            type="number"
            inputMode="numeric"
            min={1}
            max={99}
            value={draft.size}
            placeholder="e.g. 6"
            disabled={draft.members.length > 0}
            onChange={(e) => update({ size: e.target.value })}
          />
        )}
      </Field>

      <fieldset className="min-w-0 space-y-2" aria-describedby={areasError}>
        <legend className="mb-1 text-sm text-text">Areas it owns</legend>
        {draft.areas.length === 0 && (
          <p className="text-xs text-sub">The parts of the product this team looks after.</p>
        )}
        <ul className="min-w-0 space-y-2">
          {draft.areas.map((a, i) => (
            <li key={a.id} className="flex min-w-0 flex-wrap items-center gap-2">
              <Input
                aria-label={`Area ${i + 1}`}
                aria-invalid={errors.areas && !a.name.trim() ? true : undefined}
                value={a.name}
                maxLength={TEAM_TOPOLOGY_MAX.area}
                placeholder="e.g. Refunds"
                onChange={(e) => setArea(i, { name: e.target.value })}
                className="min-w-0 flex-1 basis-40"
              />
              <select
                aria-label={`How hard area ${i + 1} is`}
                className={cn(SELECT_CLASS, "w-auto basis-36")}
                value={a.complexity}
                onChange={(e) =>
                  setArea(i, { complexity: e.target.value as OrgAreaComplexity | "" })
                }
              >
                <option value="">How hard?</option>
                {ORG_AREA_COMPLEXITY.map((c) => (
                  <option key={c} value={c}>
                    {AREA_COMPLEXITY_LABEL[c]}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-touch-coarse gap-1 text-sub"
                aria-label={`Remove area ${i + 1}${a.name.trim() ? `: ${a.name.trim()}` : ""}`}
                data-remove-row
                onClick={(e) =>
                  removeFocusedRow(
                    e.currentTarget,
                    () => update({ areas: draft.areas.filter((_, n) => n !== i) }),
                    () => addAreaRef.current
                  )
                }
              >
                <Trash2 aria-hidden="true" />
                Remove
              </Button>
            </li>
          ))}
        </ul>
        {draft.areas.length < TEAM_TOPOLOGY_MAX.areas && (
          <Button
            ref={addAreaRef}
            type="button"
            variant="outline"
            size="sm"
            className="min-touch-coarse gap-1"
            onClick={() =>
              update({ areas: [...draft.areas, { id: newAreaId(), name: "", complexity: "" }] })
            }
          >
            <Plus aria-hidden="true" />
            Add an area
          </Button>
        )}
        {errors.areas && (
          <p id={areasError} className="text-sm text-danger" role="alert">
            {errors.areas}
          </p>
        )}
      </fieldset>

      <Field label="What we offer other teams" error={errors.offers}>
        {(c) => (
          <Textarea
            {...c}
            value={draft.offers}
            maxLength={TEAM_TOPOLOGY_MAX.offers}
            rows={2}
            placeholder="e.g. Build pipelines, ready to use"
            onChange={(e) => update({ offers: e.target.value })}
          />
        )}
      </Field>

      <Field label="How to reach us" error={errors.contact}>
        {(c) => (
          <Input
            {...c}
            value={draft.contact}
            maxLength={TEAM_TOPOLOGY_MAX.contact}
            placeholder="e.g. the #payments channel"
            onChange={(e) => update({ contact: e.target.value })}
            className="sm:max-w-sm"
          />
        )}
      </Field>
    </ItemForm>
  );
}
