"use client";

/**
 * "Team and stakeholders" under a Zombie Scrum round (the tools plan's
 * P3.1b): the team's round and the stakeholders' round paired with it,
 * side by side by area (`RoundCompare`, a notable gap reading "Views
 * differ"), with Unpair; or, for a round without a pair, "Pair with" (the
 * other half's rounds that aren't paired yet) and, on a team round, Ask
 * the stakeholders, which sets up the stakeholders' round to pair with it.
 *
 * Both rows carry the same `pairId` (`pairOf` reads it), so pairing writes
 * both in one step and Undo puts both back; unpairing clears this row's
 * only, which leaves the partner reading as unpaired. Example rounds show
 * their pair but never change it.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { RoundCompare } from "@/components/assessments/round-compare";
import { LIVE_PICKER_REASON } from "@/components/assessments/use-loaded-instruments";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { PAIRED_CHECKS, STAKEHOLDER_CHECK, ZOMBIE_CHECK } from "@/lib/team-assessments/checks";
import { TEAM_ASSESSMENTS_ACTIONS } from "@/lib/history/event-actions";
import {
  isConflictView,
  pairCandidates,
  pairIdFor,
  pairOf,
  pairProblem,
  readTeamRounds,
} from "@/lib/team-assessments/rounds";
import { isExampleId } from "@/lib/utils/example-id";
import { undoable } from "@/lib/utils/undoable";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { SELECT_CLASS } from "./details-form";
import { dayText, patchRound, storedRound } from "./results-section";

/** The Undo toasts' ids, so pairing and unpairing never merge with another action's toast. */
export const PAIR_TOAST_IDS = {
  paired: "team-assessments-round-paired",
  unpaired: "team-assessments-round-unpaired",
} as const;

/** What a notable gap between the two views is called. */
export const VIEWS_DIFFER = "Views differ";

type Log = (action: string, payload: Record<string, unknown>) => void;

/** The two views of a pair, scored each on its own set, team first. */
export function pairScores(
  round: AssessmentRound,
  partner: AssessmentRound,
  instruments: ReadonlyMap<string, AssessmentInstrument>
) {
  const team = round.audience === "team" ? round : partner;
  const outside = round.audience === "team" ? partner : round;
  const teamInst = instruments.get(ZOMBIE_CHECK);
  const outsideInst = instruments.get(STAKEHOLDER_CHECK);
  if (!teamInst || !outsideInst) return null;
  return {
    team: scoreRound(teamInst, team),
    stakeholders: scoreRound(outsideInst, outside),
  };
}

/** Puts `before`'s pairId (or none) back on the stored row, keeping everything else as it is now. */
function restorePair(before: AssessmentRound) {
  patchRound(before.id, (r) => {
    const { pairId, ...rest } = r;
    void pairId;
    return before.pairId ? { ...rest, pairId: before.pairId } : rest;
  });
}

/** The tool's team and stakeholders' rounds as stored now (never a conflict view). */
const freshRounds = () =>
  readTeamRounds(useWorkspaceStore.getState().assessmentRounds).filter((r) => !isConflictView(r));

export interface PairSectionProps {
  shown: AssessmentRound;
  /** The tool's team and stakeholders' rounds, oldest first. */
  rounds: readonly AssessmentRound[];
  /** The loaded checks, by id (the pair needs both Zombie Scrum sets). */
  instruments: ReadonlyMap<string, AssessmentInstrument>;
  /** A round is live or a phone round is open: Ask the stakeholders waits. */
  busy: boolean;
  log: Log;
  /** Set up the stakeholders' round to pair with this team round. */
  onAskStakeholders: (teamRoundId: string) => void;
}

