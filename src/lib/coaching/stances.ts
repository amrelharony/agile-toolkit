/**
 * The Scrum Master stances: the eight a Scrum Master works in, then four
 * that are easy to slip into (misread versions of the role). Names are
 * short terms with their credit; what each means here is our own.
 *
 * A self reading spreads COACHING_MAX.readingPoints (20) whole points over
 * them; a team reading holds the dot totals of an anonymous round. Helpers
 * turn either into shares, the misread stances' share, and the change
 * between two readings, and give the round's choice sheet.
 *
 * Pure and server-safe, so Amr's verbs, the Markdown and Scrum Master
 * Growth can read it as the page does.
 */

import type { ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import {
  COACHING_MAX,
  STANCE_IDS,
  type StanceId,
  type StanceReading,
} from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";

export interface StanceInfo {
  id: StanceId;
  /** A short term. */
  name: string;
  /** What it means here, one sentence of our own. */
  meaning: string;
  /** One of the four easy to slip into. */
  misread: boolean;
  /** A tool that helps hand a misread stance back to the team. */
  nudge?: string;
}

const stance = (id: StanceId, name: string, meaning: string, nudge?: string): StanceInfo => ({
  id,
  name,
  meaning,
  misread: nudge !== undefined,
  ...(nudge ? { nudge } : {}),
});

/** The twelve stances in STANCE_IDS order: the eight, then the four misread ones. */
export const STANCES: readonly StanceInfo[] = [
  stance(
    "servant-leader",
    "Servant leader",
    "Puts the team's needs first and helps it grow on its own."
  ),
  stance(
    "facilitator",
    "Facilitator",
    "Helps events and talks reach their purpose, without owning the outcome."
  ),
  stance("coach", "Coach", "Asks questions that help people and the team find their own way."),
  stance("mentor", "Mentor", "Shares experience and advice when someone asks for it."),
  stance("teacher", "Teacher", "Helps everyone understand Scrum and why it works."),
  stance(
    "impediment-remover",
    "Impediment remover",
    "Helps clear what blocks the team that it can't clear alone."
  ),
  stance("change-agent", "Change agent", "Helps the wider organisation work in a more agile way."),
  stance(
    "manager",
    "Manager",
    "Looks after how the team works and its boundaries, not who does which task."
  ),
  stance(
    "note-taker",
    "Note taker",
    "Writes notes and minutes the team could write itself.",
    "picker"
  ),
  stance(
    "process-police",
    "Process police",
    "Enforces rules instead of helping people see why they matter.",
    "working-agreement"
  ),
  stance("team-boss", "Team boss", "Hands out work and makes the team's decisions.", "raci"),
  stance(
    "go-between",
    "Go-between",
    "Carries messages people could share directly.",
    "stakeholder-map"
  ),
];

const BY_ID = new Map(STANCES.map((s) => [s.id, s]));

/** A stance by id. */
export const stanceInfo = (id: StanceId): StanceInfo => BY_ID.get(id) as StanceInfo;

/** The four stances that are easy to slip into. */
export const MISREAD_IDS: readonly StanceId[] = STANCES.filter((s) => s.misread).map((s) => s.id);

/** Where the stances come from: shown under them and at the end of their Markdown. */
export const STANCES_CREDIT = {
  text: "The eight stances, and the misunderstood ones, come from Barry Overeem's The 8 Stances of a Scrum Master (Scrum.org); what each means here is our own. This page is independent and not endorsed by Scrum.org.",
  url: "https://www.scrum.org/resources/8-stances-scrum-master",
} as const;

/** Points by stance as a reading holds them: whole numbers, missing ones as 0. */
export type StancePoints = Partial<Record<StanceId, number>>;

const total = (points: StancePoints): number =>
  STANCE_IDS.reduce((sum, id) => sum + (points[id] ?? 0), 0);

/**
 * A self reading's points checked: each a whole number from 0 to 20, and
 * all of them adding up to exactly 20. `left` is how many points are still
 * to spread (negative when there are too many).
 */
export function validateReading(
  points: StancePoints
): { ok: true; points: StancePoints } | { ok: false; problem: string; left: number } {
  const max = COACHING_MAX.readingPoints;
  for (const id of STANCE_IDS) {
    const n = points[id];
    if (n === undefined) continue;
    if (!Number.isInteger(n) || n < 0 || n > max) {
      return {
        ok: false,
        problem: `Each stance takes a whole number of points from 0 to ${max}.`,
        left: max - total(points),
      };
    }
  }
  const left = max - total(points);
  if (left > 0) {
    return { ok: false, problem: `Spread all ${max} points: ${left} left.`, left };
  }
  if (left < 0) {
    return { ok: false, problem: `That's ${-left} more than ${max}. Take some away.`, left };
  }
  const kept: StancePoints = {};
  for (const id of STANCE_IDS) if (points[id]) kept[id] = points[id];
  return { ok: true, points: kept };
}

/** Each stance's share of the points, 0 to 1 (all 0 when there are none). */
export function sharesOf(points: StancePoints): Record<StanceId, number> {
  const all = total(points);
  const out = {} as Record<StanceId, number>;
  for (const id of STANCE_IDS) out[id] = all > 0 ? (points[id] ?? 0) / all : 0;
  return out;
}

/** The misread stances' share of a reading's points, as a whole percent (0 with no points). */
export function misreadShare(reading: Pick<StanceReading, "points">): number {
  const shares = sharesOf(reading.points);
  return Math.round(MISREAD_IDS.reduce((sum, id) => sum + shares[id], 0) * 100);
}

/**
 * How each stance's share moved from `previous` to `latest`, in whole
 * percentage points (positive: it took more of the time).
 */
export function changeSince(
  latest: Pick<StanceReading, "points">,
  previous: Pick<StanceReading, "points">
): Record<StanceId, number> {
  const now = sharesOf(latest.points);
  const then = sharesOf(previous.points);
  const out = {} as Record<StanceId, number>;
  for (const id of STANCE_IDS) out[id] = Math.round((now[id] - then[id]) * 100);
  return out;
}

/** The newest reading from `source` (by day, then by when it was made), or null. */
export function latestReading(
  readings: readonly StanceReading[],
  source: StanceReading["source"]
): StanceReading | null {
  let best: StanceReading | null = null;
  for (const r of readings) {
    if (r.source !== source) continue;
    if (!best || r.date > best.date || (r.date === best.date && r.createdAt > best.createdAt)) {
      best = r;
    }
  }
  return best;
}

/** The team round's sheet: each person spreads up to 10 dots over the twelve stances. */
export function stanceSheet(): ChoiceSheet {
  return {
    id: "coaching-stances",
    title: "Where does our Scrum Master's time go?",
    mode: "dots",
    limit: 10,
    options: STANCES.map((s) => ({ id: s.id, text: s.name, hint: s.meaning })),
  };
}

/* ── The Stances tab's reading of them (P3.2's stances chain) ──────── */

/** The team round's sheet id, as its saved result names it. */
export const STANCE_SHEET_ID = "coaching-stances";

/**
 * The most a team reading keeps on one stance, and the most answers it
 * counts: the stored rows' reader keeps nothing above it.
 */
export const TEAM_READING_MAX = 9999;

/** Above this misread share (a whole percent), the tab asks which stance the team could take back. */
export const MISREAD_NUDGE_ABOVE = 25;

/** Each stance's whole percent of a reading's points (all 0 when there are none). */
export function percentsOf(points: StancePoints): Record<StanceId, number> {
  const shares = sharesOf(points);
  const out = {} as Record<StanceId, number>;
  for (const id of STANCE_IDS) out[id] = Math.round(shares[id] * 100);
  return out;
}

/**
 * The reading of the same source logged before `latest`: an earlier day,
 * or the same day made earlier (as the Markdown export compares them).
 */
export function readingBefore(
  readings: readonly StanceReading[],
  latest: StanceReading
): StanceReading | null {
  return latestReading(
    readings.filter((r) => r.id !== latest.id && r.date <= latest.date),
    latest.source
  );
}

/**
 * The readings a comparison reads: once any reading is the person's own,
 * only their own, so an example reading never stands in for their reading,
 * the team's round or the reading before beside a real one. With only the
 * example's, the example's, as the example shows.
 */
export function comparedReadings(readings: readonly StanceReading[]): readonly StanceReading[] {
  const real = readings.filter((r) => !isExampleId(r.id));
  return real.length > 0 ? real : readings;
}

/** The stances with the most points, most first (ties in STANCE_IDS order), at most `n`, none with 0. */
export function topStances(points: StancePoints, n = 2): StanceId[] {
  return STANCE_IDS.filter((id) => (points[id] ?? 0) > 0)
    .map((id, i) => ({ id, i, p: points[id] ?? 0 }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .slice(0, Math.max(0, n))
    .map((x) => x.id);
}

/** Whether a reading's misread share brings the nudge. */
export const needsNudge = (reading: Pick<StanceReading, "points">): boolean =>
  misreadShare(reading) > MISREAD_NUDGE_ABOVE;

/**
 * A team round's points by stance, from its options' totals: null when an
 * option isn't a stance or comes twice, a total isn't a whole number from
 * 0 to TEAM_READING_MAX, or no stance got a dot. Stances with no dots are
 * left out, as a self reading leaves out its zeros.
 */
export function teamPointsFrom(
  options: readonly { id: string; total: number }[]
): StancePoints | null {
  const points: StancePoints = {};
  const seen = new Set<string>();
  for (const o of options) {
    if (!(STANCE_IDS as readonly string[]).includes(o.id) || seen.has(o.id)) return null;
    seen.add(o.id);
    if (!Number.isInteger(o.total) || o.total < 0 || o.total > TEAM_READING_MAX) return null;
    if (o.total > 0) points[o.id as StanceId] = o.total;
  }
  return total(points) > 0 ? points : null;
}
