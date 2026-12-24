/**
 * The Accessibility Audit Tracker's numbers, shared by the page and
 * tool.a11y_tracker.list_state: which WCAG levels the open issues miss, how
 * long a fix takes counting the ones still open, and which way the pile goes
 * (lib/analytics/backlog).
 */

import * as backlog from "@/lib/analytics/backlog";
import { recentFlowText, type FixTime, type RecentFlow } from "@/lib/analytics/backlog";
import { MIN_SAMPLE, enoughData } from "@/lib/analytics/min-sample";
import { plural } from "@/lib/charts/chart-text";
import type { A11yIssue, A11ySeverity } from "@/lib/stores/workspace-types";
import { countsForNoLevel, findCriterion, type WcagLevel } from "./wcag";

export const A11Y_SEVERITIES = ["critical", "serious", "moderate", "minor"] as const;

const RANK: Record<A11ySeverity, number> = { critical: 4, serious: 3, moderate: 2, minor: 1 };
const LEVEL_RANK: Record<WcagLevel, number> = { A: 3, AA: 2, AAA: 1 };

export const isOpen = (i: Pick<A11yIssue, "status">): boolean => i.status !== "resolved";

export interface A11ySummary {
  open: number;
  /** Distinct criteria with an open issue, by level. */
  failing: Record<WcagLevel, string[]>;
  /** Open issues whose text names no WCAG 2.2 criterion, so their level isn't known. */
  noLevel: number;
  fixTime: FixTime;
  recent: RecentFlow;
}

const byNumber = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

export function a11ySummary(issues: readonly A11yIssue[], today: string): A11ySummary {
  const open = issues.filter(isOpen);
  const failing: Record<WcagLevel, Set<string>> = { A: new Set(), AA: new Set(), AAA: new Set() };
  let noLevel = 0;
  for (const i of open) {
    const c = findCriterion(i.wcagCriterion);
    if (c) failing[c.level].add(c.id);
    else if (!countsForNoLevel(i.wcagCriterion)) noLevel++;
  }
  return {
    open: open.length,
    failing: {
      A: Array.from(failing.A).sort(byNumber),
      AA: Array.from(failing.AA).sort(byNumber),
      AAA: Array.from(failing.AAA).sort(byNumber),
    },
    noLevel,
    fixTime: backlog.fixTime(issues, today),
    recent: backlog.recentFlow(issues, today),
  };
}

export const openByDay = (issues: readonly A11yIssue[], today: string) =>
  backlog.openOverTime(issues, today, A11Y_SEVERITIES);

/** Fix first: open, then severity, then level (A before AA), then the longest open. */
export function byUrgency(today: string): (a: A11yIssue, b: A11yIssue) => number {
  const key = (i: A11yIssue) => {
    const level = findCriterion(i.wcagCriterion)?.level;
    return [
      isOpen(i) ? 1 : 0,
      RANK[i.severity] ?? 0,
      level ? LEVEL_RANK[level] : 0,
      backlog.ageDays(i, today),
    ];
  };
  return (a, b) => {
    const x = key(a);
    const y = key(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return 0;
  };
}

/** The criteria behind the "missed" tile, and the open issues it can't place. */
export function missedHint(s: A11ySummary): string | undefined {
  const ids = [...s.failing.A, ...s.failing.AA].join(", ");
  const unknown = s.noLevel > 0 ? `${s.noLevel} open with no criterion` : "";
  return [ids, unknown].filter(Boolean).join("; ") || undefined;
}

/**
 * Where the log stands against Level AA, then which way the pile is going.
 * An open issue with no criterion may miss A or AA, so it is never read as
 * "no open issue at Level A or AA": three issues typed as axe names its
 * rules ("label", "image-alt", "color-contrast") used to be.
 */
export function a11yVerdict(s: A11ySummary): string {
  const a = s.failing.A.length;
  const aa = s.failing.AA.length;
  const level =
    a + aa > 0
      ? `Not at WCAG 2.2 Level AA: ${plural(a + aa, "criterion has", "criteria have")} an open issue (${a} at A, ${aa} at AA). AA needs every one of them met, whatever the severity.`
      : s.noLevel > 0
        ? `${plural(s.noLevel, "open issue names", "open issues name")} no WCAG 2.2 criterion, so ${s.noLevel === 1 ? "its level isn't" : "their level isn't"} known. Add it with Edit, or type best practice if none applies.`
        : "No open issue at Level A or AA. That covers what was checked, so it isn't a pass on its own.";
  return `${level} ${recentFlowText(s.recent)}`.trimEnd();
}

export function a11yFixTimeText({ read, medianDays }: FixTime): string {
  if (medianDays !== null) {
    return medianDays === 0
      ? "Half are fixed on the day they're found, counting the ones still open."
      : `Half are fixed within ${plural(medianDays, "day")}, counting the ones still open.`;
  }
  return enoughData(read, "distribution")
    ? "Fewer than half are fixed so far, so there is no typical fix time yet."
    : `Log ${plural(MIN_SAMPLE.distribution - read, "more issue")} to see a typical fix time.`;
}

/** The text on one line, cut to 40 characters. */
function short(text: string): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  return chars.length > 40 ? `${chars.slice(0, 39).join("").trimEnd()}…` : chars.join("");
}

/**
 * What an issue is called in its toasts and in its row's Status, Edit and
 * Remove controls: its component and criterion, then the start of its
 * description when it has one, "Header, WCAG 1.4.3: Grey nav links on
 * white". Component and criterion alone gave two issues on one component and
 * criterion, such as two contrast failures on the header, one name.
 */
export function issueLabel(
  i: Pick<A11yIssue, "component" | "wcagCriterion" | "description">
): string {
  const name = `${short(i.component)}, WCAG ${i.wcagCriterion}`;
  const about = short(i.description ?? "");
  return about ? `${name}: ${about}` : name;
}
