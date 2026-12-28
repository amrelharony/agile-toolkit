import { describe, expect, it } from "vitest";
import type { Vulnerability } from "@/lib/stores/workspace-types";
import {
  ageDays,
  byUrgency,
  deadlineRecord,
  fixTime,
  fixTimeText,
  isOverdue,
  missedDeadline,
  openOverTime,
  recentFlow,
  suggestedSla,
  vulnSummary,
  vulnVerdict,
} from "@/lib/vulns/burndown";
import { addDays } from "@/lib/flow";

const TODAY = "2026-12-22";
const ago = (n: number) => addDays(TODAY, -n) as string;
let n = 0;
const vuln = (found: number, fixed: number | null, patch: Partial<Vulnerability> = {}) =>
  ({
    id: `v${n++}`,
    severity: "high",
    status: fixed === null ? "open" : "resolved",
    openedAt: ago(found),
    ...(fixed === null ? {} : { resolvedAt: ago(fixed) }),
    slaTargetDays: 30,
    ...patch,
  }) as Vulnerability;

describe("how long a fix takes", () => {
  it("REGRESSION: counts the ones nobody has fixed", () => {
    // Three quick fixes and four open for months. The average of the closed ones was 3 days.
    const list = [
      vuln(50, 48),
      vuln(40, 37),
      vuln(30, 26),
      ...[200, 180, 150, 120].map((d) => vuln(d, null)),
    ];
    expect(fixTime(list, TODAY)).toEqual({ read: 7, fixed: 3, medianDays: null });
    expect(fixTimeText(fixTime(list, TODAY))).toMatch(/^Fewer than half are fixed so far/);
  });

  it("is the plain median once everything is fixed", () => {
    const list = [2, 4, 6, 8, 10].map((d) => vuln(d, 0));
    expect(fixTime(list, TODAY).medianDays).toBe(6);
  });

  it("is the Kaplan-Meier median with some still open", () => {
    // Fixed at 1, 3, 5, 9; open for 2 and 7 days. S: 5/6, then ×3/4 = .625, ×2/3 = .417.
    const list = [vuln(1, 0), vuln(3, 0), vuln(5, 0), vuln(9, 0), vuln(2, null), vuln(7, null)];
    expect(fixTime(list, TODAY).medianDays).toBe(5);
  });

  it("waits for five, leaves accepted risks out, and reads a same-day fix as day 0", () => {
    const four = [1, 2, 3, 4].map((d) => vuln(d, 0));
    expect(fixTime(four, TODAY).medianDays).toBeNull();
    expect(fixTimeText(fixTime(four, TODAY))).toBe(
      "Log 1 more vulnerability to see a typical fix time."
    );
    expect(fixTime([...four, vuln(90, null, { status: "accepted" })], TODAY).read).toBe(4);
    expect(
      fixTime(
        Array.from({ length: 5 }, () => vuln(3, 3)),
        TODAY
      ).medianDays
    ).toBe(0);
  });
});

describe("deadlines", () => {
  it("counts only the ones whose deadline has passed", () => {
    const list = [
      vuln(60, 40), // kept
      vuln(60, 10), // late
      vuln(60, null), // never
      vuln(10, 5), // fixed early, but not due yet
      vuln(30, null), // due today: still in time
      vuln(99, null, { status: "accepted" }),
    ];
    expect(deadlineRecord(list, TODAY)).toEqual({ due: 3, kept: 1 });
    expect(isOverdue(list[4], TODAY)).toBe(false);
    expect(isOverdue(list[2], TODAY)).toBe(true);
  });

  it("one fixed late stays a missed deadline, though nothing is overdue any more", () => {
    const late = vuln(45, 0);
    expect([isOverdue(late, TODAY), missedDeadline(late, TODAY)]).toEqual([false, true]);
    expect(missedDeadline(vuln(45, 20), TODAY)).toBe(false);
    expect(missedDeadline(vuln(45, null), TODAY)).toBe(true);
    expect(missedDeadline(vuln(45, null, { status: "accepted" }), TODAY)).toBe(false);
  });

  it("a reopened one ages again, whatever date it kept", () => {
    const reopened = vuln(60, 50, { status: "open" });
    expect(ageDays(reopened, TODAY)).toBe(60);
    expect(isOverdue(reopened, TODAY)).toBe(true);
  });

  it("suggests less time for one being exploited, never more", () => {
    expect(suggestedSla("high")).toBe(30);
    expect(suggestedSla("high", { exposed: true })).toBe(30);
    expect(suggestedSla("low", { exploited: true })).toBe(14);
    expect(suggestedSla("low", { exploited: true, exposed: true })).toBe(3);
    expect(suggestedSla("critical", { exploited: true })).toBe(7);
  });
});

