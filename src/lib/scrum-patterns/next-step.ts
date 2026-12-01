/**
 * Scrum Guide & Patterns's data-aware next steps (lib/tools/next-steps.ts
 * calls `scrumGuideNextSteps` through a lazy rule, with today). Pure: no
 * store, no React, no "use client" module. Example marks never count.
 *
 *   1. scrum-guide-look-back: a pattern "trying" for LOOK_BACK_DAYS (28) days
 *      or more, with no look back on or after its 28th day.
 *   2. scrum-guide-adopt: a "trying" pattern whose Retro Actions card is done,
 *      or a copy of it carried onto a later retro is (as Retro Actions'
 *      follow-through counts a carried action).
 *
 * At most one step of each kind, the longest-tried pattern first.
 */

import type { RetroBoard, RetroCard, Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isActionDone } from "@/lib/retro/actions";
import {
  LOOK_BACK_DAYS,
  daysBetween,
  findPatternLog,
  patternName,
  realMarks,
  retroLinkOf,
} from "./model";

/** What the rule reads from the workspace. */
export interface ScrumGuideStepsInput {
  logs: Workspace["scrumPatternLogs"];
  boards: Workspace["retroBoards"];
}

const href = (patternId: string) => `/scrum-guide?pattern=${encodeURIComponent(patternId)}`;

/**
 * Whether the retro action with this card id is done: the card itself, on
 * any board, or a copy carried onto a later retro, followed down the chain
 * (the original stays open on its archived board when the copy gets done).
 */
export function retroActionDoneIn(
  boards: readonly RetroBoard[] | undefined
): (cardId: string) => boolean {
  const cards = new Map<string, RetroCard[]>();
  const copies = new Map<string, string[]>();
  for (const board of boards ?? []) {
    for (const card of board.cards ?? []) {
      cards.set(card.id, [...(cards.get(card.id) ?? []), card]);
      if (card.carriedFrom) {
        copies.set(card.carriedFrom, [...(copies.get(card.carriedFrom) ?? []), card.id]);
      }
    }
  }
  return (cardId) => {
    const seen = new Set<string>();
    const done = (id: string): boolean => {
      if (seen.has(id)) return false;
      seen.add(id);
      if ((cards.get(id) ?? []).some((c) => isActionDone(c))) return true;
      return (copies.get(id) ?? []).some(done);
    };
    return done(cardId);
  };
}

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

  const actionDone = retroActionDoneIn(s.boards);
  const done = trying.find((m) => {
    const link = retroLinkOf(m);
    return link ? actionDone(link.targetId) : false;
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
