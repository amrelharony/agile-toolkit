import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectStaleImpediments } from "@/lib/analytics/anti-patterns";
import { workspaceInsights } from "@/lib/analytics/insights";
import { buildWorkspaceContext } from "@/lib/ai-prompts/cross-tool-context";
import type { Decision, Impediment, Sprint, Workspace } from "@/lib/stores/workspace-types";
import { createRng } from "@/lib/utils/random";

/**
 * The cards on Home about blockers and about an unusual sprint, and the
 * background every AI prompt gets: each on the team's own rows, by the same
 * rules as the page it sums up.
 */

const NOW = new Date(2026, 11, 23, 12);
const daysAgo = (n: number) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const blocker = (title: string, over: Partial<Impediment> = {}): Impediment => ({
  id: title,
  title,
  severity: "high",
  raisedAt: daysAgo(3),
  ...over,
});
const workspace = (over: Partial<Workspace>) =>
  ({
    teamMembers: [],
    sprints: [],
    stories: [],
    impediments: [],
    risks: [],
    okrs: [],
    decisions: [],
    techDebt: [],
    ...over,
  }) as Workspace;
const stale = (...impediments: Impediment[]) =>
  detectStaleImpediments(workspace({ impediments }), NOW);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("blockers that have waited too long", () => {
  it("go by the day they are due, as on the Impediments page, and are named", () => {
    // It said "1 aging impediment" and meant the second one.
    const overdue = blocker("Payment sandbox", {
      severity: "critical",
      raisedAt: daysAgo(13),
      dueDate: daysAgo(10),
    });
    const inTime = blocker("New laptops", { raisedAt: daysAgo(15), dueDate: daysAgo(-20) });
    expect(stale(overdue, inTime)).toMatchObject({
      title: "1 serious blocker has waited too long",
      description: "“Payment sandbox” is 10 days overdue.",
    });
    expect(stale(inTime)).toBeNull();
  });

  it("go by age when no day is set, two weeks at the least", () => {
    expect(stale(blocker("VPN", { raisedAt: daysAgo(15) }))?.description).toBe(
      "“VPN” has been open for 15 days."
    );
    expect(stale(blocker("VPN", { raisedAt: daysAgo(14) }))).toBeNull();
    // Expected days count as a date.
    expect(stale(blocker("VPN", { raisedAt: daysAgo(15), expectedResolutionDays: 30 }))).toBeNull();
    expect(
      stale(blocker("VPN", { raisedAt: daysAgo(6), expectedResolutionDays: 5 }))?.description
    ).toBe("“VPN” is 1 day overdue.");
    expect(stale(blocker("VPN", { raisedAt: "soon" }))).toBeNull();
  });

  it("are the serious open ones of the team, and an escalated one isn't escalated again", () => {
    const old = { raisedAt: daysAgo(40) };
    expect(stale(blocker("Printer", { ...old, severity: "medium" }))).toBeNull();
    expect(stale(blocker("Fixed", { ...old, resolvedAt: daysAgo(1) }))).toBeNull();
    // Ten days after somebody tried the page's example, Home raised a critical alert.
    expect(stale(blocker("Example", { ...old, id: "example-1" }))).toBeNull();
    const up = blocker("Licence", { ...old, escalatedAt: daysAgo(18) });
    expect(stale(up)?.recommendation).toBe("It is escalated already: ask for a date.");
    // The date it had is what has passed.
    const missed = blocker("Sandbox", { ...old, escalatedAt: daysAgo(18), dueDate: daysAgo(10) });
    expect(stale(missed)?.recommendation).toBe("It is escalated already: ask for a new date.");
    expect(stale(missed, up)?.recommendation).toBe("They are escalated already: ask for a date.");
    expect(stale(up, blocker("VPN", old))?.recommendation).toMatch(
      /escalate what the team can't clear itself\. 1 of them already is\.$/
    );
  });

  it("names the worst first, however they were stored", () => {
    const dayLate = ["Test data", "VPN", "Sign-off", "Laptops"].map((t) =>
      blocker(t, { dueDate: daysAgo(1) })
    );
    const undated = blocker("Old test server", { raisedAt: daysAgo(30) });
    const worst = blocker("Payment sandbox", { severity: "critical", dueDate: daysAgo(4) });
    // It named three that were a day late, and the critical one was in "3 more".
    expect(stale(...dayLate, undated, worst)?.description).toBe(
      "“Payment sandbox” is 4 days overdue, “Old test server” has been open for 30 days, “Test data” is 1 day overdue and 3 more."
    );
    expect(stale(...dayLate, undated, worst)?.evidence[0]).toBe(
      "Payment sandbox (critical) is 4 days overdue"
    );
  });

  it("names three and counts the rest", () => {
    const many = ["A", "B", "C", "D", "E"].map((t) => blocker(t, { raisedAt: daysAgo(20) }));
    expect(stale(...many)).toMatchObject({
      title: "5 serious blockers have waited too long",
      description:
        "“A” has been open for 20 days, “B” has been open for 20 days, “C” has been open for 20 days and 2 more.",
    });
  });
});

