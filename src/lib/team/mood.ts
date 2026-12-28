/**
 * The team's mood, read from Mood Tracker check-ins: shared by the Mood
 * Tracker page and its agent actions, the retro's facts and Sprint
 * Comparison, so every one of them quotes the same average. Pure and
 * server-safe.
 *
 * A check-in is either a person's own (a `MoodEntry`: named, one per person
 * per day) or one answer in an anonymous pulse (a `MoodPulse`: how many
 * picked each face on a day, from a vote room or counted by hand, never
 * who). Both count the same: the average is the mean of every check-in, and
 * there is one only when at least three people gave them (MOOD_MIN_PEOPLE).
 * Note-first placeholder rows from older builds and example rows are left
 * out everywhere.
 */

import type {
  HandoffLink,
  MoodEntry,
  MoodPulse,
  MoodStreak,
  MoodTrackerDoc,
} from "@/lib/stores/workspace-types";
import { MOOD_TRACKER_ID } from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { addDays, dayOf } from "@/lib/impediments/model";
import type { VoteRoundResult } from "@/lib/realtime/vote-room/aggregate";
import type { Questionnaire, VoteScale } from "@/lib/realtime/vote-room/protocol";

export { MOOD_TRACKER_ID };

export type MoodScore = 1 | 2 | 3 | 4 | 5;
export const MOOD_SCORES: readonly MoodScore[] = [1, 2, 3, 4, 5];

/** The faces, 1 to 5, as the page and the vote room name them. */
export const MOOD_LABELS: Readonly<Record<MoodScore, string>> = {
  1: "Rough",
  2: "Low",
  3: "Neutral",
  4: "Good",
  5: "Great",
};

/** A team average at or below this, on enough days in a row, is a low-mood streak. */
export const LOW_MOOD = 2.5;
/** Check-in days in a row it takes (the guide: "three in a row is worth a conversation"). */
export const LOW_MOOD_DAYS = 3;
/** The days the page and `list_state` look back over by default. */
export const MOOD_WINDOW_DAYS = 14;

/**
 * People a team average takes. Counting check-ins alone let one person's
 * three days read as the team's mood, which in the anonymous mode shows
 * how that person feels.
 */
export const MOOD_MIN_PEOPLE = MIN_SAMPLE.anonymous;

export const MOOD_NOTE_MAX = 500;

export interface MoodWindow {
  /** Mean score (1–5) to one decimal; null from fewer than MOOD_MIN_PEOPLE people. */
  average: number | null;
  /** Check-ins in the window: named ones plus anonymous pulse answers. */
  checkIns: number;
  /** Different people who checked in by name. */
  people: number;
  /** Of `checkIns`, the anonymous pulse answers; present only when there are some. */
  anonymous?: number;
}

export function isMoodScore(v: unknown): v is MoodScore {
  return v === 1 || v === 2 || v === 3 || v === 4 || v === 5;
}

/** The named check-ins that count: a real face picked, not an example. */
export function realEntries(entries: readonly MoodEntry[] | undefined | null): MoodEntry[] {
  return (Array.isArray(entries) ? entries : []).filter(
    (m) => m && !m.isPlaceholder && !isExampleId(m.id) && isMoodScore(m.score) && dayOf(m.date)
  );
}

const whole = (n: unknown) => (typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 0);

/** How many answered a pulse. */
export function pulseTotal(p: Pick<MoodPulse, "counts"> | undefined | null): number {
  return p?.counts ? MOOD_SCORES.reduce((sum, s) => sum + whole(p.counts[s]), 0) : 0;
}

/** The pulses that count: answered by someone, not an example. */
export function realPulses(
  pulses: readonly MoodPulse[] | undefined | null,
  { includeExamples = false }: { includeExamples?: boolean } = {}
): MoodPulse[] {
  return (Array.isArray(pulses) ? pulses : []).filter(
    (p) =>
      p &&
      (includeExamples || !isExampleId(p.id)) &&
      typeof p.date === "string" &&
      dayOf(p.date) &&
      pulseTotal(p) > 0
  );
}

/**
 * Whether a pulse has the answers a team average takes. The page never saves
 * a smaller one, but an import or an agent can: its faces are one or two
 * people's, so they are shown nowhere and counted in no total they could be
 * worked out from.
 */
