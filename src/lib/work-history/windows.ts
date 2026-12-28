/**
 * When a tracker's sprints ran. An export names an item's sprint but,
 * Linear aside, never its dates, so they are worked out from when each
 * sprint's work was finished, and shown to be checked before they are saved.
 *
 * What is known goes before what is guessed. The team's sprints already here
 * give the length and the first day, whether this file names them or not: a
 * monthly file holds two or three sprints, too few to tell a two-week team
 * from a one-week one. Two teams in one file run side by side, so each is
 * dated on its own. Pure.
 */

import type { Sprint } from "@/lib/stores/workspace-types";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { hasSyntheticDates } from "@/lib/sprints/series";
import { latinDigits } from "@/lib/utils/typed-number";

const DAY_MS = 86_400_000;

/** A sprint's name as matched: case and spacing don't count. */
export const nameMatch = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** The numbers in a name, in the order they stand: 2026 and 25 in "2026 S25". */
export const numbersIn = (name: string): number[] =>
  (latinDigits(name).match(/\d+/g) ?? []).map(Number);

/**
 * Which of two sprints comes first by the numbers in their names: below 0
 * when `a` does, 0 when they can't say. The first number that differs
 * decides, so 2026 S26 is before 2027 S1.
 */
export function byNumbers(a: string, b: string): number {
  const [x, y] = [numbersIn(a), numbersIn(b)];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return 0;
}

export interface SprintDates {
  /** First day, YYYY-MM-DD. */
  start: string;
  /** Last day, YYYY-MM-DD, counted in. */
  end: string;
}

export interface SprintGroup {
  name: string;
  /** Day numbers its work was finished on. */
  doneDays: number[];
  /** The tracker's own dates for it. */
  given?: SprintDates;
  /** Work not finished yet is in it now. */
  open?: boolean;
}

const median = (sorted: readonly number[]) => sorted[Math.floor((sorted.length - 1) / 2)];
const ascending = (days: readonly number[]) => [...days].sort((a, b) => a - b);
const weekday = (day: number) => new Date(day * DAY_MS).getUTCDay();

/** The weekday a day falls on, 0 for Sunday; null when it isn't a day. */
export function weekdayOf(iso: string): number | null {
  const day = isoDayNumber(iso);
  return day === null ? null : weekday(day);
}

/** How often a team starts a sprint, and on which day. */
export interface Rhythm {
  /** From one start to the next. */
  lengthDays: number;
  /** The weekday it starts on, 0 for Sunday. */
  startDay?: number;
  /** A day (number) one of its sprints started: the others lie whole lengths away. */
  anchor?: number;
  /** More than one sprint here says so, the start too. */
  settled?: boolean;
}

/** How far apart two names are in their last number, when nothing else in them differs; else null. */
function numberGap(from: string, to: string): number | null {
  const [a, b] = [numbersIn(from), numbersIn(to)];
  if (a.length === 0 || a.length !== b.length) return null;
  if (a.slice(0, -1).some((n, i) => n !== b[i])) return null;
  return b[b.length - 1] - a[a.length - 1];
}

/**
 * How much the number goes up from one of these sprints to the next: 1, or
 * 2 for a two-week team that names its sprints by the week ("W14", "W16").
 */
function numberStep(inOrder: readonly string[]): number {
  const steps = ascending(
    inOrder
      .slice(1)
      .map((name, i) => numberGap(inOrder[i], name))
      .filter((n): n is number => n !== null && n > 0)
  );
  return steps.length > 0 ? median(steps) : 1;
}

/**
 * How long this team's sprints are, in days, to the nearest week (1 to 4):
 * how much later one sprint's middle finish is than another's, for each
 * sprint they are apart. Every two sprints have a say and the middle of
 * what they say counts, so one that closed most of its work early, or is
 * still running, doesn't settle it. `fallback` with fewer than two.
 */
