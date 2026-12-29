"use client";

/**
 * Psych Safety's team score beside a Team dynamics round (the tools plan's
 * P3.1b): "Psychological safety, from Psych Safety: 3.8 of 5 (Q3 round,
 * 3 Nov 2026)", from the newest real Psych Safety round dated on the
 * round's day or up to 92 days before it; or "No Psych Safety round near
 * this date." with a link to run one. Display only: it never joins the
 * check's overall, verdict, compare, trend, AI input or next steps (the
 * export carries it as a note).
 *
 * Psych Safety's module (19.6 KB) loads only when a Team dynamics round
 * shows (a dynamic import); every other round reads nothing.
 */

import { useEffect, useMemo, useState } from "react";
import { ScoreTrack } from "@/components/assessments/score-track";
import Link from "@/components/motion/transition-link";
import { TOUCH_LINK } from "@/components/ui/touch-target";
import { scoreText } from "@/lib/assessments/format";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { dayText } from "@/lib/team-assessments/day";
import {
  PSYCH_SAFETY_MISSING,
  psychSafetyLine,
  psychSafetyNear,
  type PsychSafetyNear,
  type PsychSafetyReader,
} from "@/lib/team-assessments/psych-safety";

/** The check whose rounds show the row. */
const DYNAMICS = "team-dynamics";

/** Psych Safety scores from 1 to 5. */
const PSYCH_SAFETY_RANGE = { min: 1, max: 5 };

export type PsychSafetyState =
  | { status: "off" }
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; near: PsychSafetyNear | null };

/** Whether a round shows the row: a team round of Team dynamics. */
export function showsPsychSafety(round: Pick<AssessmentRound, "instrumentId" | "audience"> | null) {
  return round !== null && round.instrumentId === DYNAMICS && round.audience === "team";
}

/** The Psych Safety round near `round`'s day, loading Psych Safety's module only when it applies. */
export function usePsychSafetyNear(round: AssessmentRound | null): PsychSafetyState {
  const applies = showsPsychSafety(round);
  const logs = useWorkspaceStore((s) => s.psychSafetyLogs);
  const [reader, setReader] = useState<PsychSafetyReader | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!applies || reader) return;
    let alive = true;
    import("@/lib/psych-safety/instrument")
      .then((m) => {
        if (alive) setReader({ roundsOf: m.roundsOf, roundResult: m.roundResult });
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [applies, reader]);
  const date = round?.date ?? "";
  return useMemo((): PsychSafetyState => {
    if (!applies) return { status: "off" };
    if (!reader) return { status: failed ? "failed" : "loading" };
    return { status: "ready", near: psychSafetyNear(logs, date, reader) };
  }, [applies, reader, failed, logs, date]);
}

/** The row's line for the export, or null when there is none to give. */
export function psychSafetyNote(state: PsychSafetyState): string | null {
  return state.status === "ready" && state.near ? psychSafetyLine(state.near) : null;
}

const LINK_CLASS = `font-medium text-accent underline underline-offset-2 ${TOUCH_LINK}`;

export function PsychSafetyRow({ state }: { state: PsychSafetyState }) {
  if (state.status === "off" || state.status === "loading") return null;
  return (
    <section
      aria-label="Psychological safety"
      className="min-w-0 rounded-lg border border-border bg-card px-3 py-2 text-sm text-text"
      data-testid="psych-safety-row"
    >
      {state.status === "failed" ? (
        <p className="text-sub">Couldn&apos;t read Psych Safety&apos;s rounds.</p>
      ) : state.near ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4">
          <p className="min-w-0 break-words">
            Psychological safety, from{" "}
            <Link href="/psych-safety" className={LINK_CLASS}>
              Psych Safety
            </Link>
            : {scoreText(state.near.score)} of 5 ({state.near.name}, {dayText(state.near.date)})
          </p>
          <ScoreTrack
            score={state.near.score}
            range={PSYCH_SAFETY_RANGE}
            className="my-1 min-w-32 max-w-56 flex-1"
          />
        </div>
      ) : (
        <p className="break-words">
          {PSYCH_SAFETY_MISSING}{" "}
          <Link href="/psych-safety" className={LINK_CLASS}>
            Run one in Psych Safety
          </Link>
          .
        </p>
      )}
    </section>
  );
}