export const isTeamPulse = (p: Pick<MoodPulse, "counts">): boolean =>
  pulseTotal(p) >= MOOD_MIN_PEOPLE;

/** Sum and count of every check-in dated `start` to `end` (YYYY-MM-DD, both included). */
function tally(
  entries: readonly MoodEntry[],
  pulses: readonly MoodPulse[],
  start: string,
  end: string
) {
  let sum = 0;
  let named = 0;
  let anonymous = 0;
  const people = new Set<string>();
  // Nobody knows who answered two pulses, so only the biggest one counts people.
  let biggestPulse = 0;
  const distribution: Record<MoodScore, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const m of entries) {
    const day = dayOf(m.date);
    if (!day || day < start || day > end) continue;
    sum += m.score;
    named++;
    distribution[m.score] += 1;
    people.add(m.memberId);
  }
  for (const p of pulses) {
    const day = dayOf(p.date);
    if (!day || day < start || day > end) continue;
    biggestPulse = Math.max(biggestPulse, pulseTotal(p));
    for (const s of MOOD_SCORES) {
      const n = whole(p.counts[s]);
      sum += s * n;
      anonymous += n;
      distribution[s] += n;
    }
  }
  return {
    sum,
    named,
    anonymous,
    n: named + anonymous,
    people: people.size,
    /** Different people for certain: those named, or the answers of one pulse. */
    atLeast: Math.max(people.size, biggestPulse),
    distribution,
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * What a window quotes. No average from fewer than MOOD_MIN_PEOPLE people;
 * then its check-ins include the pulses too small to count (`isTeamPulse`),
 * so the page can say they are too few.
 */
function windowOf(
  named: readonly MoodEntry[],
  pulses: readonly MoodPulse[],
  start: string,
  end: string
) {
  const team = pulses.filter(isTeamPulse);
  const t = tally(named, team, start, end);
  const average = t.atLeast >= MOOD_MIN_PEOPLE ? round1(t.sum / t.n) : null;
  const counted = average === null ? pulses : team;
  const { n, anonymous } = tally(named, counted, start, end);
  const quoted: MoodWindow = {
    average,
    checkIns: n,
    people: t.people,
    ...(anonymous > 0 ? { anonymous } : {}),
  };
  return { quoted, counted, distribution: t.distribution };
}

/**
 * Why a window with check-ins has no average, after how the page counts
 * them: "3 check-ins, all from one person: a team average needs three
 * people." Null when there is an average, or nothing to average.
 */
export function moodShortfall(w: MoodWindow, counted: string): string | null {
  if (w.average !== null || w.checkIns === 0) return null;
  const from = w.anonymous
    ? "perhaps from fewer than three people"
    : w.people === 1
      ? w.checkIns === 1
        ? "from one person"
        : "all from one person"
      : "from two people";
  return `${counted}, ${from}: a team average needs three people.`;
}

/**
 * Mood from the check-ins dated `start` to `end` (YYYY-MM-DD, both
 * included): named check-ins and, when given, anonymous pulse answers.
 */
export function moodDuring(
  entries: readonly MoodEntry[] | undefined,
  start: string,
  end: string,
  pulses?: readonly MoodPulse[]
): MoodWindow {
  return windowOf(realEntries(entries), realPulses(pulses), start, end).quoted;
}

export interface MoodSummary extends MoodWindow {
  /** How many check-ins picked each face. */
  distribution: Record<MoodScore, number>;
  /** Days in the window with at least one check-in. */
  days: number;
}

export interface MoodReadOptions {
  /** Count example rows too (the page's example preview does). */
  includeExamples?: boolean;
}

/**
 * The Mood Tracker headline (the page and `tool.mood_tracker.list_state`):
 * the window's average, from three people or more, the same number
 * `moodDuring` gives the retro and Sprint Comparison, plus the faces picked
 * and how many days had check-ins.
 */
export function moodSummary(
  entries: readonly MoodEntry[] | undefined,
  pulses: readonly MoodPulse[] | undefined,
  start: string,
  end: string,
  { includeExamples = false }: MoodReadOptions = {}
): MoodSummary {
  const named = includeExamples
    ? (entries ?? []).filter((m) => m && !m.isPlaceholder && isMoodScore(m.score))
    : realEntries(entries);
  const anon = realPulses(pulses, { includeExamples });
  const { quoted, counted, distribution } = windowOf(named, anon, start, end);
  const days = windowDays(start, end).filter((d) => tally(named, counted, d, d).n > 0).length;
  return { ...quoted, distribution, days };
}

/** Every day from `start` to `end`, oldest first (at most a year, so a typo can't hang a page). */
export function windowDays(start: string, end: string): string[] {
  const out: string[] = [];
  let day = start;
  while (day <= end && out.length < 366) {
    out.push(day);
    day = addDays(day, 1);
  }
  return out;
}

/** The `n` days ending `today`, oldest first. */
export function lastDays(today: string, n: number): string[] {
  return windowDays(addDays(today, -(Math.max(1, n) - 1)), today);
}

export interface DailyMood {
  date: string;
  /** Mean of the day's check-ins; null with none. */
  average: number | null;
  /** Check-ins that day. */
  n: number;
}

/** The team's mean mood per day (named and anonymous check-ins alike, `isTeamPulse`). */
export function dailyMood(
  entries: readonly MoodEntry[] | undefined,
  pulses: readonly MoodPulse[] | undefined,
  days: readonly string[]
): DailyMood[] {
  const named = Array.isArray(entries) ? entries : [];
  const anon = Array.isArray(pulses) ? pulses.filter(isTeamPulse) : [];
  return days.map((date) => {
    const t = tally(named, anon, date, date);
    return { date, average: t.n > 0 ? t.sum / t.n : null, n: t.n };
  });
}

/**
 * The days a team-level view may show one by one: those with at least
 * `minPerDay` check-ins (MIN_SAMPLE.anonymous), as a streak day needs. In
 * the anonymous mode a day's "team average" from one or two check-ins
 * would be one person's mood; the window's average still counts them.
 */
export function teamLevelDays(
  daily: readonly DailyMood[],
  minPerDay: number = MIN_SAMPLE.anonymous
): DailyMood[] {
  return daily.filter((d) => d.n >= minPerDay);
}

export interface LowMoodStreak {
  /** First and last check-in day of the run, in the window looked at. */
  start: string;
  end: string;
  /**
   * The first low day of the whole run, which may be before the window
   * (a run that outlasts it): what keeps one run one retro topic as the
   * window moves on (see `savedStreakFor`).
   */
  runStart: string;
  /** Check-in days in the run. */
  days: number;
  /** Mean of the run's check-ins, to one decimal. */
  average: number;
  checkIns: number;
}

/**
 * The team's current low-mood run: the latest check-in days, counting back
 * from the newest, whose team average was at most `threshold`, when there
 * are at least `minDays` of them in a row. Days nobody checked in are
 * skipped, not a break. Team level only: a day counts only with
 * `minPerDay` check-ins (MIN_SAMPLE.anonymous), so a "team" streak is never
 * one person's mood. Null when the newest counted day isn't low.
 */
export function lowMoodStreak(
  entries: readonly MoodEntry[] | undefined,
  pulses: readonly MoodPulse[] | undefined,
  today: string,
  {
    threshold = LOW_MOOD,
    minDays = LOW_MOOD_DAYS,
    windowDays: span = MOOD_WINDOW_DAYS,
    minPerDay = MIN_SAMPLE.anonymous,
    includeExamples = false,
  }: {
    threshold?: number;
    minDays?: number;
    windowDays?: number;
    minPerDay?: number;
    includeExamples?: boolean;
  } = {}
): LowMoodStreak | null {
  const named = includeExamples
    ? (entries ?? []).filter((m) => m && !m.isPlaceholder && isMoodScore(m.score))
    : realEntries(entries);
  const anon = realPulses(pulses, { includeExamples });
  const recent = lastDays(today, span);
  const counted = (ds: readonly string[]) =>
    dailyMood(named, anon, ds).filter((d) => d.n >= minPerDay);
  const isLow = (d: DailyMood) => d.average !== null && d.average <= threshold;
  const days = counted(recent);
  const run: DailyMood[] = [];
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i];
    if (!isLow(d)) break;
    run.unshift(d);
  }
  if (run.length < minDays) return null;
  // A run that reaches back to the window's first counted day may have
  // started before it: follow it back (up to a year) for its first day.
  let runStart = run[0].date;
  if (run[0] === days[0]) {
    const before = counted(windowDays(addDays(recent[0], -366), addDays(recent[0], -1)));
    for (let i = before.length - 1; i >= 0 && isLow(before[i]); i--) runStart = before[i].date;
  }
  const checkIns = run.reduce((sum, d) => sum + d.n, 0);
  const sum = run.reduce((s, d) => s + (d.average as number) * d.n, 0);
  return {
    start: run[0].date,
    end: run[run.length - 1].date,
    runStart,
    days: run.length,
    average: round1(sum / checkIns),
    checkIns,
  };
}

