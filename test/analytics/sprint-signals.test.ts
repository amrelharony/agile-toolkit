/**
 * The two sprint warnings on every tool page: a falling velocity and an
 * eroding commitment. Both used to fire on ordinary ups and downs.
 */
import { describe, expect, it } from "vitest";
import { trendVerdict } from "@/app/(tools)/sprint-metrics/verdict";
import { detectCommitmentErosion, detectVelocityDecline } from "@/lib/analytics/anti-patterns";
import { workspaceInsights } from "@/lib/analytics/insights";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";
import type { SprintTrendSummary } from "@/lib/sprints/trends";
import { emptyWorkspace } from "@/lib/stores/workspace-types";
import { CEREMONY_CADENCE_ID, type Sprint, type Workspace } from "@/lib/stores/workspace-types";

/** Finished Monday-to-Friday sprints, `weeks` long each, from Monday 5 January 2026. */
function lengths(...sprints: [weeks: number, done: number, planned?: number][]): Workspace {
  let at = Date.UTC(2026, 0, 5);
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return {
    ...emptyWorkspace,
    sprints: sprints.map(([weeks, done, planned = done], i) => {
      const start = at;
      at += weeks * 7 * 86_400_000;
      return {
        id: `s${i + 1}`,
        name: `Sprint ${i + 1}`,
        startDate: iso(start),
        endDate: iso(at - 3 * 86_400_000),
        pointsPlanned: planned,
        pointsCompleted: done,
        status: "completed",
      } as Sprint;
    }),
  };
}

function team(...sprints: ([done: number, planned: number] | number)[]): Workspace {
  return {
    ...emptyWorkspace,
    sprints: sprints.map((s, i) => {
      const [done, planned] = Array.isArray(s) ? s : [s, 0];
      const day = (n: number) => new Date(Date.UTC(2026, 0, 5 + n)).toISOString().slice(0, 10);
      return {
        id: `s${i + 1}`,
        name: `Sprint ${i + 1}`,
        startDate: day(i * 14),
        endDate: day(i * 14 + 13),
        pointsPlanned: planned,
        pointsCompleted: done,
        status: "completed",
      } as Sprint;
    }),
  };
}

describe("Velocity trending down", () => {
  it("isn't said of ordinary ups and downs", () => {
    // Seen on a real import: "fallen across the last 4 sprints (23 → 15 → 15 → 13)".
    expect(detectVelocityDecline(team(9, 7, 23, 15, 15, 13))).toBeNull();
    expect(detectVelocityDecline(team(30, 25, 33, 24, 36, 28, 27))).toBeNull();
  });

  it("isn't said before the 6 sprints a trend takes", () => {
    expect(detectVelocityDecline(team(50, 40, 30, 20, 10))).toBeNull();
  });

  it("is said of a steady fall, with the sprints it read", () => {
    const signal = detectVelocityDecline(team(40, 38, 35, 33, 30, 27))!;
    expect(signal.description).toBe(
      "Velocity has fallen steadily over the last 6 sprints (40 → 38 → 35 → 33 → 30 → 27)."
    );
    expect(signal.evidence.at(-1)).toBe("Sprint 6: 27 pts");
  });

  it("compares sprints of different lengths by the working day", () => {
    // 3 points a day throughout. "Velocity has fallen steadily (30 → 31 → 29
    // → 30 → 15 → 16 → 14 → 15): run a retro on what's slowing the team."
    const moved = [2, 2, 2, 2, 1, 1, 1, 1].map((weeks, i): [number, number] => [
      weeks,
      [30, 31, 29, 30, 15, 16, 14, 15][i],
    ]);
    expect(detectVelocityDecline(lengths(...moved))).toBeNull();
    // A real fall still shows across the change of length.
    const falling = detectVelocityDecline(
      lengths([2, 40], [2, 38], [2, 36], [2, 34], [1, 16], [1, 15], [1, 14])
    )!;
    expect(falling.description).toBe(
      "Velocity has fallen steadily over the last 7 sprints (4 → 3.8 → 3.6 → 3.4 → 3.2 → 3 → 2.8 points a working day)."
    );
  });

  it("leaves out a sprint closed with nothing planned and nothing done, as the velocity does", () => {
    // It said "fallen steadily (32 → 31 → 31 → 30 → 0 → 0)" above a forecast of 31.
    expect(detectVelocityDecline(team(32, 31, 31, 30, 0, 0))).toBeNull();
    expect(
      detectVelocityDecline(team([32, 30], [31, 30], [29, 30], [27, 30], [0, 30], [0, 30]))
    ).not.toBeNull();
  });

  it("reads the last ten: an old fall is not today's", () => {
    const old = [80, 75, 70, 65, 60, 55];
    expect(detectVelocityDecline(team(...old, 30, 31, 29, 30, 32, 30, 31, 29, 30, 31))).toBeNull();
  });
});

