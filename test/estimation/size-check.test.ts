import { describe, expect, it } from "vitest";
import { sizeCheck, sizedTimes, sizeVerdict, type SizedTime } from "@/lib/estimation/size-check";
import type { Story } from "@/lib/stores/workspace-types";

const of = (points: number, ...days: number[]): SizedTime[] =>
  days.map((d) => ({ points, days: d }));

const story = (id: string, points: number | undefined, start: string, done: string): Story =>
  ({
    id,
    title: id,
    status: "done",
    points,
    startedAt: `${start}T09:00:00`,
    doneAt: `${done}T17:00:00`,
  }) as Story;

describe("sizedTimes", () => {
  it("keeps done stories with points and both days, counting both ends", () => {
    const list = [
      story("a", 3, "2026-10-05", "2026-10-07"),
      story("b", undefined, "2026-10-05", "2026-10-07"),
      story("c", 0, "2026-10-05", "2026-10-07"),
      { ...story("d", 5, "2026-10-05", "2026-10-07"), status: "in_progress" } as Story,
      story("example-e", 5, "2026-10-05", "2026-10-07"),
    ];
    expect(sizedTimes(list)).toEqual([{ points: 3, days: 3 }]);
  });
});

describe("sizeCheck", () => {
  it("says the sizes hold when bigger stories take longer", () => {
    const c = sizeCheck([...of(1, 1, 1, 2, 2), ...of(3, 3, 3, 4, 5), ...of(8, 6, 9, 12, 8)]);
    expect(c.sizes.map((s) => [s.points, s.n, s.medianDays, s.minDays, s.maxDays])).toEqual([
      [1, 4, 1, 1, 2],
      [3, 4, 3, 3, 5],
      [8, 4, 8, 6, 12],
    ]);
    expect(c.link?.biggerSlower).toBe(1);
    expect(c.link?.clear).toBe(true);
    expect(sizeVerdict(c)).toBe(
      "The sizes hold: the story with more points took longer in 100% of pairs."
    );
  });

  it("says so when the sizes tell nothing, and names two that blur", () => {
    const c = sizeCheck([...of(2, 1, 4, 6, 9), ...of(5, 2, 4, 5, 8), ...of(8, 1, 3, 7, 9)]);
    expect(c.link?.clear).toBe(false);
    expect(c.blurred[0].smaller.points).toBe(2);
    expect(c.blurred[0].bigger.points).toBe(5);
    expect(sizeVerdict(c)).toMatch(
      /^The sizes don't tell long stories from short ones yet: .*50% is a coin toss.*5-point stories took 4 days, no longer than 2-point ones \(4 days\)/
    );
  });

  it("never calls sizes that run backwards a link", () => {
    const c = sizeCheck([...of(1, 9, 9, 8, 10, 9), ...of(8, 1, 2, 1, 2, 1)]);
    expect(c.link).toMatchObject({ biggerSlower: 0, clear: false });
  });

  it("waits for ten stories in two sizes, and survives equal days", () => {
    expect(sizeCheck(of(3, 1, 2, 3)).link).toBeNull();
    expect(sizeCheck(of(3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10)).link).toBeNull();
    const flat = sizeCheck([...of(1, 2, 2, 2, 2, 2), ...of(5, 2, 2, 2, 2, 2)]);
    expect(flat.link).toEqual({ biggerSlower: 0.5, pValue: expect.any(Number), clear: false });
    expect(sizeVerdict(sizeCheck([]))).toBeNull();
  });

  it("finds a link in unlinked histories about as often as its 5% says", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let found = 0;
    const runs = 1500;
    for (let i = 0; i < runs; i++) {
      const times = Array.from({ length: 25 }, () => ({
        points: [1, 2, 3, 5, 8][Math.floor(rnd() * 5)],
        days: 1 + Math.floor(-6 * Math.log(1 - rnd())),
      }));
      if (sizeCheck(times).link?.clear) found += 1;
    }
    // Only the "bigger is slower" half of a two-sided 5% counts.
    expect(found / runs).toBeGreaterThan(0.01);
    expect(found / runs).toBeLessThan(0.04);
  });
});