describe("order and flow", () => {
  it("puts exploited ones first, then overdue, then severity; closed ones last", () => {
    const list = [
      vuln(1, null, { id: "critical", severity: "critical" }),
      vuln(200, null, { id: "overdue", severity: "low" }),
      vuln(1, null, { id: "exploited", severity: "low", exploited: true }),
      vuln(300, 1, { id: "closed", severity: "critical", exploited: true }),
      vuln(20, null, { id: "sooner" }),
      vuln(2, null, { id: "later" }),
    ];
    expect(list.sort(byUrgency(TODAY)).map((v) => v.id)).toEqual([
      "exploited",
      "overdue",
      "critical",
      "sooner",
      "later",
      "closed",
    ]);
  });

  it("says which way the pile is going from what came in and went out", () => {
    const list = [vuln(5, null), vuln(27, null), vuln(28, null), vuln(90, 3), vuln(90, 60)];
    expect(recentFlow(list, TODAY)).toEqual({ found: 2, fixed: 1 });
    expect(vulnVerdict(vulnSummary(list, TODAY))).toBe(
      "3 vulnerabilities are waiting for a fix, 0 overdue. In the last 4 weeks 2 came in and 1 was fixed, so the pile is growing."
    );
    expect(vulnVerdict(vulnSummary([], TODAY))).toBe("Nothing is waiting for a fix.");
  });

  it("says when an exploited one has longer than its risk suggests, so 0 overdue isn't good news", () => {
    const hit = (slaTargetDays: number, patch: Partial<Vulnerability> = {}) =>
      vuln(5, null, { exploited: true, slaTargetDays, ...patch });
    const says = (...list: Vulnerability[]) =>
      /overdue\.(.*?) ?In the last/.exec(vulnVerdict(vulnSummary(list, TODAY)))![1].trim();
    expect(says(hit(30))).toBe(
      "Its deadline is longer than the risk suggests: use Edit to shorten it."
    );
    expect(says(hit(30), hit(30))).toBe(
      "Their deadlines are longer than the risk suggests: use Edit to shorten them."
    );
    expect(says(hit(30), hit(14), hit(10))).toBe(
      "The deadline of 1 of those 3 is longer than the risk suggests: use Edit to shorten it."
    );
    expect(says(hit(30), hit(14, { exposed: true }), hit(10))).toBe(
      "The deadlines of 2 of those 3 are longer than the risk suggests: use Edit to shorten them."
    );
    // Kept to it, not exploited, or nobody's to fix: nothing to say.
    expect(says(hit(14), vuln(5, null, { slaTargetDays: 90 }))).toBe("");
    expect(says(vuln(5, null), hit(30, { status: "accepted" }))).toBe("");
  });
});

describe("open over time", () => {
  it("REGRESSION: steps evenly, so a quiet month is a month wide", () => {
    const rows = openOverTime([vuln(40, 2), vuln(39, null)], TODAY);
    expect(rows).toHaveLength(41);
    expect(rows[0]).toMatchObject({ date: ago(40), total: 1 });
    expect(rows.at(-3)).toMatchObject({ date: ago(2), total: 1 });
    expect(rows.at(-1)).toMatchObject({ date: TODAY, high: 1, total: 1 });
  });

  it("goes weekly over a longer history, still ending today", () => {
    const rows = openOverTime([vuln(100, null)], TODAY);
    expect(rows).toHaveLength(16);
    expect(rows.at(-1)?.date).toBe(TODAY);
    expect(rows.at(-2)?.date).toBe(ago(7));
    expect(rows.slice(1).every((r) => r.total === 1)).toBe(true);
  });

  it("survives a date that can't be read, and one from the far past", () => {
    const bad = vuln(1, null, { openedAt: "soon" });
    expect(openOverTime([bad], TODAY)).toEqual([]);
    expect(ageDays(bad, TODAY)).toBe(0);
    expect(openOverTime([vuln(1, null, { openedAt: "0001-01-01" })], TODAY)).toHaveLength(105);
  });
});