/* ── Settings ─────────────────────────────────────────────────────────── */

export type MoodMode = MoodTrackerDoc["mode"];

/**
 * How the team checks in. With no settings saved the tracker works as it
 * always has, by name; switching to anonymous is a choice the team makes.
 */
export function moodMode(doc: MoodTrackerDoc | undefined | null): MoodMode {
  return doc?.mode === "anonymous" ? "anonymous" : "named";
}

export function moodTrackerDoc(doc: MoodTrackerDoc | undefined | null): MoodTrackerDoc {
  return {
    id: MOOD_TRACKER_ID,
    mode: moodMode(doc),
    ...(doc?.streaks ? { streaks: doc.streaks } : {}),
  };
}

type StreakSpan = Pick<LowMoodStreak, "start" | "end"> & Partial<Pick<LowMoodStreak, "runStart">>;

/**
 * Where a run was saved (sent to the retro), if it was: the saved streak
 * whose days overlap the run's, from its first low day (`runStart`) to its
 * last. A start day alone would lose it: backfilling a low day before the
 * run moves its start, and so does a run that outlasts the window looked
 * at. A later run, after a better day, doesn't overlap, so it is new.
 */
export function savedStreakFor(
  doc: MoodTrackerDoc | undefined | null,
  streak: StreakSpan
): MoodStreak | undefined {
  const first = streak.runStart ?? streak.start;
  return doc?.streaks?.find((s) => s.start <= streak.end && s.end >= first);
}

