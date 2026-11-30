"use client";

/**
 * A saved round, read: the group's totals (the engine's results, a radar
 * from 3 scored dimensions, bands in words, a statement fewer than 5
 * answered shown as withheld), the own view beside the group's, the
 * trend over your own rounds of the same check (rounds about you only),
 * the summary and things to try (Ask Amr for a summary, or Suggest
 * without AI, kept with Undo; nothing is sent to another tool), what
 * you'll try (kept with your notes, never in the round), and "We've told
 * the group".
 */

import { useMemo } from "react";
import { Megaphone } from "lucide-react";
import { AssessmentTrend } from "@/components/assessments/assessment-trend";
import { AssessmentResults } from "@/components/assessments/results";
import { RoundCompare } from "@/components/assessments/round-compare";
import { AssessmentSummaryPanel } from "@/components/assessments/summary-panel";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { isExampleId } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { feedbackStudioSummaryTask } from "@/lib/ai/tasks/feedback-studio.lite";
import { roundsFor } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { FEEDBACK_LIMITS, type FeedbackAsk } from "@/lib/feedback-studio/state";
import { FEEDBACK_SETUP_LINES } from "@/lib/site/feedback-disclosure";
import type { AssessmentRound, AssessmentSummary } from "@/lib/stores/workspace-types";
import { dayLabel, localDay } from "./markdown";

export interface AskReadProps {
  ask: FeedbackAsk;
  instrument: AssessmentInstrument;
  others: AssessmentRound;
  own: AssessmentRound | null;
  /** Every saved round (raw), for the trend and the round before. */
  rounds: readonly unknown[];
  onSummary: (
    round: AssessmentRound,
    next: AssessmentSummary | null,
    kept: number
  ) => (() => void) | false;
  onPlan: (text: string) => void;
  onShared: () => void;
}

export function AskRead({
  ask,
  instrument,
  others,
  own,
  rounds,
  onSummary,
  onPlan,
  onShared,
}: AskReadProps) {
  const score = useMemo(() => scoreRound(instrument, others), [instrument, others]);
  const mine = useMemo(() => (own ? scoreRound(instrument, own) : null), [instrument, own]);
  const ownLabel = ask.about === "me" ? "Your own view" : `${ask.subject}'s own view`;
  const example = isExampleId(ask.id);

  // Rounds about you on the same check, examples kept apart from real ones.
  const yours = useMemo(
    () =>
      ask.about === "me"
        ? roundsFor(rounds, "feedback-studio", instrument.id, "team").filter(
            (r) => isExampleId(r.id) === example
          )
        : [],
    [ask.about, rounds, instrument.id, example]
  );
  const before = useMemo(() => {
    const at = yours.findIndex((r) => r.id === others.id);
    const prev = at > 0 ? yours[at - 1] : null;
    return prev ? scoreRound(instrument, prev) : null;
  }, [yours, others.id, instrument]);

  return (
    <div className="min-w-0 space-y-4">
      {others.responses > ask.invited && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-text">
          {FEEDBACK_SETUP_LINES.answeredTwice
            .replace("{responses}", String(others.responses))
            .replace("{invited}", String(ask.invited))}
        </p>
      )}

      <AssessmentResults
        instrument={instrument}
        score={score}
        label="The group"
        compare={mine ? { score: mine, label: ownLabel } : null}
      />

      {mine && (
        <RoundCompare
          from={{ score: mine, label: ownLabel }}
          to={{ score, label: "The group" }}
          notableWord="Views differ"
        />
      )}

      {ask.about === "me" && (
        <AssessmentTrend instrument={instrument} rounds={yours} label="Your rounds over time" />
      )}

      <AssessmentSummaryPanel
        toolId="feedback-studio"
        task={feedbackStudioSummaryTask}
        instrument={instrument}
        round={others}
        score={score}
        previous={before}
        onAccept={(next, added) => onSummary(others, next, added.length)}
        onRemove={(next) => onSummary(others, next, 0)}
      />

      <div className="space-y-1.5">
        <label htmlFor={`plan-${ask.id}`} className="text-sm font-medium text-text">
          What you&apos;ll try
        </label>
        <BlurTextarea
          id={`plan-${ask.id}`}
          value={ask.plan ?? ""}
          onCommit={(text) => onPlan(text)}
          rows={3}
          maxLength={FEEDBACK_LIMITS.plan}
          placeholder="e.g. Share why each priority changed"
        />
      </div>

      {ask.about === "me" &&
        (ask.sharedAt ? (
          <p className="text-sm text-sub">Told the group on {dayLabel(localDay(ask.sharedAt))}.</p>
        ) : (
          <Button type="button" variant="outline" onClick={onShared}>
            <Megaphone aria-hidden="true" />
            We&apos;ve told the group
          </Button>
        ))}
    </div>
  );
}
