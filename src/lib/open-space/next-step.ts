/**
 * Open Space's data-aware next steps (lib/tools/next-steps.ts calls
 * `openSpaceNextSteps` through a lazy rule). Example events never count.
 * In order:
 *   1. an open event with sessions not placed yet: place them on the
 *      agenda;
 *   2. a closed event whose actions were never sent on: send them.
 * Each step names the newest such event, which its link opens.
 *
 * A line counts as sent once it has any link: checking whether its target
 * still exists would load the hand-off registry into this chunk (Amr's
 * list_state reports live links instead).
 *
 * Pure: no store, no React, no "use client" module.
 */

import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { quoted, readOpenSpaceEvents, realEvents, sessionsText, unplacedSessions } from "./model";

/** What the rule reads from the workspace. */
export interface OpenSpaceStepsInput {
  events: Workspace["openSpaceEvents"];
}

const href = (id: string) => `/open-space?event=${encodeURIComponent(id)}`;

/** Its next steps, given today (YYYY-MM-DD). */
export function openSpaceNextSteps(s: OpenSpaceStepsInput, today: string): NextStep[] {
  void today;
  const events = realEvents(readOpenSpaceEvents(s.events));
  if (events.length === 0) return [];
  const steps: NextStep[] = [];

  const toPlace = events.find((e) => e.status === "open" && unplacedSessions(e).length > 0);
  if (toPlace) {
    const n = unplacedSessions(toPlace).length;
    steps.push({
      id: "open-space-place",
      label: `Place ${sessionsText(n)} on the agenda`,
      detail: `${quoted(toPlace.title)} has ${sessionsText(n)} not in a space and a time yet.`,
      href: href(toPlace.id),
    });
  }

  const toSend = events.find(
    (e) =>
      e.status === "closed" &&
      e.sessions.some((x) => (x.actions ?? []).some((a) => (a.sentTo ?? []).length === 0))
  );
  if (toSend) {
    const n = toSend.sessions.reduce(
      (sum, x) => sum + (x.actions ?? []).filter((a) => (a.sentTo ?? []).length === 0).length,
      0
    );
    steps.push({
      id: "open-space-send",
      label: "Send the open space's actions on",
      detail: `${quoted(toSend.title)} closed with ${n} ${n === 1 ? "action" : "actions"} not sent to Retro Actions or the backlog.`,
      href: href(toSend.id),
    });
  }
  return steps;
}