/** The id a run's retro topic carries: its saved start, else its first low day. */
export function streakKey(doc: MoodTrackerDoc | undefined | null, streak: StreakSpan): string {
  return savedStreakFor(doc, streak)?.start ?? streak.runStart ?? streak.start;
}

/**
 * The settings with the run's links changed. A run already saved keeps its
 * record, stretched to cover the run (the earliest start, the latest end).
 */
export function withStreakLinks(
  doc: MoodTrackerDoc | undefined | null,
  streak: StreakSpan,
  update: (links: readonly HandoffLink[] | undefined) => HandoffLink[]
): MoodTrackerDoc {
  const base = moodTrackerDoc(doc);
  const streaks = base.streaks ?? [];
  const saved = savedStreakFor(base, streak);
  const at = saved ? streaks.indexOf(saved) : -1;
  const first = streak.runStart ?? streak.start;
  const prev: MoodStreak = saved ?? { start: first, end: streak.end };
  const sentTo = update(prev.sentTo);
  const next: MoodStreak = {
    ...prev,
    start: prev.start < first ? prev.start : first,
    end: prev.end > streak.end ? prev.end : streak.end,
    sentTo,
  };
  return {
    ...base,
    streaks: at >= 0 ? streaks.map((s, i) => (i === at ? next : s)) : [...streaks, next],
  };
}

/** The saved links of the run (see `savedStreakFor`). */
export function streakLinks(
  doc: MoodTrackerDoc | undefined | null,
  streak: StreakSpan
): HandoffLink[] | undefined {
  return savedStreakFor(doc, streak)?.sentTo;
}

/* ── Check-ins ────────────────────────────────────────────────────────── */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Why `day` can't date a check-in, or null: not a real day, or after `today`. */
export function moodDateProblem(day: string | undefined | null, today: string): string | null {
  if (typeof day !== "string" || !DAY_RE.test(day) || dayOf(day) !== day) return "Pick a day.";
  const [y, m, d] = day.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) {
    return "Pick a day.";
  }
  if (day > today) return "A check-in can't be for a day that hasn't happened yet.";
  return null;
}

/**
 * Entries with `memberId`'s check-in for `date` set: one per person per day,
 * so a second check-in replaces the first (keeping its id). A note-first
 * placeholder from an older build becomes the real check-in. `loggedAt` is
 * stamped when the day is filled in afterwards.
 */
