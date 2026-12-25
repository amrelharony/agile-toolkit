/**
 * Scrum Master Growth's data-aware next steps (the tools plan's P3.5), in
 * order:
 *   1. a step in Doing past its due day: finish it or move it;
 *   2. the latest audit, 60 days old or less, has No or Partly lines that
 *      haven't gone to the retro: take them there;
 *   3. the latest check is 90 days old or more: take it again;
 *   4. a check and no open step: pick a step for the lowest area.
 *
 * Every row goes through the tool's readers (`roundsFor`, `readAudits`,
 * `readSteps`), and example rows never count. A line counts as sent only
 * while its retro card is still on a board, so one deleted there can be
 * sent again. The check's areas come from `sm-competency`, imported here
 * statically: this module loads only with its rule (lib/tools/next-steps.ts
 * calls it through a lazy rule), never with a page. Pure: no store, no
 * React, no "use client" module.
 */

import { instrument as smCompetency } from "@/lib/assessments/instruments/sm-competency";
import { roundsFor } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import {
  SM_COMPETENCY_ID,
  SM_GROWTH_TOOL,
  daysBetween,
  dayText,
  isOpenStep,
  readAudits,
  readSteps,
  retroCardIds,
  sentToRetro,
} from "./model";

/** What the rule reads from the workspace. */
export interface SmGrowthStepsInput {
  rounds: Workspace["assessmentRounds"];
  audits: Workspace["smAudits"];
  steps: Workspace["smGrowthSteps"];
  boards: Workspace["retroBoards"];
}

/** An audit this recent is worth taking to the retro. */
export const AUDIT_FRESH_DAYS = 60;
/** A check this old is due again. */
export const CHECK_AGAIN_DAYS = 90;

/** A step's text in a label, kept short. */
const LABEL_TEXT_MAX = 60;

/** Its next steps, given today (YYYY-MM-DD). */
export function smGrowthNextSteps(s: SmGrowthStepsInput, today: string): NextStep[] {
  const checks = roundsFor(s.rounds, SM_GROWTH_TOOL, SM_COMPETENCY_ID, "self").filter(
    (r) => !isExampleId(r.id)
  );
  const audits = readAudits(s.audits).filter((a) => !isExampleId(a.id));
  const steps = readSteps(s.steps).filter((x) => !isExampleId(x.id));
  const out: NextStep[] = [];

  // 1. A step in Doing whose due day has passed (the most overdue first).
  const overdue = steps
    .filter((x) => x.status === "doing" && x.due !== undefined && x.due < today)
    .sort((a, b) => (a.due as string).localeCompare(b.due as string))[0];
  if (overdue) {
    out.push({
      id: "sm-growth-overdue",
      label: `Finish or move "${cutText(overdue.text, LABEL_TEXT_MAX)}"`,
      detail: `It was due on ${dayText(overdue.due as string)}.`,
      href: `/sm-growth?step=${encodeURIComponent(overdue.id)}`,
    });
  }

  // 2. The latest audit's No and Partly lines that haven't reached the retro.
  const audit = audits[audits.length - 1];
  if (audit) {
    const age = daysBetween(audit.day, today);
    const cards = retroCardIds(s.boards);
    const unsent = audit.lines.filter(
      (l) => (l.answer === "no" || l.answer === "partly") && !sentToRetro(l, cards)
    ).length;
    if (age >= 0 && age <= AUDIT_FRESH_DAYS && unsent > 0) {
      out.push({
        id: "sm-growth-audit-lines",
        label: `Take ${unsent} audit ${unsent === 1 ? "line" : "lines"} to the retro`,
        detail: `From your Scrum audit of ${dayText(audit.day)}.`,
        href: `/sm-growth?round=${encodeURIComponent(audit.id)}`,
      });
    }
  }

  const latest = checks[checks.length - 1];
  if (!latest) return out;

  // 3. The latest check is old.
  if (daysBetween(latest.date, today) >= CHECK_AGAIN_DAYS) {
    out.push({
      id: "sm-growth-check-again",
      label: "Take your growth check again",
      detail: `Your last check was on ${dayText(latest.date)}.`,
      href: "/sm-growth?tab=check",
    });
  }

  // 4. A check, and nothing open on the plan: the lowest area is a place to start.
  if (!steps.some(isOpenStep)) {
    const score = scoreRound(smCompetency, latest);
    const scored = score.dimensions
      .filter((d) => d.score !== null)
      .sort((a, b) => (a.score as number) - (b.score as number));
    const [lowest] = scored;
    if (lowest) {
      const ties = scored.filter((d) => d.score === lowest.score).length;
      const allTie = ties > 1 && ties === scored.length;
      out.push({
        id: "sm-growth-pick-step",
        label: allTie ? "Pick a step for your plan" : `Pick a step for ${lowest.label}`,
        detail: allTie
          ? "Every area scores the same in your latest check, and your plan has no open step."
          : `It's ${ties > 1 ? "one of the lowest areas" : "the lowest area"} in your latest check, and your plan has no open step.`,
        href: "/sm-growth?tab=plan",
      });
    }
  }
  return out;
}
