/**
 * Scrum Guide & Patterns's data-aware next steps (lib/tools/next-steps.ts
 * calls `scrumGuideNextSteps` through a lazy rule, with today). Pure: no
 * store, no React, no "use client" module. Example marks never count.
 *
 *   1. scrum-guide-look-back: a pattern "trying" for LOOK_BACK_DAYS (28) days
 *      or more, with no look back on or after its 28th day.
 *   2. scrum-guide-adopt: a "trying" pattern whose Retro Actions card is done.
 *
 * At most one step of each kind, the longest-tried pattern first.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isActionDone } from "@/lib/retro/actions";
import {
  LOOK_BACK_DAYS,
  daysBetween,
  findPatternLog,
  patternName,
  realMarks,
  retroCardOf,
  retroLinkOf,
} from "./model";

/** What the rule reads from the workspace. */
export interface ScrumGuideStepsInput {
  logs: Workspace["scrumPatternLogs"];
  boards: Workspace["retroBoards"];
}

const href = (patternId: string) => `/scrum-guide?pattern=${encodeURIComponent(patternId)}`;

/** Its next steps, given today (YYYY-MM-DD). */
export function scrumGuideNextSteps(s: ScrumGuideStepsInput, today: string): NextStep[] {
  const trying = realMarks(findPatternLog(s.logs))
    .filter((m) => m.status === "trying")
    .sort((a, b) => a.since.localeCompare(b.since));
  const steps: NextStep[] = [];

  const due = trying.find((m) => {
    const tried = daysBetween(m.since, today);
    if (tried < LOOK_BACK_DAYS) return false;
    // A look back on or after the 28th day settles it.
    return !m.reviewedAt || daysBetween(m.since, m.reviewedAt) < LOOK_BACK_DAYS;
  });
  if (due) {
    steps.push({
      id: "scrum-guide-look-back",
      label: `Look back at ${patternName(due.patternId)}: keep it or drop it?`,
      detail: `The team has tried it for ${daysBetween(due.since, today)} days.`,
      href: href(due.patternId),
    });
  }

  const done = trying.find((m) => {
    const card = retroCardOf(retroLinkOf(m), s.boards);
    return card ? isActionDone(card) : false;
  });
  if (done) {
    steps.push({
      id: "scrum-guide-adopt",
      label: `Mark ${patternName(done.patternId)} as one you use`,
      detail: "Its retro action is done.",
      href: href(done.patternId),
    });
  }
  return steps;
}
