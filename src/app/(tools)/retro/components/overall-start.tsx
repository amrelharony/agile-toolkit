"use client";

/**
 * Starting an overall retro (the tools plan's phase 3, P3.10), under the
 * format picker's Overall retro card. It asks for the 2 to 12 teams taking
 * part: the names the workspace already knows are chips (the team map,
 * Scrum of Scrums, the Dependency Map and your own team's name;
 * lib/org/team-names), those that can be a team's name only, and any
 * other can be typed. Then "Which team is
 * yours?", for the board's "Add our last retro's top 3": a select of those
 * teams or None, set to the one your team's name matches (ignoring case).
 * It lives only in the page for the board's life. An overall retro looks
 * back on no sprint, so there is no sprint to pick.
 *
 * "Load an overall retro example" shows a finished one with three teams.
 *
 * Loaded on first use (next/dynamic): the picker's cards don't need it.
 */

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { knownTeamNames } from "@/lib/org/team-names";
import {
  OVERALL_TEAMS_MAX,
  TEAM_NAME_MAX,
  cleanTeamName,
  matchTeam,
  overallTeamsProblem,
  teamKey,
} from "@/lib/retro/overall-format";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { cn } from "@/lib/utils";
import { CHIP_CLASS, SELECT_CLASS } from "./overall-fields";

const NONE = "";