export function inferSprintLength(groups: readonly SprintGroup[], fallback: number): number {
  const done = groups
    .filter((g) => g.doneDays.length > 0)
    .map((g) => ({ name: g.name, mid: median(ascending(g.doneDays)) }))
    .sort((a, b) => a.mid - b.mid);
  const step = numberStep(done.map((g) => g.name));
  const lengths = ascending(
    done.flatMap((a, i) =>
      done.slice(i + 1).map((b, j) => {
        // By their numbers, so that a sprint missing from the file counts too.
        const apart = (numberGap(a.name, b.name) ?? 0) / step;
        return (b.mid - a.mid) / (Number.isInteger(apart) && apart > 0 ? apart : j + 1);
      })
    )
  ).filter((days) => days > 0);
  if (lengths.length === 0) return fallback;
  return Math.min(4, Math.max(1, Math.round(median(lengths) / 7))) * 7;
}

/** The latest sprints here that say how the team runs them: few, so that a changed length soon shows. */
export const RHYTHM_SPRINTS = 3;

/** Whole weeks when `days` nearly is: Mon–Fri is a week, and a Monday start moved to Tuesday once still is. */
function inWeeks(days: number): number {
  const weeks = Math.round(days / 7) * 7;
  return weeks > 0 && Math.abs(weeks - days) <= 2 ? weeks : Math.max(1, Math.round(days));
}

/**
 * The rhythm of the sprints already here, from the latest of them; null
 * when none has real dates. A sprint kept Monday to Friday starts again a
 * week or two later, so it is the starts that count. Not every sprint is
 * here, so what lies between two starts is shared among the sprints it
 * spans: by the numbers in the names, for a team that counts by one, else by
 * how many of the sprint's own length it holds. A gap that neither explains
 * is left out. The latest sprint's own length has a say as well: with two
 * sprints here and a break between them, the break isn't the rhythm.
 */
export function rhythmHere(sprints: readonly Sprint[]): Rhythm | null {
  const byStart = new Map(
    sprints
      .filter((s) => s.status !== "cancelled" && !hasSyntheticDates(s))
      .map((s) => [isoDayNumber(s.startDate) as number, s])
  );
  const dated = Array.from(byStart, ([start, { name, endDate }]) => ({
    start,
    name,
    length: inWeeks((isoDayNumber(endDate) as number) - start + 1),
  }))
    .sort((a, b) => a.start - b.start)
    .slice(-RHYTHM_SPRINTS);
  const latest = dated[dated.length - 1];
  if (!latest) return null;
  const pairs = dated.slice(1).map((next, i) => ({
    gap: next.start - dated[i].start,
    length: dated[i].length,
    numbers: numberGap(dated[i].name, next.name) ?? 0,
  }));
  // "Sprint 10" and "Sprint 12" alone can be two on, or a two-week team's weeks.
  const byOne = pairs.some((p) => p.numbers === 1);
  const each = pairs.flatMap(({ gap, length, numbers }) => {
    if (byOne && numbers > 0) return gap / numbers;
    const share = gap / Math.max(1, Math.round(gap / length));
    if (Math.abs(share - length) <= 2) return share;
    // Longer than it, with no room for another one between: a pause after each.
    return gap > length && gap < 2 * length ? gap : [];
  });
  const days = median(ascending([latest.length, ...each.filter((d) => d <= 42)]));
  return {
    lengthDays: inWeeks(days),
    startDay: weekday(latest.start),
    anchor: latest.start,
    settled: dated.length > 1,
  };
}

/*
 * How a team's finishes lie around its sprints, for weighing one set of
 * dates against another. Teams differ, so the dates are judged by a few
 * patterns at once: work finished evenly through a sprint or mostly near
 * its end (SLOPES), and little or a good deal closed after it (LATE), which
 * is mostly on the next working day, as when a sprint is closed on the
 * morning the next one starts. The numbers are judgements, tried on made-up
 * teams of every kind; the dates they give are shown to be checked.
 */