export function PairSection({
  shown,
  rounds,
  instruments,
  busy,
  log,
  onAskStakeholders,
}: PairSectionProps) {
  const headingId = useId();
  const pickId = useId();
  const reasonId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [focusHeading, setFocusHeading] = useState(false);
  useEffect(() => {
    if (!focusHeading) return;
    headingRef.current?.focus();
    setFocusHeading(false);
  }, [focusHeading]);

  const partner = useMemo(() => pairOf(shown, rounds), [shown, rounds]);
  const candidates = useMemo(
    () => pairCandidates(shown.instrumentId, rounds, shown.id),
    [shown.instrumentId, rounds, shown.id]
  );
  const [pick, setPick] = useState<string>("");
  const pickValue = candidates.some((c) => c.id === pick) ? pick : (candidates[0]?.id ?? "");
  // Another round shown: no stale refusal.
  useEffect(() => setError(null), [shown.id]);

  const scores = useMemo(
    () => (partner ? pairScores(shown, partner, instruments) : null),
    [shown, partner, instruments]
  );

  if (!PAIRED_CHECKS.has(shown.instrumentId)) return null;
  const example = isExampleId(shown.id);
  const team = shown.audience === "team";

  const pair = () => {
    const fresh = freshRounds();
    const me = fresh.find((r) => r.id === shown.id);
    const other = fresh.find((r) => r.id === pickValue);
    if (!me) return;
    const problem = pairProblem(me, other, fresh);
    if (problem || !other) {
      setError(problem ?? "That round isn't there any more.");
      return;
    }
    const pairId = pairIdFor(me, other);
    const mine = patchRound(me.id, (r) => ({ ...r, pairId }));
    if (!mine) return;
    const theirs = patchRound(other.id, (r) => ({ ...r, pairId }));
    if (!theirs) {
      restorePair(mine);
      return;
    }
    setError(null);
    log(TEAM_ASSESSMENTS_ACTIONS.ROUND_PAIRED, { roundId: me.id, partnerId: other.id });
    undoable({
      label: `Paired ${me.name} with ${other.name}`,
      id: PAIR_TOAST_IDS.paired,
      apply: () => {},
      revert: () => {
        if (storedRound(mine.id)) restorePair(mine);
        if (storedRound(theirs.id)) restorePair(theirs);
      },
    });
    setFocusHeading(true);
  };

  const unpair = () => {
    const before = patchRound(shown.id, (r) => {
      const { pairId, ...rest } = r;
      void pairId;
      return rest;
    });
    if (!before) return;
    log(TEAM_ASSESSMENTS_ACTIONS.ROUND_UPDATED, { roundId: shown.id, fields: ["pairId"] });
    undoable({
      label: `Unpaired ${shown.name}`,
      id: PAIR_TOAST_IDS.unpaired,
      apply: () => {},
      revert: () => {
        if (storedRound(before.id)) restorePair(before);
      },
    });
    setFocusHeading(true);
  };

  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-2">
      <h3
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="text-sm font-semibold text-text outline-none"
      >
        Team and stakeholders
      </h3>
      {partner ? (
        <>
          <p className="break-words text-sm text-sub">
            Paired with {partner.name}, {dayText(partner.date)}.
          </p>
          {scores && (
            <RoundCompare
              from={{ score: scores.team, label: "The team" }}
              to={{ score: scores.stakeholders, label: "Stakeholders" }}
              notableWord={VIEWS_DIFFER}
            />
          )}
          {!example && (
            <Button type="button" size="sm" variant="outline" onClick={unpair}>
              Unpair
            </Button>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-sub">
            {team
              ? "No stakeholders' round is paired with this one."
              : "No team round is paired with this one."}
          </p>
          {!example && candidates.length > 0 && (
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
                <label htmlFor={pickId} className="text-xs font-medium text-sub">
                  Pair with
                </label>
                <select
                  id={pickId}
                  value={pickValue}
                  onChange={(e) => setPick(e.target.value)}
                  className={SELECT_CLASS}
                >
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {dayText(c.date)}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="button" size="sm" onClick={pair}>
                Pair
              </Button>
            </div>
          )}
          {!example && team && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                aria-describedby={busy ? reasonId : undefined}
                onClick={() => onAskStakeholders(shown.id)}
              >
                Ask the stakeholders
              </Button>
              {busy && (
                <p id={reasonId} className="text-xs text-sub">
                  {LIVE_PICKER_REASON}
                </p>
              )}
            </div>
          )}
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