export function OverallStart({
  id,
  onStart,
  onCancel,
  onLoadExample,
}: {
  id: string;
  /** Start the board with these teams, `ours` being one of them or null. */
  onStart: (teams: string[], ours: string | null) => void;
  onCancel: () => void;
  /** Offered while there is no board, so nothing is overwritten. */
  onLoadExample?: () => void;
}) {
  const orgTeams = useWorkspaceStore((s) => s.orgTeams);
  const sosEntries = useWorkspaceStore((s) => s.sosEntries);
  const dependencyMaps = useWorkspaceStore((s) => s.dependencyMaps);
  const teamName = useWorkspaceStore((s) => s.teamName);
  // Only names that can be a team's (cleanTeamName): Scrum of Scrums'
  // free-text "blocked by", say, can be a sentence no retro would take.
  const known = useMemo(
    () =>
      knownTeamNames({ orgTeams, sosEntries, dependencyMaps, teamName }).filter(
        (name) => cleanTeamName(name) !== null
      ),
    [orgTeams, sosEntries, dependencyMaps, teamName]
  );
  // Names typed here, after the ones the workspace knows.
  const [typedNames, setTypedNames] = useState<string[]>([]);
  const chips = useMemo(() => {
    const seen = new Set(known.map(teamKey));
    return [...known, ...typedNames.filter((n) => !seen.has(teamKey(n)))];
  }, [known, typedNames]);
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // undefined: the team your own team's name matches; "": None; else a team.
  const [oursChoice, setOursChoice] = useState<string | undefined>(undefined);
  const ours =
    oursChoice === undefined
      ? (matchTeam(picked, teamName) ?? NONE)
      : (matchTeam(picked, oursChoice) ?? NONE);
  const announce = useAnnounce();
  const typedRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const headingId = useId();
  const oursId = useId();
  const errorId = useId();

  // The form opens with the cursor in it.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("button, input")?.focus();
  }, []);

  const isPicked = (name: string) => picked.some((p) => teamKey(p) === teamKey(name));

  const toggle = (name: string) => {
    setError(null);
    if (isPicked(name)) {
      setPicked((list) => list.filter((p) => teamKey(p) !== teamKey(name)));
      return;
    }
    if (picked.length >= OVERALL_TEAMS_MAX) {
      setError(`An overall retro takes at most ${OVERALL_TEAMS_MAX} teams.`);
      return;
    }
    setPicked((list) => [...list, name]);
  };

  const addTyped = () => {
    const name = cleanTeamName(typed);
    if (!name) {
      setTypedError(
        typed.trim()
          ? `Give the team a name of up to ${TEAM_NAME_MAX} characters, with a letter or a number.`
          : "Type the team's name first."
      );
      return;
    }
    const there = picked.find((p) => teamKey(p) === teamKey(name));
    if (there) {
      setTypedError(`“${there}” is taking part already.`);
      return;
    }
    if (picked.length >= OVERALL_TEAMS_MAX) {
      setTypedError(`An overall retro takes at most ${OVERALL_TEAMS_MAX} teams.`);
      return;
    }
    const known = chips.find((c) => teamKey(c) === teamKey(name));
    if (!known) setTypedNames((list) => [...list, name]);
    setPicked((list) => [...list, known ?? name]);
    setTyped("");
    setTypedError(null);
    setError(null);
    announce(`Added ${known ?? name}.`);
    typedRef.current?.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = overallTeamsProblem(picked);
    if (problem) {
      setError(problem);
      return;
    }
    onStart(picked, ours || null);
  };

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-card p-4"
    >
      <div className="space-y-1">
        <h3 id={headingId} className="text-base font-semibold text-text">
          Start an overall retro
        </h3>
        <p className="text-sm text-sub">
          Hold it after each team&apos;s own retro: it isn&apos;t linked to a sprint. Pick the teams
          taking part; each brings its top items.
        </p>
      </div>
      <form ref={formRef} onSubmit={submit} noValidate className="space-y-4">
        <fieldset className="min-w-0 space-y-2">
          <legend className="text-sm font-medium text-text">
            Teams taking part ({picked.length} of {OVERALL_TEAMS_MAX} at most)
          </legend>
          {chips.length > 0 ? (
            <ul className="flex min-w-0 flex-wrap gap-2">
              {chips.map((name) => {
                const on = isPicked(name);
                return (
                  <li key={teamKey(name)} className="min-w-0 max-w-full">
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(name)}
                      className={cn(
                        CHIP_CLASS,
                        on
                          ? "border-accent bg-accent/15 font-semibold text-text"
                          : "border-border bg-bg text-sub hover:text-text"
                      )}
                    >
                      <span className="min-w-0">{name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-sub">
              Type each team&apos;s name below. Teams on the team map, in Scrum of Scrums or on the
              Dependency Map show here to pick.
            </p>
          )}
          <div className="flex min-w-0 flex-wrap items-start gap-2">
            <Field
              label="Add a team"
              error={typedError ?? undefined}
              className="min-w-0 flex-1 basis-48 gap-1"
            >
              {(props) => (
                <Input
                  {...props}
                  ref={typedRef}
                  value={typed}
                  maxLength={TEAM_NAME_MAX}
                  placeholder="e.g. Payments"
                  onChange={(e) => {
                    setTyped(e.target.value);
                    setTypedError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      addTyped();
                    }
                  }}
                />
              )}
            </Field>
            <Button type="button" variant="outline" size="sm" onClick={addTyped} className="mt-6">
              Add team
            </Button>
          </div>
        </fieldset>

        <div className="min-w-0 space-y-1">
          <label htmlFor={oursId} className="text-sm font-medium text-text">
            Which team is yours?
          </label>
          <select
            id={oursId}
            value={ours}
            onChange={(e) => setOursChoice(e.target.value)}
            className={cn(SELECT_CLASS, "sm:w-64")}
          >
            <option value={NONE}>None</option>
            {picked.map((name) => (
              <option key={teamKey(name)} value={name}>
                {name}
              </option>
            ))}
          </select>
          <p className="text-xs text-sub">
            Your team&apos;s last retro can then add its top 3 cards. It isn&apos;t saved with the
            board.
          </p>
        </div>

        {error && (
          <p id={errorId} role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" aria-describedby={error ? errorId : undefined}>
            Start the overall retro
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          {onLoadExample && (
            <LoadExampleButton onLoad={onLoadExample} label="Load an overall retro example" />
          )}
        </div>
      </form>
    </section>
  );
}
