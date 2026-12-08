/**
 * Add to calendar: one timed entry for a training plan's next delivery,
 * from its date and start time (local), as long as the plan runs (modules
 * and breaks). The page writes it with `icsFile` (lib/sprints/ics) and saves
 * it with `exportToICS`.
 *
 * Pure: no React, no store.
 */

import { UID_DOMAIN, uidPart, type CalendarEntry } from "@/lib/sprints/ics";
import type { TrainingPlan } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { TRAINING_PLANNER_PATH, calendarProblem, durationWords, planTotals } from "./model";

/** The plan's calendar entry, or null when `calendarProblem` names a reason. */
export function trainingCalendarEntry(plan: TrainingPlan, origin: string): CalendarEntry | null {
  if (calendarProblem(plan)) return null;
  const start = new Date(`${plan.date}T${plan.startTime}:00`);
  if (Number.isNaN(start.getTime())) return null;
  const { total } = planTotals(plan);
  const base = origin.trim().replace(/\/+$/, "") || `https://${UID_DOMAIN}`;
  const url = `${base}${TRAINING_PLANNER_PATH}?plan=${encodeURIComponent(plan.id)}`;
  const title = cutText(plan.title.replace(/\s+/g, " ").trim(), 120).trimEnd();
  return {
    uid: `training-plan-${uidPart(plan.id)}-${plan.date}@${UID_DOMAIN}`,
    when: { type: "timed", start, end: new Date(start.getTime() + total * 60_000) },
    summary: title,
    description: [
      `Training session, ${durationWords(total)}${plan.audience ? `, for ${plan.audience}` : ""}.`,
      ...plan.modules.map((m, i) => `${i + 1}. ${m.title}`),
      `Open the plan: ${url}`,
    ].join("\n"),
    url,
  };
}
