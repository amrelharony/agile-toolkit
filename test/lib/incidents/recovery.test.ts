import { describe, expect, it } from "vitest";
import {
  minutesText,
  recoveredAt,
  recoveryMinutes,
  recoverySummary,
  recoveryText,
  startError,
  statusPatch,
  weeklyStarts,
} from "@/lib/incidents/recovery";
import type { Incident } from "@/lib/stores/workspace-types";

const NOW = Date.parse("2026-06-30T12:00:00Z");
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();
let n = 0;
const incident = (patch: Partial<Incident> = {}): Incident => ({
  id: `i${n++}`,
  title: "Checkout down",
  severity: "sev2",
  status: "active",
  openedAt: at(60),
  timeline: [],
  ...patch,
});
/** Resolved after `min` minutes, some days back. */
const done = (min: number, patch: Partial<Incident> = {}) =>
  incident({
    status: "resolved",
    openedAt: at(10_000),
    resolvedAt: at(10_000 - min),
    ...patch,
  });

describe("when an incident is over for its users", () => {
  it("ends at mitigated, not at resolved", () => {
    const i = done(600, { mitigatedAt: at(10_000 - 25) });
    expect(recoveryMinutes(i)).toBe(25);
    expect(recoveryMinutes(done(600))).toBe(600);
  });

  it("has no end while active, whatever old stamps it keeps", () => {
    expect(recoveredAt(incident({ resolvedAt: at(5), mitigatedAt: at(8) }))).toBeNull();
  });

  it("knows no time for one mitigated before the time was recorded", () => {
    expect(recoveryMinutes(incident({ status: "mitigated" }))).toBeNull();
  });
});

describe("what a status change stamps", () => {
  it("walks active, mitigated, resolved and back", () => {
    const i = incident();
    const m = { ...i, ...statusPatch(i, "mitigated", at(30)) };
    expect(m).toMatchObject({ status: "mitigated", mitigatedAt: at(30) });
    const r = { ...m, ...statusPatch(m, "resolved", at(10)) };
    expect(r).toMatchObject({ status: "resolved", mitigatedAt: at(30), resolvedAt: at(10) });
    const again = { ...r, ...statusPatch(r, "active", at(5)) };
    expect(again.mitigatedAt).toBeUndefined();
    expect(again.resolvedAt).toBeUndefined();
    // The second fix ends now, not at the first one's time.
    expect(statusPatch(again, "resolved", at(1))).toEqual({
      status: "resolved",
      mitigatedAt: undefined,
      resolvedAt: at(1),
    });
  });

  it("keeps the time users were well when a resolved one goes back to mitigated", () => {
    const r = done(40);
    expect(statusPatch(r, "mitigated", at(0))).toMatchObject({ mitigatedAt: r.resolvedAt });
  });
});

describe("how long recovery takes", () => {
  it("counts the ones still running: five quick fixes don't hide six long ones", () => {
    const quick = [10, 12, 15, 20, 25].map((m) => done(m));
    expect(recoverySummary(quick, NOW).all).toMatchObject({ median: 15, p90: 25 });
    const running = Array.from({ length: 6 }, () => incident({ openedAt: at(600) }));
    const { all } = recoverySummary([...quick, ...running], NOW);
    expect(all).toEqual({ incidents: 11, recovered: 5, median: null, p90: null });
    expect(recoveryText(all)).toBe(
      "Fewer than half have recovered, so there is no typical time yet."
    );
  });

  it("reads severities apart, over a year, and waits for five", () => {
    const list = [
      ...[30, 40, 50, 60, 70].map((m) => done(m, { severity: "sev1" as const })),
      done(9_000, { severity: "sev4" }),
      done(5, { openedAt: at(400 * 1440), resolvedAt: at(400 * 1440 - 5) }),
    ];
    const s = recoverySummary(list, NOW);
    expect(s.all.incidents).toBe(6);
    expect(s.rows).toEqual([
      { severity: "sev1", incidents: 5, recovered: 5, median: 50, p90: 70 },
      { severity: "sev4", incidents: 1, recovered: 1, median: null, p90: null },
    ]);
    expect(recoveryText(s.rows[1])).toBe("4 more incidents needed for a typical time.");
  });

  it.each([
    [45, "45 min"],
    [120, "2 h"],
    [125, "2 h 5 min"],
    [2 * 1440, "2 days"],
    [3 * 1440 + 240, "3 days 4 h"],
  ])("writes %i minutes as %s", (m, text) => expect(minutesText(m)).toBe(text));
});

describe("weekly starts", () => {
  it("leaves out the week still running, which read as a fall", () => {
    const wed = new Date(2026, 5, 24, 12).getTime(); // a Wednesday
    const daysBack = (d: number) =>
      incident({ openedAt: new Date(wed - d * 86_400_000).toISOString() });
    // Two a week for three full weeks, none yet in the three days of this one.
    const list = [4, 5, 11, 12, 18, 19].map(daysBack);
    expect(weeklyStarts(list, wed)).toEqual([2, 2, 2]);
    expect(weeklyStarts([], wed)).toEqual([]);
    expect(weeklyStarts([daysBack(1)], wed)).toEqual([]);
  });
});

describe("a start time", () => {
  it("can't be unreadable, still to come, or after recovery", () => {
    expect(startError("soon", NOW)).toBe("Pick a date and time.");
    expect(startError(at(-5), NOW)).toBe("That time hasn't come yet.");
    expect(startError(at(5), NOW, at(10))).toBe("It can't start after it was over.");
    expect(startError(at(15), NOW, at(10))).toBeNull();
  });
});
