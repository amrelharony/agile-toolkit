"use client";

/**
 * The focused story's Team row while a session with several teams is open:
 * its likely team, the other teams it also needs, and a question for one of
 * them. Each change is saved at once, through the page's session write
 * (which says why when it can't be). Loaded with next/dynamic only while a
 * session is open, so a refinement with one team never downloads it.
 */

import { useId, useState } from "react";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { Field } from "@/components/ui/field";
import { pickFor, type PickChange } from "@/lib/refinement/multi-team";
import { MULTI_TEAM_REFINEMENT_MAX, type MultiTeamRefinement } from "@/lib/stores/workspace-types";
import { SELECT_CLASS, chipClass } from "./multi-team-fields";

export function StoryTeamRow({
  session,
  storyId,
  storyTitle,
  onChange,
}: {
  session: MultiTeamRefinement;
  storyId: string;
  storyTitle: string;
  /** Save a change to the story's pick at once; returns why it couldn't be saved, or null. */
  onChange: (change: PickChange) => string | null;
}) {
  const errorId = useId();
  const [error, setError] = useState<string | null>(null);
  const pick = pickFor(session, storyId);
  const team = pick?.team ?? "";
  const also = pick?.also ?? [];
  const question = pick?.question ?? "";
  // "Also needs" offers every team but the likely one.
  const others = session.teams.filter((t) => t !== team);
  // The question goes to another team; one it already names stays offered.
  const forTeams = session.teams.filter((t) => t !== team || t === pick?.questionFor);

  const change = (c: PickChange) => setError(onChange(c));

  return (
    <section
      // Named for its story: the heading alone says only "Team".
      aria-label={`Team for ${storyTitle}`}
      aria-describedby={error ? errorId : undefined}
      className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3"
    >
      <h4 className="text-sm font-medium text-text">Team</h4>
      <div className="grid gap-3 @xl:grid-cols-2">
        <Field label="Likely team" className="min-w-0">
          {(props) => (
            <select
              {...props}
              className={SELECT_CLASS}
              value={team}
              onChange={(e) => change({ team: e.target.value || null })}
            >
              <option value="">Not decided</option>
              {session.teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </Field>
        <fieldset className="min-w-0">
          <legend className="mb-1.5 text-sm text-text">Also needs</legend>
          <div className="flex min-w-0 flex-wrap gap-2">
            {others.map((t) => {
              const on = also.includes(t);
              return (
                <label key={t} className={chipClass(on)}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    checked={on}
                    onChange={(e) =>
                      change({
                        also: e.target.checked ? [...also, t] : also.filter((x) => x !== t),
                      })
                    }
                  />
                  <span className="min-w-0 break-words">{t}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>
      <div className="grid gap-3 @xl:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
        <Field label="Question for another team" className="min-w-0">
          {(props) => (
            <BlurTextarea
              oneLine
              id={props.id}
              aria-describedby={props["aria-describedby"]}
              value={question}
              maxLength={MULTI_TEAM_REFINEMENT_MAX.question}
              placeholder="e.g. Can you take refunds by Friday?"
              onCommit={(q) => change({ question: q })}
            />
          )}
        </Field>
        <Field
          label="Question for"
          hint={question ? undefined : "Type the question first."}
          className="min-w-0"
        >
          {(props) => (
            <select
              {...props}
              className={SELECT_CLASS}
              value={question ? (pick?.questionFor ?? "") : ""}
              disabled={!question}
              onChange={(e) => change({ questionFor: e.target.value || null })}
            >
              <option value="">Any team</option>
              {forTeams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