const SLOPES = [0, 1.2, 3];
const LATE = [0.03, 0.08];
/** Of the late work: closed on the first working day after the sprint, the second, the third, or later. */
const LATE_ON = [0.55, 0.2, 0.15, 0.1];
/** Finished before its sprint began. */
const EARLY = 0.003;
/** Finished on a day the team doesn't work, against a day it does. */
const DAY_OFF = 0.02;
/** What a start on each working day of the week must make up for (in natural logs): most start on the first, then midweek. */
const START_COST = [0, 1.2, 0.7, 1.1, 1.8];
/** What two sprints on the same days must make up for, and days between two sprints that belong to none. */
const SHARED_COST = 6;
const SKIPPED_COST = 3;
/** How much a start in step with the sprints here counts for. */
const IN_STEP = 3;

interface Fit {
  /** How well the finishes fit the dates, in natural logs: more is better. */
  score: number;
  dates: Map<string, SprintDates>;
}

/** The finished items of a sprint by the day they were finished on. */
const byDay = (days: readonly number[]) => {
  const counts = new Map<number, number>();
  for (const d of days) counts.set(d, (counts.get(d) ?? 0) + 1);
  return Array.from(counts);
};

/**
 * The windows of `rhythm.lengthDays` that the finished work fits best, of
 * every day the first one could start on. A sprint takes the window most of
 * its work was finished in.
 */
function fitWindows(groups: readonly SprintGroup[], rhythm: Rhythm): Fit {
  const L = Math.max(1, Math.round(rhythm.lengthDays));
  const usable = groups
    .filter((g) => g.doneDays.length > 0)
    .map((g) => ({ name: g.name, days: byDay(g.doneDays) }));
  if (usable.length === 0) return { score: 0, dates: new Map() };
  const on = (w: number) =>
    usable.reduce((n, g) => n + g.days.reduce((k, [d, c]) => k + (weekday(d) === w ? c : 0), 0), 0);
  // Sunday to Thursday, when more was finished on Sundays than on Fridays.
  const weekStart = on(0) > on(5) ? 0 : 1;
  const inWeek = (day: number) => (weekday(day) - weekStart + 7) % 7;
  const works = (day: number) => inWeek(day) < 5;
  const wholeWeeks = L % 7 === 0;

  let best: { score: number; slots: number[]; phase: number } | null = null;
  for (let phase = 0; phase < L; phase++) {
    // Whole weeks keep their weekday from sprint to sprint; other lengths don't.
    if (wholeWeeks) {
      if (rhythm.startDay === undefined ? !works(phase) : weekday(phase) !== rhythm.startDay) {
        continue;
      }
    }
    const inside = new Array<number>(L).fill(0);
    const late = LATE_ON.map(() => 0);
    let early = 0;
    const slots = usable.map(({ days }) => {
      const counts = new Map<number, number>();
      for (const [d, c] of days) {
        const slot = Math.floor((d - phase) / L);
        counts.set(slot, (counts.get(slot) ?? 0) + c);
      }
      const [slot] = Array.from(counts).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      const start = phase + slot * L;
      for (const [d, c] of days) {
        if (d < start) early += c;
        else if (d < start + L) inside[d - start] += c;
        else {
          let after = 0;
          for (let x = start + L; x < d && after < LATE_ON.length - 1; x++) if (works(x)) after++;
          late[after] += c;
        }
      }
      return slot;
    });

    const fits = SLOPES.flatMap((slope) => {
      const weights = inside.map((_, o) =>
        works(phase + o) ? Math.exp((slope * (o + 0.5)) / L) : DAY_OFF
      );
      const all = weights.reduce((a, b) => a + b, 0);
      return LATE.map(
        (share) =>
          early * Math.log(EARLY) +
          inside.reduce(
            (n, c, o) => (c > 0 ? n + c * Math.log(((1 - share) * weights[o]) / all) : n),
            0
          ) +
          late.reduce((n, c, i) => (c > 0 ? n + c * Math.log(share * LATE_ON[i]) : n), 0)
      );
    });
    // The patterns' average, not the best of them, so that none is favoured for fitting by luck.
    const top = Math.max(...fits);
    let score = top + Math.log(fits.reduce((n, f) => n + Math.exp(f - top), 0) / fits.length);
    const used = Array.from(new Set(slots)).sort((a, b) => a - b);
    score -= SHARED_COST * (slots.length - used.length);
    score -= SKIPPED_COST * (used[used.length - 1] - used[0] + 1 - used.length);
    if (wholeWeeks && rhythm.startDay === undefined) score -= START_COST[inWeek(phase)];
    if (rhythm.anchor !== undefined && (phase - rhythm.anchor) % L === 0) score += IN_STEP;
    if (!best || score > best.score) best = { score, slots, phase };
  }
  if (!best) return { score: -Infinity, dates: new Map() };
  const { score, slots, phase } = best;
  return {
    score,
    dates: new Map(
      usable.map((g, i) => {
        const start = phase + slots[i] * L;
        return [
          nameMatch(g.name),
          { start: isoFromDayNumber(start), end: isoFromDayNumber(start + L - 1) },
        ];
      })
    ),
  };
}

