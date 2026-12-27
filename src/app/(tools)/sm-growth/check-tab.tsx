"use client";

/**
 * My check: the Scrum Master self-check (the assessment engine's
 * `sm-competency`, answered alone through the run panel's self way) and
 * its results: the radar with the check before it dashed, the bands as
 * words, the change since then, the summary (Ask Amr for a summary, or
 * Suggest without AI) whose kept focus lines join the growth plan as
 * steps, the checks over time, and links to how others see your work.
 *
 * The page adds what the panel leaves to a tool: the day (today by
 * default, never in the future) and the name ("Round N"). Every write goes
 * through the store with Undo under its own toast id.
 */

import { useId, useMemo, useState, type Ref } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/motion/transition-link";
import { Radar, ScanHeart, Trash2 } from "lucide-react";
import { AssessmentResults } from "@/components/assessments/results";
import { AssessmentTrend } from "@/components/assessments/assessment-trend";
import { AssessmentRunPanel } from "@/components/assessments/run-panel";
import { RoundCompare } from "@/components/assessments/round-compare";
import type { SummaryAdded } from "@/components/assessments/summary-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { part } from "@/components/shared/page-part";
import { SectionCard } from "@/components/shared/section-card";
import { LoadExampleButton } from "@/components/tool-frame/example-data";
import { Button } from "@/components/ui/button";
import { smGrowthSummaryTask } from "@/lib/ai/tasks/sm-growth.lite";
import {
  defaultRoundName,
  newAssessmentRoundId,
  type AssessmentRoundDraft,
} from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { getToolById } from "@/lib/constants/tools";
import { SM_GROWTH_ACTIONS } from "@/lib/history/event-actions";
import { AMR_SURVEY } from "@/lib/mascot/pictures/survey";
import {
  GROWTH_PLAN_FULL,
  SM_GROWTH_TOOL,
  SM_OPEN_STEPS_MAX,
  SM_STEP_TEXT_MAX,
  dayText,
  isOnPlan,
  newStepId,
  openStepCount,
  pastDayProblem,
  readSteps,
  withoutExamples,
} from "@/lib/sm-growth/model";
import type {
  AssessmentRound,
  AssessmentSummary,
  HandoffLink,
  SmGrowthStep,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { exampleId, isExampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";
import { undoable } from "@/lib/utils/undoable";
import { DayField } from "../health-check/day-field";
import { SELECT_CLASS } from "./fields";
import { SM_TOAST_IDS, fits, patchRound, storedRound, ws } from "./writes";

/** The summary panel (and the AI kit with it) loads when a check first shows one. */
const AssessmentSummaryPanel = dynamic(
  part(() =>
    import("@/components/assessments/summary-panel").then((m) => m.AssessmentSummaryPanel)
  ),
  { loading: () => <p className="text-sm text-sub">Loading the summary…</p> }
);

/** The empty state's words. */
export const NO_CHECK_YET = "No check yet. Rate yourself in eight areas, or load an example.";

/**
 * Said when a keep's focus lines would pass the plan's open steps: the keep
 * is refused whole, the summary with it, so it says so and how to go on.
 */
export function planFullRefusal(withSummary: boolean): string {
  const said = `Nothing was kept: your plan keeps ${SM_OPEN_STEPS_MAX} open steps at most.`;
  return withSummary
    ? `${said} Keep the summary on its own, or finish or drop a step first.`
    : `${said} ${GROWTH_PLAN_FULL}`;
}

/**
 * Which way a kept focus line was suggested, for its step: the line's own
 * source, which the summary panel gives for each kept line (so a line kept
 * on its own under a summary kept earlier is labelled by this keep's way,
 * not the earlier summary's); else the summary's when this keep wrote the
 * summary. With neither it claims no way: "own", which the plan shows with
 * no "Suggested by" note.
 */
export function keptLineSource(
  line: object,
  keptSummarySource: AssessmentSummary["source"] | null
): SmGrowthStep["source"] {
  if ("source" in line && (line.source === "ai" || line.source === "fallback")) return line.source;
  return keptSummarySource ?? "own";
}

type Log = (action: string, payload: Record<string, unknown>) => void;

export interface CheckTabProps {
  instrument: AssessmentInstrument | null;
  status: "loading" | "ready" | "failed";
  retry?: () => void;
  /** The tool's checks, oldest first (`roundsFor`). */
  checks: readonly AssessmentRound[];
  /** The check shown; the newest when null or gone. */
  shownId: string | null;
  onShow: (id: string | null) => void;
  /** Local YYYY-MM-DD ("" while prerendering). */
  today: string;
  log: Log;
  onLoadExample: () => void;
  /** The results' heading, focused after a save. */
  resultsRef: Ref<HTMLSpanElement>;
  /** The check picker, focused after a delete while checks are left. */
  pickerRef: Ref<HTMLSelectElement>;
  /** The empty state, focused after the last check goes. */
  emptyRef: Ref<HTMLDivElement>;
  onSaved: () => void;
  onDeleted: (left: number) => void;
}

/** A check in the picker: its name and day. */
const checkOption = (r: AssessmentRound) =>
  `${r.name} · ${dayText(r.date)}${isExampleId(r.id) ? " (example)" : ""}`;

export function CheckTab({
  instrument,
  status,
  retry,
  checks,
  shownId,
  onShow,
  today,
  log,
  onLoadExample,
  resultsRef,
  pickerRef,
  emptyRef,
  onSaved,
  onDeleted,
}: CheckTabProps) {
  const pickId = useId();
  const [day, setDay] = useState("");
  const [dayProblem, setDayProblem] = useState<string | null>(null);
  const [summaryProblem, setSummaryProblem] = useState<string | null>(null);

  const shown =
    (shownId ? checks.find((r) => r.id === shownId) : undefined) ??
    checks[checks.length - 1] ??
    null;
  // A refused keep is about the check shown: another check shown drops it, as
  // the summary panel drops its suggestions, so it never sits under another.
  const shownKey = shown?.id ?? null;
  const [problemFor, setProblemFor] = useState(shownKey);
  if (problemFor !== shownKey) {
    setProblemFor(shownKey);
    setSummaryProblem(null);
  }
  const before = shown ? (checks[checks.indexOf(shown) - 1] ?? null) : null;
  const score = useMemo(
    () => (instrument && shown ? scoreRound(instrument, shown) : null),
    [instrument, shown]
  );
  const previous = useMemo(
    () => (instrument && before ? scoreRound(instrument, before) : null),
    [instrument, before]
  );
  const scored = score !== null && score.dimensions.some((d) => d.score !== null);

  /* ── Writes ───────────────────────────────────────────────────────── */

  const saveCheck = (draft: AssessmentRoundDraft): (() => void) | false => {
    const now = todayLocalISO();
    const date = day || now;
    const problem = pastDayProblem(date, now);
    if (problem) {
      setDayProblem(problem);
      return false;
    }
    const at = new Date().toISOString();
    const row: AssessmentRound = {
      ...draft,
      id: newAssessmentRoundId(),
      toolId: SM_GROWTH_TOOL,
      // The example's checks aren't counted: the first own check is Round 1.
      name: defaultRoundName(
        withoutExamples(ws().assessmentRounds),
        SM_GROWTH_TOOL,
        draft.instrumentId
      ),
      date,
      createdAt: at,
      updatedAt: at,
    };
    if (!fits(row)) return false;
    ws().upsertAssessmentRound(row);
    // Ids and counts only: never the answers.
    log(SM_GROWTH_ACTIONS.CHECK_SAVED, { roundId: row.id, items: Object.keys(row.counts).length });
    onShow(row.id);
    setDay("");
    onSaved();
    return () => ws().removeAssessmentRound(row.id);
  };

  const remove = () => {
    if (!shown) return;
    const removed = storedRound(shown.id);
    if (!removed) return;
    const left = checks.length - 1;
    undoable({
      label: `Deleted ${shown.name}`,
      id: SM_TOAST_IDS.checkDeleted,
      apply: () => ws().removeAssessmentRound(removed.id),
      revert: () => {
        if (!storedRound(removed.id)) ws().upsertAssessmentRound(removed);
      },
    });
    if (!isExampleId(removed.id)) log(SM_GROWTH_ACTIONS.CHECK_REMOVED, { roundId: removed.id });
    onShow(null);
    onDeleted(left);
  };

  /** Writes the round's summary (null: none) and returns Undo, or false when nothing was written. */
  const setSummary = (round: AssessmentRound, next: AssessmentSummary | null) => {
    const prior = patchRound(round.id, (r) => {
      const { summary, ...rest } = r;
      void summary;
      return next ? { ...rest, summary: next } : rest;
    });
    if (!prior) return false;
    return () => {
      const current = storedRound(round.id);
      if (!current) return;
      const { summary, ...rest } = current;
      void summary;
      ws().upsertAssessmentRound(prior.summary ? { ...rest, summary: prior.summary } : rest);
    };
  };

  /**
   * Keeps the summary and puts each kept focus line on the plan as a step,
   * in one write with one Undo. A focus line already on the plan isn't
   * added again; a plan that can't take the new steps keeps nothing.
   */
  const onAccept = (round: AssessmentRound, next: AssessmentSummary, added: SummaryAdded[]) => {
    if (!instrument) return false;
    const fresh = readSteps(ws().smGrowthSteps);
    const at = new Date().toISOString();
    const example = isExampleId(round.id);
    // `next.source` is this keep's only when the keep holds the summary paragraph.
    const keptSummary = added.some((a) => a.kind === "summary") ? next.source : null;
    const newSteps: SmGrowthStep[] = [];
    for (const a of added) {
      if (a.kind !== "focus") continue;
      const area = a.focus.dimensionId;
      if (!instrument.dimensions.some((d) => d.id === area)) continue;
      const text = cutText(a.focus.text.trim(), SM_STEP_TEXT_MAX);
      if (!text || isOnPlan([...fresh, ...newSteps], area, text)) continue;
      // A step from an example check is example data too, cleared with it.
      const id = example ? exampleId(newStepId()) : newStepId();
      newSteps.push({
        id,
        area,
        text,
        source: keptLineSource(a, keptSummary),
        status: "todo",
        roundId: round.id,
        createdAt: at,
        updatedAt: at,
      });
    }
    const real = newSteps.filter((s) => !isExampleId(s.id)).length;
    if (real > 0 && openStepCount(fresh) + real > SM_OPEN_STEPS_MAX) {
      setSummaryProblem(planFullRefusal(keptSummary !== null));
      return false;
    }
    const undoSummary = setSummary(round, next);
    if (undoSummary === false) return false;
    for (const s of newSteps) ws().upsertSmGrowthStep(s);
    for (const s of newSteps) {
      if (!isExampleId(s.id)) {
        log(SM_GROWTH_ACTIONS.STEP_ADDED, { stepId: s.id, area: s.area, source: s.source });
      }
    }
    setSummaryProblem(null);
    return () => {
      undoSummary();
      for (const s of newSteps) ws().removeSmGrowthStep(s.id);
    };
  };

  const onFocusLinks = (
    round: AssessmentRound,
    dimensionId: string,
    update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
  ) => {
    patchRound(round.id, (r) =>
      r.summary
        ? {
            ...r,
            summary: {
              ...r.summary,
              focus: r.summary.focus.map((f) =>
                f.dimensionId === dimensionId ? { ...f, sentTo: update(f.sentTo) } : f
              ),
            },
          }
        : r
    );
  };

  /* ── Render ───────────────────────────────────────────────────────── */

  const feedback = getToolById("feedback-studio");
  const coaching = getToolById("coaching-studio");
  const newestFirst = [...checks].reverse();

  return (
    <div className="min-w-0 space-y-6">
      {checks.length === 0 && (
        <div ref={emptyRef} tabIndex={-1} className="outline-none">
          <EmptyState
            picture={AMR_SURVEY}
            icon={ScanHeart}
            action={<LoadExampleButton onLoad={onLoadExample} />}
          >
            {NO_CHECK_YET}
          </EmptyState>
        </div>
      )}

      {shown && (
        <SectionCard
          title={
            <span ref={resultsRef} tabIndex={-1} className="outline-none">
              Your check
            </span>
          }
          icon={Radar}
          titleSize="lg"
          contentClassName="space-y-5"
        >
          {checks.length > 1 && (
            <div className="flex min-w-0 flex-col gap-1">
              <label htmlFor={pickId} className="text-xs font-medium text-sub">
                Check
              </label>
              <select
                id={pickId}
                ref={pickerRef}
                value={shown.id}
                onChange={(e) => onShow(e.target.value)}
                className={SELECT_CLASS}
              >
                {newestFirst.map((r) => (
                  <option key={r.id} value={r.id}>
                    {checkOption(r)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <p className="text-sm text-sub">
            {shown.name}, {dayText(shown.date)}
            {isExampleId(shown.id) ? " (example)" : ""}
          </p>

          {!instrument || !score ? (
            <p role="status" className="text-sm text-sub">
              Loading the check…
            </p>
          ) : (
            <>
              <AssessmentResults
                instrument={instrument}
                score={score}
                label={shown.name}
                compare={before && previous ? { score: previous, label: before.name } : null}
                self
              />
              {before && previous && (
                <section aria-label="Since your last check" className="min-w-0 space-y-2">
                  <h3 className="text-sm font-semibold text-text">Since your last check</h3>
                  <RoundCompare
                    from={{ score: previous, label: before.name }}
                    to={{ score, label: shown.name }}
                  />
                </section>
              )}
              {scored && (
                <section aria-label="Summary" className="min-w-0 space-y-2">
                  <h3 className="text-sm font-semibold text-text">Summary</h3>
                  <p className="text-xs text-sub">
                    Each focus line you Keep goes on your growth plan as a step.
                  </p>
                  {/* A refusal is about the last keep: anything pressed in the
                      panel next (Keep, Dismiss, Ask again, Remove) clears it
                      first, and a keep refused again says so again. */}
                  <div className="min-w-0" onClickCapture={() => setSummaryProblem(null)}>
                    <AssessmentSummaryPanel
                      toolId={SM_GROWTH_TOOL}
                      task={smGrowthSummaryTask}
                      instrument={instrument}
                      round={shown}
                      score={score}
                      previous={previous}
                      onAccept={(next, added) => onAccept(shown, next, added)}
                      onRemove={(next) => setSummary(shown, next)}
                      onFocusLinksChange={(dimensionId, update) =>
                        onFocusLinks(shown, dimensionId, update)
                      }
                    />
                  </div>
                  {summaryProblem && (
                    <p role="alert" className="text-sm text-danger">
                      {summaryProblem}
                    </p>
                  )}
                </section>
              )}
              {(feedback || coaching) && (
                <section
                  aria-label="Beyond your own view"
                  className="min-w-0 space-y-1 rounded-lg border border-border bg-card p-3 text-sm text-text"
                >
                  {feedback && (
                    <p>
                      To hear how your team sees your work, run an upward round in{" "}
                      <Link href="/feedback-studio" className="text-accent underline">
                        {feedback.name}
                      </Link>
                      .
                    </p>
                  )}
                  {coaching && (
                    <p>
                      To see where your time goes across the Scrum Master stances, open the stances
                      in{" "}
                      <Link href="/coaching-studio?tab=stances" className="text-accent underline">
                        {coaching.name}
                      </Link>
                      .
                    </p>
                  )}
                </section>
              )}
              <section aria-label="Over time" className="min-w-0 space-y-2">
                <h3 className="text-sm font-semibold text-text">Over time</h3>
                <AssessmentTrend
                  instrument={instrument}
                  rounds={checks}
                  label="Your checks over time"
                />
              </section>
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="gap-1.5 text-sub"
            onClick={remove}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete this check
          </Button>
        </SectionCard>
      )}

      <SectionCard title="Rate yourself" icon={ScanHeart} contentClassName="space-y-4">
        {status === "failed" ? (
          <div className="flex flex-wrap items-center gap-2" role="alert">
            <p className="text-sm text-danger">Couldn&apos;t load the check.</p>
            {retry && (
              <Button type="button" size="sm" variant="outline" onClick={retry}>
                Try again
              </Button>
            )}
          </div>
        ) : !instrument ? (
          <p role="status" className="text-sm text-sub">
            Loading the check…
          </p>
        ) : (
          <>
            <p className="text-sm text-sub">
              {instrument.about} About {instrument.time}.
            </p>
            {today && (
              <DayField
                label="Day of this check"
                value={day || today}
                max={today}
                problem={(d) => pastDayProblem(d, today)}
                onChange={setDay}
                onProblem={setDayProblem}
              />
            )}
            <AssessmentRunPanel
              toolName="Scrum Master Growth"
              instrument={instrument}
              audience="self"
              ways={["self"]}
              onSave={saveCheck}
              selfProblem={dayProblem}
            />
          </>
        )}
      </SectionCard>
    </div>
  );
}
