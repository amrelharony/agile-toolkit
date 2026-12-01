/**
 * The Hiring Kit's debrief maths (the tools plan's phase 3, P3.6 chain C2),
 * over one candidate's submitted scorecards and the plan as it is now:
 *
 * - `debriefGate`: the debrief opens once every interviewer on the stages
 *   the candidate went through has submitted (the stage's interviewers, and
 *   anyone with a draft for it); until then it names who hasn't, for "Open
 *   the debrief anyway".
 * - `debriefOf`: per competency, each interviewer's mean, the panel mean
 *   (the mean of the interviewers' means, so each counts once), the spread
 *   ("Talk about this first" at 2 points or more apart) and the evidence
 *   notes; and the weighted evidence over the competencies scored.
 * - `compareRows`: the candidates of a plan whose debrief has opened or who
 *   have a decision, with the panel mean per competency and the weighted
 *   evidence. Never a rank: the page sorts only when a column is clicked.
 *
 * Only submitted scorecards count, on a stage the plan still has, and only
 * scores of questions the plan still has; "Not asked" is no score. Pure and
 * server-safe.
 */

import type { HiringCompetency, HiringPlan } from "@/lib/stores/workspace-types";
import {
  interviewerKey,
  isScore,
  questionNumbers,
  type CandidateScore,
  type HiringCandidate,
  type HiringScorecard,
} from "./model";

/** How far apart (in points) interviewers' means are before the panel should talk about it first. */
export const SPREAD_TO_TALK = 2;

export interface DebriefGate {
  /** Whether everyone on the stages the candidate went through has submitted. */
  open: boolean;
  /** How many scorecards count (submitted, on a stage the plan has). */
  submitted: number;
  /** Who hasn't submitted, by stage, in the plan's order. */
  missing: { interviewer: string; stage: string }[];
}

const onPlanStages = (c: HiringCandidate, plan: HiringPlan) => {
  const stages = new Set(plan.stages.map((s) => s.id));
  return c.scorecards.filter((s) => stages.has(s.stageId));
};

/** Whether the debrief can open by itself, and who it waits for. */
export function debriefGate(c: HiringCandidate, plan: HiringPlan): DebriefGate {
  const cards = onPlanStages(c, plan);
  const submitted = cards.filter((s) => s.submittedAt);
  const missing: DebriefGate["missing"] = [];
  for (const stage of plan.stages) {
    const here = cards.filter((s) => s.stageId === stage.id);
    if (here.length === 0) continue;
    const done = new Set(
      here.filter((s) => s.submittedAt).map((s) => interviewerKey(s.interviewer))
    );
    const expected = new Map<string, string>();
    for (const name of [...stage.interviewers, ...here.map((s) => s.interviewer)]) {
      const key = interviewerKey(name);
      if (key && !expected.has(key)) expected.set(key, name);
    }
    expected.forEach((name, key) => {
      if (!done.has(key)) missing.push({ interviewer: name, stage: stage.name });
    });
  }
  return {
    open: submitted.length > 0 && missing.length === 0,
    submitted: submitted.length,
    missing,
  };
}

export interface InterviewerMean {
  interviewer: string;
  mean: number;
  /** How many of this competency's questions they scored. */
  scored: number;
  /** One of their scorecards was changed after it was submitted. */
  edited: boolean;
}

export interface EvidenceNote {
  /** The scorecard it came from: with questionId, the note's own key (a question can sit in two stages). */
  cardId: string;
  /** That scorecard's stage. */
  stageId: string;
  interviewer: string;
  questionId: string;
  /** The question's number in the plan. */
  number: number;
  /** The score it backs, or null for Not asked. */
  score: CandidateScore | null;
  note: string;
}

export interface CompetencyDebrief {
  competency: HiringCompetency;
  /** Interviewers who scored this competency, in the order they first submitted. */
  interviewers: InterviewerMean[];
  /** The mean of the interviewers' means; null when nobody scored it. */
  panel: number | null;
  /** The highest interviewer mean minus the lowest, to millionths of a point (0 with fewer than two). */
  spread: number;
  talkFirst: boolean;
  notes: EvidenceNote[];
}

export interface WeightedEvidence {
  /** The weighted mean of the panel means (weights 1–3) over the competencies scored; null when none. */
  value: number | null;
  /** Competencies with a panel mean. */
  scored: number;
  /** Competencies in the plan. */
  of: number;
}

