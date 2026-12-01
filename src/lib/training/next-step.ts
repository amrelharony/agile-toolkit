/**
 * Training Planner's data-aware next steps (lib/tools/next-steps.ts calls
 * `trainingPlannerSteps` through a lazy rule). Example plans, example
 * members and example skills never count. In order:
 *   1. a plan whose date has passed with no session logged on or after it:
 *      log how it went;
 *   2. open questions not sent yet (or whose topic was removed since), with
 *      a community of practice to take them to;
 *   3. a skill nobody on the Team Skills Matrix can do yet (a gap, so it
 *      never repeats Skills Matrix's own "Plan pairing on …" step for a
 *      skill one person holds), with no open training pair and no plan
 *      covering it (its skill, or its title naming the skill).
 *
 * Pure: no store, no React, no "use client" module.
 */

import { realCommunities, readCommunities } from "@/lib/community/read";
import {
  SKILLS_MATRIX_ID,
  matrixColumns,
  normalizeSkillsMatrix,
  openTraining,
  realRoster,
  skillCoverage,
} from "@/lib/skills/coverage";
import type { Workspace } from "@/lib/stores/workspace-types";
import { nameKey } from "@/lib/team/names";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import {
  TRAINING_PLANNER_PATH,
  countOf,
  dayLabel,
  deliveredSince,
  liveQuestionLink,
  readPlans,
} from "./model";
import { realPlans } from "./read";

/** What the rule reads from the workspace. */
export interface TrainingPlannerStepsInput {
  plans: Workspace["trainingPlans"];
  communities: Workspace["practiceCommunities"];
  matrices: Workspace["skillsMatrices"];
  members: Workspace["teamMembers"];
}

const planHref = (id: string) => `${TRAINING_PLANNER_PATH}?plan=${encodeURIComponent(id)}`;
const quoted = (s: string) => `“${s.replace(/\s+/g, " ").trim()}”`;

/** Its next steps, given today (YYYY-MM-DD). */
export function trainingPlannerSteps(s: TrainingPlannerStepsInput, today: string): NextStep[] {
  const plans = realPlans(readPlans(s.plans));
  const steps: NextStep[] = [];

  // 1. A planned day that has passed, with nothing logged since.
  const missed = plans
    .filter((p) => p.date && today && p.date < today && !deliveredSince(p, p.date))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
  if (missed?.date) {
    steps.push({
      id: "training-log",
      label: `Log how ${quoted(missed.title)} went`,
      detail: `It was planned for ${dayLabel(missed.date)}, and no session has been logged since.`,
      href: planHref(missed.id),
    });
  }

  // 2. Open questions still to take to a community.
  if (realCommunities(readCommunities(s.communities)).length > 0) {
    const waiting = plans
      .map((p) => ({
        plan: p,
        open: (p.questions ?? []).filter((q) => !liveQuestionLink(q, s.communities)).length,
      }))
      .filter((w) => w.open > 0)
      .sort((a, b) => b.open - a.open)[0];
    if (waiting) {
      steps.push({
        id: "training-questions",
        label: `Take ${countOf(waiting.open, "open question")} to your community`,
        detail: `Raised in ${quoted(waiting.plan.title)} and not sent yet.`,
        href: planHref(waiting.plan.id),
      });
    }
  }

  // 3. A skill nobody can do yet, and no plan for it.
  const doc = normalizeSkillsMatrix((s.matrices ?? []).find((d) => d?.id === SKILLS_MATRIX_ID));
  const roster = realRoster(s.members);
  const paired = new Set(
    openTraining(doc)
      .filter((p) => !isExampleId(p.id))
      .map((p) => p.skillId)
  );
  const titles = plans.map((p) => nameKey(p.title));
  const planned = new Set(plans.flatMap((p) => (p.skillId ? [p.skillId] : [])));
  const gap = skillCoverage(doc, matrixColumns(doc, roster)).find(
    (c) =>
      c.gap &&
      !isExampleId(c.skillId) &&
      !paired.has(c.skillId) &&
      !planned.has(c.skillId) &&
      !titles.some((t) => nameKey(c.name) !== "" && t.includes(nameKey(c.name)))
  );
  if (gap) {
    steps.push({
      id: "training-gap",
      label: `Plan a session on ${gap.name}`,
      detail: `Nobody on the team can do ${gap.name} yet, and no training plan covers it.`,
      href: `${TRAINING_PLANNER_PATH}?skill=${encodeURIComponent(gap.skillId)}`,
    });
  }

  return steps;
}