describe("an unusual sprint", () => {
  const sprints = (points: number[], from = 1): Sprint[] =>
    points.map((p, i) => {
      const end = new Date(Date.UTC(2025, 0, 14 * (i + 1)));
      const start = new Date(end.getTime() - 13 * 86_400_000);
      return {
        id: `s${from + i}`,
        name: `Sprint ${from + i}`,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        pointsPlanned: 30,
        pointsCompleted: p,
        status: "completed",
      } as Sprint;
    });
  const card = (points: number[], from?: number) =>
    workspaceInsights(workspace({ sprints: sprints(points, from) })).find(
      (i) => i.kind === "anomaly"
    );

  it("is the last one, by its own name, against what the ones before usually did", () => {
    const steady = [30, 31, 29, 30, 32, 28];
    expect(card([...steady, 5], 45)).toMatchObject({
      title: "Sprint 51 finished 5 points, less than half the usual 30",
      severity: "info",
    });
    // Once another sprint is finished it is history: it used to stay for good, as "Sprint 2".
    expect(card([...steady, 5, 30], 45)).toBeUndefined();
    expect(card([30, 5, ...steady, ...steady])).toBeUndefined();
    expect(card([...steady, 70])?.title).toBe(
      "Sprint 7 finished 70 points, more than twice the usual 30"
    );
  });

  it("isn't one half as long that finished half the points", () => {
    // Two-week sprints to Friday, then a week: "less than half the usual 30".
    let at = Date.UTC(2026, 0, 5);
    const run = (...rows: [weeks: number, points: number][]) =>
      rows.map(([weeks, points], i) => {
        const start = at;
        at += weeks * 7 * 86_400_000;
        const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
        return {
          ...sprints([points], i + 1)[0],
          startDate: iso(start),
          endDate: iso(at - 3 * 86_400_000),
        };
      });
    const odd = (list: Sprint[]) =>
      workspaceInsights(workspace({ sprints: list })).find((i) => i.kind === "anomaly");
    expect(odd(run([2, 30], [2, 31], [2, 29], [1, 14]))).toBeUndefined();
    expect(odd(run([2, 31], [2, 30], [2, 29], [1, 16], [1, 15], [1, 14]))).toBeUndefined();
    expect(odd(run([2, 30], [2, 31], [2, 29], [1, 6]))?.title).toBe(
      "Sprint 4 finished 1.2 points a working day, less than half the usual 3"
    );
  });

  it("finds a sprint with nothing done, which the old rule missed", () => {
    expect(card([30, 31, 29, 0])?.title).toMatch(/^Sprint 4 finished 0 points, less than half/);
    expect(card([30, 30, 30, 0])).toBeDefined();
    expect(card([28, 32, 30, 30])).toBeUndefined();
    expect(card([30, 30, 30, 40])).toBeUndefined();
    // Two sprints before it don't say what is usual.
    expect(card([30, 30, 5])).toBeUndefined();
  });

  it("stays away from a steady team, however long its history", () => {
    const rng = createRng(5);
    const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    let shown = 0;
    const TEAMS = 1000;
    for (let t = 0; t < TEAMS; t++) {
      const history = Array.from({ length: 24 }, () => Math.max(0, Math.round(30 + 6 * normal())));
      if (card(history)) shown++;
    }
    // Two standard deviations anywhere in the history showed it to 72% of them.
    expect(shown / TEAMS).toBeLessThan(0.03);
  });
});

describe("the background in an AI prompt", () => {
  it("counts no example blocker and no example decision", () => {
    const decision = (id: string) =>
      ({ id, title: id, decision: "", status: "proposed", date: "2026-12-01" }) as Decision;
    const context = buildWorkspaceContext(
      workspace({
        impediments: [
          blocker("Mine"),
          blocker("Theirs", { id: "example-1", severity: "critical" }),
        ],
        decisions: [decision("d1"), decision("example-2"), decision("example-3")],
      })
    );
    expect(context).toContain("Active impediments: 1 (1 high/critical)");
    expect(context).toContain("Decisions captured: 1 (1 ADR)");
  });
});
