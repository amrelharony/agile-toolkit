/**
 * The Hiring Kit's data-aware next steps (lib/tools/next-steps.ts calls
 * `hiringSteps` through a lazy rule, so this module loads with the page
 * that asks, never with the table). It reads the workspace's plans only,
 * through the kit's reader; example plans never count, and candidates are
 * never read. Open plans only, the one changed most recently first; each
 * rule speaks for the first plan it fits:
 *
 *   1. hiring-questions: a competency no question asks about yet;
 *   2. hiring-check: questions that ask about something that isn't the work;
 *   3. hiring-stages: questions but no stage, or a stage with no interviewer.
 *
 * Pure: no store, no React, no "use client" module.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import {
  competenciesWithoutQuestions,
  readHiringPlans,
  unfairLine,
  unfairQuestions,
} from "./model";

/** What the rule reads from the workspace. */
export interface HiringStepsInput {
  plans: Workspace["hiringPlans"];
}

const planHref = (id: string) => `/hiring-kit?plan=${encodeURIComponent(id)}`;

/** Its next steps, in the rules' order, at most one each. */
export function hiringSteps(s: HiringStepsInput): NextStep[] {
  const open = readHiringPlans(s.plans)
    .filter((p) => p.status === "open" && !isExampleId(p.id))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  const steps: NextStep[] = [];

  for (const plan of open) {
    const [first] = competenciesWithoutQuestions(plan);
    if (!first) continue;
    steps.push({
      id: "hiring-questions",
      label: `Add questions for ${first.name}`,
      detail: `${plan.role} has no question about it yet.`,
      href: planHref(plan.id),
    });
    break;
  }

  for (const plan of open) {
    const unfair = unfairQuestions(plan).length;
    if (unfair === 0) continue;
    steps.push({
      id: "hiring-check",
      label: `Check ${plan.role}'s questions`,
      detail: unfairLine(unfair),
      href: planHref(plan.id),
    });
    break;
  }

  for (const plan of open) {
    const unstaged =
      plan.questions.length > 0 &&
      (plan.stages.length === 0 || plan.stages.some((st) => st.interviewers.length === 0));
    if (!unstaged) continue;
    steps.push({
      id: "hiring-stages",
      label: "Set up the interview stages",
      detail: `${plan.role} has questions but no stage, or a stage with no interviewer.`,
      href: planHref(plan.id),
    });
    break;
  }

  return steps;
}
