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
import { dayNumber } from "@/lib/flow/days";
import * as backlog from "@/lib/analytics/backlog";
import { ageDays, isResolved, recentFlowText } from "@/lib/analytics/backlog";
import type { FixTime, RecentFlow } from "@/lib/analytics/backlog";
import type { VulnSeverity, Vulnerability } from "@/lib/stores/workspace-types";

export { RECENT_DAYS, ageDays, isResolved } from "@/lib/analytics/backlog";
export type { FixTime, RecentFlow } from "@/lib/analytics/backlog";

/** Waiting for a fix: neither resolved nor accepted. */
export const isActive = (v: Pick<Vulnerability, "status">): boolean =>
  v.status === "open" || v.status === "in_progress";

/** Waiting for a fix past its deadline. */
export const isOverdue = (v: Vulnerability, today: string): boolean =>
  isActive(v) && ageDays(v, today) > v.slaTargetDays;

/**
 * Not fixed in time: overdue now, or fixed after its deadline. isOverdue
 * alone says "no" the day a late one is fixed, as if it had been on time.
 */
export const missedDeadline = (v: Vulnerability, today: string): boolean =>
  v.status !== "accepted" && ageDays(v, today) > v.slaTargetDays;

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

/**
 * The days its risk suggests, while it is being exploited and its deadline
 * gives it longer; else null. A deadline only follows the risk inside Edit,
 * so one marked as exploited before that, or typed by an agent, keeps its 30
 * days and counts as in time. A longer deadline without that is the team's
 * own rule, and nothing to remark on.
 */
export function shorterDeadline(v: Vulnerability): number | null {
  const suggested = suggestedSla(v.severity, v);
  return isActive(v) && v.exploited && v.slaTargetDays > suggested ? suggested : null;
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

const counted = (vulns: readonly Vulnerability[]) => vulns.filter((v) => v.status !== "accepted");

/** How long a fix takes, over the vulnerabilities that are somebody's to fix. */
export const fixTime = (vulns: readonly Vulnerability[], today: string): FixTime =>
  backlog.fixTime(counted(vulns), today);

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

export const recentFlow = (vulns: readonly Vulnerability[], today: string): RecentFlow =>
  backlog.recentFlow(counted(vulns), today);

export const openOverTime = (vulns: readonly Vulnerability[], today: string) =>
  backlog.openOverTime(counted(vulns), today, ["critical", "high", "medium", "low"]);

export interface VulnSummary {
  active: number;
  overdue: number;
  /** Being exploited and not fixed. */
  exploited: number;
  /** Of those, the ones whose deadline is longer than their risk suggests. */
  longDeadlines: number;
  fixTime: FixTime;
  deadlines: DeadlineRecord;
  recent: RecentFlow;
}

export function vulnSummary(vulns: readonly Vulnerability[], today: string): VulnSummary {
  return {
    active: vulns.filter(isActive).length,
    overdue: vulns.filter((v) => isOverdue(v, today)).length,
    exploited: vulns.filter((v) => isActive(v) && v.exploited).length,
    longDeadlines: vulns.filter((v) => shorterDeadline(v) !== null).length,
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

/** Why "0 overdue" can't be trusted while an exploited one has a deadline from before. */
function longDeadlineText({ exploited, longDeadlines }: VulnSummary): string {
  if (longDeadlines === 0) return "";
  const which =
    exploited === 1
      ? "Its deadline is"
      : longDeadlines === exploited
        ? "Their deadlines are"
        : `The ${longDeadlines === 1 ? "deadline" : "deadlines"} of ${longDeadlines} of those ${exploited} ${longDeadlines === 1 ? "is" : "are"}`;
  return ` ${which} longer than the risk suggests: use Edit to shorten ${longDeadlines === 1 ? "it" : "them"}.`;
}

/** What to do first, then which way the pile is going. */
export function vulnVerdict(s: VulnSummary): string {
  const first =
    s.active === 0
      ? "Nothing is waiting for a fix."
      : s.exploited > 0
        ? `Start with the ${s.exploited === 1 ? "one" : s.exploited} being exploited: ${plural(s.active, "vulnerability is", "vulnerabilities are")} waiting for a fix, ${s.overdue} overdue.${longDeadlineText(s)}`
        : `${plural(s.active, "vulnerability is", "vulnerabilities are")} waiting for a fix, ${s.overdue} overdue.`;
  return `${first} ${recentFlowText(s.recent)}`.trimEnd();
}
