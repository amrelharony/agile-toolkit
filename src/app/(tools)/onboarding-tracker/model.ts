/**
 * The Onboarding Tracker's data and its numbers: new joiners with their
 * milestones, the milestone template new people start from, and the ramp.
 * Pure, so the page, the example, the Markdown export and the tests share
 * one definition of each number.
 *
 * People stay a blob under STORAGE_KEY and the template a second one under
 * TEMPLATES_KEY (null means the built-ins). `normalizeOnboardees` reads
 * every shape saved so far: a legacy milestone has only a name, so it is
 * linked to the built-in template of that exact name and takes its mark.
 * The KPIs find "first PR" and "productive" by the mark each milestone
 * carries, never by the name, which can now be edited.
 */

import type { TeamMember } from "@/lib/stores/workspace-types";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { isIsoDate, isoDayNumber } from "@/lib/sprints/calendar";
import { findRosterMember } from "@/lib/team/names";

export const STORAGE_KEY = "agile-toolkit:onboarding-tracker";
/** The milestone template; null (or nothing saved) means the built-ins. */
export const TEMPLATES_KEY = "agile-toolkit:onboarding-tracker:templates";

/** What a milestone tells the KPIs: the first PR, or being productive. */
export type MilestoneMark = "first-pr" | "productive";

export const MARK_LABELS: Record<MilestoneMark, string> = {
  "first-pr": "First PR",
  productive: "Productive",
};

export interface MilestoneTemplate {
  id: string;
  name: string;
  targetDays: number;
  marks?: MilestoneMark;
}

export const BUILT_IN_TEMPLATES: readonly MilestoneTemplate[] = [
  { id: "first-commit", name: "First commit", targetDays: 3 },
  { id: "first-pr", name: "First PR", targetDays: 7, marks: "first-pr" },
  { id: "first-merge", name: "First merge", targetDays: 14 },
  { id: "first-deploy", name: "First production deploy", targetDays: 30 },
  { id: "independent-feature", name: "Independent feature", targetDays: 60, marks: "productive" },
  { id: "mentor-peer", name: "Mentor a peer", targetDays: 90 },
];

export interface Milestone {
  id: string;
  /** The template it was copied from (a legacy one is linked by its name). */
  templateId?: string;
  name: string;
  targetDays: number;
  /** The template's mark when it was copied; the person keeps their copy. */
  marks?: MilestoneMark;
  /** "YYYY-MM-DD": the day it was reached, backdatable. */
  completedAt?: string;
  notes?: string;
}

export interface Onboardee {
  id: string;
  name: string;
  /** TeamMember.id when the name is on the Team roster. */
  memberId?: string;
  role?: string;
  /** The teammate who shows them around. */
  buddy?: string;
  buddyMemberId?: string;
  /** "YYYY-MM-DD". */
  startDate: string;
  milestones: Milestone[];
  description?: string;
}

/** The longest target a milestone can have, in days. */
export const TARGET_MAX = 365;

const MARKS: readonly MilestoneMark[] = ["first-pr", "productive"];
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** A whole number of days from 1 to TARGET_MAX. */
export const isTarget = (n: unknown): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= TARGET_MAX;

/** A "YYYY-MM-DD" that exists. */
export const isIsoDay = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && isIsoDate(v);

/**
 * The saved template, or null for the built-ins (nothing saved, or a value
 * that isn't a list). Rows that aren't templates are dropped, and a second
 * template with a mark already taken loses it, so each mark is one milestone.
 */
export function normalizeTemplates(raw: unknown): MilestoneTemplate[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const marked = new Set<MilestoneMark>();
  const out: MilestoneTemplate[] = [];
  for (const t of raw) {
    if (!isObject(t)) continue;
    const id = str(t.id);
    const name = str(t.name)?.trim();
    if (!id || !name || seen.has(id) || !isTarget(t.targetDays)) continue;
    seen.add(id);
    const mark = MARKS.includes(t.marks as MilestoneMark) ? (t.marks as MilestoneMark) : undefined;
    const template: MilestoneTemplate = { id, name, targetDays: t.targetDays };
    if (mark && !marked.has(mark)) {
      template.marks = mark;
      marked.add(mark);
    }
    out.push(template);
  }
  return out;
}

/** The template new people start from. */
export function templatesOf(raw: unknown): readonly MilestoneTemplate[] {
  return normalizeTemplates(raw) ?? BUILT_IN_TEMPLATES;
}

const BUILT_IN_BY_NAME = new Map(BUILT_IN_TEMPLATES.map((t) => [t.name, t]));