describe("Three sprints in a row under the commitment", () => {
  it("isn't said of a team that keeps beating its plan by less", () => {
    expect(detectCommitmentErosion(team([40, 30], [36, 30], [33, 30]))).toBeNull();
    expect(detectCommitmentErosion(team([30, 30], [28, 30], [27, 30]))).toBeNull();
  });

  it("is said when none of the three reached 85%, with the number to plan on", () => {
    const signal = detectCommitmentErosion(team([30, 30], [22, 30], [20, 30], [24, 30]))!;
    expect(signal.description).toBe(
      "The last 3 sprints finished 73.3% of their commitment on average, and none of them reached 85%."
    );
    expect(signal.recommendation).toMatch(/^Plan the next sprint on .* about 22 points, not/);
  });

  it("doesn't contradict itself just under the line", () => {
    // "finished 85% of their commitment on average, none of them 85%".
    expect(detectCommitmentErosion(team([11, 13], [11, 13], [11, 13]))!.description).toBe(
      "The last 3 sprints finished 84.6% of their commitment on average, and none of them reached 85%."
    );
  });

  it("quotes the forecast on the card under it, for the next sprint's own length", () => {
    const short = lengths([2, 30, 40], [2, 30, 40], [2, 30, 40], [2, 30, 40]);
    const christmas = {
      id: "x",
      name: "Christmas sprint",
      startDate: "2099-12-21",
      endDate: "2099-12-25",
      pointsPlanned: 0,
      status: "planned",
    } as Sprint;
    const both = (w: Workspace) => ({
      alert: detectCommitmentErosion(w)!.recommendation,
      card: workspaceInsights(w).find((i) => i.id === "forecast-velocity")!.title,
    });
    // It said "about 30 points" beside "15 pts. For Christmas sprint."
    expect(both({ ...short, sprints: [...short.sprints, christmas] })).toEqual({
      alert: expect.stringContaining("finishing, about 15 points at its length, not on"),
      card: "Next-sprint velocity forecast: 15 pts",
    });
    // Holidays in it, from the team's calendar.
    const off = ["21", "22", "23", "24"].map((d) => `2099-12-${d}`);
    const cadence = { id: CEREMONY_CADENCE_ID, ...DEFAULT_CADENCE, holidays: off };
    expect(
      both({ ...short, sprints: [...short.sprints, christmas], ceremonyCadences: [cadence] })
    ).toEqual({
      alert: expect.stringContaining("about 3 points at its length"),
      card: "Next-sprint velocity forecast: 3 pts",
    });
  });

  it("reads the sprints that had a commitment: an imported one says nothing", () => {
    expect(detectCommitmentErosion(team([22, 30], [20, 30], 12))).toBeNull();
    expect(detectCommitmentErosion(team([22, 30], 12, [20, 30], 15, [24, 30]))).not.toBeNull();
  });
});

describe("Sprint Metrics' sentence", () => {
  const verdict = (
    n: number,
    sayDo: Partial<SprintTrendSummary["sayDo"]>,
    carried: number | null = null
  ) =>
    trendVerdict({
      rows: Array.from({ length: n }),
      sayDo: { considered: n, met: 0, close: 0, missed: 0, over: 0, meanPct: null, ...sayDo },
      carryOver: { meanPoints: carried, count: n },
      churn: { meanPct: null, count: 0 },
    } as unknown as SprintTrendSummary);

  it("counts a sprint that beat its plan as that, not as a miss", () => {
    // Six sprints at 36 of 30 read "the team never met its commitment".
    expect(verdict(6, { over: 6 }, 0)).toBe(
      "Over the last 6 sprints the team did more than it committed 6 times and carried over 0 points a sprint. There may be room to plan more."
    );
    expect(verdict(6, { met: 3, over: 2, close: 1 })).toBe(
      "Over the last 6 sprints the team met its commitment 3 times and did more than it committed twice."
    );
    expect(verdict(5, { met: 1, over: 1, missed: 1, considered: 3 }, 2)).toBe(
      "Over the last 5 sprints the team met its commitment once (of 3 with one), did more than it committed once and carried over 2 points a sprint."
    );
  });

  it("still says when it never did", () => {
    expect(verdict(6, { missed: 6 })).toBe(
      "Over the last 6 sprints the team never met its commitment."
    );
  });

  it("reads as a sentence when no sprint had a commitment", () => {
    // It said "no sprint had a commitment to meet and carried over 4.3 points a sprint".
    expect(verdict(8, { considered: 0 }, 4.3)).toBe(
      "Over the last 8 sprints the team carried over 4.3 points a sprint. No sprint had a commitment to compare with."
    );
    expect(verdict(8, { considered: 0 })).toBe(
      "Over the last 8 sprints, no sprint had a commitment to compare with."
    );
  });
});