/**
 * Dates for sprints of `lengthDays` that run back to back (a gap is whole
 * sprints long). `startDay` (0 = Sunday) holds the first day to that
 * weekday. A suggestion to check, not a reading. A sprint with nothing
 * finished gets none.
 */
export function suggestSprintDates(
  groups: readonly SprintGroup[],
  lengthDays: number,
  startDay?: number
): Map<string, SprintDates> {
  return fitWindows(groups, { lengthDays, startDay }).dates;
}

/** Dates for a file's sprints on a known rhythm, by `nameMatch` of their names. */
export const windowsFor = (groups: readonly SprintGroup[], rhythm: Rhythm) =>
  fitWindows(groups, rhythm).dates;

/** The first and last day a sprint's work was mostly finished on: a tenth at each end can be a straggler. */
function finishSpan(group: SprintGroup): [number, number] {
  const days = ascending(group.doneDays);
  const cut = Math.floor(days.length / 10);
  return [days[cut], days[days.length - 1 - cut]];
}

const MONTH_WORD =
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/g;

/** What two sprints of one team have in common in their names, tried in turn. */
const TEAM_KEYS: ((name: string) => string)[] = [
  // "Pay Sprint 12" and "Search Sprint 12".
  (name) => (/^\D*/.exec(name) as RegExpExecArray)[0].trim(),
  // "Sprint 12 - Pay" and "Sprint 12 - Search".
  (name) => name.replace(MONTH_WORD, "").replace(/\d+/g, "#"),
  // "Team 1 Sprint 12" and "Team 2 Sprint 12".
  (name) => name.replace(/\d+(?=\D*$)/, "#"),
];

/** Whether most of one team's sprints ran while a sprint of the other did. */
function sideBySide(a: readonly SprintGroup[], b: readonly SprintGroup[]): boolean {
  const [few, many] = [a, b]
    .map((team) => team.filter((g) => g.doneDays.length > 0).map(finishSpan))
    .sort((x, y) => x.length - y.length);
  const met = few.filter(([from, to]) => many.some(([f, t]) => f <= to && from <= t));
  return few.length > 0 && met.length > few.length / 2;
}

/**
 * The file's sprints by team. One team's sprints follow each other, so they
 * are only parted where names that differ in more than their number ran side
 * by side: "Sprint 12 Login" and "Sprint 13 Search" are one team's.
 */
export function teamsOf<G extends SprintGroup>(groups: readonly G[]): G[][] {
  for (const keyOf of TEAM_KEYS) {
    const teams = new Map<string, G[]>();
    for (const g of groups) {
      const key = keyOf(nameMatch(g.name));
      teams.set(key, [...(teams.get(key) ?? []), g]);
    }
    const all = Array.from(teams.values());
    const real = all.filter((team) => team.length > 1);
    const alone = all.filter((team) => team.length === 1).flat();
    if (real.length < 2 || alone.length > groups.length / 4) continue;
    if (real.some((a, i) => real.slice(i + 1).some((b) => sideBySide(a, b)))) {
      return alone.length > 0 ? [...real, alone] : real;
    }
  }
  return groups.length > 0 ? [[...groups]] : [];
}