function normalizeMilestone(raw: unknown, i: number): Milestone | null {
  if (!isObject(raw)) return null;
  const name = str(raw.name) ?? "";
  // Spread first: a field a later version adds survives a write from this one.
  const m: Milestone = {
    ...(raw as Partial<Milestone>),
    id: str(raw.id) || `milestone-${i}`,
    name,
    targetDays: typeof raw.targetDays === "number" ? raw.targetDays : Number(raw.targetDays) || 0,
  };
  if (m.marks !== undefined && !MARKS.includes(m.marks)) delete m.marks;
  // A legacy milestone had only its name: link it to the built-in of that
  // name and give it that built-in's mark, the KPI the name used to count
  // for. Only here: a milestone copied from an edited template keeps the
  // template's mark, or none, and is never read from the built-ins.
  if (!str(m.templateId)) {
    delete m.templateId;
    const builtIn = BUILT_IN_BY_NAME.get(name);
    if (builtIn) {
      m.templateId = builtIn.id;
      if (builtIn.marks && m.marks === undefined) m.marks = builtIn.marks;
    }
  }
  for (const k of ["completedAt", "notes"] as const) {
    if (m[k] !== undefined && typeof m[k] !== "string") delete m[k];
  }
  return m;
}

/**
 * The people in any shape saved so far. Rows that aren't people are
 * dropped; nothing else changes, so it is safe on every read and write.
 */
export function normalizeOnboardees(raw: unknown): Onboardee[] {
  if (!Array.isArray(raw)) return [];
  const out: Onboardee[] = [];
  raw.forEach((p, i) => {
    if (!isObject(p)) return;
    const person: Onboardee = {
      ...(p as Partial<Onboardee>),
      id: str(p.id) || `person-${i}`,
      name: str(p.name) ?? "",
      startDate: str(p.startDate) ?? "",
      milestones: Array.isArray(p.milestones)
        ? p.milestones.flatMap((m, j) => normalizeMilestone(m, j) ?? [])
        : [],
    };
    for (const k of ["memberId", "role", "buddy", "buddyMemberId", "description"] as const) {
      if (person[k] !== undefined && typeof person[k] !== "string") delete person[k];
    }
    out.push(person);
  });
  return out;
}

/**
 * The roster member someone is: by the member id stamped on them, so a
 * rename on the Team page keeps the link, else by name.
 */
export function memberFor<T extends Pick<TeamMember, "id" | "name">>(
  roster: readonly T[],
  memberId: string | undefined,
  name: string | undefined
): T | undefined {
  const byId = memberId ? roster.find((m) => m.id === memberId) : undefined;
  return byId ?? findRosterMember(roster, name);
}

/**
 * The person as the roster names them now: the joiner and the buddy are
 * read through their member ids, so a rename on the Team page shows here
 * (the saved names change at the next edit). The same object when nothing
 * changed, so the numbers over it aren't recomputed.
 */
export function withRosterNames(p: Onboardee, roster: readonly TeamMember[]): Onboardee {
  const member = p.memberId ? roster.find((m) => m.id === p.memberId) : undefined;
  const buddy = p.buddyMemberId ? roster.find((m) => m.id === p.buddyMemberId) : undefined;
  const name = member?.name.trim() || p.name;
  const buddyName = buddy?.name.trim() || p.buddy;
  if (name === p.name && buddyName === p.buddy) return p;
  return { ...p, name, ...(buddyName !== undefined ? { buddy: buddyName } : {}) };
}

/** A person's own copy of the template, with fresh ids. */
export function milestonesFrom(
  templates: readonly MilestoneTemplate[],
  newId: () => string
): Milestone[] {
  return templates.map((t) => ({
    id: newId(),
    templateId: t.id,
    name: t.name,
    targetDays: t.targetDays,
    ...(t.marks ? { marks: t.marks } : {}),
  }));
}

/**
 * The milestone's mark: its own copy, taken from the template when the
 * person was added (a legacy milestone gets its built-in's mark when it is
 * read). Never read from the name, nor from the built-ins: a mark moved or
 * cleared in the template would otherwise still count for a new joiner.
 */
export function markOf(m: Pick<Milestone, "marks">): MilestoneMark | undefined {
  return m.marks;
}

/** Calendar days from `from` to `to`; null when either isn't a day. */
export function daysBetween(from: string, to: string): number | null {
  const a = isoDayNumber(from);
  const b = isoDayNumber(to);
  return a === null || b === null ? null : b - a;
}

/** "Day N" since the start; negative before it; null without a start date. */
export function dayOf(person: Pick<Onboardee, "startDate">, today: string): number | null {
  return daysBetween(person.startDate, today);
}

/**
 * Not started yet: the start date is still ahead. Such a joiner is upcoming,
 * not an active onboardee: left out of the counts, the averages and the
 * verdict until their first day.
 */
export function isUpcoming(person: Pick<Onboardee, "startDate">, today: string): boolean {
  const day = dayOf(person, today);
  return day !== null && day < 0;
}

export type MilestoneStatus = "done" | "overdue" | "due-soon" | "on-track";

