import { describe, expect, it } from "vitest";
import {
  minutesText,
  recoveredAt,
  recoveryMinutes,
  recoverySummary,
  startError,
  statusPatch,
  urgentText,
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
    const { all, urgent } = recoverySummary([...quick, ...running], NOW);
    expect(all).toEqual({ incidents: 11, recovered: 5, median: null, p90: null });
    expect(urgentText(urgent)).toBe(
      "Fewer than half of SEV-1 and SEV-2 have recovered, so there is no typical time yet."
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
  });

  it("leads with the incidents the team races to fix, not with the ones that may wait", () => {
    const DAY = 1440;
    const urgent = [30, 35, 45, 50, 60].map((m) => done(m));
    const later = [9, 10, 11, 12, 12, 12.5].map((d) =>
      done(d * DAY, { severity: "sev4", openedAt: at(40 * DAY), resolvedAt: at((40 - d) * DAY) })
    );
    const s = recoverySummary([...urgent, ...later], NOW);
    // Together they read nine days, in the tile, the prompt and the agent's answer.
    expect(s.all.median).toBe(9 * DAY);
    expect(s.urgent).toEqual({ incidents: 5, recovered: 5, median: 45, p90: 60, leftOut: 6 });
    expect(urgentText(s.urgent)).toBe(
      "Half of SEV-1 and SEV-2 recover within 45 min, counting any still active. 6 at SEV-3 or SEV-4 left out: those can wait."
    );
  });

  it("asks for more SEV-1 and SEV-2 when it has too few, however many others there are", () => {
    const small = Array.from({ length: 8 }, () => done(600, { severity: "sev3" }));
    const text = (urgent: number) =>
      urgentText(
        recoverySummary([...small, ...Array.from({ length: urgent }, () => done(20))], NOW).urgent
      );
    expect(text(0)).toBe(
      "5 more SEV-1 or SEV-2 incidents needed for a typical time. 8 at SEV-3 or SEV-4 left out: those can wait."
    );
    expect(text(4)).toContain("1 more SEV-1 or SEV-2 incident needed for a typical time.");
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
    expect(startError(new Date(NOW + 1000).toISOString(), NOW)).toBe("That time hasn't come yet.");
    expect(startError(at(5), NOW, null, [{ ts: at(2) }, { ts: at(10) }])).toMatch(/after an event/);
    expect(startError(at(10), NOW, null, [{ ts: at(2) }, { ts: at(10) }])).toBeNull();
  });
});
