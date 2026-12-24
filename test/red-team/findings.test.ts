import { describe, expect, it } from "vitest";
import { attackState, countAttacks, parseTries, triesOf, triesText } from "@/lib/red-team/findings";
import type { RedTeamFinding } from "@/lib/stores/workspace-types";

type Row = Pick<RedTeamFinding, "successful" | "resolvedAt" | "severity">;

const row = (
  successful: boolean,
  severity: RedTeamFinding["severity"] = "high",
  resolved = false
): Row => ({
  successful,
  severity,
  ...(resolved ? { resolvedAt: "2026-12-01T10:00:00.000Z" } : {}),
});

describe("attackState: open means it worked and isn't fixed", () => {
  it("puts every finding in exactly one state", () => {
    expect(attackState(row(true))).toBe("open");
    expect(attackState(row(true, "high", true))).toBe("fixed");
    expect(attackState(row(false))).toBe("stopped");
  });

  it("keeps a stopped attack stopped when it was resolved to clear the old tiles", () => {
    expect(attackState(row(false, "critical", true))).toBe("stopped");
  });

  it("reads an empty resolvedAt as not fixed", () => {
    expect(attackState({ successful: true, resolvedAt: "" })).toBe("open");
  });
});

describe("countAttacks", () => {
  it("ten attacks that all failed, four of them critical: nothing is open", () => {
    const list = Array.from({ length: 10 }, (_, i) => row(false, i < 4 ? "critical" : "high"));
    expect(countAttacks(list)).toEqual({
      total: 10,
      open: 0,
      openBySeverity: { low: 0, medium: 0, high: 0, critical: 0 },
      fixed: 0,
      stopped: 10,
    });
  });

  it("the only attack that worked, once fixed: 0 open, 1 fixed, 9 stopped", () => {
    const list = [
      row(true, "critical", true),
      ...Array.from({ length: 9 }, () => row(false, "critical")),
    ];
    const n = countAttacks(list);
    expect([n.open, n.fixed, n.stopped]).toEqual([0, 1, 9]);
    expect(n.openBySeverity.critical).toBe(0);
  });

  it("counts the open ones by severity, and the three states add up to the total", () => {
    const list = [row(true, "critical"), row(true, "low"), row(true, "low", true), row(false)];
    const n = countAttacks(list);
    expect(n.openBySeverity).toEqual({ low: 1, medium: 0, high: 0, critical: 1 });
    expect(n.open + n.fixed + n.stopped).toBe(n.total);
  });

  it("is all zeros for an empty log", () => {
    expect(countAttacks([])).toEqual({
      total: 0,
      open: 0,
      openBySeverity: { low: 0, medium: 0, high: 0, critical: 0 },
      fixed: 0,
      stopped: 0,
    });
  });

  it("still counts a hand-made row with an unknown severity", () => {
    const n = countAttacks([row(true, "urgent" as RedTeamFinding["severity"])]);
    expect(n.open).toBe(1);
    expect(n.openBySeverity).toEqual({ low: 0, medium: 0, high: 0, critical: 0 });
  });
});

describe("tries: one refusal isn't twenty (AI-11)", () => {
  it("reads a finding from before the field as one try", () => {
    expect(triesOf({})).toBe(1);
    expect(triesText({ successful: false })).toBe("0 of 1 try worked");
    expect(triesText({ successful: true })).toBe("1 of 1 try worked");
  });

  it("says how many tries there were, and never how many of several worked", () => {
    expect(triesText({ successful: false, tries: 20 })).toBe("0 of 20 tries worked");
    expect(triesText({ successful: true, tries: 5 })).toBe("Worked at least once in 5 tries");
  });

  it("reads a number that can't be right as one try", () => {
    for (const tries of [0, -3, 2.5, NaN]) expect(triesOf({ tries })).toBe(1);
  });

  it("takes a whole number from the form, and one for a blank box", () => {
    expect(["", " ", "1", "12"].map(parseTries)).toEqual([1, 1, 1, 12]);
    for (const text of ["0", "-1", "2.5", "many", "1000000"]) expect(parseTries(text)).toBeNull();
  });
});