/** A milestone is due soon in this last share of its own step. */
const DUE_SOON_SHARE = 1 / 5;

/**
 * Where a milestone stands, used by both the KPIs and the milestone cards so
 * they always agree. An incomplete milestone is "overdue" once the days
 * since start pass its target, and "due soon", which is no warning, in the
 * last fifth of its own step: the days from the target before it in `plan`
 * (the person's milestones) to its own. The two never overlap. The AI prompt
 * counts and lists them apart, as the page's card does.
 *
 * It used to be "at risk" from half of its target on, counted from the start
 * date, so somebody exactly on plan had a milestone at risk on 83 of their
 * first 90 days.
 */
export function milestoneStatus(
  elapsedDays: number,
  milestone: Pick<Milestone, "targetDays" | "completedAt">,
  plan: readonly Pick<Milestone, "targetDays">[]
): MilestoneStatus {
  const target = milestone.targetDays;
  if (milestone.completedAt) return "done";
  // A missing or non-positive target (legacy data) can't be late.
  if (!Number.isFinite(target) || target <= 0) return "on-track";
  if (elapsedDays > target) return "overdue";
  const from = Math.max(0, ...plan.map((m) => m.targetDays).filter((t) => t < target));
  return elapsedDays > target - (target - from) * DUE_SOON_SHARE ? "due-soon" : "on-track";
}

/** Finished = every milestone done. Someone with no milestones is still active. */
export function isFinished(person: Pick<Onboardee, "milestones">): boolean {
  return person.milestones.length > 0 && person.milestones.every((m) => Boolean(m.completedAt));
}

/** Days from the start to the day it was reached (0 when reached before the start). */
export function daysToComplete(
  person: Pick<Onboardee, "startDate">,
  m: Pick<Milestone, "completedAt">
): number | null {
  if (!m.completedAt) return null;
  const d = daysBetween(person.startDate, m.completedAt);
  return d === null ? null : Math.max(0, d);
}

/**
 * A KPI over people: how many reached it, and the mean once
 * MIN_SAMPLE.average did. The mean is of those who got there, so it is at its
 * best while slow starters are still on their way: it never goes without how
 * many are still waiting, and for how long.
 */
export interface MarkStat {
  n: number;
  /** Mean days, from MIN_SAMPLE.average people; null below. */
  avg: number | null;
  /** Each person's days, in people order. */
  values: { name: string; days: number }[];
  /** People who have started, with the milestone on their plan and not reached. */
  waiting: number;
  /** The most days any of them has been waiting since their start; null with nobody. */
  longestWait: number | null;
}

export interface OnboardingStats {
  /** Started and not finished. */
  active: number;
  finished: number;
  /** Not started yet (isUpcoming): in no other count, and out of the averages. */
  upcoming: number;
  overdue: number;
  dueSoon: number;
  firstPr: MarkStat;
  productive: MarkStat;
}

function markStat(people: readonly Onboardee[], mark: MilestoneMark, today: string): MarkStat {
  const values: { name: string; days: number }[] = [];
  const waits: number[] = [];
  for (const p of people) {
    // The earliest reached milestone with the mark, if a person has two.
    const marked = p.milestones.filter((m) => markOf(m) === mark);
    const days = marked.map((m) => daysToComplete(p, m)).filter((d): d is number => d !== null);
    const since = dayOf(p, today);
    if (days.length > 0) values.push({ name: p.name, days: Math.min(...days) });
    else if (marked.some((m) => !m.completedAt) && since !== null && since >= 0) waits.push(since);
  }
  const avg =
    values.length >= MIN_SAMPLE.average
      ? values.reduce((s, v) => s + v.days, 0) / values.length
      : null;
  return {
    n: values.length,
    avg,
    values,
    waiting: waits.length,
    longestWait: waits.length > 0 ? Math.max(...waits) : null,
  };
}

export function onboardingStats(people: readonly Onboardee[], today: string): OnboardingStats {
  let overdue = 0;
  let dueSoon = 0;
  let finished = 0;
  // A joiner who hasn't started isn't onboarding yet: a milestone ticked
  // ahead of the start would otherwise count as reached on day 0.
  const started = people.filter((p) => !isUpcoming(p, today));
  for (const p of started) {
    if (isFinished(p)) finished++;
    const elapsed = dayOf(p, today) ?? 0;
    for (const m of p.milestones) {
      const s = milestoneStatus(elapsed, m, p.milestones);
      if (s === "overdue") overdue++;
      else if (s === "due-soon") dueSoon++;
    }
  }
  return {
    active: started.length - finished,
    finished,
    upcoming: people.length - started.length,
    overdue,
    dueSoon,
    firstPr: markStat(started, "first-pr", today),
    productive: markStat(started, "productive", today),
  };
}