export function upsertCheckIn(
  entries: readonly MoodEntry[],
  input: { memberId: string; date: string; score: MoodScore; note?: string },
  { id, today, now }: { id: string; today: string; now: string }
): { entries: MoodEntry[]; entry: MoodEntry; replaced: MoodEntry | null } {
  const at = entries.findIndex(
    (e) => e.memberId === input.memberId && dayOf(e.date) === input.date
  );
  const note = input.note?.trim().slice(0, MOOD_NOTE_MAX) || undefined;
  const prev = at >= 0 ? entries[at] : null;
  const entry: MoodEntry = {
    id: prev?.id ?? id,
    memberId: input.memberId,
    date: input.date,
    score: input.score,
    ...(note ? { note } : {}),
    ...(input.date < today ? { loggedAt: now } : {}),
  };
  const next = entries.slice();
  if (at >= 0) next[at] = entry;
  else next.push(entry);
  return { entries: next, entry, replaced: prev };
}

/** The entry for `memberId` on `date`, if any (placeholders included, so they can be cleared). */
export function checkInFor(
  entries: readonly MoodEntry[] | undefined,
  memberId: string,
  date: string
): MoodEntry | undefined {
  return (entries ?? []).find((e) => e.memberId === memberId && dayOf(e.date) === date);
}

/* ── The vote room ────────────────────────────────────────────────────── */

export const MOOD_VOTE_SCALE: VoteScale = {
  id: "mood-faces",
  points: MOOD_SCORES.map((s) => ({ value: s, label: MOOD_LABELS[s] })),
};

/** One question, the five faces; anonymous, so the room saves a pulse, never a person's mood. */
export function moodQuestionnaire(): Questionnaire {
  return {
    id: "mood-tracker",
    title: "Team mood",
    scale: MOOD_VOTE_SCALE,
    questions: [{ id: "mood", text: "How are you today?" }],
  };
}

export function emptyPulseCounts(): Record<MoodScore, number> {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}

/**
 * A saved round's counts per face, by each point's value. Null when the
 * question was withheld (fewer than minN answers): no pulse, rather than a
 * pulse of zeros.
 */
export function pulseCountsFromResult(
  result: Pick<VoteRoundResult, "questions" | "scale">
): Record<MoodScore, number> | null {
  const q = result.questions[0];
  if (!q?.distribution) return null;
  const counts = emptyPulseCounts();
  result.scale.points.forEach((p, i) => {
    if (isMoodScore(p.value)) counts[p.value] += whole(q.distribution?.[i]);
  });
  return MOOD_SCORES.some((s) => counts[s] > 0) ? counts : null;
}

/**
 * Pulse counts typed in by an agent, checked as the page's count entry
 * checks them: whole numbers, 0 or more, and at least MIN_SAMPLE.anonymous
 * answers in all (fewer would show what one or two people feel).
 */
export function checkPulseCounts(
  counts: Partial<Record<string, number>> | undefined
): { ok: true; counts: Record<MoodScore, number>; total: number } | { ok: false; reason: string } {
  const out = emptyPulseCounts();
  for (const s of MOOD_SCORES) {
    const n = counts?.[String(s)] ?? 0;
    if (!Number.isInteger(n) || n < 0) {
      return { ok: false, reason: `counts.${s} is a whole number, 0 or more.` };
    }
    out[s] = n;
  }
  const total = MOOD_SCORES.reduce((sum, s) => sum + out[s], 0);
  if (total < MIN_SAMPLE.anonymous) {
    return {
      ok: false,
      reason: `A pulse needs at least ${MIN_SAMPLE.anonymous} answers, so no one's mood can be singled out; this has ${total}.`,
    };
  }
  if (total > 999) return { ok: false, reason: "At most 999 answers in one pulse." };
  return { ok: true, counts: out, total };
}

/** A pulse's mean face, or null from too few answers (`isTeamPulse`). */
export function pulseAverage(p: Pick<MoodPulse, "counts">): number | null {
  if (!isTeamPulse(p)) return null;
  const n = pulseTotal(p);
  return MOOD_SCORES.reduce((sum, s) => sum + s * whole(p.counts[s]), 0) / n;
}
