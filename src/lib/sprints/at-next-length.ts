/**
 * The finished sprints' points at the length of the sprint that comes next:
 * what a spread in points is read from, so it can stand beside the forecast,
 * whose range puts them at that length too (./next-sprint). As they are, a
 * steady 3 points a working day looks scattered once a team moves from two
 * weeks to one: 30, 31, 29, 30, 15, 16, 14 and 15.
 */

import type { Sprint } from "@/lib/stores/workspace-types";
import { DEFAULT_CADENCE, comparableDays, type CeremonyCadence } from "./cadence";
import { comingSprint, pointsAtLength } from "./next-sprint";

export interface PointsAtNextLength {
  /** One per finished sprint, in their order. */
  points: number[];
  /** That length in working days; null when the lengths are alike and the points are as they are. */
  days: number | null;
  /** "put at the next one's 5 working days", to say beside a number read from them; null likewise. */
  at: string | null;
}

/** `finished` oldest first; `sprints` is every sprint, for the one that comes next. */
export function pointsAtNextLength(
  finished: readonly Sprint[],
  sprints: readonly Sprint[],
  cadence: CeremonyCadence = DEFAULT_CADENCE
): PointsAtNextLength {
  const { sprint, past } = comparableDays(
    { sprint: comingSprint(sprints, cadence), past: finished, sprints },
    cadence
  );
  const sampled = finished.map((s, i) => ({
    points: s.pointsCompleted ?? 0,
    days: past[i]?.full ?? null,
  }));
  // With no working day in it (the team is off) it has no length to put them at: the last one's.
  const next = sprint?.full || null;
  const { points, at } = pointsAtLength(sampled, next ?? sampled[sampled.length - 1]?.days ?? 0);
  if (!at) return { points, days: null, at: null };
  const working = `${at.days} working ${at.days === 1 ? "day" : "days"}`;
  return { points, days: at.days, at: `put at the ${next ? "next" : "last"} one's ${working}` };
}