export interface RampPoint {
  day: number;
  /** Mean % of milestones reached by that day; null below MIN_SAMPLE.average people. */
  avgPct: number | null;
  /** People who have reached the day (started at least that many days ago). */
  reached: number;
}

/**
 * The days the curve can draw. Fewer people reach each later day, so these
 * are always the first days; just one (everyone started less than a step
 * ago) makes no line, so the chart draws it as a dot.
 */
export function plottedPoints(ramp: readonly RampPoint[]): number {
  return ramp.filter((p) => p.avgPct !== null).length;
}

/** How far the ramp runs: the longest target among the people's milestones. */
export function rampLength(people: readonly Onboardee[]): number {
  let max = 0;
  for (const p of people) for (const m of p.milestones) if (m.targetDays > max) max = m.targetDays;
  return max;
}

/**
 * The average share of milestones reached by each day since the start,
 * counting at day d only the people who started at least d days ago.
 * (Everyone used to count at every day, so a joiner of three days dragged
 * the day-60 point down with their day-3 progress.) A point needs
 * MIN_SAMPLE.average people; the curve runs to the longest target.
 */
export function rampCurve(
  people: readonly Onboardee[],
  today: string,
  opts: { step?: number; maxDay?: number } = {}
): RampPoint[] {
  const step = Math.max(1, Math.floor(opts.step ?? 5));
  const longest = opts.maxDay ?? rampLength(people);
  if (longest <= 0) return [];
  const maxDay = Math.ceil(longest / step) * step;
  const out: RampPoint[] = [];
  for (let d = 0; d <= maxDay; d += step) {
    let sum = 0;
    let reached = 0;
    for (const p of people) {
      const since = dayOf(p, today);
      if (p.milestones.length === 0 || since === null || since < d) continue;
      reached++;
      const done = p.milestones.filter((m) => {
        const days = daysToComplete(p, m);
        return days !== null && days <= d;
      }).length;
      sum += (done / p.milestones.length) * 100;
    }
    out.push({
      day: d,
      avgPct: reached >= MIN_SAMPLE.average ? sum / reached : null,
      reached,
    });
  }
  return out;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "Ana", "Ana and Ben", "Ana, Ben and Cleo", "4 people". */
function names(list: readonly string[]): string {
  if (list.length > 3) return `${list.length} people`;
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/**
 * The one sentence over the people: who has milestones overdue and who is
 * on track, then how many milestones are due soon. Joiners who haven't
 * started are named apart ("Ana starts later"), never called on track.
 */
export function onboardingVerdict(people: readonly Onboardee[], today: string): string {
  if (people.length === 0) return "No new joiners yet.";
  const upcoming = people.filter((p) => isUpcoming(p, today)).map((p) => p.name);
  const later =
    upcoming.length > 0
      ? `${names(upcoming)} ${plural(upcoming.length, "starts", "start")} later`
      : "";
  const started = people.filter((p) => !isUpcoming(p, today));
  if (started.length === 0) return `${later}: no milestone is due yet.`;
  return later ? `${startedVerdict(started, today)} ${later}.` : startedVerdict(started, today);
}

/** onboardingVerdict over the joiners who have started. */
function startedVerdict(people: readonly Onboardee[], today: string): string {
  const active = people.filter((p) => !isFinished(p));
  if (active.length === 0) {
    return people.length === 1
      ? `${people[0].name} has reached every milestone.`
      : `All ${people.length} new joiners have reached every milestone.`;
  }
  const counted = active.map((p) => {
    const elapsed = dayOf(p, today) ?? 0;
    const n = p.milestones.filter(
      (m) => milestoneStatus(elapsed, m, p.milestones) === "overdue"
    ).length;
    return { name: p.name, n };
  });
  const late = counted.filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  const others = counted.filter((x) => x.n === 0);
  const { dueSoon } = onboardingStats(active, today);
  if (late.length > 0) {
    const head =
      late.length === 1
        ? `${late[0].name} has ${late[0].n} ${plural(late[0].n, "milestone", "milestones")} overdue`
        : `${names(late.map((l) => `${l.name} (${l.n})`))} have milestones overdue`;
    // Due soon is on plan, so nobody is less on track for it.
    const tail =
      others.length > 0
        ? `; ${names(others.map((x) => x.name))} ${plural(others.length, "is", "are")} on track`
        : "";
    const soon =
      dueSoon > 0
        ? `; ${dueSoon} more ${plural(dueSoon, "milestone is", "milestones are")} due soon`
        : "";
    return `${head}${tail}${soon}.`;
  }
  const fine =
    active.length === 1
      ? `${active[0].name} is on track`
      : `All ${active.length} new joiners are on track`;
  return dueSoon > 0
    ? `${fine}; ${dueSoon} ${plural(dueSoon, "milestone is", "milestones are")} due soon.`
    : `${fine}.`;
}
