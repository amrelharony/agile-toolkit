/**
 * Coaching Studio's data-aware next steps (lib/tools/next-steps.ts calls
 * `coachingSteps` through a lazy rule). Example rows never count. In order:
 *   1. an agreed coaching agreement whose review day has come: review it;
 *   2. actions in open sessions past their day: check in on them, from the
 *      session holding the oldest one;
 *   3. your own stance readings, but none in the last 30 days: log where
 *      your time went this month.
 *
 * Reads through lib/coaching/rows.ts and its ACTION_STEPS only, never the
 * talk models (so the rule's module stays small). Pure: no store, no
 * React, no "use client" module.
 */

import { reviewDue } from "@/lib/coaching/agreement";
import type { Workspace } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { isExampleId } from "@/lib/utils/example-id";
import {
  ACTION_STEPS,
  readCoachingAgreements,
  readCoachingSessions,
  readStanceReadings,
} from "./rows";

/** What the rule reads from the workspace. */
export interface CoachingStepsInput {
  sessions: Workspace["coachingSessions"];
  agreements: Workspace["coachingAgreements"];
  readings: Workspace["stanceReadings"];
}

/** How long a reading counts as recent, in days. */
const READING_FRESH_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The day `n` days before `day` (YYYY-MM-DD). */
function daysBefore(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);
}

/** Its next steps, given today (YYYY-MM-DD). */
export function coachingSteps(s: CoachingStepsInput, today: string): NextStep[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return [];
  const steps: NextStep[] = [];

  // 1. An agreed agreement whose review day has come.
  const agreement = readCoachingAgreements(s.agreements).find(
    (a) => !isExampleId(a.id) && reviewDue(a, today)
  );
  if (agreement) {
    steps.push({
      id: "coaching-studio-review",
      label: "Review your coaching agreement",
      detail: "Its review day has come. Check that the coaching still helps.",
      href: `/coaching-studio?tab=agreements&agreement=${encodeURIComponent(agreement.id)}`,
    });
  }

  // 2. Actions in open sessions past their day.
  let overdue = 0;
  let oldest: { day: string; sessionId: string } | null = null;
  for (const session of readCoachingSessions(s.sessions)) {
    if (isExampleId(session.id) || session.status !== "open") continue;
    const items = session.sections[ACTION_STEPS[session.model]] ?? [];
    for (const item of items) {
      if (!item.due || item.due >= today) continue;
      overdue++;
      if (!oldest || item.due < oldest.day) oldest = { day: item.due, sessionId: session.id };
    }
  }
  if (oldest) {
    steps.push({
      id: "coaching-studio-overdue",
      label:
        overdue === 1
          ? "Check in on 1 coaching action past its date"
          : `Check in on ${overdue} coaching actions past their date`,
      detail: "Ask how they went, or give them a new date.",
      href: `/coaching-studio?session=${encodeURIComponent(oldest.sessionId)}`,
    });
  }

  // 3. Your own readings, but none recent.
  const own = readStanceReadings(s.readings).filter(
    (r) => !isExampleId(r.id) && r.source === "self"
  );
  if (own.length > 0) {
    const since = daysBefore(today, READING_FRESH_DAYS);
    if (!own.some((r) => r.date > since)) {
      steps.push({
        id: "coaching-studio-stances",
        label: "Log where your time went this month",
        detail: `Your last stance reading is over ${READING_FRESH_DAYS} days old.`,
        href: "/coaching-studio?tab=stances",
      });
    }
  }

  return steps;
}
