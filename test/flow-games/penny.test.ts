// @vitest-environment node
/**
 * The penny game's schedule (no randomness): the four figures checked by
 * hand for 4 stations at 2 s and 20 coins, a slow third station, a last
 * batch smaller than the rest, idle time by station, the takeaway, and the
 * checks behind the settings form and a real round.
 */

import { describe, expect, it } from "vitest";
import {
  batchSizes,
  pennyResults,
  pennySchedule,
  pennyTakeaway,
  validatePennyReal,
  validatePennySettings,
} from "@/lib/flow-games/penny";
import type { PennyPlay } from "@/lib/flow-games/state";

const four = [2, 2, 2, 2];
const at = (batch: number, flipSeconds = four, coins = 20) =>
  pennySchedule({ flipSeconds, coins, batch });

describe("pennySchedule", () => {
  it.each([
    [20, 160, 160],
    [10, 80, 100],
    [5, 40, 70],
    [1, 8, 46],
  ])("batches of %i: first coins out after %i s, all done after %i s", (batch, first, all) => {
    const s = at(batch);
    expect(s.firstOutSeconds).toBe(first);
    expect(s.allDoneSeconds).toBe(all);
  });

  it("is held up by a slow third station", () => {
    const slow = [2, 2, 4, 2];
    expect([at(20, slow).firstOutSeconds, at(20, slow).allDoneSeconds]).toEqual([200, 200]);
    expect([at(1, slow).firstOutSeconds, at(1, slow).allDoneSeconds]).toEqual([10, 86]);
  });

  it("makes the last batch smaller when the coins don't divide", () => {
    expect(batchSizes(20, 6)).toEqual([6, 6, 6, 2]);
    expect(batchSizes(20, 50)).toEqual([20]);
    const s = at(6);
    expect(s.spans[0].map(([a, b]) => b - a)).toEqual([12, 12, 12, 4]);
    // The small last batch follows the third one through every station.
    expect(s.allDoneSeconds).toBe(76);
  });

  it("counts each station's busy and idle time", () => {
    const s = at(20);
    expect(s.busy).toEqual([40, 40, 40, 40]);
    expect(s.idle).toEqual([120, 120, 120, 120]);
    const slow = at(1, [2, 2, 4, 2]);
    expect(slow.busy).toEqual([40, 40, 80, 40]);
    expect(slow.idle).toEqual([46, 46, 6, 46]);
  });

  it("works in half seconds", () => {
    expect(at(1, [0.5, 0.5]).allDoneSeconds).toBe(10.5);
  });
});

const play = (over: Partial<PennyPlay> = {}): PennyPlay => ({
  coins: 20,
  flipSeconds: four,
  batches: [20, 5, 1],
  real: [],
  simulated: true,
  ...over,
});

describe("the results and the takeaway", () => {
  it("gives each batch size its figures, with the real round beside it", () => {
    const r = pennyResults(play({ real: [{ batch: 1, firstOutSeconds: 9, allDoneSeconds: 41 }] }));
    expect(r.map((x) => [x.batch, x.firstOutSeconds, x.allDoneSeconds])).toEqual([
      [20, 160, 160],
      [5, 40, 70],
      [1, 8, 46],
    ]);
    expect(r[2].real).toEqual({ batch: 1, firstOutSeconds: 9, allDoneSeconds: 41 });
    expect(r[0].real).toBeUndefined();
  });

  it("says what smaller batches changed", () => {
    expect(pennyTakeaway(pennyResults(play()))).toBe(
      "With batches of 1 the first coins reached the customer after 8 s instead of 160 s, and the whole job took 46 s instead of 160 s."
    );
    expect(pennyTakeaway(pennyResults(play({ batches: [5] })))).toBe(
      "With batches of 5 the first coins reached the customer after 40 s, and the whole job took 70 s."
    );
    expect(pennyTakeaway([])).toBe("");
  });
});

describe("validatePennySettings", () => {
  it("takes coins, batch sizes (largest first) and a flip time per station", () => {
    const v = validatePennySettings({ coins: "20", batches: "1, 5 20", flipSeconds: ["2", "4"] });
    expect(v).toEqual({
      ok: true,
      values: { coins: 20, batches: [20, 5, 1], flipSeconds: [2, 4] },
    });
  });

  it("refuses what the store can't keep, field by field", () => {
    const v = validatePennySettings({ coins: "3", batches: "", flipSeconds: ["0.3", ""] });
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.errors.coins).toMatch(/4 to 40/);
    expect(v.errors.batches).toMatch(/at least one/);
    expect(v.errors.flipSeconds).toMatch(/0.5 to 10/);
    const big = validatePennySettings({ coins: "10", batches: "20", flipSeconds: ["2"] });
    expect(!big.ok && big.errors.batches).toMatch(/1 to 10/);
    const many = validatePennySettings({
      coins: "20",
      batches: "1 2 3 4 5 6 7",
      flipSeconds: ["2"],
    });
    expect(!many.ok && many.errors.batches).toMatch(/at most 6/);
  });
});

describe("validatePennyReal", () => {
  const p = play();
  it("keeps a batch size of the game with its times, to a tenth", () => {
    expect(validatePennyReal({ batch: 5, firstOutSeconds: 12.34, allDoneSeconds: 30 }, p)).toEqual({
      ok: true,
      real: { batch: 5, firstOutSeconds: 12.3, allDoneSeconds: 30 },
    });
    expect(validatePennyReal({ batch: 1, stationSeconds: [10, 11, 12, 13] }, p)).toMatchObject({
      ok: true,
    });
  });

  it("refuses another batch size, a time out of range or in the wrong order, and nothing at all", () => {
    expect(validatePennyReal({ batch: 7, allDoneSeconds: 3 }, p)).toMatchObject({ ok: false });
    expect(validatePennyReal({ batch: 5, allDoneSeconds: 4000 }, p)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/0 to 3600/),
    });
    expect(
      validatePennyReal({ batch: 5, firstOutSeconds: 40, allDoneSeconds: 30 }, p)
    ).toMatchObject({
      ok: false,
    });
    expect(validatePennyReal({ batch: 5, stationSeconds: [1, 2] }, p)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/4 stations/),
    });
    expect(validatePennyReal({ batch: 5 }, p)).toEqual({
      ok: false,
      reason: "Give at least one time.",
    });
  });
});
