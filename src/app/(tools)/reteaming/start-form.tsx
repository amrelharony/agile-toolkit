"use client";

/**
 * Starting a change: the five pattern cards (name and when to use it), then
 * a title, why it's happening, the day, and the teams it changes (chips of
 * the team names the workspace knows, or typed). Starting seeds the
 * pattern's checklist.
 */

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { ChoicePicture } from "@/components/ink/choice-picture";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PATTERN_ART } from "@/lib/ink/drawings/options/reteaming";
import {
  oneLine,
  teamKey,
  validateReteaming,
  type ReteamingDraft,
  type ReteamingValues,
} from "@/lib/reteaming/model";
import { PATTERNS } from "@/lib/reteaming/patterns";
import { RETEAMING_MAX, type ReteamingPattern } from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";
import { cn } from "@/lib/utils";

export interface StartDraft extends ReteamingDraft {
  pattern: ReteamingPattern | "";
}

export interface StartValues extends ReteamingValues {
  pattern: ReteamingPattern;
}

type StartField = "pattern" | "title" | "why" | "date" | "teams";

/** The start form checked: a pattern, a title, and one to ten teams. */
export function validateStart(draft: StartDraft): Validation<StartValues, StartField> {
  const checked = validateReteaming(draft);
  const errors: Partial<Record<StartField, string>> = checked.ok ? {} : { ...checked.errors };
  if (!PATTERNS.some((p) => p.id === draft.pattern)) errors.pattern = "Pick a pattern.";
  if (!checked.ok || errors.pattern) return { ok: false, errors };
  return { ok: true, values: { ...checked.values, pattern: draft.pattern as ReteamingPattern } };
}

export const EMPTY_START: StartDraft = { pattern: "", title: "", why: "", date: "", teams: [] };

export function StartReteaming({
  initial,
  knownTeams,
  onStart,
  onCancel,
}: {
  initial?: Partial<StartDraft>;
  /** Team names from the team map and other tools, offered as chips. */
  knownTeams: readonly string[];
  onStart: (values: StartValues) => void;
  onCancel?: () => void;
}) {
  const [typed, setTyped] = useState("");
  // A team typed but not added yet starts with the rest.
  const withTyped = (d: StartDraft): StartDraft => {
    const name = oneLine(typed);
    const has = !name || d.teams.some((t) => teamKey(t) === teamKey(name));
    return has ? d : { ...d, teams: [...d.teams, name] };
  };
  const form = useItemForm<StartDraft, StartValues, StartField>({
    initial: () => ({ ...EMPTY_START, ...initial }),
    validate: (d) => validateStart(withTyped(d)),
    onSave: onStart,
  });
  const { draft, update, errors } = form;
  const picked = new Set(draft.teams.map(teamKey));
  const offered = Array.from(
    new Map([...draft.teams, ...knownTeams].map((t) => [teamKey(t), t])).values()
  );

  const toggle = (name: string) =>
    update({
      teams: picked.has(teamKey(name))
        ? draft.teams.filter((t) => teamKey(t) !== teamKey(name))
        : [...draft.teams, name],
    });
  const addTyped = () => {
    const name = oneLine(typed);
    if (!name) return;
    if (!picked.has(teamKey(name))) update({ teams: [...draft.teams, name] });
    setTyped("");
  };

  return (
    <ItemForm
      form={form}
      submitLabel="Start planning"
      submitIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      onCancel={onCancel}
      className="space-y-4"
    >
      <fieldset className="min-w-0 space-y-2 @container">
        <legend className="text-sm font-medium text-text">Pick a pattern</legend>
        <div className="grid gap-2 @lg:grid-cols-2 @3xl:grid-cols-3">
          {PATTERNS.map((p) => {
            const on = draft.pattern === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                aria-invalid={errors.pattern && !draft.pattern ? true : undefined}
                onClick={() => update({ pattern: p.id })}
                className={cn(
                  "flex min-h-11 min-w-0 items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                  on
                    ? "border-2 border-accent bg-accent/10"
                    : "border-border bg-card hover:border-accent/40"
                )}
              >
                <ChoicePicture drawing={PATTERN_ART[p.id]} chosen={on} className="h-14 w-14" />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-sm font-medium text-text">{p.name}</span>
                  <span className="text-xs text-sub">{p.useWhen}</span>
                </span>
              </button>
            );
          })}
        </div>
        {errors.pattern && (
          <p role="alert" className="text-sm text-danger">
            {errors.pattern}
          </p>
        )}
      </fieldset>
      <Field label="Title" error={errors.title} required>
        {(props) => (
          <Input
            {...props}
            value={draft.title}
            maxLength={RETEAMING_MAX.title}
            onChange={(e) => update({ title: e.target.value })}
            placeholder="e.g. Payments splits in two"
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
      <Field
        label="Day"
        hint="When it's planned for. Leave it empty while it's an idea."
        error={errors.date}
      >
        {(props) => (
          <Input
            {...props}
            type="date"
            className="max-w-xs"
            value={draft.date}
            onChange={(e) => update({ date: e.target.value })}
          />
        )}
      </Field>
      <fieldset
        className="min-w-0 space-y-2"
        aria-describedby={errors.teams ? "reteaming-start-teams-error" : undefined}
      >
        <legend className="text-sm font-medium text-text">Teams it changes</legend>
        {offered.length > 0 && (
          <div className="flex min-w-0 flex-wrap gap-2">
            {offered.map((name) => {
              const on = picked.has(teamKey(name));
              return (
                <Button
                  key={teamKey(name)}
                  type="button"
                  size="sm"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  className="min-touch-coarse max-w-full gap-1 truncate"
                  onClick={() => toggle(name)}
                >
                  {on && <X className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span className="truncate">{name}</span>
                </Button>
              );
            })}
          </div>
        )}
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <Field label="Another team" className="min-w-0 flex-1 basis-48">
            {(props) => (
              <Input
                {...props}
                value={typed}
                maxLength={RETEAMING_MAX.team}
                placeholder="e.g. Refunds"
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  addTyped();
                }}
              />
            )}
          </Field>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-touch-coarse"
            onClick={addTyped}
          >
            Add the team
          </Button>
        </div>
        {errors.teams && (
          <p id="reteaming-start-teams-error" role="alert" className="text-sm text-danger">
            {errors.teams}
          </p>
        )}
      </fieldset>
    </ItemForm>
  );
}
