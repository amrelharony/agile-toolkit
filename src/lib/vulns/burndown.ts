/**
 * The Vulnerability Burn-Down's numbers, shared by the page and
 * tool.vuln_burndown.list_state:
 *
 *   - how long a fix takes, counting the ones still open. An average over
 *     closed items alone leaves out the slowest, the ones nobody has fixed
 *     yet, so it looks best when the old ones are ignored. This is the
 *     Kaplan-Meier median: an open item counts as "not fixed by day n" for
 *     as long as it has been open. Elastic's security team moved to it for
 *     the same reason:
 *     https://www.elastic.co/security-labs/time-to-patch-metrics
 *   - deadlines kept, over the items whose deadline has passed. One fixed
 *     early with time to spare isn't counted before the slow ones found the
 *     same week can be;
 *   - what came in and what was fixed lately, which says whether the pile
 *     grows. A trend test on the number open can't: each day's pile is mostly
 *     the day before's, so its points aren't separate observations.
 *
 * Accepted risks are nobody's to fix, so they are left out of all three.
 * Days are local calendar days; the day found is day 0.
 */

import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { plural } from "@/lib/charts/chart-text";
import { addDays, dayNumber } from "@/lib/flow/days";
import type { VulnSeverity, Vulnerability } from "@/lib/stores/workspace-types";

/** Status, not the date, says a vulnerability is closed: a reopened one may keep an old date. */
export const isResolved = (v: Pick<Vulnerability, "status">): boolean => v.status === "resolved";

/** Waiting for a fix: neither resolved nor accepted. */
export const isActive = (v: Pick<Vulnerability, "status">): boolean =>
  v.status === "open" || v.status === "in_progress";

type Dated = Pick<Vulnerability, "status" | "openedAt" | "resolvedAt">;

/** Days from the day found to the fix, or to today. 0 when a date can't be read. */
export function ageDays(v: Dated, today: string): number {
  const from = dayNumber(v.openedAt);
  const to = dayNumber(isResolved(v) && v.resolvedAt ? v.resolvedAt : today);
  return from === null || to === null ? 0 : Math.max(0, to - from);
}

/** Waiting for a fix past its deadline. */
export const isOverdue = (v: Vulnerability, today: string): boolean =>
  isActive(v) && ageDays(v, today) > v.slaTargetDays;

/**
 * Days to fix, suggested from the severity, then shortened when it is being
 * exploited. The two exploited figures follow the deadlines CISA gave US
 * federal agencies in June 2026 (BOD 26-04), kept to what a team can tell
 * at a glance: 14 days for most exploited vulnerabilities, 3 when the
 * system also faces the internet.
 * https://www.tenable.com/blog/cisa-bod-26-04-FAQ-vulnerability-remediation-impact
 */
export function suggestedSla(
  severity: VulnSeverity,
  { exploited = false, exposed = false }: { exploited?: boolean; exposed?: boolean } = {}
): number {
  const base = SEVERITY_SLA[severity];
  return exploited ? Math.min(base, exposed ? 3 : 14) : base;
}

export const SEVERITY_SLA: Record<VulnSeverity, number> = {
  critical: 7,
  high: 30,
  medium: 60,
  low: 90,
};

const SEVERITY_RANK: Record<VulnSeverity, number> = { critical: 4, high: 3, medium: 2, low: 1 };