/** What each reason to expect a length counts for, in the logs of `Fit.score`. */
const TRUST = {
  /** The sprints here that these are, or follow. */
  here: 8,
  /** What the gaps between the sprints say. */
  gaps: 1.5,
  /** The team's own cadence, or the usual two weeks. */
  cadence: 1,
};

/**
 * The rhythm to date a file's sprints by: the one of the sprints here, or
 * else the length the finishes fit best. The one here gives way when the
 * work says something else plainly: a week-long trial sprint says nothing
 * about two years of two-week ones. Where several sprints here say so, only
 * another length can, and it must fit better than this one does from any
 * start: work closed the morning after each sprint isn't a later start.
 */
export function chooseRhythm(
  groups: readonly SprintGroup[],
  here: Rhythm | null,
  cadenceDays: number
): Rhythm {
  const done = groups.filter((g) => g.doneDays.length > 0);
  // One sprint shows when it ran, but not when the next one starts.
  if (done.length < 2) return here ?? { lengthDays: cadenceDays };
  const byGaps = inferSprintLength(done, cadenceDays);
  const fit = (rhythm: Rhythm) => fitWindows(done, rhythm).score;
  let best: { rhythm: Rhythm; score: number } | null = null;
  if (here) {
    const anyStart = here.settled ? fit({ lengthDays: here.lengthDays }) : -Infinity;
    best = { rhythm: here, score: Math.max(fit(here), anyStart) + TRUST.here };
  }
  for (const lengthDays of Array.from(new Set([7, 14, 21, 28, cadenceDays]))) {
    if (here?.settled && lengthDays === here.lengthDays) continue;
    const score =
      fit({ lengthDays }) +
      (lengthDays === byGaps ? TRUST.gaps : 0) +
      (lengthDays === cadenceDays ? TRUST.cadence : 0);
    if (!best || score > best.score) best = { rhythm: { lengthDays }, score };
  }
  return best?.rhythm ?? { lengthDays: cadenceDays };
}

/** A sprint numbered further ahead than this is counted some other way. */
const MOST_AHEAD = 12;

/**
 * Dates for the sprints only open work names, which have no finish to go by.
 * One numbered after the latest dated sprint (`placed`) starts that many
 * lengths after it; without numbers to go by, the first takes the days
 * `today` is in and the rest follow. One numbered before it is over, and
 * gets none: work left lying in it doesn't make it the sprint running now.
 */
export function openWindows(
  names: readonly string[],
  placed: ReadonlyMap<string, SprintDates>,
  lengthDays: number,
  today: string
): Map<string, SprintDates> {
  const out = new Map<string, SprintDates>();
  const now = isoDayNumber(today);
  const dated = Array.from(placed)
    .map(([name, d]) => ({ name, start: isoDayNumber(d.start) as number }))
    .sort((a, b) => a.start - b.start);
  const latest = dated[dated.length - 1];
  if (now === null || !latest) return out;
  const step = numberStep(dated.map((d) => d.name));
  const put = (name: string, start: number) =>
    out.set(nameMatch(name), {
      start: isoFromDayNumber(start),
      end: isoFromDayNumber(start + lengthDays - 1),
    });
  const L = lengthDays;
  let next = latest.start + Math.floor((now - latest.start) / L) * L;
  if (next <= latest.start) next = latest.start + L;
  const inOrder = [...names].sort(
    (a, b) => byNumbers(a, b) || a.localeCompare(b, "en", { numeric: true })
  );
  for (const name of inOrder) {
    if (byNumbers(name, latest.name) < 0) continue;
    const later = (numberGap(latest.name, name) ?? 0) / step;
    if (Number.isInteger(later) && later > 0 && later <= MOST_AHEAD) {
      put(name, latest.start + later * L);
    } else {
      put(name, next);
      next += L;
    }
  }
  return out;
}