export interface Debrief {
  /** "Talk about this first" ones first (furthest apart first), then the plan's order. */
  competencies: CompetencyDebrief[];
  weighted: WeightedEvidence;
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * A spread rounded to millionths of a point, so floating-point error never
 * moves it across SPREAD_TO_TALK (11/3 − 5/3 is 1.9999999999999998 in
 * JavaScript, though the page shows 3.7 and 1.7) or reorders two equal ones.
 */
const points = (n: number) => Math.round(n * 1e6) / 1e6;

/** The submitted scorecards that count, oldest submission first. */
function counted(c: HiringCandidate, plan: HiringPlan): HiringScorecard[] {
  return onPlanStages(c, plan)
    .filter((s) => s.submittedAt)
    .sort((a, b) => Date.parse(a.submittedAt!) - Date.parse(b.submittedAt!));
}

/** The weighted evidence over a debrief's competencies. */
export function weightedEvidence(
  competencies: readonly CompetencyDebrief[],
  of: number
): WeightedEvidence {
  let sum = 0;
  let weights = 0;
  let scored = 0;
  for (const c of competencies) {
    if (c.panel === null) continue;
    sum += c.panel * c.competency.weight;
    weights += c.competency.weight;
    scored++;
  }
  return { value: weights > 0 ? sum / weights : null, scored, of };
}

/** The debrief for one candidate against the plan as it is now. */
export function debriefOf(c: HiringCandidate, plan: HiringPlan): Debrief {
  const cards = counted(c, plan);
  const numbers = questionNumbers(plan);
  const rows = plan.competencies.map((competency, order) => {
    const byInterviewer = new Map<string, InterviewerMean & { scores: number[] }>();
    const notes: EvidenceNote[] = [];
    for (const card of cards) {
      const key = interviewerKey(card.interviewer);
      for (const q of plan.questions) {
        if (q.competencyId !== competency.id) continue;
        const has = q.id in card.scores;
        const score = has ? card.scores[q.id] : undefined;
        if (isScore(score)) {
          const row = byInterviewer.get(key) ?? {
            interviewer: card.interviewer,
            mean: 0,
            scored: 0,
            edited: false,
            scores: [],
          };
          row.scores.push(score);
          row.edited = row.edited || card.editedAfterSubmit === true;
          byInterviewer.set(key, row);
        }
        const note = card.evidence[q.id];
        if (note && has) {
          notes.push({
            cardId: card.id,
            stageId: card.stageId,
            interviewer: card.interviewer,
            questionId: q.id,
            number: numbers.get(q.id) ?? 0,
            score: isScore(score) ? score : null,
            note,
          });
        }
      }
    }
    const interviewers: InterviewerMean[] = Array.from(byInterviewer.values()).map(
      ({ scores, ...row }) => ({ ...row, mean: mean(scores), scored: scores.length })
    );
    const means = interviewers.map((i) => i.mean);
    const spread = means.length >= 2 ? points(Math.max(...means) - Math.min(...means)) : 0;
    return {
      order,
      row: {
        competency,
        interviewers,
        panel: means.length > 0 ? mean(means) : null,
        spread,
        talkFirst: means.length >= 2 && spread >= SPREAD_TO_TALK,
        notes: notes.sort((a, b) => a.number - b.number),
      } satisfies CompetencyDebrief,
    };
  });
  const ordered = [...rows]
    .sort((a, b) => {
      if (a.row.talkFirst !== b.row.talkFirst) return a.row.talkFirst ? -1 : 1;
      if (a.row.talkFirst && a.row.spread !== b.row.spread) return b.row.spread - a.row.spread;
      return a.order - b.order;
    })
    .map((r) => r.row);
  return {
    competencies: ordered,
    weighted: weightedEvidence(ordered, plan.competencies.length),
  };
}

/** A mean as the debrief shows it: one decimal ("2.5"). */
export const meanText = (n: number): string => n.toFixed(1);

export interface CompareRow {
  candidate: HiringCandidate;
  /** The panel mean by competency id; null where nobody scored it. */
  panel: Record<string, number | null>;
  weighted: WeightedEvidence;
}

/** The candidates Compare shows: debrief opened or a decision recorded, in the order they were added. */
export function compareRows(
  candidates: readonly HiringCandidate[],
  plan: HiringPlan
): CompareRow[] {
  return candidates
    .filter((c) => c.planId === plan.id && (c.debriefOpenedAt || c.decision))
    .map((candidate) => {
      const d = debriefOf(candidate, plan);
      const panel: Record<string, number | null> = {};
      for (const row of d.competencies) panel[row.competency.id] = row.panel;
      return { candidate, panel, weighted: d.weighted };
    });
}