/** What to fix first: being exploited, then overdue, then severity, then the least time left. */
export function byUrgency(today: string): (a: Vulnerability, b: Vulnerability) => number {
  const key = (v: Vulnerability) => [
    isActive(v) ? 1 : 0,
    isActive(v) && v.exploited ? 1 : 0,
    isOverdue(v, today) ? 1 : 0,
    SEVERITY_RANK[v.severity] ?? 0,
    ageDays(v, today) - v.slaTargetDays,
  ];
  return (a, b) => {
    const x = key(a);
    const y = key(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return 0;
  };
}

export interface FixTime {
  /** Vulnerabilities read (accepted ones left out), and how many of them are fixed. */
  read: number;
  fixed: number;
  /** Half are fixed within this many days; null below 5 read, or while over half may still be open. */
  medianDays: number | null;
}

export function fixTime(vulns: readonly Vulnerability[], today: string): FixTime {
  const times = vulns
    .filter((v) => v.status !== "accepted" && dayNumber(v.openedAt) !== null)
    .map((v) => ({ days: ageDays(v, today), fixed: isResolved(v) }))
    .sort((a, b) => a.days - b.days);
  const fixed = times.filter((t) => t.fixed).length;
  let medianDays: number | null = null;
  if (enoughData(times.length, "distribution")) {
    let open = 1;
    for (let i = 0; i < times.length && medianDays === null; ) {
      const day = times[i].days;
      const atRisk = times.length - i;
      let fixes = 0;
      while (i < times.length && times[i].days === day) if (times[i++].fixed) fixes++;
      open *= 1 - fixes / atRisk;
      // A hair of slack: 1/2 reached through thirds and quarters is still half.
      if (open <= 0.5 + 1e-9) medianDays = day;
    }
  }
  return { read: times.length, fixed, medianDays };
}

export interface DeadlineRecord {
  /** Vulnerabilities whose deadline has passed. */
  due: number;
  /** Fixed on or before it. */
  kept: number;
}

export function deadlineRecord(vulns: readonly Vulnerability[], today: string): DeadlineRecord {
  const now = dayNumber(today);
  const due = vulns.filter((v) => {
    const found = dayNumber(v.openedAt);
    return (
      v.status !== "accepted" && found !== null && now !== null && now > found + v.slaTargetDays
    );
  });
  return {
    due: due.length,
    kept: due.filter((v) => isResolved(v) && ageDays(v, today) <= v.slaTargetDays).length,
  };
}

/** The days the in-and-out count reads. */
export const RECENT_DAYS = 28;

export interface RecentFlow {
  found: number;
  fixed: number;
}

/** Found and fixed in the last RECENT_DAYS days, today included. */
export function recentFlow(vulns: readonly Vulnerability[], today: string): RecentFlow {
  const now = dayNumber(today);
  const recent = (day: string | undefined) => {
    const n = dayNumber(day);
    return n !== null && now !== null && n <= now && n > now - RECENT_DAYS;
  };
  const counted = vulns.filter((v) => v.status !== "accepted");
  return {
    found: counted.filter((v) => recent(v.openedAt)).length,
    fixed: counted.filter((v) => isResolved(v) && recent(v.resolvedAt)).length,
  };
}

export type OpenRow = { date: string; total: number } & Record<VulnSeverity, number>;

/** Longer histories are read once a week, so the chart stays readable. */
const DAILY_UP_TO = 42;
/** The chart's reach, in days (two years). */
const CHART_DAYS = 728;

/**
 * Vulnerabilities open at the end of each day, or of each week over a longer
 * history, up to today. The steps are even: with one point per change, as
 * before, a quiet month was as wide as a busy day.
 */
export function openOverTime(vulns: readonly Vulnerability[], today: string): OpenRow[] {
  const end = dayNumber(today);
  const counted = vulns.filter((v) => v.status !== "accepted" && dayNumber(v.openedAt) !== null);
  if (end === null || counted.length === 0) return [];
  const first = Math.min(end, ...counted.map((v) => dayNumber(v.openedAt) as number));
  const span = Math.min(CHART_DAYS, end - first);
  const step = span > DAILY_UP_TO ? 7 : 1;
  const out: OpenRow[] = [];
  for (let back = Math.ceil(span / step) * step; back >= 0; back -= step) {
    const n = end - back;
    const row: OpenRow = {
      date: addDays(today, -back) as string,
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      total: 0,
    };
    for (const v of counted) {
      const closed = isResolved(v) ? dayNumber(v.resolvedAt) : null;
      if ((dayNumber(v.openedAt) as number) > n || (closed !== null && closed <= n)) continue;
      row[v.severity]++;
      row.total++;
    }
    out.push(row);
  }
  return out;
}

export interface VulnSummary {
  active: number;
  overdue: number;
  /** Being exploited and not fixed. */
  exploited: number;
  fixTime: FixTime;
  deadlines: DeadlineRecord;
  recent: RecentFlow;
}

export function vulnSummary(vulns: readonly Vulnerability[], today: string): VulnSummary {
  return {
    active: vulns.filter(isActive).length,
    overdue: vulns.filter((v) => isOverdue(v, today)).length,
    exploited: vulns.filter((v) => isActive(v) && v.exploited).length,
    fixTime: fixTime(vulns, today),
    deadlines: deadlineRecord(vulns, today),
    recent: recentFlow(vulns, today),
  };
}

const days = (n: number) => plural(n, "day");

/** Half are fixed within how long, in words, or why it can't be said yet. */
export function fixTimeText({ read, medianDays }: FixTime): string {
  if (medianDays !== null) {
    return medianDays === 0
      ? "Half are fixed on the day they're found, counting the ones still open."
      : `Half are fixed within ${days(medianDays)}, counting the ones still open.`;
  }
  return enoughData(read, "distribution")
    ? "Fewer than half are fixed so far, so there is no typical fix time yet."
    : `Log ${plural(MIN_SAMPLE.distribution - read, "more vulnerability", "more vulnerabilities")} to see a typical fix time.`;
}

/** What to do first, then which way the pile is going. */
export function vulnVerdict(s: VulnSummary): string {
  const first =
    s.active === 0
      ? "Nothing is waiting for a fix."
      : s.exploited > 0
        ? `Start with the ${s.exploited === 1 ? "one" : s.exploited} being exploited: ${plural(s.active, "vulnerability is", "vulnerabilities are")} waiting for a fix, ${s.overdue} overdue.`
        : `${plural(s.active, "vulnerability is", "vulnerabilities are")} waiting for a fix, ${s.overdue} overdue.`;
  const { found, fixed } = s.recent;
  if (found === 0 && fixed === 0) return first;
  const way =
    found > fixed ? "the pile is growing" : found < fixed ? "the pile is shrinking" : "it is level";
  return `${first} In the last ${RECENT_DAYS / 7} weeks ${found} came in and ${fixed} ${fixed === 1 ? "was" : "were"} fixed, so ${way}.`;
}
