/**
 * "How it's going": plain lines about a community from its own rows, with
 * no AI. In order:
 *   1. the last session is late against the rhythm (more than half as long
 *      again as it should be), or none was logged since the first meeting;
 *   2. attendance fell: the last 3 sessions with a head count against the 3
 *      before them (6 such sessions needed), down a fifth or more;
 *   3. fewer than 2 core members;
 *   4. the oldest open topic has waited over 90 days;
 *   5. a pulse statement is PULSE_DROP or more lower than in the pulse before
 *      (both with PULSE_MIN_N answers or more). It "fell" only when every
 *      member answered both times, or when that is more than who happened to
 *      answer explains; otherwise the line says so.
 * A resting community isn't expected to meet, so it gets no "late" line.
 *
 * Pure and server-safe.
 */

import type { CommunitySession, PracticeCommunity } from "@/lib/stores/workspace-types";
import { savedDay } from "@/lib/utils/formatters";
import { CADENCE_DAYS } from "./cadence";
import { CADENCE_LABELS, dayLabel, daysBetween, plural, roleCounts, shortText } from "./model";
import { PULSE_DROP, orderedPulses, pulseMoves } from "./pulse";

/** How late a session may be against the rhythm before it is flagged. */
export const LATE_FACTOR = 1.5;
/** Sessions with a head count needed to compare attendance. */
export const ATTENDANCE_SESSIONS = 6;
/** A drop in average attendance this big (a share) is flagged. */
export const ATTENDANCE_DROP = 0.2;
/** Days an open topic may wait before it is flagged. */
export const TOPIC_WAIT_DAYS = 90;

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The lines for one community. `sessions` are its own (any order); `today`
 * is "YYYY-MM-DD", or "" while a page prerenders (then no line needs it).
 */
export function communityHealth(
  c: PracticeCommunity,
  sessions: readonly CommunitySession[],
  today: string
): string[] {
  const out: string[] = [];
  const own = sessions
    .filter((s) => s.communityId === c.id)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  // 1. Late against the rhythm.
  if (c.cadence && c.status !== "resting" && today) {
    const allowed = CADENCE_DAYS[c.cadence.every] * LATE_FACTOR;
    const last = own[own.length - 1];
    const meets = CADENCE_LABELS[c.cadence.every];
    if (last) {
      if (daysBetween(last.date, today) > allowed) {
        out.push(
          `The last session was on ${dayLabel(last.date)}, and it meets ${meets}: the next one is overdue.`
        );
      }
    } else if (daysBetween(c.cadence.from, today) > allowed) {
      out.push(
        `No session has been logged since its first meeting day, ${dayLabel(c.cadence.from)}.`
      );
    }
  }

  // 2. Attendance, the last 3 against the 3 before.
  const counted = own.filter((s) => typeof s.attendees === "number");
  if (counted.length >= ATTENDANCE_SESSIONS) {
    const recent = counted.slice(-3).map((s) => s.attendees as number);
    const before = counted.slice(-6, -3).map((s) => s.attendees as number);
    const now = mean(recent);
    const then = mean(before);
    if (then > 0 && now <= then * (1 - ATTENDANCE_DROP)) {
      out.push(
        `Attendance is falling: about ${round1(now)} a session lately, against ${round1(then)} before.`
      );
    }
  }

  // 3. Core members.
  const core = roleCounts(c).core;
  if (core < 2) {
    out.push(
      core === 0
        ? "No core members yet: a community needs at least two people who keep it going."
        : "Only 1 core member: a community needs at least two people who keep it going."
    );
  }

  // 4. The oldest open topic.
  if (today) {
    const waiting = (c.topics ?? [])
      .filter((t) => t.status === "open" && t.createdAt)
      .map((t) => ({ t, days: daysBetween(savedDay(t.createdAt), today) }))
      .filter((x) => Number.isFinite(x.days) && x.days > TOPIC_WAIT_DAYS)
      .sort((a, b) => b.days - a.days)[0];
    if (waiting) {
      out.push(
        `“${shortText(waiting.t.title, 60)}” has waited ${plural(waiting.days, "day")} for a session.`
      );
    }
  }

  // 5. A pulse statement that is lower, the clear falls first.
  const [later, earlier] = orderedPulses(c);
  if (later && earlier) {
    const lower = (pulseMoves(earlier, later, c.members?.length ?? 0) ?? [])
      .filter((m) => m.change <= -PULSE_DROP)
      .sort((a, b) => Number(b.clear) - Number(a.clear) || a.change - b.change);
    for (const m of lower) {
      const [then, now] = m.answers;
      out.push(
        m.clear
          ? `“${m.text}” fell from ${m.from} to ${m.to} since the pulse before.`
          : `“${m.text}” was lower than last time (${m.from}, then ${m.to}). With ${then === now ? `${now} answers each time` : `${then} answers, then ${now}`}, that can be who happened to answer.`
      );
    }
  }

  return out;
}
