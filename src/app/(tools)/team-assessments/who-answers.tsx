"use client";

/**
 * "Who answers" on the Zombie Scrum check (the tools plan's P3.1b): the
 * team, or its stakeholders, who answer a shorter set about what they see
 * from outside, as their own round. With "Stakeholders", "Pair with the
 * team's round" picks the team round the new round pairs with when it is
 * saved (the newest unpaired one from the last 60 days by default, or
 * "Don't pair").
 *
 * Both wait while a round is live or a phone round is open ("End the live
 * round to change this."): the room keeps the set and the pair it opened
 * with, and the select keeps showing that pair even once it is paired or
 * deleted meanwhile (the page passes it in `candidates`, or it reads
 * PAIR_GONE_OPTION). The chosen option is underlined and bold as well as
 * tinted, so it stands out in high contrast too.
 */

import { useId } from "react";
import { LIVE_PICKER_REASON } from "@/components/assessments/use-loaded-instruments";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  ANSWERED_BY_STAKEHOLDERS,
  ANSWERED_BY_TEAM,
} from "@/lib/ink/drawings/options/team-assessments";
import { TEAM_ASSESSMENT_STAKEHOLDER_NOTE } from "@/lib/site/assessment-disclosure";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { SELECT_CLASS } from "./details-form";
import { dayText } from "./results-section";

export type WhoAnswers = "team" | "stakeholders";

/** The pair pick's value for "Don't pair". */
export const NO_PAIR = "";

/**
 * The pair select's option for the team round an open round holds after
 * that round was deleted: the round still saves, without a pair.
 */
export const PAIR_GONE_OPTION = "A team round that was deleted";

/** The subject key a stakeholders' round starts with: which team round it pairs with. */
export function pairKey(teamRoundId: string): string {
  return `pair:${teamRoundId}`;
}

/** The team round a subject key pairs with, or null ("Don't pair", or not a pair key). */
export function pairFromKey(key: string | undefined): string | null {
  if (!key || !key.startsWith("pair:")) return null;
  const id = key.slice("pair:".length);
  return id ? id : null;
}

const LABELS: Record<WhoAnswers, string> = { team: "The team", stakeholders: "Stakeholders" };
const PICTURES = { team: ANSWERED_BY_TEAM, stakeholders: ANSWERED_BY_STAKEHOLDERS };

export function WhoAnswersField({
  value,
  onChange,
  busy,
  candidates,
  pair,
  onPair,
}: {
  value: WhoAnswers;
  onChange: (next: WhoAnswers) => void;
  /** A round is live or a phone round is open. */
  busy: boolean;
  /** The team rounds a stakeholders' round can pair with, newest first. */
  candidates: readonly AssessmentRound[];
  /** The team round picked to pair with, or NO_PAIR. */
  pair: string;
  onPair: (teamRoundId: string) => void;
}) {
  const noteId = useId();
  const reasonId = useId();
  const pairId = useId();
  const option = (v: WhoAnswers) => ({
    value: v,
    label: (
      <span className={cn(value === v && "font-semibold underline underline-offset-4")}>
        {LABELS[v]}
      </span>
    ),
    ariaLabel: LABELS[v],
    art: PICTURES[v],
    disabled: busy,
  });
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-xs font-medium text-sub" aria-hidden="true">
        Who answers
      </p>
      <ToggleGroup
        label="Who answers"
        options={[option("team"), option("stakeholders")]}
        value={value}
        onValueChange={(v) => {
          if (!busy) onChange(v);
        }}
        aria-describedby={busy ? `${noteId} ${reasonId}` : noteId}
      />
      <p id={noteId} className="text-sm text-sub">
        {TEAM_ASSESSMENT_STAKEHOLDER_NOTE}
      </p>
      {busy && (
        <p id={reasonId} className="text-xs text-sub">
          {LIVE_PICKER_REASON}
        </p>
      )}
      {value === "stakeholders" && (
        <div className="flex min-w-0 flex-col gap-1">
          <label htmlFor={pairId} className="text-xs font-medium text-sub">
            Pair with the team&apos;s round
          </label>
          <select
            id={pairId}
            value={pair}
            disabled={busy}
            onChange={(e) => onPair(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value={NO_PAIR}>Don&apos;t pair</option>
            {pair !== NO_PAIR && !candidates.some((r) => r.id === pair) && (
              <option value={pair}>{PAIR_GONE_OPTION}</option>
            )}
            {candidates.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {dayText(r.date)}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
