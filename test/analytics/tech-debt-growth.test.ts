import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectTechDebtAcceleration } from "@/lib/analytics/anti-patterns";
import type { TechDebtItem, Workspace } from "@/lib/stores/workspace-types";

/**
 * The debt alert (Home, the AI context, the Scrum patterns): more debt
 * raised than paid down over three months. It used to count the open items
 * of two months only, so what was fixed never counted and a steady team was
 * told its debt was "accumulating faster than resolving".
 */

const TODAY = new Date(2026, 11, 23, 12);
const daysAgo = (n: number) => {
  const d = new Date(TODAY);
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
let id = 0;
const debt = (
  raised: number,
  resolved?: number,
  over: Partial<TechDebtItem> = {}
): TechDebtItem => ({
  id: `d${++id}`,
  title: `Debt ${id}`,
  impact: 3,
  effort: 2,
  raisedAt: daysAgo(raised),
  ...(resolved === undefined ? {} : { resolvedAt: daysAgo(resolved) }),
  ...over,
});
const detect = (techDebt: TechDebtItem[]) =>
  detectTechDebtAcceleration({ techDebt } as unknown as Workspace);

beforeEach(() => {
  id = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TODAY);
});
afterEach(() => vi.useRealTimers());

describe("the tech-debt alert", () => {
  it("counts what was paid down: a list that shrank raises nothing", () => {
    // 4 raised this month and 12 older ones resolved: it said "4 new debt items in last 30 days vs. 0".
    const raised = [2, 9, 16, 23].map((d) => debt(d));
    const fixed = Array.from({ length: 12 }, (_, i) => debt(120 + i, 3 + i));
    expect(detect([...raised, ...fixed])).toBeNull();
  });

  it("leaves a steady team alone: five a month, each fixed within five weeks", () => {
    const steady = Array.from({ length: 60 }, (_, i) => {
      const at = i * 6;
      return at > 35 ? debt(at, at - 35) : debt(at);
    });
    expect(detect(steady)).toBeNull();
  });

  it("stays silent while a team writes down the debt it already knows", () => {
    // Eight items typed in when the register was started five weeks ago, dated that day, and three since.
    const started = [...Array.from({ length: 8 }, () => debt(35)), debt(20), debt(12), debt(4)];
    expect(detect(started)).toBeNull();
    // A quarter on, the same register has a past to compare with.
    const later = [...Array.from({ length: 8 }, () => debt(125)), debt(60), debt(30), debt(4)];
    expect(detect(later)).toMatchObject({
      description:
        "In the last 90 days 3 debt items were raised and 0 resolved: 3 more than before.",
    });
  });

  it("says both numbers when it is growing", () => {
    const raised = Array.from({ length: 15 }, (_, i) => debt(i * 6));
    const fixed = Array.from({ length: 6 }, (_, i) => debt(100 + i, i * 14));
    expect(detect([...raised, ...fixed])).toMatchObject({
      id: "TECH_DEBT_ACCELERATING",
      title: "Tech debt is growing faster than it is paid down",
      description:
        "In the last 90 days 15 debt items were raised and 6 resolved: 9 more than before.",
    });
  });

  it("needs three more, and half as many again", () => {
    const old = debt(200);
    expect(detect([old, debt(5), debt(20)])).toBeNull();
    expect(detect([old, debt(5), debt(20), debt(40)])).not.toBeNull();
    // 12 raised, 9 fixed: three more, but no more than a busy quarter.
    const twelve = Array.from({ length: 12 }, (_, i) => debt(i * 7));
    const nine = Array.from({ length: 9 }, (_, i) => debt(100 + i, i * 9));
    expect(detect([...twelve, ...nine])).toBeNull();
    expect(detect([...twelve, ...nine.slice(0, 8)])).not.toBeNull();
  });

  it("names open debt raised lately, the best payoff first, and reads odd dates as none", () => {
    const signal = detect([
      debt(3, undefined, { title: "Slow suite", impact: 4, effort: 4 }),
      debt(4, undefined, { title: "Script the deploy", impact: 5, effort: 1 }),
      debt(5, 1, { title: "Fixed already", impact: 5, effort: 1 }),
      debt(6),
      debt(7),
      debt(8, undefined, { raisedAt: "soon" }),
      debt(-4, undefined, { title: "From the future", impact: 5, effort: 1 }),
      debt(400, undefined, { title: "Old", impact: 5, effort: 1 }),
    ]);
    expect(signal?.description).toContain("5 debt items were raised and 1 resolved");
    expect(signal?.evidence[0]).toBe("Script the deploy (Impact 5, Effort 1)");
    expect(signal?.evidence.join()).not.toMatch(/Fixed already|From the future|Old/);
  });
});
