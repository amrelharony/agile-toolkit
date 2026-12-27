"use client";

/**
 * "Refine with several teams": the session's title (today's by default) and
 * its two to eight teams, ticked from the names the workspace already knows
 * (the team map, Scrum of Scrums, the Dependency Map and the team's own
 * name) or typed. Loaded with next/dynamic when the button is pressed.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Users } from "lucide-react";
import { ItemForm, useItemForm } from "@/components/shared/item-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useClientToday } from "@/hooks/use-client-today";
import { knownTeamNames } from "@/lib/org/team-names";
import { readOrgTeams } from "@/lib/org/teams";
import {
  defaultSessionTitle,
  oneLine,
  sessionTeam,
  validateStart,
  type StartDraft,
  type StartField,
} from "@/lib/refinement/multi-team";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { MULTI_TEAM_REFINEMENT_MAX as MAX } from "@/lib/stores/workspace-types";
import { chipClass } from "./multi-team-fields";

export function StartSessionForm({
  onStart,
  onCancel,
}: {
  /** Open the session; returns why it couldn't be, or null. */
  onStart: (values: StartDraft) => string | null;
  onCancel: () => void;
}) {
  const today = useClientToday();
  const orgTeams = useWorkspaceStore((s) => s.orgTeams);
  const sosEntries = useWorkspaceStore((s) => s.sosEntries);
  const dependencyMaps = useWorkspaceStore((s) => s.dependencyMaps);
  const teamName = useWorkspaceStore((s) => s.teamName);
  const known = useMemo(
    () =>
      knownTeamNames({
        orgTeams: readOrgTeams(orgTeams),
        sosEntries,
        dependencyMaps,
        teamName,
      }),
    [orgTeams, sosEntries, dependencyMaps, teamName]
  );

  const [refused, setRefused] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  // A team typed but not added yet is in, under the name its chip has.
  const withTyped = (d: StartDraft): StartDraft => {
    const name = oneLine(typed, MAX.team);
    if (!name || sessionTeam(d.teams, name)) return d;
    return { ...d, teams: [...d.teams, sessionTeam(known, name) ?? name] };
  };
  // The form opens on a press, never while the page hydrates, so today is known here.
  const form = useItemForm<StartDraft, StartDraft, StartField>({
    initial: () => ({ title: defaultSessionTitle(today), teams: [] }),
    validate: (d) => validateStart(withTyped(d)),
    onSave: (values) => setRefused(onStart(values)),
  });

  // The button that opened the form goes with it: focus starts on the title.
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const typedRef = useRef<HTMLInputElement>(null);
  const teamsErrorId = useId();
  const hintId = useId();
  // A name typed in stays a chip for the life of the form, ticked or not, so
  // unticking it keeps the chip (and the focus on its box) where it is.
  const [added, setAdded] = useState<string[]>([]);
  // The known names first, then the typed ones they don't hold, each once.
  const chips = useMemo(() => {
    const out = [...known];
    for (const t of [...added, ...form.draft.teams]) if (!sessionTeam(out, t)) out.push(t);
    return out;
  }, [known, added, form.draft.teams]);
  const picked = (name: string) => Boolean(sessionTeam(form.draft.teams, name));
  const toggle = (name: string, on: boolean) =>
    form.update({
      teams: on
        ? [...form.draft.teams, name]
        : form.draft.teams.filter((t) => sessionTeam([t], name) === undefined),
    });
  const addTyped = () => {
    const name = oneLine(typed, MAX.team);
    if (!name) {
      typedRef.current?.focus();
      return;
    }
    const chip = sessionTeam(chips, name);
    if (!chip) setAdded((all) => [...all, name]);
    if (!picked(name)) toggle(chip ?? name, true);
    setTyped("");
    typedRef.current?.focus();
  };

  return (
    <ItemForm
      form={form}
      submitLabel="Start the session"
      submitIcon={<Users className="h-4 w-4" aria-hidden="true" />}
      onCancel={onCancel}
      className="min-w-0 space-y-4 rounded-lg border border-accent/30 bg-accent/5 p-4"
    >
      <Field label="Title" error={form.errors.title} className="min-w-0">
        {(props) => (
          <Input
            {...props}
            ref={titleRef}
            value={form.draft.title}
            maxLength={MAX.title}
            onChange={(e) => form.update({ title: e.target.value })}
          />
        )}
      </Field>
      <fieldset
        className="min-w-0 space-y-2"
        aria-describedby={[hintId, form.errors.teams ? teamsErrorId : ""].join(" ").trim()}
      >
        <legend className="text-sm text-text">Teams</legend>
        <p id={hintId} className="text-xs text-sub">
          {known.length > 0
            ? "Tick two to eight teams, or add one that isn't listed."
            : "Add two to eight teams by name."}
        </p>
        {chips.length > 0 && (
          <div className="flex min-w-0 flex-wrap gap-2">
            {chips.map((name) => {
              const on = picked(name);
              return (
                <label key={name} className={chipClass(on)}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    checked={on}
                    onChange={(e) => toggle(name, e.target.checked)}
                  />
                  <span className="min-w-0 break-words">{name}</span>
                </label>
              );
            })}
          </div>
        )}
        <div className="flex min-w-0 flex-wrap items-end gap-2">
          <Field label="Add a team" className="min-w-0 flex-1 basis-48">
            {(props) => (
              <Input
                {...props}
                ref={typedRef}
                value={typed}
                maxLength={MAX.team}
                placeholder="e.g. Payments"
                aria-invalid={form.errors.teams ? true : undefined}
                aria-describedby={form.errors.teams ? teamsErrorId : props["aria-describedby"]}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  // Enter adds the team rather than starting the session.
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  addTyped();
                }}
              />
            )}
          </Field>
          <Button type="button" variant="outline" onClick={addTyped}>
            Add team
          </Button>
        </div>
        {form.errors.teams && (
          <p id={teamsErrorId} className="text-xs text-danger">
            {form.errors.teams}
          </p>
        )}
      </fieldset>
      {refused && (
        <p role="alert" className="text-xs text-danger">
          {refused}
        </p>
      )}
    </ItemForm>
  );
}
