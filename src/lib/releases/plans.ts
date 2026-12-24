/**
 * The days a release was planned for, first to last. The on-time rate read
 * only the last one typed: four releases each moved three times and shipped on
 * their last date were "4 of 4 on time", and nothing said a date had moved.
 * The log keeps the first date to set beside the last.
 *
 * A date changed on the day it was set replaces it: a typo put right, not a
 * move. A release saved before the log has only the date it carries, and its
 * first date isn't guessed.
 *
 * Pure and server-safe.
 */

import type { Release, ReleasePlan } from "@/lib/stores/workspace-types";

/** The most dates kept: the first one stays, the oldest moves after it go. */
const PLANS_MAX = 40;

type Planned = Pick<Release, "plannedDate" | "plans">;

const isPlan = (p: unknown): p is ReleasePlan =>
  typeof p === "object" && p !== null && typeof (p as ReleasePlan).date === "string";

/** The log, ending on the date the release carries (an older release, or a write that skipped the log). */
function logOf(r: Planned): ReleasePlan[] {
  const log = Array.isArray(r.plans) ? r.plans.filter(isPlan) : [];
  if (r.plannedDate && log[log.length - 1]?.date !== r.plannedDate) {
    log.push({ date: r.plannedDate });
  }
  return log;
}

/** `r`'s log once its planned date is changed to `date` on `today`. */
export function movePlan(r: Planned, date: string, today: string): ReleasePlan[] {
  // An empty log: new, or reopened, so this is the first plan and not a move.
  const log = r.plans?.length === 0 ? [] : logOf(r);
  const kept = log[log.length - 1]?.on === today ? log.slice(0, -1) : log;
  if (kept[kept.length - 1]?.date !== date) kept.push({ date, on: today });
  return kept.length > PLANS_MAX ? [kept[0], ...kept.slice(1 - PLANS_MAX)] : kept;
}

export interface PlanMoves {
  /** The day it was first planned for. */
  first: string;
  /** How often that changed. */
  moves: number;
  /** Of them, made after it went out. */
  after: number;
}

/**
 * How often a release's plan moved, and from what date; no moves for one that
 * never did, or that was first written down on the day it went out or since: a
 * record of what happened, so changing it is a correction.
 */
export function planMoves(r: Planned, shippedDate?: string): PlanMoves {
  const log = logOf(r);
  const day = shippedDate?.slice(0, 10);
  if (log.length < 2 || (day && log[0].on && log[0].on >= day)) {
    return { first: r.plannedDate, moves: 0, after: 0 };
  }
  return {
    first: log[0].date,
    moves: log.length - 1,
    after: day ? log.filter((p, i) => i > 0 && p.on !== undefined && p.on > day).length : 0,
  };
}
